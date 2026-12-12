import math
import os
from app.almacenamiento import carpeta
import uuid
from datetime import datetime, date, timedelta, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from app.database import get_db
from app.auth_jwt import get_empresa_actual, get_empresa_admin
from app.services import equipo as equipo_service
from app.models.alumnos import Alumno, ArchivoCertificado, ArchivoCV
from app.models.empresas import Empresa, OfertaPasantia, OfertaCarrera, OfertaUniversidad, ArchivoLogo, RedSocialEmpresa, ImagenEmpresa, UsuarioEmpresa, DocumentoVerificacionEmpresa
from app.models.interacciones import InteraccionMatch
from app.models.matcheabilidad import ExcepcionFiltroDuro, CRITERIOS_EXCEPCIONABLES
# Shortlist/descarte por oferta (2026-08-14/2026-09-17, ver
# app/models/carpetas.py) — el alta/baja vive en app/routers/carpetas.py,
# acá solo se lee para anotar `en_shortlist`/`descartado_por_empresa` en
# cada tarjeta de candidato y el conteo/link en "Mis Ofertas".
from app.models.carpetas import ShortlistOferta, DescarteCandidato
from app.models.notas import NotaCandidato
from app.models.chat import Conversacion, MensajeChat
from app.models.postulaciones import ContactoPedido, Contratacion
from app.rate_limit import limitar
from app.models.enums import EstadoOferta, EstadoInteraccion, Modalidad
from app.services.matching import (
    CRITERIOS_FILTRO_DURO, precalcular_matcheabilidad_oferta_bg,
    ofertas_activas_que_aplica_en_empresa,
)
from app.services.verificacion_empresa import recalcular_verificacion_empresa, dominio_email_coincide_con_sitio, es_dominio_email_generico, _dominio_de_url
from app.services.verificacion import generar_codigo, calcular_expiracion, codigo_valido, enviar_codigo_email
from app.services.sedes import guardar_sedes, faltan_ubicar, ubicar_sedes_bg
from app.services import planes, postulaciones, tipo_puesto
from app.services.planes import candidatos_para_empresa
from app.services import avisos
from app.schemas.empresas import CierreCubiertaInput, MostrarAvanceInput, TokenVigenciaInput, RenovarBusquedaInput, PedirCreditosInput, PublicarProgramaInput, PerfilProgramaInput, PublicarOfertaInput as _PublicarOfertaInput
from app.services import programa as programa_service
from app.services import pedidos as pedidos_service
from app.services import preguntas as preguntas_service
from app.models.creditos import PedidoPlan
from app.schemas.empresas import (
    EmpresaPerfilOutput, EditarEmpresaInput, PublicarOfertaInput, EditarOfertaInput,
    ExcepcionFiltroDuroInput, ExcepcionMasivaInput, SubidaLogoOutput,
    CrearNotaInput, EditarNotaInput, BorradorCompatiblesInput, PerfilPublicoInput, ResponsableInput,
    EmailDominioInput, CodigoDominioInput,
)
from app.schemas.alumnos import (
    ExperienciaLaboralOutput, EducacionOutput, OtraExperienciaOutput, HobbyOutput,
    IdiomaOutput, HabilidadOutput,
)

# --- Logo de la empresa (auditoría 2026-08-27) — mismo patrón que las
# constantes de foto de alumno en app/routers/alumnos.py.
DIRECTORIO_LOGOS = carpeta("uploads_logos")
TAMANO_MAXIMO_LOGO_BYTES = 3 * 1024 * 1024  # 3 MB
EXTENSIONES_LOGO_PERMITIDAS = (".jpg", ".jpeg", ".png")
# Portada y fotos del perfil para rookees (Ronda 86, premium).
DIRECTORIO_IMAGENES = carpeta("uploads_imagenes_empresa")
DIRECTORIO_DOCUMENTOS_VERIFICACION = carpeta("uploads_documentos_empresa")
TAMANO_MAXIMO_IMAGEN_BYTES = 5 * 1024 * 1024  # 5 MB
MAXIMO_FOTOS_PERFIL = 6

router = APIRouter(prefix="/empresas", tags=["Panel de Empresa"])

MENSAJE_SOLO_PREMIUM = "Esta función es de las búsquedas pagas."
MENSAJE_SOLO_ADMIN_PEDIDO = "Pedir búsquedas pagas lo hace un administrador de la cuenta de tu empresa."


def _exigir_admin(empresa: Empresa, mensaje: str = MENSAJE_SOLO_ADMIN_PEDIDO) -> None:
    """Varios usuarios por empresa (Ronda 97): lo que compromete plata (pedir
    búsquedas pagas) es solo del administrador. Usar las búsquedas ya
    compradas lo puede hacer cualquiera del equipo."""
    if not empresa.usuario_actual.es_admin:
        raise HTTPException(status_code=403, detail=mensaje)

@router.get("/mi-perfil", response_model=EmpresaPerfilOutput)
def ver_mi_perfil(background_tasks: BackgroundTasks, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    # Cuenta de demostración (PEDIDOS_SIN_COBRO_EMAILS): los pedidos que dejó
    # antes de estar en la lista se aprueban al entrar.
    pedidos_service.aprobar_pendientes_sin_cobro(db, empresa, background_tasks)
    return empresa

@router.put("/mi-perfil", response_model=EmpresaPerfilOutput)
def actualizar_mi_perfil(datos: EditarEmpresaInput, background_tasks: BackgroundTasks, empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    # Email editable (2026-09-18) — a diferencia del resto de los campos de
    # EditarEmpresaInput, es único en la tabla, así que hace falta chequear
    # a mano ANTES del setattr/commit de más abajo: si no, una empresa que
    # elige un email ya usado se lleva un 500 (IntegrityError) en vez de un
    # error entendible.
    email_anterior = empresa.email
    if datos.email is not None and datos.email != empresa.email:
        if db.query(Empresa).filter(Empresa.email == datos.email, Empresa.id != empresa.id).first():
            raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email.")
        otro = equipo_service.por_email(db, datos.email)
        if otro and otro.id != empresa.usuario_actual.id:
            raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email.")
    # localidad/provincia ya no se editan sueltas: salen de la sede principal.
    datos_dict = datos.model_dump(exclude_none=True, exclude={"redes_sociales", "sedes", "localidad", "provincia"})
    for campo, valor in datos_dict.items():
        setattr(empresa, campo, valor)
    # Redes sociales (2026-09-18) — mismo patrón "borrar todo y volver a
    # crear" que idiomas_lista/habilidades_lista del alumno (ver
    # actualizar_mi_perfil en app/routers/alumnos.py). None = no tocar.
    if datos.redes_sociales is not None:
        db.query(RedSocialEmpresa).filter(RedSocialEmpresa.empresa_id == empresa.id).delete()
        for i, entrada in enumerate(datos.redes_sociales):
            db.add(RedSocialEmpresa(empresa_id=empresa.id, orden=i, **entrada.model_dump()))
    if datos.sedes is not None:
        guardar_sedes(db, empresa, datos.sedes)
    # El email de la cuenta es también el de quien la creó para entrar: si
    # lo cambia esa misma persona, cambia también su email de ingreso.
    yo = empresa.usuario_actual
    if empresa.email != email_anterior and yo.email.lower() == email_anterior.lower():
        yo.email = empresa.email
    empresa.ultima_actualizacion = datetime.now(timezone.utc)
    if "sitio_web" in datos_dict or "email" in datos_dict:
        # La empresa recién cargó/cambió su sitio web (2026-09-15, ver
        # app/services/verificacion_empresa.py) — se recalcula la señal de
        # dominio de email en el momento, sin gastar una consulta nueva a
        # AFIP (forzar_afip=False: reusa el resultado de CUIT ya guardado,
        # si había uno).
        recalcular_verificacion_empresa(empresa, forzar_afip=False)
    db.commit(); db.refresh(empresa)
    if faltan_ubicar(empresa):
        background_tasks.add_task(ubicar_sedes_bg, empresa.id)
    return empresa

@router.post("/verificar", response_model=EmpresaPerfilOutput)
def verificar_mi_cuenta(empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    """Acción manual "Verificar cuenta" desde el perfil (2026-09-15, pedido
    de Gonzalo): recalcula de una las dos señales (CUIT contra AFIP +
    dominio de email vs. sitio web) y devuelve el perfil ya actualizado, así
    la empresa ve el resultado al toque en vez de esperar al próximo
    recálculo automático. Síncrono a propósito (a diferencia del disparo en
    el registro, acá la empresa está esperando la respuesta)."""
    recalcular_verificacion_empresa(empresa, forzar_afip=True)
    db.commit(); db.refresh(empresa)
    return empresa


# --- Verificación con un email del dominio o con la constancia de AFIP (Ronda 103) ---
# La señal del dominio solo cuenta con un email del dominio del sitio web
# confirmado con un código. La empresa sin dominio propio sube la constancia de
# inscripción de AFIP y la revisa el admin.

@router.post("/verificacion/email")
def pedir_codigo_email_dominio(datos: EmailDominioInput, request: Request, empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    limitar(request, "email-dominio", maximo=5, ventana_seg=900, extra=str(empresa.id))
    if not empresa.sitio_web or not empresa.sitio_web.strip():
        raise HTTPException(status_code=409, detail="Primero cargá el sitio web de tu empresa en tu perfil.")
    email = datos.email.strip().lower()
    if es_dominio_email_generico(email):
        raise HTTPException(status_code=422, detail="Usá un email de tu empresa, no uno de Gmail, Hotmail u otro servicio.")
    if not dominio_email_coincide_con_sitio(email, empresa.sitio_web):
        raise HTTPException(status_code=422, detail=f"El email tiene que ser de {_dominio_de_url(empresa.sitio_web)}, el dominio de tu sitio web.")
    empresa.verificacion_email_pendiente = email
    empresa.verificacion_email_codigo = generar_codigo()
    empresa.verificacion_email_expira = calcular_expiracion()
    db.commit()
    enviar_codigo_email(email, empresa.verificacion_email_codigo)
    return {"mensaje": f"Te mandamos un código a {email}."}


@router.post("/verificacion/email/confirmar", response_model=EmpresaPerfilOutput)
def confirmar_email_dominio(datos: CodigoDominioInput, request: Request, empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    limitar(request, "email-dominio-codigo", maximo=5, ventana_seg=900, extra=str(empresa.id))
    if not empresa.verificacion_email_pendiente or not codigo_valido(datos.codigo, empresa.verificacion_email_codigo, empresa.verificacion_email_expira):
        raise HTTPException(status_code=400, detail="Código incorrecto o vencido. Pedí uno nuevo.")
    empresa.verificacion_email_dominio = empresa.verificacion_email_pendiente
    empresa.verificacion_email_pendiente = None
    empresa.verificacion_email_codigo = None
    empresa.verificacion_email_expira = None
    empresa.verificacion_rechazo_admin = False
    recalcular_verificacion_empresa(empresa, forzar_afip=False)
    db.commit(); db.refresh(empresa)
    return empresa


EXTENSIONES_DOCUMENTO_VERIFICACION = (".pdf", ".jpg", ".jpeg", ".png")
FIRMAS_DOCUMENTO_VERIFICACION = (b"%PDF", bytes([0xFF, 0xD8, 0xFF]), bytes([0x89]) + b"PNG")


@router.post("/verificacion/documento", response_model=EmpresaPerfilOutput)
def subir_documento_verificacion(
    request: Request, background_tasks: BackgroundTasks, archivo: UploadFile = File(...),
    empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db),
):
    """Constancia de inscripción de AFIP para la empresa sin dominio propio:
    queda pendiente y la revisa el admin (se le avisa)."""
    limitar(request, "documento-empresa", maximo=10, ventana_seg=3600, extra=str(empresa.id))
    nombre = (archivo.filename or "").lower()
    contenido = archivo.file.read()
    if not nombre.endswith(EXTENSIONES_DOCUMENTO_VERIFICACION) or not contenido.startswith(FIRMAS_DOCUMENTO_VERIFICACION):
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF, JPG o PNG.")
    if len(contenido) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="El archivo supera el tamaño máximo permitido (5 MB).")
    os.makedirs(DIRECTORIO_DOCUMENTOS_VERIFICACION, exist_ok=True)
    nombre_almacenado = f"{uuid.uuid4().hex}{os.path.splitext(nombre)[1]}"
    ruta = os.path.join(DIRECTORIO_DOCUMENTOS_VERIFICACION, nombre_almacenado)
    with open(ruta, "wb") as f:
        f.write(contenido)
    db.add(DocumentoVerificacionEmpresa(
        empresa_id=empresa.id, nombre_original=archivo.filename or "constancia",
        nombre_almacenado=nombre_almacenado, ruta_archivo=ruta, tamaño_bytes=len(contenido),
    ))
    empresa.verificacion_rechazo_admin = False
    db.flush(); db.refresh(empresa)
    recalcular_verificacion_empresa(empresa, forzar_afip=False)
    if not empresa.verificada:
        avisos.programar(background_tasks, avisos.notificar_varios(
            db, "admin", avisos.ids_admins(db), "verificaciones",
            f"{empresa.nombre_comercial or empresa.razon_social} subió su constancia de AFIP",
            "Revisala para verificar la cuenta.", avisos.url_revision_admin("empresas"), boton="Revisar", commit=False,
        ))
    db.commit(); db.refresh(empresa)
    return empresa

# --- Logo de la empresa (auditoría 2026-08-27, pedido de Gonzalo: "que la
# empresa pueda cargar su logo") — calcado de subir_foto/ver_foto_alumno en
# app/routers/alumnos.py. Se sube antes/después del registro (RegistroEmpresa.js,
# mismo criterio que el CV del alumno en Registro.js: la empresa ya tiene
# que existir/tener token) y desde "Perfil de la Empresa" (PanelEmpresa.js).

@router.post("/logo", response_model=SubidaLogoOutput)
def subir_logo(
    archivo: UploadFile = File(...),
    empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db),
):
    """Sube el logo de la empresa como archivo real. Mismo patrón que
    subir_foto (alumno): solo jpg/png, tope de 3 MB, el nuevo logo pasa a
    ser el activo y el anterior (si había) queda es_activo=False sin
    borrarse."""
    nombre = (archivo.filename or "").lower()
    if not nombre.endswith(EXTENSIONES_LOGO_PERMITIDAS):
        raise HTTPException(status_code=400, detail="Solo se aceptan imágenes JPG o PNG.")
    contenido = archivo.file.read()
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > TAMANO_MAXIMO_LOGO_BYTES:
        raise HTTPException(status_code=400, detail="La imagen supera el tamaño máximo permitido (3 MB).")

    db.query(ArchivoLogo).filter(ArchivoLogo.empresa_id == empresa.id, ArchivoLogo.es_activo == True).update({"es_activo": False})

    os.makedirs(DIRECTORIO_LOGOS, exist_ok=True)
    extension = ".jpg" if nombre.endswith((".jpg", ".jpeg")) else ".png"
    nombre_almacenado = f"{uuid.uuid4().hex}{extension}"
    ruta_archivo = os.path.join(DIRECTORIO_LOGOS, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)

    logo = ArchivoLogo(
        empresa_id=empresa.id, nombre_original=archivo.filename or "logo",
        nombre_almacenado=nombre_almacenado, ruta_archivo=ruta_archivo,
        tamaño_bytes=len(contenido), es_activo=True,
    )
    db.add(logo); db.commit(); db.refresh(logo)
    return SubidaLogoOutput(logo=logo)

@router.get("/{empresa_id}/logo")
def ver_logo_empresa(empresa_id: int, db: Session = Depends(get_db)):
    """Sirve como imagen el logo activo de una empresa (ver
    `Empresa.logo_activo`/`Empresa.logo_url` en app/models/empresas.py) —
    se usa como avatar en toda la plataforma: tarjeta/detalle de oferta y
    "Explorar empresas" del lado del alumno, perfil público de la empresa,
    y el chat. Sin sesión requerida — se usa directo como `src` de un
    `<img>`, mismo nivel de exposición que ver_foto_alumno. 404 si la
    empresa no existe o no tiene ningún logo activo."""
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa or not empresa.logo_activo:
        raise HTTPException(status_code=404, detail="Logo no encontrado.")
    logo = empresa.logo_activo
    if not os.path.exists(logo.ruta_archivo):
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    media_type = "image/jpeg" if logo.ruta_archivo.lower().endswith((".jpg", ".jpeg")) else "image/png"
    return FileResponse(logo.ruta_archivo, media_type=media_type)

# --- Cómo la ven los rookees (Ronda 86, 2026-11-15) ------------------------
# Textos opcionales para todos los planes; color, portada y fotos, premium.

@router.put("/perfil-publico", response_model=EmpresaPerfilOutput)
def guardar_perfil_publico(
    datos: PerfilPublicoInput,
    empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db),
):
    """Reemplaza los textos y el color del perfil que ven los rookees. Un
    campo vacío se borra. En plan tradicional el color no se puede cambiar
    (se conserva el que tuviera)."""
    valores = datos.model_dump()
    color = valores.pop("color_perfil")
    if empresa.personaliza_perfil:
        empresa.color_perfil = color
    elif color and color != empresa.color_perfil:
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_PREMIUM)
    for campo, valor in valores.items():
        setattr(empresa, campo, valor)
    empresa.ultima_actualizacion = datetime.now(timezone.utc)
    db.commit(); db.refresh(empresa)
    return empresa

def _borrar_imagen(db: Session, imagen: ImagenEmpresa) -> None:
    ruta = imagen.ruta_archivo
    db.delete(imagen)
    try:
        if ruta and os.path.exists(ruta):
            os.remove(ruta)
    except OSError:
        pass

@router.post("/imagenes", response_model=EmpresaPerfilOutput)
def subir_imagen_perfil(
    tipo: str, archivo: UploadFile = File(...),
    empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db),
):
    """Sube la portada (reemplaza a la anterior) o una foto (hasta 6).
    Solo jpg/png de hasta 5 MB. Premium."""
    if tipo not in ("portada", "foto"):
        raise HTTPException(status_code=400, detail="Tipo de imagen inválido.")
    if not empresa.personaliza_perfil:
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_PREMIUM)
    nombre = (archivo.filename or "").lower()
    if not nombre.endswith(EXTENSIONES_LOGO_PERMITIDAS):
        raise HTTPException(status_code=400, detail="Solo se aceptan imágenes JPG o PNG.")
    contenido = archivo.file.read()
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > TAMANO_MAXIMO_IMAGEN_BYTES:
        raise HTTPException(status_code=400, detail="La imagen supera el tamaño máximo permitido (5 MB).")
    existentes = [i for i in empresa.imagenes if i.tipo == tipo]
    if tipo == "foto" and len(existentes) >= MAXIMO_FOTOS_PERFIL:
        raise HTTPException(status_code=400, detail=f"Podés subir hasta {MAXIMO_FOTOS_PERFIL} fotos.")

    os.makedirs(DIRECTORIO_IMAGENES, exist_ok=True)
    extension = ".jpg" if nombre.endswith((".jpg", ".jpeg")) else ".png"
    nombre_almacenado = f"{uuid.uuid4().hex}{extension}"
    ruta_archivo = os.path.join(DIRECTORIO_IMAGENES, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)
    if tipo == "portada":
        for vieja in existentes:
            _borrar_imagen(db, vieja)
    orden = max((i.orden for i in existentes), default=-1) + 1
    db.add(ImagenEmpresa(
        empresa_id=empresa.id, tipo=tipo, orden=orden, nombre_almacenado=nombre_almacenado,
        ruta_archivo=ruta_archivo, tamaño_bytes=len(contenido),
    ))
    db.commit(); db.refresh(empresa)
    return empresa

@router.delete("/imagenes/{imagen_id}", response_model=EmpresaPerfilOutput)
def borrar_imagen_perfil(
    imagen_id: int, empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db),
):
    """Borra la portada o una foto (también en plan tradicional, para poder
    limpiar lo que quedó de cuando era premium)."""
    imagen = db.query(ImagenEmpresa).filter(ImagenEmpresa.id == imagen_id, ImagenEmpresa.empresa_id == empresa.id).first()
    if not imagen:
        raise HTTPException(status_code=404, detail="Imagen no encontrada.")
    _borrar_imagen(db, imagen)
    db.commit(); db.refresh(empresa)
    return empresa

@router.get("/{empresa_id}/imagenes/{imagen_id}")
def ver_imagen_perfil(empresa_id: int, imagen_id: int, db: Session = Depends(get_db)):
    """Sirve la portada o una foto, sin sesión (como el logo). La propia
    empresa la ve aunque no sea premium (para poder borrarla); el perfil
    público solo manda el link si es premium."""
    imagen = db.query(ImagenEmpresa).filter(ImagenEmpresa.id == imagen_id, ImagenEmpresa.empresa_id == empresa_id).first()
    if not imagen or not os.path.exists(imagen.ruta_archivo):
        raise HTTPException(status_code=404, detail="Imagen no encontrada.")
    media_type = "image/jpeg" if imagen.ruta_archivo.lower().endswith((".jpg", ".jpeg")) else "image/png"
    return FileResponse(imagen.ruta_archivo, media_type=media_type)

@router.post("/ofertas/compatibles")
def contar_compatibles_borrador(
    datos: BorradorCompatiblesInput, request: Request,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Contador en vivo de "Crear Nueva Búsqueda" (2026-11-11): cuántos
    rookees verían esta búsqueda con lo cargado hasta ahora, y qué requisito
    excluyente deja afuera a más. No guarda nada y no devuelve a nadie."""
    from types import SimpleNamespace
    from app.services.matching import contar_compatibles
    from app.services.demo import es_demo
    limitar(request, "busqueda-compatibles", maximo=120, ventana_seg=600, extra=str(empresa.id))
    borrador = SimpleNamespace(
        **datos.model_dump(exclude={"carreras_aceptadas", "universidades_aceptadas"}),
        carreras=datos.carreras_aceptadas, universidades=datos.universidades_aceptadas,
        demo=es_demo(empresa.email),
    )
    return contar_compatibles(db, borrador)


@router.post("/ofertas", status_code=201)
def publicar_oferta(
    datos: PublicarOfertaInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    if not empresa.verificada:
        raise HTTPException(status_code=403, detail="Tu cuenta está pendiente de verificación.")
    # Cómo se publica (Ronda 87, ver app/services/planes.py).
    modo = "manual" if planes.premium_manual(empresa) else datos.modo_publicacion
    if modo is None:
        raise HTTPException(status_code=400, detail="Elegí cómo querés publicar la búsqueda.")
    if modo == "pedido":
        _exigir_admin(empresa)
    if modo == "gratis" and planes.regalo_pendiente(empresa):
        # El regalo reemplaza a la gratis del primer semestre (Ronda 100).
        raise HTTPException(status_code=409, detail="Primero usá tu búsqueda paga de regalo.")
    if modo == "gratis":
        disponible_el = planes.gratis_disponible_el(empresa)
        if disponible_el:
            raise HTTPException(status_code=409, detail=f"Ya usaste tu búsqueda gratis. La próxima, desde el {planes.fecha_ar(disponible_el)}.")
        if len(datos.carreras_aceptadas) > planes.MAX_CARRERAS_GRATIS:
            raise HTTPException(status_code=400, detail=f"La búsqueda gratis llega hasta {planes.MAX_CARRERAS_GRATIS} carreras.")
        # Sin las funciones pagas: los pesos de matcheabilidad no se
        # configuran (quedan los defaults del modelo).
        for campo in _CAMPOS_PESOS:
            setattr(datos, campo, OfertaPasantia.__table__.c[campo].default.arg)
    lote = None
    if modo == "credito":
        lote = planes.usar_credito(empresa)
        if lote is None:
            raise HTTPException(status_code=409, detail="No te quedan búsquedas disponibles.")
    ahora_pub = datetime.now(timezone.utc)
    oferta = OfertaPasantia(
        empresa_id=empresa.id, responsable_id=empresa.usuario_actual.id,
        titulo=datos.titulo, descripcion=datos.descripcion, area=datos.area,
        porcentaje_minimo_materias=datos.porcentaje_minimo_materias,
        promedio_minimo=datos.promedio_minimo,
        franja_horaria_trabajo=datos.franja_horaria_trabajo, modalidad=datos.modalidad,
        localidad_trabajo=datos.localidad_trabajo, provincia_trabajo=datos.provincia_trabajo,
        tipo_puesto=datos.tipo_puesto, dirigida_a=datos.dirigida_a,
        horas_semanales=datos.horas_semanales, horas_diarias=datos.horas_diarias,
        esquema_hibrido=datos.esquema_hibrido, remuneracion_mensual=datos.remuneracion_mensual,
        remuneracion_maxima=datos.remuneracion_maxima,
        duracion_meses=datos.duracion_meses,
        fecha_inicio_estimada=datos.fecha_inicio_estimada,
        habilidades_deseadas=datos.habilidades_deseadas, anio_carrera_minimo=datos.anio_carrera_minimo,
        beneficios=datos.beneficios, prompt_perfil_buscado=datos.prompt_perfil_buscado,
        fecha_egreso_tipo=datos.fecha_egreso_tipo, fecha_egreso_referencia=datos.fecha_egreso_referencia,
        filtro_duro_porcentaje_minimo=datos.filtro_duro_porcentaje_minimo,
        filtro_duro_promedio_minimo=datos.filtro_duro_promedio_minimo,
        filtro_duro_anio_carrera_minimo=datos.filtro_duro_anio_carrera_minimo,
        filtro_duro_franja_horaria=datos.filtro_duro_franja_horaria,
        filtro_duro_modalidad=datos.filtro_duro_modalidad,
        filtro_duro_fecha_egreso=datos.filtro_duro_fecha_egreso,
        peso_habilidades=datos.peso_habilidades, peso_experiencia=datos.peso_experiencia,
        peso_academico=datos.peso_academico,
        peso_perfil_buscado=datos.peso_perfil_buscado,
        peso_habilidades_blandas=datos.peso_habilidades_blandas,
        experiencia_laboral_deseada_modo=datos.experiencia_laboral_deseada_modo,
        experiencia_laboral_deseada_detalle=datos.experiencia_laboral_deseada_detalle,
        carta_presentacion_modo=datos.carta_presentacion_modo,
        preguntas_aplicar=datos.preguntas_aplicar,
        estado=EstadoOferta.PAUSADA if modo == "pedido" else EstadoOferta.ACTIVA,
        plan_busqueda=(
            planes.BUSQUEDA_GRATIS if modo == "gratis"
            else planes.BUSQUEDA_PENDIENTE if modo == "pedido" else planes.BUSQUEDA_PAGA
        ),
        vence_el=None if modo == "pedido" else ahora_pub + timedelta(days=planes.DIAS_BUSQUEDA),
        de_regalo=bool(lote and lote.es_regalo),
    )
    if modo == "gratis":
        empresa.ultima_gratis_en = ahora_pub
    db.add(oferta); db.flush()
    pedido = None
    if modo == "pedido":
        pedido = PedidoPlan(empresa_id=empresa.id, tipo="busqueda", cantidad=1, dias=planes.DIAS_BUSQUEDA, oferta_id=oferta.id)
        db.add(pedido)
    for carrera in datos.carreras_aceptadas:
        db.add(OfertaCarrera(oferta_id=oferta.id, carrera=carrera.strip()))
    for universidad in datos.universidades_aceptadas:
        db.add(OfertaUniversidad(oferta_id=oferta.id, universidad=universidad.strip()))
    db.commit(); db.refresh(oferta)
    # Precalcular matcheabilidad en background (no bloquea esta respuesta) —
    # así el panel de candidatos ya encuentra el cache tibio la primera vez
    # que la empresa lo abre, en vez de calcular todo recién en ese momento.
    # Se usa el wrapper `_bg` (recibe el id, no el objeto ni la sesión de
    # este request) porque para cuando el background task corre, `db` ya
    # está cerrada — ver el comentario largo junto a los wrappers en
    # app/services/matching.py (fix ronda 29, antes esto fallaba en
    # silencio con DetachedInstanceError apenas se tocaba una relación
    # lazy-loaded de `oferta`).
    if modo == "pedido" and pedidos_service.aprobar_si_sin_cobro(db, pedido, background_tasks):
        return {"mensaje": "¡Búsqueda publicada!", "oferta_id": oferta.id}
    if modo == "pedido":
        # No se publica hasta que la administración la active (ver
        # app/routers/admin_panel.py): ahí se precalcula y se avisa.
        avisos.avisar_admins(
            db, background_tasks, "pedidos_plan", f"{avisos._nombre_empresa(empresa)} pidió una búsqueda paga",
            f"\"{oferta.titulo}\" espera que la actives.", avisos.url_revision_admin("pedidos"),
        )
        return {"mensaje": "Pedimos la activación de tu búsqueda.", "oferta_id": oferta.id, "pendiente": True}
    background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, oferta.id)
    # Después del precálculo (los background tasks corren en orden), así el
    # mail ya lleva la matcheabilidad de cada estudiante.
    background_tasks.add_task(avisos.avisar_oferta_nueva_bg, oferta.id)
    return {"mensaje": "¡Búsqueda publicada!", "oferta_id": oferta.id}

# --- Programa de pasantías (Ronda 89, ver app/services/programa.py) ----------

_CAMPOS_NO_COLUMNA = {"carreras_aceptadas", "universidades_aceptadas", "modo_publicacion"}
_CAMPOS_PUBLICAR = set(_PublicarOfertaInput.model_fields) - _CAMPOS_NO_COLUMNA


def _armar_perfil(db, programa: OfertaPasantia, comun: dict, perfil: PerfilProgramaInput) -> OfertaPasantia:
    """Crea un perfil del programa: lo común del programa más lo propio del
    perfil. Valida la combinación con las mismas reglas que una búsqueda."""
    # Lo que el perfil no manda sale de lo común (Ronda 91: antes los
    # requisitos y las habilidades que faltaban quedaban vacíos).
    propio = perfil.model_dump(exclude={"nombre", "cupo", "tareas_perfil"}, exclude_unset=True)
    try:
        datos = _PublicarOfertaInput(**{**comun, **propio})
    except ValueError as e:
        raise HTTPException(status_code=422, detail=f"Perfil \"{perfil.nombre}\": {e}")
    campos = datos.model_dump(exclude=_CAMPOS_NO_COLUMNA)
    campos["titulo"] = programa_service.titulo_perfil(programa.titulo, perfil.nombre.strip())
    p = OfertaPasantia(
        **campos, empresa_id=programa.empresa_id, programa_id=programa.id, nombre_perfil=perfil.nombre.strip(),
        responsable_id=programa.responsable_id,
        tareas_perfil=(perfil.tareas_perfil or "").strip() or None,
        vacantes_disponibles=perfil.cupo or 1, estado=programa.estado,
        plan_busqueda=programa.plan_busqueda, vence_el=programa.vence_el,
        fecha_publicacion=programa.fecha_publicacion,
    )
    db.add(p)
    db.flush()
    for c in datos.carreras_aceptadas:
        db.add(OfertaCarrera(oferta_id=p.id, carrera=c.strip()))
    for u in datos.universidades_aceptadas:
        db.add(OfertaUniversidad(oferta_id=p.id, universidad=u.strip()))
    db.flush()
    db.refresh(p)
    return p


def _requisitos_del_programa(db, programa: OfertaPasantia) -> None:
    """El programa no filtra por sí mismo: sus carreras son las de todos los
    perfiles (así entra en las consultas de siempre) y sus universidades, las
    de todos si todos restringen. El filtro fino es por perfil."""
    db.flush()
    db.refresh(programa)
    perfiles = list(programa.perfiles)
    db.query(OfertaCarrera).filter(OfertaCarrera.oferta_id == programa.id).delete()
    db.query(OfertaUniversidad).filter(OfertaUniversidad.oferta_id == programa.id).delete()
    for c in sorted({c.carrera for p in perfiles for c in p.carreras}):
        db.add(OfertaCarrera(oferta_id=programa.id, carrera=c))
    if perfiles and all(p.universidades for p in perfiles):
        for u in sorted({u.universidad for p in perfiles for u in p.universidades}):
            db.add(OfertaUniversidad(oferta_id=programa.id, universidad=u))
    programa.porcentaje_minimo_materias = programa.promedio_minimo = programa.anio_carrera_minimo = None
    programa.filtro_duro_anio_carrera_minimo = programa.filtro_duro_fecha_egreso = False
    programa.area = None  # el área es de cada perfil (Ronda 91)
    programa.vacantes_disponibles = sum(p.vacantes_disponibles or 1 for p in perfiles) or 1
    db.flush()
    db.expire(programa, ["carreras", "universidades"])


def _perfiles_resumen(db, programa: OfertaPasantia) -> list[dict]:
    """Los perfiles de un programa, para las pestañas del detalle."""
    ids = [p.id for p in programa.perfiles]
    aplicaron = dict(db.query(InteraccionMatch.oferta_id, func.count(InteraccionMatch.id)).filter(
        InteraccionMatch.oferta_id.in_(ids or [-1]), InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
    ).group_by(InteraccionMatch.oferta_id).all())
    return [
        {"id": p.id, "nombre": p.nombre_perfil, "estado": p.estado.value, "cupo": p.vacantes_disponibles,
         "aplicaron": aplicaron.get(p.id, 0)}
        for p in programa.perfiles
    ]


@router.post("/programas", status_code=201)
def publicar_programa(
    datos: PublicarProgramaInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Un programa de pasantías: los rookees ven una sola búsqueda; cada perfil
    usa una de las búsquedas compradas (decisión de Gonzalo, 2026-11-15: el
    programa viene con los packs). Si faltan, los perfiles de más se cobran
    como búsquedas sueltas y el programa espera que lo active la administración."""
    if not empresa.verificada:
        raise HTTPException(status_code=403, detail="Tu cuenta está pendiente de verificación.")
    nombres = [p.nombre.strip().lower() for p in datos.perfiles]
    if len(set(nombres)) != len(nombres):
        raise HTTPException(status_code=422, detail="Dos perfiles no pueden llamarse igual.")
    n = len(datos.perfiles)
    manual = planes.premium_manual(empresa)
    disponibles = planes.creditos_disponibles(empresa)
    if not manual and disponibles == 0:
        raise HTTPException(status_code=409, detail="El programa se arma con las búsquedas de un pack: comprá uno para empezar.")
    faltan = 0 if manual else max(0, n - disponibles)
    if faltan:
        _exigir_admin(empresa, "Te faltan búsquedas para todos los perfiles, y pedirlas lo hace un administrador de la cuenta de tu empresa.")
    ahora_pub = datetime.now(timezone.utc)
    comun = datos.oferta.model_dump(exclude={"modo_publicacion"})
    campos = datos.oferta.model_dump(exclude=_CAMPOS_NO_COLUMNA)
    programa = OfertaPasantia(
        **campos, empresa_id=empresa.id, es_programa=True, responsable_id=empresa.usuario_actual.id,
        estado=EstadoOferta.PAUSADA if faltan else EstadoOferta.ACTIVA,
        plan_busqueda=planes.BUSQUEDA_PENDIENTE if faltan else planes.BUSQUEDA_PAGA,
        vence_el=None if faltan else ahora_pub + timedelta(days=planes.DIAS_BUSQUEDA),
        fecha_publicacion=ahora_pub,
    )
    db.add(programa)
    db.flush()
    for perfil in datos.perfiles:
        _armar_perfil(db, programa, comun, perfil)
    _requisitos_del_programa(db, programa)
    pedido = None
    if faltan:
        pedido = PedidoPlan(empresa_id=empresa.id, tipo="programa", cantidad=faltan, dias=planes.DIAS_BUSQUEDA, oferta_id=programa.id)
        db.add(pedido)
    elif not manual:
        for _ in range(n):
            planes.usar_credito(empresa)
    db.commit()
    primer_perfil = programa.perfiles[0].id
    if faltan and pedidos_service.aprobar_si_sin_cobro(db, pedido, background_tasks):
        return {"mensaje": "¡Programa publicado!", "oferta_id": programa.id, "perfil_id": primer_perfil}
    if faltan:
        avisos.avisar_admins(
            db, background_tasks, "pedidos_plan", f"{avisos._nombre_empresa(empresa)} armó un programa",
            f"\"{programa.titulo}\": {n} perfiles, {n - faltan} con sus búsquedas y {faltan} suelta{'s' if faltan > 1 else ''} para cobrar.",
            avisos.url_revision_admin("pedidos"),
        )
        return {
            "mensaje": f"Te falta{'n' if faltan > 1 else ''} {faltan} búsqueda{'s' if faltan > 1 else ''}: te escribimos para coordinar el pago y lo publicamos en el día.",
            "oferta_id": programa.id, "perfil_id": primer_perfil, "pendiente": True,
        }
    background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, programa.id)
    background_tasks.add_task(avisos.avisar_oferta_nueva_bg, programa.id)
    return {"mensaje": "¡Programa publicado!", "oferta_id": programa.id, "perfil_id": primer_perfil}


@router.post("/programas/{programa_id}/perfiles", status_code=201)
def agregar_perfil(
    programa_id: int, perfil: PerfilProgramaInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Sumar un perfil a un programa publicado: usa una búsqueda comprada (o
    ninguna con premium manual). Sin búsquedas, primero se pide una suelta."""
    programa = _oferta_de_empresa(db, programa_id, empresa.id)
    if not programa.es_programa:
        raise HTTPException(status_code=404, detail="Programa no encontrado.")
    if programa.estado not in programa_service.ABIERTOS or programa.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
        raise HTTPException(status_code=409, detail="Solo se suman perfiles a un programa publicado.")
    if any((p.nombre_perfil or '').lower() == perfil.nombre.strip().lower() for p in programa.perfiles):
        raise HTTPException(status_code=422, detail="Ya hay un perfil con ese nombre.")
    if not planes.premium_manual(empresa) and not planes.usar_credito(empresa):
        raise HTTPException(status_code=409, detail="No te quedan búsquedas: pedí una suelta para sumar el perfil.")
    base = programa.perfiles[0] if programa.perfiles else programa
    comun = {campo: getattr(base, campo) for campo in _CAMPOS_PUBLICAR}
    comun.update({"titulo": programa.titulo, "carreras_aceptadas": perfil.carreras_aceptadas})
    comun.pop("area", None)  # el área es de cada perfil: no se hereda del primero
    for campo in ("experiencia_laboral_deseada_modo",):
        if comun.get(campo) is None:
            comun.pop(campo, None)
    nuevo = _armar_perfil(db, programa, comun, perfil)
    _requisitos_del_programa(db, programa)
    programa_service.copiar_a_perfil_nuevo(db, nuevo)
    db.commit()
    background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, nuevo.id)
    return {"mensaje": "Sumamos el perfil.", "oferta_id": nuevo.id}


def _rookee_en_lista(db, empresa, oferta_id, ids_shortlist=None, ids_descartados=None, contactados=None):
    """Quien dijo que no está buscando sale de la lista de la búsqueda, salvo que
    ya tenga una relación con esta empresa (Ronda 75). El detalle sigue accesible:
    el perfil abierto desde el chat no puede romperse. Los conjuntos que no se
    pasan se traen de la base."""
    if ids_shortlist is None:
        ids_shortlist = {aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(ShortlistOferta.oferta_id == oferta_id)}
    if ids_descartados is None:
        ids_descartados = {aid for (aid,) in db.query(DescarteCandidato.alumno_id).filter(DescarteCandidato.oferta_id == oferta_id)}
    if contactados is None:
        contactados = _contexto_postulacion(db, empresa, oferta_id)["contactados"]
    con_conversacion = postulaciones.alumnos_con_conversacion(db, empresa.id)
    def visible(item):
        a = item["alumno"]
        return (
            postulaciones.rookee_buscando(a) or item["estado_interaccion"] == EstadoInteraccion.INTERESADO
            or a.id in ids_shortlist or a.id in ids_descartados or a.id in contactados or a.id in con_conversacion
        )
    return visible

def _responsable_salida(db, o, empresa):
    u = db.get(UsuarioEmpresa, o.responsable_id) if o.responsable_id else None
    if not u or u.empresa_id != empresa.id or u.aceptado_en is None:
        return None
    yo = getattr(empresa, "usuario_actual", None)
    return {"id": u.id, "nombre": u.nombre_completo, "soy_yo": yo is not None and yo.id == u.id}


def _armar_oferta_resumen(o, empresa, db):
    """Arma el dict de una oferta con sus contadores derivados (interesados,
    alcance, shortlist). Extraído de listar_mis_ofertas (Ronda de rediseño
    "Mis Ofertas", 2026-08-26) para reusarlo también en el GET de una oferta
    puntual (/ofertas/{oferta_id}) que necesita DetalleOfertaEmpresa.js — esa
    página se abre en una pestaña nueva por URL directa, así que no puede
    depender de que la lista completa ya esté en memoria del lado del
    frontend."""
    # "Interesados actuales" = alumnos que HOY tienen la interacción en estado INTERESADO.
    # "Alcance" = alumnos que alguna vez interactuaron con la oferta (interesados o no).
    # Antes se usaban contadores acumulativos (total_interesados/total_vistas) que solo
    # sumaban y nunca restaban, por lo que un alumno tocando "me interesa" / "ya no me
    # interesa" varias veces inflaba el número y rompía el % (podía superar el 100%).
    filtro_interesados = [InteraccionMatch.oferta_id == o.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO]
    if not planes.busqueda_premium(o):
        # Plan tradicional: no cuenta a quien la facultad todavía revisa o rechazó.
        filtro_interesados.append(or_(
            InteraccionMatch.estado_mediacion.is_(None), InteraccionMatch.estado_mediacion.notin_(planes.MEDIACION_OCULTA),
        ))
    interesados_actuales = db.query(func.count(InteraccionMatch.id)).filter(*filtro_interesados).scalar()
    alcance_total = db.query(func.count(InteraccionMatch.id)).filter(
        InteraccionMatch.oferta_id == o.id,
    ).scalar()
    # Rookees que aplican: los mismos que ve la empresa en la lista de la búsqueda
    # (sin matcheabilidad, para no llamar a la IA). `alcance_total` son solo los
    # que ya respondieron.
    ids_shortlist = {aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(ShortlistOferta.oferta_id == o.id)}
    ids_descartados = {aid for (aid,) in db.query(DescarteCandidato.alumno_id).filter(DescarteCandidato.oferta_id == o.id)}
    en_lista = _rookee_en_lista(db, empresa, o.id, ids_shortlist, ids_descartados)
    aplican = [i for i in candidatos_para_empresa(db, empresa, o, con_matcheabilidad=False)["aplican"] if en_lista(i)]
    candidatos_totales = len(aplican)
    # Lo que la empresa tiene pendiente en esta búsqueda (tarjetas de
    # "Búsquedas", 2026-11-14). "Sin revisar" es lo mismo que recorre
    # ModoRevision.js (postulaciones.sin_revisar).
    contactados = postulaciones.alumnos_con_conversacion(db, empresa.id) | postulaciones.alumnos_contactados(db, empresa.id)
    sin_revisar = [
        i for i in aplican
        if postulaciones.sin_revisar(
            i["interes_label"] == "interesado", i["alumno"].id in ids_shortlist,
            i["alumno"].id in ids_descartados, i["alumno"].id in contactados,
        )
    ]
    fechas_sin_revisar = [i["fecha_interaccion"] for i in sin_revisar if i["fecha_interaccion"]]
    shortlist_count = len(ids_shortlist)
    entrevistas_count = db.query(func.count(ShortlistOferta.id)).filter(
        ShortlistOferta.oferta_id == o.id, ShortlistOferta.entrevista_en.isnot(None),
    ).scalar() or 0
    # Cuándo la pausa (o el cierre) la tarea diaria si la empresa no hace nada
    # (ver generar_vencimientos). Es una fecha aproximada: la pausa espera
    # además a que hayan salido los dos avisos.
    from app.services.avisos_programados import DIAS_VIGENCIA_PAUSA, DIAS_VIGENCIA_CIERRE
    # En un perfil de programa cuenta la actividad del programa, que es lo que
    # mira la tarea diaria (cualquier perfil la renueva).
    base_actividad = o.programa if o.programa_id is not None else o
    actividad = base_actividad.ultima_actividad_empresa or base_actividad.fecha_publicacion
    pausa_automatica_el = cierre_automatico_el = None
    # Una búsqueda vencida (o esperando activación) la maneja el plan, no la
    # inactividad: no se muestra el aviso de pausa o cierre por falta de actividad.
    # Una paga vigente tampoco: no se pausa por inactividad antes de vencer.
    if actividad and not planes.vencida(o) and o.plan_busqueda != planes.BUSQUEDA_PENDIENTE and not planes.paga_vigente(base_actividad):
        if o.estado == EstadoOferta.ACTIVA:
            pausa_automatica_el = actividad + timedelta(days=DIAS_VIGENCIA_PAUSA)
        elif o.estado == EstadoOferta.PAUSADA and o.pausada_por_vencimiento:
            cierre_automatico_el = actividad + timedelta(days=DIAS_VIGENCIA_CIERRE)
    contratados = []
    if o.estado == EstadoOferta.CUBIERTA:
        contratados = [
            f"{n} {a}" for (n, a) in db.query(Alumno.nombre, Alumno.apellido).join(
                Contratacion, Contratacion.alumno_id == Alumno.id,
            ).filter(Contratacion.oferta_id == o.id).order_by(Alumno.nombre)
        ]
    return {
        "id": o.id, "titulo": o.titulo, "descripcion": o.descripcion, "area": o.area, "tareas_perfil": o.tareas_perfil,
        "estado": o.estado.value,
        "carreras_aceptadas": [c.carrera for c in o.carreras],
        "universidades_aceptadas": [u.universidad for u in o.universidades],
        "porcentaje_minimo_materias": o.porcentaje_minimo_materias,
        "promedio_minimo": o.promedio_minimo,
        "franja_horaria_trabajo": o.franja_horaria_trabajo.value,
        "modalidad": o.modalidad.value,
        "localidad_trabajo": o.localidad_trabajo, "provincia_trabajo": o.provincia_trabajo,
        "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a,
        "horas_semanales": o.horas_semanales, "horas_diarias": o.horas_diarias,
        "esquema_hibrido": o.esquema_hibrido,
        "remuneracion_mensual": o.remuneracion_mensual,
        "remuneracion_maxima": o.remuneracion_maxima,
        "duracion_meses": o.duracion_meses,
        "fecha_inicio_estimada": o.fecha_inicio_estimada,
        "habilidades_deseadas": o.habilidades_deseadas,
        "beneficios": o.beneficios,
        "prompt_perfil_buscado": o.prompt_perfil_buscado,
        "anio_carrera_minimo": o.anio_carrera_minimo,
        "fecha_egreso_tipo": o.fecha_egreso_tipo.value if o.fecha_egreso_tipo else None,
        "fecha_egreso_referencia": o.fecha_egreso_referencia,
        "filtro_duro_porcentaje_minimo": o.filtro_duro_porcentaje_minimo,
        "filtro_duro_promedio_minimo": o.filtro_duro_promedio_minimo,
        "filtro_duro_anio_carrera_minimo": o.filtro_duro_anio_carrera_minimo,
        "filtro_duro_franja_horaria": o.filtro_duro_franja_horaria,
        "filtro_duro_modalidad": o.filtro_duro_modalidad,
        "filtro_duro_fecha_egreso": o.filtro_duro_fecha_egreso,
        "peso_habilidades": o.peso_habilidades, "peso_experiencia": o.peso_experiencia,
        "peso_academico": o.peso_academico,
        "peso_perfil_buscado": o.peso_perfil_buscado,
        "peso_habilidades_blandas": o.peso_habilidades_blandas,
        "experiencia_laboral_deseada_modo": o.experiencia_laboral_deseada_modo.value,
        "experiencia_laboral_deseada_detalle": o.experiencia_laboral_deseada_detalle,
        "carta_presentacion_modo": o.carta_presentacion_modo.value,
        "preguntas_aplicar": o.preguntas_aplicar or [],
        # Programa de pasantías (Ronda 89): este es un perfil de un programa.
        "nombre_perfil": o.nombre_perfil,
        "vacantes_disponibles": o.vacantes_disponibles,
        "programa": (
            {"id": o.programa.id, "titulo": o.programa.titulo, "perfiles": _perfiles_resumen(db, o.programa)}
            if o.programa_id is not None else None
        ),
        "interesados_actuales": interesados_actuales,
        "alcance_total": alcance_total,
        "candidatos_totales": candidatos_totales,
        "shortlist_count": shortlist_count,
        "entrevistas_count": entrevistas_count,
        "tasa_interes_porcentaje": round(interesados_actuales / alcance_total * 100, 1) if alcance_total > 0 else 0.0,
        "fecha_publicacion": o.fecha_publicacion,
        "fecha_ultimo_cambio_estado": o.fecha_ultimo_cambio_estado,
        "mostrar_avance": o.mostrar_avance,
        "pausada_por_vencimiento": o.pausada_por_vencimiento,
        "contratacion_tipo": o.contratacion_tipo,
        "fecha_cierre": o.fecha_cierre,
        "aplicaciones_sin_revisar": len(sin_revisar),
        "sin_revisar_desde": min(fechas_sin_revisar) if fechas_sin_revisar else None,
        "descartes_sin_comunicar": len(postulaciones.descartes_sin_comunicar(db, o.id)),
        "ultima_actividad_empresa": actividad,
        "pausa_automatica_el": pausa_automatica_el,
        "cierre_automatico_el": cierre_automatico_el,
        "contactos_pedidos": postulaciones.contactos_usados(db, o.id),
        "tope_contactos": postulaciones.TOPE_CONTACTOS,
        "contratados": contratados,
        # Quién del equipo está a cargo (Ronda 99): {id, nombre, soy_yo} o None.
        "responsable": _responsable_salida(db, o, empresa),
        # Búsqueda paga (Ronda 87, ver app/services/planes.py).
        "premium": planes.busqueda_premium(o),
        "plan_busqueda": o.plan_busqueda,
        "de_regalo": bool(o.de_regalo),
        "vence_el": o.vence_el,
        "vencida": planes.vencida(o),
        "cierre_por_vencimiento_el": (
            o.vence_el + timedelta(days=planes.DIAS_CIERRE_TRAS_VENCER)
            if o.vence_el and planes.vencida(o) and o.estado == EstadoOferta.PAUSADA else None
        ),
        "renovable": planes.motivo_no_renovable(o) is None,
        # En un perfil de programa, el pedido se guarda con el id del programa.
        "renovacion_pedida": any(
            p.estado == "pendiente" and p.oferta_id in (o.id, o.programa_id) for p in empresa.pedidos_plan
        ),
    }

def _paso_agradable(rango: float, objetivo_bins: int = 8) -> float:
    """Ancho de intervalo "redondo" (1, 2, 2.5, 5 x 10^k) para partir `rango`
    en aproximadamente `objetivo_bins` barras."""
    crudo = max(rango, 1) / objetivo_bins
    magnitud = 10 ** math.floor(math.log10(crudo))
    for multiplo in (1, 2, 2.5, 5, 10):
        if crudo <= multiplo * magnitud:
            return multiplo * magnitud
    return 10 * magnitud

def _resumen_asignaciones(montos: list[float], inicio: float, paso: float, cantidad_bins: int):
    conteos = [0] * cantidad_bins
    for m in montos:
        conteos[min(int((m - inicio) // paso), cantidad_bins - 1)] += 1
    return {
        "total": len(montos),
        "promedio": round(sum(montos) / len(montos)) if montos else None,
        "conteos": conteos,
    }

@router.get("/mercado/asignaciones")
def asignaciones_del_mercado(empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Distribución de las remuneraciones ofrecidas (2026-09-19, pedido de
    Gonzalo, dashboard "Inicio" de la empresa): mercado completo y rubro de
    la empresa, más el promedio propio para compararse. Solo cuenta ofertas
    ACTIVAS con remuneración cargada. Devuelve agregados (histograma +
    promedio), nunca ofertas ni empresas individuales. Ambos histogramas
    comparten los mismos intervalos (calculados sobre el rango del mercado)
    para que los dos gráficos se puedan leer en la misma escala.

    Desde la Ronda 65 hay una comparación por tipo de puesto (asignación
    estímulo de pasantías, sueldo part-time, sueldo full-time), solo para
    los tipos que la empresa publicó alguna vez (`por_tipo`); sin ofertas,
    la de pasantías.

    Las estadísticas son del plan premium (2026-10-28): en tradicional, 403."""
    if not planes.cuenta_premium(empresa):
        raise HTTPException(status_code=403, detail="Las estadísticas son de las búsquedas pagas.")
    tipos_propios = {
        t for (t,) in db.query(OfertaPasantia.tipo_puesto).filter(OfertaPasantia.empresa_id == empresa.id).distinct()
    }
    tipos = [t for t in tipo_puesto.TIPOS_PUESTO if t in tipos_propios] or [tipo_puesto.PASANTIA]
    # Una oferta con rango cuenta por su punto medio (Ronda 71).
    filas = [
        (tipo_puesto.remuneracion_de_referencia(minimo, maximo), empresa_id, industria, tipo)
        for minimo, maximo, empresa_id, industria, tipo in (
            db.query(
                OfertaPasantia.remuneracion_mensual, OfertaPasantia.remuneracion_maxima,
                OfertaPasantia.empresa_id, Empresa.industria, OfertaPasantia.tipo_puesto,
            )
            .join(Empresa, Empresa.id == OfertaPasantia.empresa_id)
            .filter(
                OfertaPasantia.estado == EstadoOferta.ACTIVA, OfertaPasantia.remuneracion_mensual > 0,
                OfertaPasantia.tipo_puesto.in_(tipos),
            )
            .all()
        )
    ]
    return {"por_tipo": [_comparacion_asignaciones(empresa, [f for f in filas if f[3] == t], t) for t in tipos]}


def _comparacion_asignaciones(empresa, filas, tipo):
    montos_mercado = [f[0] for f in filas]
    montos_industria = [f[0] for f in filas if empresa.industria and f[2] == empresa.industria]
    montos_empresa = [f[0] for f in filas if f[1] == empresa.id]

    if not montos_mercado:
        return {"tipo_puesto": tipo, "intervalos": [], "mercado": None, "industria": None, "empresa": {"total": 0, "promedio": None}}

    minimo, maximo = min(montos_mercado), max(montos_mercado)
    paso = _paso_agradable(maximo - minimo)
    inicio = math.floor(minimo / paso) * paso
    cantidad_bins = int((maximo - inicio) // paso) + 1
    return {
        "tipo_puesto": tipo,
        "intervalos": [{"desde": inicio + i * paso, "hasta": inicio + (i + 1) * paso} for i in range(cantidad_bins)],
        "mercado": _resumen_asignaciones(montos_mercado, inicio, paso, cantidad_bins),
        "industria": (
            {"nombre": empresa.industria, **_resumen_asignaciones(montos_industria, inicio, paso, cantidad_bins)}
            if empresa.industria else None
        ),
        "empresa": {
            "total": len(montos_empresa),
            "promedio": round(sum(montos_empresa) / len(montos_empresa)) if montos_empresa else None,
        },
    }

@router.get("/ofertas")
def listar_mis_ofertas(empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    # Programa de pasantías (Ronda 89): la empresa ve cada perfil como una búsqueda.
    ofertas = db.query(OfertaPasantia).filter(
        OfertaPasantia.empresa_id == empresa.id, OfertaPasantia.es_programa.is_(False),
    ).order_by(OfertaPasantia.fecha_publicacion.desc(), OfertaPasantia.id).all()
    salida = [_armar_oferta_resumen(o, empresa, db) for o in ofertas]
    return {"total": len(ofertas), "ofertas": salida}

# Oferta puntual (2026-08-26, rediseño "Mis Ofertas" — ver
# claude/diseno-rediseno-visual-paneles.md): DetalleOfertaEmpresa.js es una
# página standalone que se abre en pestaña nueva por URL directa
# (/panel-empresa/ofertas/:ofertaId), así que necesita poder traer UNA
# oferta sin pedir la lista entera. Mismo dict que listar_mis_ofertas, misma
# autorización (dueño de la oferta).
@router.get("/ofertas/{oferta_id}")
def ver_oferta(oferta_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if oferta.es_programa:
        # El detalle de un programa es el de sus perfiles: el frontend va al primero.
        return {"id": oferta.id, "titulo": oferta.titulo, "es_programa": True, "perfiles": _perfiles_resumen(db, oferta)}
    return _armar_oferta_resumen(oferta, empresa, db)


@router.put("/ofertas/{oferta_id}/responsable")
def cambiar_responsable(oferta_id: int, datos: ResponsableInput, background_tasks: BackgroundTasks,
                        empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Quién del equipo está a cargo de la búsqueda (Ronda 99). Lo cambia
    cualquiera del equipo; en un programa vale para el programa y sus perfiles.
    Le avisa a quien queda a cargo, salvo que se la haya asignado a sí mismo."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    nuevo = db.get(UsuarioEmpresa, datos.usuario_id)
    if not nuevo or nuevo.empresa_id != empresa.id or nuevo.aceptado_en is None:
        raise HTTPException(status_code=404, detail="Esa persona no está en el equipo.")
    raiz = oferta.programa if oferta.programa_id is not None else oferta
    familia = [raiz] + (list(raiz.perfiles) if raiz.es_programa else [])
    cambio = raiz.responsable_id != nuevo.id
    for o in familia:
        o.responsable_id = nuevo.id
    yo = empresa.usuario_actual
    if cambio and nuevo.id != yo.id:
        titulo = raiz.titulo
        avisos.programar(background_tasks, avisos.notificar_varios(
            db, "empresa", [empresa.id], "responsable",
            f"{yo.nombre_completo} te dejó a cargo de \"{titulo}\"",
            "Desde ahora, los recordatorios de esta búsqueda te llegan a vos.",
            f"/panel-empresa/ofertas/{oferta.id}", boton="Ver la búsqueda", commit=False, personas=[nuevo.id],
        ))
    db.commit()
    return {"responsable": _responsable_salida(db, oferta, empresa)}

# Campos de texto de la oferta que alimentan el prompt de IA de matcheabilidad
# (ver _entradas_texto en app/services/matcheabilidad.py) — si editar_oferta
# no toca ninguno de estos, no hace falta recalcular nada: los demás campos
# (fechas, mínimos numéricos, pesos, filtros duros) se evalúan en vivo en
# cada llamada a calcular_matcheabilidad, no están cacheados.
_CAMPOS_PESOS = ("peso_habilidades", "peso_experiencia", "peso_academico", "peso_perfil_buscado", "peso_habilidades_blandas")

_CAMPOS_OFERTA_QUE_DISPARAN_RECALCULO = {"titulo", "descripcion", "area", "tareas_perfil", "habilidades_deseadas", "prompt_perfil_buscado", "experiencia_laboral_deseada_modo", "experiencia_laboral_deseada_detalle", "tipo_puesto", "dirigida_a"}

@router.put("/ofertas/{oferta_id}")
def editar_oferta(
    oferta_id: int, datos: EditarOfertaInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa.id).first()
    if not oferta: raise HTTPException(status_code=404, detail="Búsqueda no encontrada.")
    # OJO: antes esto tenía exclude_none=True, que descartaba los campos enviados
    # en null antes de aplicarlos. El frontend arma el payload de edición completo
    # y manda null a propósito cuando la empresa borra un requisito opcional (ej:
    # "Sin mínimo" en promedio/porcentaje). Con exclude_none, ese null se perdía y
    # el campo nunca se limpiaba en la DB — solo se podía reemplazar por otro valor,
    # nunca sacar. exclude_unset se mantiene por si en el futuro algún llamador manda
    # un payload parcial (no incluye el campo directamente en el JSON).
    datos_dict = datos.model_dump(exclude_unset=True, exclude={"carreras_aceptadas", "universidades_aceptadas"})
    if not planes.busqueda_premium(oferta) and oferta.plan_busqueda != planes.BUSQUEDA_PENDIENTE:
        # Búsqueda gratis: los pesos de matcheabilidad no se editan.
        for campo in _CAMPOS_PESOS:
            datos_dict.pop(campo, None)
    if (
        oferta.plan_busqueda == planes.BUSQUEDA_GRATIS and datos.carreras_aceptadas is not None
        and len(datos.carreras_aceptadas) > planes.MAX_CARRERAS_GRATIS
    ):
        raise HTTPException(status_code=400, detail=f"La búsqueda gratis llega hasta {planes.MAX_CARRERAS_GRATIS} carreras.")
    nombre_perfil = datos_dict.pop("nombre_perfil", None)
    if oferta.programa_id is not None:
        # Un perfil: su título es "<programa> · <perfil>"; se cambia el nombre.
        datos_dict.pop("titulo", None)
        if nombre_perfil:
            oferta.nombre_perfil = nombre_perfil.strip()
            oferta.titulo = programa_service.titulo_perfil(oferta.programa.titulo, oferta.nombre_perfil)
    for campo, valor in datos_dict.items():
        setattr(oferta, campo, valor)
    # Sobre el estado final: el payload puede cambiar el tipo de puesto sin
    # tocar las horas, o al revés (ver app/services/tipo_puesto.py).
    error = tipo_puesto.normalizar_y_validar(oferta)
    if error:
        db.rollback()
        raise HTTPException(status_code=422, detail=error)
    if datos.carreras_aceptadas is not None:
        db.query(OfertaCarrera).filter(OfertaCarrera.oferta_id == oferta.id).delete()
        for carrera in datos.carreras_aceptadas:
            db.add(OfertaCarrera(oferta_id=oferta.id, carrera=carrera.strip()))
    if datos.universidades_aceptadas is not None:
        # [] es un valor explícito acá (borra la restricción, queda
        # "cualquiera") — a diferencia de carreras_aceptadas no hay validador
        # que lo rechace, así que no hace falta chequear "not []" aparte.
        db.query(OfertaUniversidad).filter(OfertaUniversidad.oferta_id == oferta.id).delete()
        for universidad in datos.universidades_aceptadas:
            db.add(OfertaUniversidad(oferta_id=oferta.id, universidad=universidad.strip()))
    oferta.ultima_actualizacion = datetime.now(timezone.utc)
    hermanos = []
    comunes_tocados = set(programa_service.CAMPOS_COMUNES) & datos_dict.keys()
    if oferta.programa_id is not None:
        # Lo que es del programa (descripción, condiciones) vale para todos sus perfiles.
        programa = oferta.programa
        hermanos = [p for p in programa.perfiles if p.id != oferta.id]
        for destino in [programa, *hermanos]:
            for campo in comunes_tocados:
                setattr(destino, campo, getattr(oferta, campo))
            destino.ultima_actualizacion = oferta.ultima_actualizacion
        _requisitos_del_programa(db, programa)
    db.commit(); db.refresh(oferta)
    if _CAMPOS_OFERTA_QUE_DISPARAN_RECALCULO & datos_dict.keys():
        background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, oferta.id)
        if _CAMPOS_OFERTA_QUE_DISPARAN_RECALCULO & comunes_tocados:
            for h in hermanos:
                background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, h.id)
    return {"mensaje": "Búsqueda actualizada.", "oferta_id": oferta.id}

def _calcular_edad(fecha_nacimiento):
    if not fecha_nacimiento:
        return None
    hoy = date.today()
    edad = hoy.year - fecha_nacimiento.year - ((hoy.month, hoy.day) < (fecha_nacimiento.month, fecha_nacimiento.day))
    return edad

def _tarjeta_candidato(item):
    # Campos que se muestran de entrada, en la tarjeta inicial de la lista de
    # candidatos (antes de "ver detalle").
    a = item["alumno"]
    return {
        "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido,
        "edad": _calcular_edad(a.fecha_nacimiento), "carrera": a.carrera,
        "universidad": a.universidad,
        "porcentaje_materias_aprobadas": a.porcentaje_materias_aprobadas,
        # Avance de la carrera para la tarjeta de la lista (2026-11-14).
        "anio_carrera": a.anio_carrera,
        "situacion": a.situacion, "fecha_egreso_estimada": a.fecha_egreso_estimada,
        "foto_url": a.foto_url,
        # Se calcula solo para quien queda en "aplican" (ver
        # get_candidatos_para_oferta) — None para "no_aplican" y para ofertas
        # sin ningún criterio de regla cargado mientras la IA no esté
        # configurada. Los subscores (habilidades duras/blandas/experiencia
        # laboral/perfil/académico por separado, ver calcular_matcheabilidad
        # en app/services/matcheabilidad.py) no se exponen todavía, no fueron
        # pedidos — el dato ya está calculado en el item interno si hace
        # falta más adelante.
        "matcheabilidad": item["matcheabilidad"],
        # Criterios filtro_duro_* exceptuados puntualmente para este alumno en
        # esta oferta (ver claude/diseno-matcheabilidad-ia.md §2) — solo se
        # muestra del lado de la empresa, nunca al alumno.
        "criterios_exceptuados": item.get("criterios_exceptuados", []),
        "interes_label": item["interes_label"],
        "interes_automatico": item.get("interes_automatico", False),
        "estado_interaccion": item["estado_interaccion"],
        # Si este alumno ya está en la shortlist de la oferta (ver
        # app/models/carpetas.py) — lo anota ver_candidatos antes de armar
        # la tarjeta, acá solo se lee. False por default (no todos los
        # llamadores de _tarjeta_candidato lo anotan, ej. los endpoints de
        # excepción de más abajo, que no rompen si falta el dato).
        "en_shortlist": item.get("en_shortlist", False),
        # Fecha en que se lo preseleccionó (ShortlistOferta.fecha_agregado) —
        # la anota ver_candidatos junto con en_shortlist; None si no está
        # preseleccionado. Se muestra en el chip "Preselección" del preview.
        "fecha_preseleccion": item.get("fecha_preseleccion"),
        # Etapa "Entrevista" (Ronda 95): marca sobre un preseleccionado.
        "en_entrevista": item.get("en_entrevista", False),
        # Si la EMPRESA descartó a este alumno para esta oferta (Ronda 54,
        # 2026-09-17, ver app/models/carpetas.py) — no confundir con
        # estado_interaccion=='descartado', que es el ALUMNO descartando la
        # OFERTA. Mismo criterio que en_shortlist: lo anota ver_candidatos
        # antes de armar la tarjeta, acá solo se lee.
        "descartado_por_empresa": item.get("descartado_por_empresa", False),
        # Notas privadas de la empresa visibles en esta oferta (chip del
        # preview); la anota ver_candidatos.
        "notas_count": item.get("notas_count", 0),
        # Opiniones del link compartido de la preselección ({nombre, tipo});
        # la anota ver_candidatos.
        "opiniones_compartidas": item.get("opiniones_compartidas", []),
        "tambien_en": item.get("tambien_en", []),
        # Plan con ESTE estudiante (2026-10-28, ver app/services/planes.py):
        # en False la empresa no ve matcheabilidad ni puede contactarlo ni
        # rescatarlo de un filtro duro.
        "plan_premium": item.get("plan_premium", True),
        # Fecha del descarte (DescarteCandidato.fecha_descarte), anotada por
        # ver_candidatos junto con descartado_por_empresa; None si no está
        # descartado. Se muestra en el chip "Descartado" del preview.
        "fecha_descarte": item.get("fecha_descarte"),
    }

def _respuestas_candidato(item, oferta):
    preguntas = (oferta.preguntas_aplicar if oferta else None) or []
    if not preguntas or item.get("interes_label") != "interesado":
        return {"respuestas_preguntas": [], "no_cumple_preguntas": []}
    respuestas = item.get("respuestas_preguntas")
    return {
        "respuestas_preguntas": preguntas_service.para_mostrar(preguntas, respuestas),
        "no_cumple_preguntas": preguntas_service.no_cumple(preguntas, respuestas),
    }


def _detalle_candidato(item, oferta):
    a = item["alumno"]
    disponibilidad_presencial = any(m in (Modalidad.PRESENCIAL, Modalidad.HIBRIDO) for m in a.modalidades_disponibles)
    detalle = _tarjeta_candidato(item)
    detalle.update({
        # Explicación en texto de la matcheabilidad (solo la parte de IA —
        # perfil/experiencia laboral/habilidades blandas/habilidades duras —
        # tiene explicación; el subscore académico, de regla, no — ver
        # _armar_explicacion en app/services/matcheabilidad.py). None si no
        # aplica, o si la IA todavía no está configurada/falló.
        "matcheabilidad_explicacion": item.get("matcheabilidad_explicacion"),
        # Desglose por criterio: puntaje, peso y justificación (2026-09-28,
        # ver _armar_detalle en app/services/matcheabilidad.py).
        "matcheabilidad_detalle": item.get("matcheabilidad_detalle"),
        "presentacion_personal": a.presentacion_personal,
        "experiencia_laboral": a.experiencia_laboral,
        "otras_experiencias": a.otras_experiencias,
        # Educación complementaria + proyectos destacados (2026-08-14, pedido
        # de Gonzalo) — mismo criterio que otras_experiencias/experiencia_laboral.
        "educacion": a.educacion,
        "proyectos_destacados": a.proyectos_destacados,
        "habilidades": a.habilidades,
        "intereses": a.intereses,
        "idiomas": a.idiomas,
        "fecha_egreso_estimada": a.fecha_egreso_estimada,
        "disponible_desde": a.disponible_desde,
        "promedio": a.promedio,
        "cv_ia_url": None,  # Pendiente: función de CV automático con IA (ver roadmap), todavía no implementada.
        # CV en PDF que el alumno cargó (ver Alumno.cv_activo en
        # app/models/alumnos.py) — el mismo archivo que usó para
        # autocompletar el registro o "Editar perfil" ahora también lo puede
        # ver/descargar la empresa (pedido de Gonzalo, 2026-09-16, mismo
        # criterio que certificados: solo resumen liviano acá, la descarga
        # real pasa por GET /empresas/ofertas/{oferta_id}/candidatos/{alumno_id}/
        # cv/descargar, más abajo en este archivo).
        "cv": (
            {"id": a.cv_activo.id, "nombre_original": a.cv_activo.nombre_original, "fecha_subida": a.cv_activo.fecha_subida}
            if a.cv_activo else None
        ),
        # Certificados de habilidades/idiomas que el alumno haya cargado (ver
        # ArchivoCertificado en app/models/alumnos.py, pedido de Gonzalo del
        # 2026-08-13) — resumen liviano, sin ruta_archivo. La descarga real
        # pasa por GET /empresas/ofertas/{oferta_id}/candidatos/{alumno_id}/
        # certificados/{certificado_id}/descargar, más abajo en este archivo.
        "certificados": [
            {"id": c.id, "titulo": c.titulo, "tipo": c.tipo, "nombre_original": c.nombre_original, "fecha_subida": c.fecha_subida}
            for c in a.certificados
        ],
        "pretension_salarial": a.pretension_salarial,
        "franjas_disponibles": [f.value for f in a.franjas_disponibles],
        "modalidades_disponibles": [m.value for m in a.modalidades_disponibles],
        "disponibilidad_presencial": disponibilidad_presencial,
        "localidad": a.localidad, "provincia": a.provincia,
        "linkedin_url": a.linkedin_url,
        "portfolio_url": a.portfolio_url,
        "referencias": a.referencias,
        "estado_certificado": a.estado_certificado.value,
        # Las respuestas de las encuestas de "Me interesa" / "No me interesa"
        # (motivos, cómo conoció la empresa y los comentarios) NO van por
        # rookee (2026-11-07): el modal le dice que son anónimas. La empresa
        # solo recibe totales por búsqueda, ver _encuesta_agregada.
        # Carta de presentación que el alumno adjuntó al marcar interés (si
        # esta oferta la pedía) — ver claude/diseno-filtros-alumno.md, pedido
        # de Gonzalo del 2026-08-13.
        "carta_presentacion": item["carta_presentacion"],
        # Preguntas de la empresa (Ronda 94): lo que contestó al aplicar y
        # en cuáles no dio la respuesta esperada ("No cumple" de la tarjeta).
        **_respuestas_candidato(item, oferta),
        # Fechas pedidas por Gonzalo el 2026-08-13 (ver
        # claude/diseno-filtros-alumno.md): cuándo se publicó ESTA oferta
        # (mismo valor para todos los candidatos de la lista, se repite acá
        # para que quede a mano en el detalle de cada uno sin tener que
        # cruzarlo con "Mis Ofertas") y cuándo este alumno puntual marcó por
        # última vez que le interesaba o no.
        "oferta_fecha_publicacion": oferta.fecha_publicacion if oferta else None,
        "fecha_interaccion": item["fecha_interaccion"],
    })
    return detalle

def _perfil_completo_candidato(a, con_nacimiento=False):
    # Perfil "completo" del alumno tal como lo ve él en "Mi Perfil" (entradas
    # estructuradas + datos académicos que _detalle_candidato no trae), solo
    # para la página de detalle de UN candidato (ver_candidato) — no va en
    # _detalle_candidato porque ese armado se repite por cada candidato de la
    # lista y estas relaciones se cargan lazy (una query por relación).
    # Deliberadamente NO incluye DNI, email, teléfono ni género: la empresa
    # contacta por el chat de la plataforma, no por datos personales directos.
    # Nacionalidad y fecha de nacimiento tampoco van a la empresa (revisión
    # legal 2026-11-24: datos no necesarios y riesgo de discriminación; la
    # edad ya viaja en la tarjeta). Solo la facultad los pide (con_nacimiento).
    def _lista(salida, entradas):
        return [salida.model_validate(e).model_dump(mode="json") for e in entradas]
    datos = {
        "anio_carrera": a.anio_carrera,
        "anio_ingreso": a.año_ingreso,
        # Estudiante o graduado/a (Ronda 65); fecha_egreso_estimada ya viaja
        # en la tarjeta.
        "situacion": a.situacion,
        "tipos_puesto_preferidos": a.tipos_puesto_preferidos,
        "trabaja_actualmente": a.trabaja_actualmente,
        "estado_verificacion_estudiante": a.estado_verificacion_estudiante.value,
        "certificado_vencido": a.certificado_vencido,
        "experiencias_laborales": _lista(ExperienciaLaboralOutput, a.experiencias_laborales),
        "educaciones": _lista(EducacionOutput, a.educaciones),
        "otras_experiencias_lista": _lista(OtraExperienciaOutput, a.otras_experiencias_lista),
        "hobbies_lista": _lista(HobbyOutput, a.hobbies_lista),
        "idiomas_lista": _lista(IdiomaOutput, a.idiomas_lista),
        "habilidades_lista": _lista(HabilidadOutput, a.habilidades_lista),
    }
    if con_nacimiento:
        datos["nacionalidad"] = a.nacionalidad
        datos["fecha_nacimiento"] = a.fecha_nacimiento
    return datos

def _contexto_postulacion(db, empresa, oferta_id):
    return {
        "contactados": postulaciones.alumnos_contactados(db, empresa.id),
        "con_conversacion": postulaciones.alumnos_con_conversacion(db, empresa.id),
        "interacciones": {
            aid: (estado, comunicado, vista) for (aid, estado, comunicado, vista) in db.query(
                InteraccionMatch.alumno_id, InteraccionMatch.estado, InteraccionMatch.descarte_comunicado_en,
                InteraccionMatch.fecha_vista_empresa,
            ).filter(InteraccionMatch.oferta_id == oferta_id)
        },
        # Para las estadísticas (2026-11-14): rookees que escribieron en su
        # conversación con la empresa, y los que contrató en esta búsqueda.
        "respondieron": {aid for (aid,) in db.query(Conversacion.alumno_id).join(
            MensajeChat, MensajeChat.conversacion_id == Conversacion.id,
        ).filter(Conversacion.empresa_id == empresa.id, MensajeChat.remitente_tipo == "alumno").distinct()},
        "contratados": {aid for (aid,) in db.query(Contratacion.alumno_id).filter(Contratacion.oferta_id == oferta_id)},
    }


def _anotar_postulacion(detalle, item, contexto):
    """Bloqueo de CV/LinkedIn y si se puede comunicar el descarte (Ronda 74)."""
    postulaciones.aplicar_bloqueo_contacto(detalle, item, contexto["contactados"], contexto["con_conversacion"])
    estado, comunicado, vista = contexto["interacciones"].get(item["alumno"].id, (None, None, None))
    a = item["alumno"]
    # Estadísticas de la empresa (2026-11-14, EstadisticasEmpresa.js): solo
    # datos de su propia relación con el rookee.
    detalle["fecha_vista_empresa"] = vista
    detalle["contactado"] = a.id in contexto["contactados"] or a.id in contexto["con_conversacion"]
    detalle["en_chat"] = a.id in contexto["con_conversacion"]
    detalle["respondio_chat"] = a.id in contexto["respondieron"]
    detalle["contratado"] = a.id in contexto["contratados"]
    detalle["sin_revisar"] = postulaciones.sin_revisar(
        detalle.get("interes_label") == "interesado", bool(detalle.get("en_shortlist")),
        bool(detalle.get("descartado_por_empresa")), detalle["contactado"],
    )
    detalle["estado_busqueda"] = a.estado_busqueda.value
    detalle["sin_actividad_reciente"] = postulaciones.sin_actividad_reciente(a)
    detalle["descarte_comunicado_en"] = comunicado
    detalle["puede_comunicar_descarte"] = bool(
        item.get("descartado_por_empresa") and estado == EstadoInteraccion.INTERESADO and not comunicado
    )
    return detalle


# Encuestas anónimas (2026-11-07): totales por búsqueda en vez de la
# respuesta de cada rookee. Con menos de MINIMO_RESPUESTAS_ENCUESTA
# respuestas el bloque va oculto, porque con una o dos la empresa podría
# adivinar quién contestó (ya sabe a quién le interesa y a quién no).
MINIMO_RESPUESTAS_ENCUESTA = 3


def _encuesta_agregada(items):
    def bloque(estado, campo, multiple):
        respuestas = [i for i in items if i.get("estado_interaccion") == estado]
        total = len(respuestas)
        if total < MINIMO_RESPUESTAS_ENCUESTA:
            return {"total": total, "oculto": total > 0, "conteos": {}, "sin_respuesta": 0}
        conteos, sin_respuesta = {}, 0
        for i in respuestas:
            valor = (i.get(campo) or "").strip()
            if not valor:
                sin_respuesta += 1
                continue
            for clave in ([c.strip() for c in valor.split(",") if c.strip()] if multiple else [valor]):
                conteos[clave] = conteos.get(clave, 0) + 1
        return {"total": total, "oculto": False, "conteos": conteos, "sin_respuesta": sin_respuesta}

    return {
        "minimo": MINIMO_RESPUESTAS_ENCUESTA,
        "descarte": bloque(EstadoInteraccion.DESCARTADO.value, "motivo_descarte", True),
        "interes": bloque(EstadoInteraccion.INTERESADO.value, "motivo_interes", True),
        "conocen": bloque(EstadoInteraccion.INTERESADO.value, "como_conocio_empresa", False),
    }


@router.get("/ofertas/{oferta_id}/candidatos")
def ver_candidatos(oferta_id: int, incluir_no_aplican: bool = False, con_matcheabilidad: bool = True, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa.id).first()
    if not oferta: raise HTTPException(status_code=404, detail="Búsqueda no encontrada.")
    # `con_matcheabilidad=false` (2026-11-24): el Inicio de la empresa solo
    # cuenta aplicaciones y sin revisar; calcular la matcheabilidad de cada
    # rookee de cada búsqueda lo dejaba más de un minuto en "Cargando".
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=incluir_no_aplican, con_matcheabilidad=con_matcheabilidad)
    # Shortlist de esta oferta (2026-08-14, ver app/models/carpetas.py): se
    # trae una sola vez acá y se anota en cada item antes de armar las
    # tarjetas, para no consultar la tabla una vez por candidato.
    fechas_shortlist = {
        aid: fecha for (aid, fecha) in db.query(ShortlistOferta.alumno_id, ShortlistOferta.fecha_agregado).filter(ShortlistOferta.oferta_id == oferta_id).all()
    }
    ids_shortlist = set(fechas_shortlist)
    ids_entrevista = {aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(
        ShortlistOferta.oferta_id == oferta_id, ShortlistOferta.entrevista_en.isnot(None),
    )}
    # Descartados por la empresa (Ronda 54, 2026-09-17) — mismo criterio que
    # ids_shortlist arriba, se trae una sola vez para no consultar la tabla
    # una vez por candidato.
    fechas_descarte = {
        aid: fecha for (aid, fecha) in db.query(DescarteCandidato.alumno_id, DescarteCandidato.fecha_descarte).filter(DescarteCandidato.oferta_id == oferta_id).all()
    }
    ids_descartados = set(fechas_descarte)
    notas_por_alumno = dict(
        db.query(NotaCandidato.alumno_id, func.count(NotaCandidato.id))
        .filter(NotaCandidato.empresa_id == empresa.id, _nota_visible_en_oferta(oferta_id))
        .group_by(NotaCandidato.alumno_id).all()
    )
    # Opiniones de quienes abrieron un link compartido de esta preselección
    # (2026-11-22): van en la tarjeta del preseleccionado.
    opiniones_link = {}
    for aid, autor, tipo in (
        db.query(NotaCandidato.alumno_id, NotaCandidato.autor_externo, NotaCandidato.tipo)
        .filter(NotaCandidato.empresa_id == empresa.id, NotaCandidato.oferta_id == oferta_id,
                NotaCandidato.autor_externo.isnot(None))
        .order_by(NotaCandidato.fecha_creacion)
    ):
        opiniones_link.setdefault(aid, []).append({"nombre": autor, "tipo": tipo})
    contexto = _contexto_postulacion(db, empresa, oferta_id)
    _visible = _rookee_en_lista(db, empresa, oferta_id, ids_shortlist, ids_descartados, contexto["contactados"])
    resultado["aplican"] = [i for i in resultado["aplican"] if _visible(i)]
    if "no_aplican" in resultado:
        resultado["no_aplican"] = [i for i in resultado["no_aplican"] if _visible(i)]
    # Programa de pasantías (Ronda 89): en qué otros perfiles del programa
    # aplicó cada rookee ("También en: …" en la tarjeta).
    otros_perfiles = {}
    if oferta.programa_id is not None:
        hermanos = {p.id: p.nombre_perfil for p in oferta.programa.perfiles if p.id != oferta.id}
        if hermanos:
            for aid, oid in db.query(InteraccionMatch.alumno_id, InteraccionMatch.oferta_id).filter(
                InteraccionMatch.oferta_id.in_(list(hermanos)), InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
            ):
                otros_perfiles.setdefault(aid, []).append(hermanos[oid])
    for item in resultado["aplican"]:
        item["en_shortlist"] = item["alumno"].id in ids_shortlist
        item["fecha_preseleccion"] = fechas_shortlist.get(item["alumno"].id)
        item["en_entrevista"] = item["alumno"].id in ids_entrevista
        item["descartado_por_empresa"] = item["alumno"].id in ids_descartados
        item["fecha_descarte"] = fechas_descarte.get(item["alumno"].id)
        item["notas_count"] = notas_por_alumno.get(item["alumno"].id, 0)
        item["tambien_en"] = sorted(otros_perfiles.get(item["alumno"].id, []))
        item["opiniones_compartidas"] = opiniones_link.get(item["alumno"].id, [])
    for item in resultado.get("no_aplican", []):
        item["en_shortlist"] = item["alumno"].id in ids_shortlist
        item["fecha_preseleccion"] = fechas_shortlist.get(item["alumno"].id)
        item["en_entrevista"] = item["alumno"].id in ids_entrevista
        item["descartado_por_empresa"] = item["alumno"].id in ids_descartados
        item["fecha_descarte"] = fechas_descarte.get(item["alumno"].id)
        item["notas_count"] = notas_por_alumno.get(item["alumno"].id, 0)
        item["opiniones_compartidas"] = opiniones_link.get(item["alumno"].id, [])
    salida = {
        "oferta_titulo": oferta.titulo,
        "carta_presentacion_modo": oferta.carta_presentacion_modo.value,
        "total_candidatos": len(resultado["aplican"]),
        "candidatos": [_anotar_postulacion(_detalle_candidato(item, oferta), item, contexto) for item in resultado["aplican"]],
        "encuesta": _encuesta_agregada(resultado["aplican"]),
        "contactos_usados": postulaciones.contactos_usados(db, oferta_id),
        "contactos_tope": postulaciones.TOPE_CONTACTOS,
    }
    if incluir_no_aplican:
        salida["no_aplican"] = [
            dict(_anotar_postulacion(_detalle_candidato(item, oferta), item, contexto), filtros_incumplidos=item["filtros_incumplidos"])
            for item in resultado["no_aplican"]
        ]
    return salida

# Detalle de UN candidato para una oferta puntual (2026-08-26, rediseño
# "Mis Ofertas" — ver claude/diseno-rediseno-visual-paneles.md):
# DetalleCandidatoEmpresa.js es una página standalone (pestaña nueva) que
# muestra el perfil completo de un solo alumno para una oferta — antes de
# esto, la única forma de traerlo era pedir la lista ENTERA de candidatos
# (GET /ofertas/{oferta_id}/candidatos) y buscar el que interesaba del lado
# del cliente. Reusa get_candidatos_para_oferta + _candidato_por_id +
# _detalle_candidato (ya existentes, mismo armado de payload que la lista)
# para no duplicar lógica. incluir_no_aplican=True siempre acá: el alumno
# puntual puede estar en cualquiera de las dos listas (aplica o no), y esta
# página tiene que poder mostrar el detalle en ambos casos (con
# filtros_incumplidos si no aplica), igual que la tarjeta ya hace en
# ver_candidatos.
@router.get("/ofertas/{oferta_id}/candidatos/{alumno_id}")
def ver_candidato(oferta_id: int, alumno_id: int, vista_previa: bool = False, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    item, aplica = _candidato_por_id(resultado, alumno_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado para esta búsqueda.")
    _sumar_matcheabilidad(db, item, aplica, oferta)
    fila_shortlist = db.query(ShortlistOferta).filter(
        ShortlistOferta.oferta_id == oferta_id, ShortlistOferta.alumno_id == alumno_id,
    ).first()
    en_shortlist = fila_shortlist is not None
    item["en_shortlist"] = en_shortlist
    item["en_entrevista"] = bool(fila_shortlist and fila_shortlist.entrevista_en)
    fila_descarte = db.query(DescarteCandidato).filter(
        DescarteCandidato.oferta_id == oferta_id, DescarteCandidato.alumno_id == alumno_id,
    ).first()
    item["descartado_por_empresa"] = fila_descarte is not None
    # Quién del equipo tomó cada decisión (Ronda 98); vacío con una sola persona.
    autor = equipo_service.autoria(db, empresa)
    decisiones = []
    if fila_shortlist:
        decisiones.append({"accion": "preseleccion", "fecha": fila_shortlist.fecha_agregado,
                           "autor": autor(fila_shortlist.preseleccionado_por_id, fila_shortlist.preseleccionado_por_nombre)})
        if fila_shortlist.entrevista_en:
            decisiones.append({"accion": "entrevista", "fecha": fila_shortlist.entrevista_en,
                               "autor": autor(fila_shortlist.entrevista_por_id, fila_shortlist.entrevista_por_nombre)})
    if fila_descarte:
        decisiones.append({"accion": "descarte", "fecha": fila_descarte.fecha_descarte,
                           "autor": autor(fila_descarte.descartado_por_id, fila_descarte.descartado_por_nombre)})
    decisiones = [d for d in decisiones if d["autor"]]
    # Abrir el detalle es "la empresa vio tu perfil" (Ronda 74). La ficha del
    # chat (vista_previa) no cuenta: eso recién pasa con "Ver perfil completo".
    if not vista_previa:
        interaccion = db.query(InteraccionMatch).filter(
            InteraccionMatch.oferta_id == oferta_id, InteraccionMatch.alumno_id == alumno_id,
        ).first()
        if interaccion and interaccion.estado == EstadoInteraccion.INTERESADO and not interaccion.fecha_vista_empresa:
            interaccion.fecha_vista_empresa = datetime.now(timezone.utc)
        postulaciones.marcar_actividad(oferta)
        db.commit()
    contexto = _contexto_postulacion(db, empresa, oferta_id)
    detalle = _anotar_postulacion(_detalle_candidato(item, oferta), item, contexto)
    # Con búsqueda paga se puede escribir a cualquier compatible, salvo que
    # haya dicho "No me interesa" (2026-11-17). Con conversación, siempre.
    detalle["motivo_no_contactar"] = (
        None if alumno_id in contexto["con_conversacion"]
        else postulaciones.motivo_no_contactar(db, empresa.id, alumno_id, oferta_id)
    )
    detalle["contactos_usados"] = postulaciones.contactos_usados(db, oferta_id)
    detalle["contactos_tope"] = postulaciones.TOPE_CONTACTOS
    detalle["oferta_estado"] = oferta.estado.value
    detalle["decisiones"] = decisiones
    detalle.update(_perfil_completo_candidato(item["alumno"]))
    detalle["oferta_titulo"] = oferta.titulo
    detalle["carta_presentacion_modo"] = oferta.carta_presentacion_modo.value
    detalle["aplica"] = aplica
    if not aplica:
        detalle["filtros_incumplidos"] = item["filtros_incumplidos"]
    # Ofertas ACTIVAS de esta misma empresa a las que el alumno aplica hoy
    # (2026-09-21, pedido de Gonzalo: tarjetas al final del perfil visto
    # desde el chat, con matcheabilidad + preseleccionar/descartar por
    # oferta — reemplaza al botón de preseleccionar/descartar de ESTA
    # oferta puntual cuando se llega acá desde un hilo de chat, ver
    # ?desdeChat=1 en DetalleCandidatoEmpresa.js). Mismo cálculo que ya usa
    # AlumnoPerfilPublicoOutput.ofertas_empresa (GET /chat/empresa/alumno/
    # {id}/perfil), con en_shortlist/descartado_por_empresa sumados acá.
    ofertas_aplica = ofertas_activas_que_aplica_en_empresa(db, item["alumno"], empresa.id, para_empresa=True)
    if not item["plan_premium"]:
        # Plan tradicional con este estudiante: solo las ofertas en las que
        # su "Me interesa" ya es visible, y sin matcheabilidad.
        interacciones = {
            i.oferta_id: i for i in db.query(InteraccionMatch).filter(
                InteraccionMatch.alumno_id == alumno_id,
                InteraccionMatch.oferta_id.in_([o["id"] for o in ofertas_aplica] or [0]),
            ).all()
        }
        ofertas_aplica = [
            dict(o, matcheabilidad=None) for o in ofertas_aplica if planes.interes_visible(interacciones.get(o["id"]))
        ]
    if ofertas_aplica:
        ids_oferta_aplica = [o["id"] for o in ofertas_aplica]
        ids_shortlist_aplica = {
            oid for (oid,) in db.query(ShortlistOferta.oferta_id).filter(
                ShortlistOferta.alumno_id == alumno_id,
                ShortlistOferta.oferta_id.in_(ids_oferta_aplica),
            ).all()
        }
        ids_descarte_aplica = {
            oid for (oid,) in db.query(DescarteCandidato.oferta_id).filter(
                DescarteCandidato.alumno_id == alumno_id,
                DescarteCandidato.oferta_id.in_(ids_oferta_aplica),
            ).all()
        }
        shortlist_total_por_oferta = dict(
            db.query(ShortlistOferta.oferta_id, func.count(ShortlistOferta.id))
            .filter(ShortlistOferta.oferta_id.in_(ids_oferta_aplica))
            .group_by(ShortlistOferta.oferta_id).all()
        )
        # Candidatos TOTALES de LA OFERTA (no de este alumno puntual, y no
        # de este alumno tampoco) — pedido de Gonzalo 2026-09-22: "xx/yy
        # preseleccionados" en cada tarjeta. OJO: esto NO es lo mismo que
        # `alcance_total` de _armar_oferta_resumen ("Mis Ofertas"), que
        # cuenta alumnos que alguna vez INTERACTUARON (me interesa/no me
        # interesa) — "aplicar" (cumplir los filtros duros) no requiere
        # haber interactuado nunca, así que ese número daba 0 para ofertas
        # con candidatos que matchean pero todavía no tocaron "me interesa".
        # Acá se recalcula con el mismo criterio que "candidatos" en
        # get_candidatos_para_oferta (la lista "aplican"), que es lo mismo
        # que ve la empresa en "Ver candidatos"/DetalleOfertaEmpresa.js.
        ofertas_obj_por_id = {
            o.id: o for o in db.query(OfertaPasantia).filter(OfertaPasantia.id.in_(ids_oferta_aplica)).all()
        }
        for o in ofertas_aplica:
            o["en_shortlist"] = o["id"] in ids_shortlist_aplica
            o["descartado_por_empresa"] = o["id"] in ids_descarte_aplica
            o["shortlist_count"] = shortlist_total_por_oferta.get(o["id"], 0)
            oferta_obj = ofertas_obj_por_id.get(o["id"])
            o["candidatos_totales"] = (
                len(candidatos_para_empresa(db, empresa, oferta_obj, con_matcheabilidad=False)["aplican"])
                if oferta_obj and not vista_previa else 0
            )
    detalle["ofertas_aplica"] = ofertas_aplica
    detalle["notas"] = _notas_de_rookee(db, empresa.id, alumno_id, oferta_id, equipo_service.autoria(db, empresa))
    return detalle


# --- Notas privadas y comparador (2026-11-05) ------------------------------
# Las notas son para todos los planes; el comparador, solo premium. La IA no
# interviene en ninguno de los dos (decisión de Gonzalo, por riesgo legal): el
# comparador muestra datos y lo que anotó la empresa, sin opinar.

COMPARAR_MINIMO = 2
COMPARAR_MAXIMO = 4


def _nota_visible_en_oferta(oferta_id):
    """Sigue al rookee entre ofertas, salvo las de la postulación."""
    return or_(NotaCandidato.solo_oferta.is_(False), NotaCandidato.oferta_id == oferta_id)


def _nota_salida(n, autor=None):
    """`autor` = equipo_service.autoria(db, empresa): quién del equipo la
    escribió (Ronda 98), None si no se muestra."""
    return {
        "autor": autor(n.autor_usuario_id, n.autor_nombre) if autor else None,
        "id": n.id, "seccion": n.seccion, "cita": n.cita, "prefijo": n.prefijo, "sufijo": n.sufijo,
        "tipo": n.tipo, "texto": n.texto, "solo_oferta": n.solo_oferta, "oferta_id": n.oferta_id,
        # Opinión dejada desde una preselección compartida (Ronda 96).
        "autor_externo": n.autor_externo,
        "menciones": n.menciones or [],
        "oferta_titulo": n.oferta.titulo if n.oferta else None,
        "fecha_creacion": n.fecha_creacion, "fecha_edicion": n.fecha_edicion,
    }


def _notas_de_rookee(db, empresa_id, alumno_id, oferta_id, autor=None):
    notas = db.query(NotaCandidato).filter(
        NotaCandidato.empresa_id == empresa_id, NotaCandidato.alumno_id == alumno_id,
        _nota_visible_en_oferta(oferta_id),
    ).order_by(NotaCandidato.fecha_creacion, NotaCandidato.id).all()
    return [_nota_salida(n, autor) for n in notas]


def _menciones(db, empresa, texto, ids):
    """Las personas del equipo (ya sumadas) que siguen mencionadas en el texto
    como "@Nombre Apellido" (Ronda 99)."""
    if not ids:
        return []
    personas = db.query(UsuarioEmpresa).filter(
        UsuarioEmpresa.id.in_(set(ids)), UsuarioEmpresa.empresa_id == empresa.id,
        UsuarioEmpresa.aceptado_en.isnot(None),
    ).all()
    return [{"id": u.id, "nombre": u.nombre_completo} for u in personas if f"@{u.nombre_completo}" in texto]


def _avisar_menciones(db, background_tasks, empresa, nota, antes=()):
    """Aviso "mencion" a quien se sumó a las menciones de la nota."""
    yo = empresa.usuario_actual.id
    nuevos = [m["id"] for m in (nota.menciones or []) if m["id"] not in set(antes) and m["id"] != yo]
    if not nuevos or nota.oferta_id is None:
        return
    alumno = db.get(Alumno, nota.alumno_id)
    oferta = nota.oferta or db.get(OfertaPasantia, nota.oferta_id)
    texto = nota.texto if len(nota.texto) <= 400 else nota.texto[:400].rstrip() + "…"
    avisos.programar(background_tasks, avisos.notificar_varios(
        db, "empresa", [empresa.id], "mencion",
        f"{empresa.usuario_actual.nombre_completo} te mencionó en una nota sobre {alumno.nombre} {alumno.apellido}".strip(),
        f"{oferta.titulo}\n\n“{texto}”",
        f"/panel-empresa/ofertas/{nota.oferta_id}/candidatos/{nota.alumno_id}?nota={nota.id}",
        boton="Ver la nota", personas=nuevos,
    ))


def _nota_de_empresa(db, nota_id, empresa_id):
    nota = db.query(NotaCandidato).filter(NotaCandidato.id == nota_id, NotaCandidato.empresa_id == empresa_id).first()
    if not nota:
        raise HTTPException(status_code=404, detail="Nota no encontrada.")
    return nota


@router.post("/ofertas/{oferta_id}/candidatos/{alumno_id}/notas", status_code=status.HTTP_201_CREATED)
def crear_nota(oferta_id: int, alumno_id: int, datos: CrearNotaInput, background_tasks: BackgroundTasks,
               empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    # Mismo criterio que ver el detalle: solo un rookee que la empresa ya ve.
    item, _ = _candidato_por_id(candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False), alumno_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado para esta búsqueda.")
    nota = NotaCandidato(
        empresa_id=empresa.id, alumno_id=alumno_id, oferta_id=oferta_id,
        solo_oferta=datos.seccion == "postulacion", seccion=datos.seccion,
        cita=datos.cita, prefijo=datos.prefijo, sufijo=datos.sufijo,
        tipo=datos.tipo, texto=datos.texto,
    )
    nota.autor_usuario_id, nota.autor_nombre = equipo_service.firma(empresa.usuario_actual)
    nota.menciones = _menciones(db, empresa, datos.texto, datos.menciones) or None
    db.add(nota)
    db.commit()
    db.refresh(nota)
    _avisar_menciones(db, background_tasks, empresa, nota)
    return _nota_salida(nota, equipo_service.autoria(db, empresa))


@router.put("/notas/{nota_id}")
def editar_nota(nota_id: int, datos: EditarNotaInput, background_tasks: BackgroundTasks,
                empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    nota = _nota_de_empresa(db, nota_id, empresa.id)
    antes = [m["id"] for m in (nota.menciones or [])]
    nota.texto = datos.texto
    nota.tipo = datos.tipo
    nota.menciones = _menciones(db, empresa, datos.texto, datos.menciones) or None
    nota.fecha_edicion = datetime.now(timezone.utc)
    db.commit()
    db.refresh(nota)
    _avisar_menciones(db, background_tasks, empresa, nota, antes)
    return _nota_salida(nota, equipo_service.autoria(db, empresa))


@router.delete("/notas/{nota_id}", status_code=status.HTTP_204_NO_CONTENT)
def borrar_nota(nota_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    db.delete(_nota_de_empresa(db, nota_id, empresa.id))
    db.commit()


@router.get("/ofertas/{oferta_id}/comparar")
def comparar_candidatos(oferta_id: int, alumnos: str, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Datos para comparar de 2 a 4 rookees de una oferta (preseleccionados o
    no), con las notas de la empresa sobre cada uno, en el orden pedido. Solo
    premium, y solo con rookees con los que el par es premium (ver planes.py):
    sin eso no hay matcheabilidad que comparar."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if not planes.busqueda_premium(oferta):
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_PREMIUM)
    try:
        ids = list(dict.fromkeys(int(x) for x in alumnos.split(",") if x.strip()))
    except ValueError:
        raise HTTPException(status_code=400, detail="La lista de rookees no es válida.")
    if not COMPARAR_MINIMO <= len(ids) <= COMPARAR_MAXIMO:
        raise HTTPException(status_code=400, detail=f"Se pueden comparar de {COMPARAR_MINIMO} a {COMPARAR_MAXIMO} rookees.")
    preseleccionados = {
        aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(
            ShortlistOferta.oferta_id == oferta_id, ShortlistOferta.alumno_id.in_(ids),
        ).all()
    }
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    contactados = postulaciones.alumnos_contactados(db, empresa.id)
    con_conversacion = postulaciones.alumnos_con_conversacion(db, empresa.id)
    rookees = []
    for alumno_id in ids:
        item, aplica = _candidato_por_id(resultado, alumno_id)
        if item is None:
            raise HTTPException(status_code=404, detail="Rookee no encontrado en esta búsqueda.")
        if not item["plan_premium"]:
            raise HTTPException(status_code=403, detail="Una facultad restringió a tu empresa con este rookee: no se lo puede comparar.")
        _sumar_matcheabilidad(db, item, aplica, oferta)
        item["en_shortlist"] = alumno_id in preseleccionados
        detalle = _detalle_candidato(item, oferta)
        if not postulaciones.linkedin_visible(alumno_id, contactados, con_conversacion):
            postulaciones.ocultar_linkedin(detalle, "chat")
        detalle.update(_perfil_completo_candidato(item["alumno"]))
        detalle["aplica"] = aplica
        detalle["notas"] = _notas_de_rookee(db, empresa.id, alumno_id, oferta_id, equipo_service.autoria(db, empresa))
        rookees.append(detalle)
    return {
        "oferta": {
            "id": oferta.id, "titulo": oferta.titulo,
            "remuneracion_mensual": oferta.remuneracion_mensual,
            "remuneracion_maxima": oferta.remuneracion_maxima,
        },
        "rookees": rookees,
    }

@router.put("/ofertas/{oferta_id}/estado")
def cambiar_estado_oferta(oferta_id: int, nuevo_estado: EstadoOferta, background_tasks: BackgroundTasks, cierre: CierreCubiertaInput | None = None, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Estados posibles: ACTIVA (búsqueda activa, la única visible en
    "Ofertas" para el alumno), PAUSADA (pausada temporalmente — sigue en
    "Mis Ofertas", fácil de reanudar), CERRADA (cierre genérico, la empresa
    decidió no continuar la búsqueda) y CUBIERTA (ya se eligió a un
    candidato) — estas dos últimas pasan a la pestaña "Históricas" del lado
    empresa de inmediato. Del lado alumno es distinto (ver
    claude/diseno-filtros-alumno.md, actualización 2026-08-13): una oferta
    con la que interactuó no se muda sola a "Históricas" apenas deja de
    estar ACTIVA — se queda en "Mis intereses"/"No me interesa" hasta que el
    alumno la archive a mano o pasen 30 días (ver
    _archivar_vencidas_automaticamente en app/routers/alumnos.py). Acá solo
    se registra CUÁNDO la oferta dejó de estar activa
    (OfertaPasantia.fecha_cierre), que es lo que usa ese barrido para saber
    si ya pasaron los 30 días. Además, para CUALQUIER transición (no solo
    salir/volver a ACTIVA), se actualiza `fecha_ultimo_cambio_estado` —
    visible tanto para la empresa como para el alumno (ver
    claude/diseno-filtros-alumno.md, pedido de Gonzalo del 2026-08-13).
    Los avisos a los rookees salen de postulaciones.cambiar_estado. Marcarla
    CUBIERTA exige responder a quién se contrató (`cierre`, Ronda 74)."""
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa.id).first()
    if not oferta: raise HTTPException(status_code=404, detail="Búsqueda no encontrada.")
    if nuevo_estado == EstadoOferta.ACTIVA and oferta.estado != EstadoOferta.ACTIVA:
        if oferta.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
            raise HTTPException(status_code=409, detail="La búsqueda todavía espera que la activemos.")
        if planes.vencida(oferta):
            raise HTTPException(status_code=409, detail="La búsqueda venció: renovala para volver a publicarla.")
    contratados = []
    tipo_contratacion = None
    if nuevo_estado == EstadoOferta.CUBIERTA and oferta.estado != EstadoOferta.CUBIERTA:
        if cierre is None or cierre.tipo not in postulaciones.TIPOS_CONTRATACION:
            raise HTTPException(status_code=422, detail="Contanos a quién contrataste para marcar la búsqueda como cubierta.")
        tipo_contratacion = cierre.tipo
        if cierre.tipo == postulaciones.CONTRATO_ROOKEE:
            contratados = list(dict.fromkeys(cierre.alumno_ids))
            if not contratados:
                raise HTTPException(status_code=422, detail="Elegí al menos un rookee.")
            resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
            visibles = {i["alumno"].id for i in resultado["aplican"] + resultado.get("no_aplican", [])}
            if not set(contratados) <= visibles:
                raise HTTPException(status_code=400, detail="Elegí rookees de esta búsqueda.")
    mails = postulaciones.cambiar_estado(db, oferta, nuevo_estado, contratacion_tipo=tipo_contratacion, contratados=contratados)
    db.commit()
    avisos.programar(background_tasks, mails)
    resp = {"mensaje": f"Estado actualizado a '{nuevo_estado.value}'."}
    if mails: resp["notificaciones_enviadas"] = len(mails)
    return resp


# --- Anti-ghosting (Ronda 74, ver app/services/postulaciones.py) ------------

@router.post("/ofertas/{oferta_id}/actividad", status_code=204)
def registrar_actividad(oferta_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """La empresa abrió el detalle de la búsqueda. Va aparte del GET de
    candidatos porque "Inicio" los pide para todas las búsquedas al cargar, y eso
    no es actividad en cada una."""
    postulaciones.marcar_actividad(_oferta_de_empresa(db, oferta_id, empresa.id))
    db.commit()


@router.put("/ofertas/{oferta_id}/avance")
def cambiar_mostrar_avance(oferta_id: int, datos: MostrarAvanceInput, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    oferta.mostrar_avance = datos.mostrar
    postulaciones.marcar_actividad(oferta)
    db.commit()
    return {"mostrar_avance": oferta.mostrar_avance}


@router.post("/ofertas/{oferta_id}/candidatos/{alumno_id}/contacto")
def pedir_contacto(oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Par sin chat: le muestra el email a la empresa, desbloquea el CV y el
    LinkedIn y le avisa al rookee. Tope de contactos por búsqueda."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if oferta.estado in (EstadoOferta.CERRADA, EstadoOferta.CUBIERTA):
        raise HTTPException(status_code=409, detail="Esta búsqueda ya terminó. Reactivala para pedir contactos.")
    resultado = candidatos_para_empresa(db, empresa, oferta, con_matcheabilidad=False)
    item = next((i for i in resultado["aplican"] if i["alumno"].id == alumno_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado para esta búsqueda.")
    if item.get("plan_premium", True):
        raise HTTPException(status_code=400, detail="Con este rookee tenés chat directo: escribile por Mensajes.")
    usados = postulaciones.contactos_usados(db, oferta_id)
    ya_pedido = db.query(ContactoPedido.id).filter(
        ContactoPedido.oferta_id == oferta_id, ContactoPedido.alumno_id == alumno_id,
    ).first()
    if not ya_pedido:
        if usados >= postulaciones.TOPE_CONTACTOS:
            raise HTTPException(status_code=409, detail=(
                f"Ya pediste los {postulaciones.TOPE_CONTACTOS} contactos de esta búsqueda. "
                "Con una búsqueda paga podés escribirles a todos por el chat."
            ))
        db.add(ContactoPedido(oferta_id=oferta_id, alumno_id=alumno_id))
        usados += 1
        postulaciones.marcar_actividad(oferta)
        mails = avisos.notificar(
            db, "alumno", alumno_id, "contacto_empresa",
            f"{avisos._nombre_empresa(empresa)} te quiere contactar por \"{oferta.titulo}\"",
            "Le compartimos tu email de rookee: revisá tu casilla, también el correo no deseado.",
            avisos.url_oferta_alumno(oferta.id), boton="Ver la oferta", commit=False,
        )
        db.commit()
        avisos.programar(background_tasks, mails)
    return {"email": item["alumno"].email, "contactos_usados": usados, "contactos_tope": postulaciones.TOPE_CONTACTOS}


@router.post("/ofertas/{oferta_id}/candidatos/{alumno_id}/comunicar-descarte")
def comunicar_descarte(oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    pendientes = [i for i in postulaciones.descartes_sin_comunicar(db, oferta_id) if i.alumno_id == alumno_id]
    if not pendientes:
        raise HTTPException(status_code=409, detail="No hay nada que comunicarle a este rookee.")
    mails = postulaciones.comunicar_descartes(db, oferta, pendientes)
    postulaciones.marcar_actividad(oferta)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {"comunicados": 1}


@router.post("/ofertas/{oferta_id}/comunicar-descartes")
def comunicar_descartes_masivo(oferta_id: int, background_tasks: BackgroundTasks, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    pendientes = postulaciones.descartes_sin_comunicar(db, oferta_id)
    mails = postulaciones.comunicar_descartes(db, oferta, pendientes)
    postulaciones.marcar_actividad(oferta)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {"comunicados": len(pendientes)}


@router.post("/busqueda-vigente")
def confirmar_busqueda_vigente(datos: TokenVigenciaInput, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    """Desde el link del mail, sin sesión. El link abre una página con un botón:
    un GET no puede cambiar nada, porque los filtros de correo abren los links."""
    limitar(request, "busqueda-vigente", maximo=30, ventana_seg=3600)
    oferta_id = postulaciones.leer_token_vigencia(datos.token)
    oferta = db.get(OfertaPasantia, oferta_id) if oferta_id else None
    if not oferta:
        raise HTTPException(status_code=400, detail="Este link ya no es válido. Podés gestionar la búsqueda desde tu panel.")
    if oferta.estado in (EstadoOferta.CERRADA, EstadoOferta.CUBIERTA):
        return {"titulo": oferta.titulo, "estado": oferta.estado.value}
    if planes.vencida(oferta) or oferta.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
        # La pausa por vencimiento del plan también lleva la marca
        # pausada_por_vencimiento: este link no la vuelve a publicar, eso es
        # renovarla (o que la active la administración).
        return {"titulo": oferta.titulo, "estado": oferta.estado.value, "vencida": True}
    mails = []
    if oferta.pausada_por_vencimiento:
        mails = postulaciones.cambiar_estado(db, oferta, EstadoOferta.ACTIVA)
    postulaciones.marcar_actividad(oferta)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {"titulo": oferta.titulo, "estado": oferta.estado.value}

@router.delete("/ofertas/{oferta_id}", status_code=204)
def eliminar_oferta(oferta_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Elimina una búsqueda (2026-11-05, pedido de Gonzalo: "Eliminar
    búsqueda" en el menú de las ofertas históricas). Solo una oferta CERRADA o
    CUBIERTA (409 si sigue activa o pausada: primero hay que cerrarla). Se
    borra con todo lo que cuelga de ella (carreras, universidades,
    interacciones, preselección, matcheabilidad: ON DELETE CASCADE); las
    conversaciones de chat que la tenían asociada se conservan sin oferta
    (SET NULL)."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if oferta.estado not in (EstadoOferta.CERRADA, EstadoOferta.CUBIERTA):
        raise HTTPException(status_code=409, detail="Solo se puede eliminar una búsqueda cerrada o cubierta. Primero cerrala.")
    # Las notas sobre la postulación no tienen sentido sin su oferta; el resto
    # sigue al rookee (oferta_id queda en NULL).
    db.query(NotaCandidato).filter(NotaCandidato.oferta_id == oferta_id, NotaCandidato.solo_oferta.is_(True)).delete(synchronize_session=False)
    programa = oferta.programa if oferta.programa_id is not None else None
    db.delete(oferta)
    db.flush()
    if programa is not None:
        # Un perfil: si era el último, se va el programa entero.
        db.refresh(programa)
        if not programa.perfiles:
            db.delete(programa)
        else:
            _requisitos_del_programa(db, programa)
    db.commit()


def _oferta_de_empresa(db, oferta_id, empresa_id):
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa_id).first()
    if not oferta: raise HTTPException(status_code=404, detail="Búsqueda no encontrada.")
    return oferta

def _sumar_matcheabilidad(db, item, aplica, oferta):
    """Matcheabilidad de UN rookee (2026-11-20): el detalle y el comparador arman
    la lista sin ella (cuesta unas diez consultas por rookee) y la calculan solo
    para los que muestran. Mismo criterio que get_candidatos_para_oferta: solo
    si cumple los requisitos y el par es premium."""
    if not aplica or not item.get("plan_premium", True):
        return item
    from app.services.matcheabilidad import calcular_matcheabilidad
    from app.services import interes_automatico
    r = calcular_matcheabilidad(db, item["alumno"], oferta)
    item.update(
        matcheabilidad=r["score"], matcheabilidad_explicacion=r["explicacion"],
        matcheabilidad_subscores=r["subscores"], matcheabilidad_detalle=r["detalle"],
    )
    item["interes_automatico"] = interes_automatico.coincide(
        item["alumno"], oferta, item["estado_interaccion"], item["matcheabilidad"],
    )
    return item


def _candidato_por_id(resultado, alumno_id):
    """Busca a un alumno puntual en el resultado de get_candidatos_para_oferta
    (incluir_no_aplican=True). Devuelve (item, aplica) — item es None si el
    alumno ni siquiera es de una carrera aceptada por la oferta (no aparece
    en ninguna de las dos listas)."""
    for item in resultado["aplican"]:
        if item["alumno"].id == alumno_id:
            return item, True
    for item in resultado.get("no_aplican", []):
        if item["alumno"].id == alumno_id:
            return item, False
    return None, None

@router.get("/ofertas/{oferta_id}/candidatos/{alumno_id}/certificados/{certificado_id}/descargar")
def descargar_certificado_candidato(
    oferta_id: int, alumno_id: int, certificado_id: int,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Descarga un certificado (idioma, curso, habilidad, etc.) que el
    alumno cargó en su perfil (pedido de Gonzalo, 2026-08-13: "que la
    empresa pueda ver esos archivos en el perfil del alumno"). No alcanza
    con que el alumno exista — la empresa solo puede descargar certificados
    de alumnos que efectivamente aparecen como candidatos (aplican o no)
    en una oferta propia, mismo criterio de autorización que ya usan los
    endpoints de excepción de filtro duro de acá arriba."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    item, _ = _candidato_por_id(resultado, alumno_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado para esta búsqueda.")
    certificado = db.query(ArchivoCertificado).filter(
        ArchivoCertificado.id == certificado_id, ArchivoCertificado.alumno_id == alumno_id,
    ).first()
    if not certificado:
        raise HTTPException(status_code=404, detail="Certificado no encontrado.")
    if not os.path.exists(certificado.ruta_archivo):
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    return FileResponse(certificado.ruta_archivo, media_type="application/pdf", filename=certificado.nombre_original)

@router.get("/ofertas/{oferta_id}/candidatos/{alumno_id}/cv/descargar")
def descargar_cv_candidato(
    oferta_id: int, alumno_id: int,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Descarga el CV en PDF que el alumno cargó en su perfil (pedido de
    Gonzalo, 2026-09-16: que el CV subido en el registro/perfil quede
    visible para la empresa, no solo para autocompletar el formulario).
    Mismo criterio de autorización que descargar_certificado_candidato: solo
    para alumnos que efectivamente aparecen como candidatos (aplican o no)
    de una oferta propia, y siempre el CV activo (el único que se muestra
    en el detalle del candidato)."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    item, _ = _candidato_por_id(resultado, alumno_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado para esta búsqueda.")
    if not item.get("plan_premium", True) and alumno_id not in postulaciones.alumnos_contactados(db, empresa.id):
        raise HTTPException(status_code=403, detail="Pedí el contacto de este rookee para ver su CV.")
    cv = db.query(ArchivoCV).filter(ArchivoCV.alumno_id == alumno_id, ArchivoCV.es_activo == True).first()
    if not cv:
        raise HTTPException(status_code=404, detail="Este rookee no cargó ningún CV.")
    if not os.path.exists(cv.ruta_archivo):
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    return FileResponse(cv.ruta_archivo, media_type="application/pdf", filename=cv.nombre_original)

@router.post("/ofertas/{oferta_id}/candidatos/{alumno_id}/excepcion", status_code=201)
def crear_excepcion_filtro_duro(
    oferta_id: int, alumno_id: int, datos: ExcepcionFiltroDuroInput,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """"Rescata" a un candidato puntual de un filtro duro puntual para esta
    oferta: ese criterio deja de contar en su contra (ver
    claude/diseno-matcheabilidad-ia.md §2). No cambia el filtro duro de la
    oferta en sí — sigue aplicando normalmente para el resto de los
    candidatos. El subscore de regla correspondiente en la matcheabilidad
    se sigue calculando con el valor real del alumno, esto no lo maquilla."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    alumno = db.query(Alumno).filter(Alumno.id == alumno_id).first()
    if not alumno: raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    if not planes.es_premium_con(db, empresa, alumno, oferta=oferta):
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_PREMIUM)
    carreras_aceptadas = {c.carrera for c in oferta.carreras}
    if alumno.carrera not in carreras_aceptadas:
        raise HTTPException(status_code=400, detail="Este rookee no es de ninguna de las carreras aceptadas por la búsqueda.")
    universidades_aceptadas = {u.universidad for u in oferta.universidades}
    if universidades_aceptadas and alumno.universidad not in universidades_aceptadas:
        raise HTTPException(status_code=400, detail="Este rookee no es de ninguna de las universidades aceptadas por la búsqueda.")
    if not tipo_puesto.oferta_dirigida_al_alumno(alumno, oferta):
        raise HTTPException(status_code=400, detail="La búsqueda no está dirigida a este rookee (estudiantes / jóvenes profesionales).")

    excepcion = db.query(ExcepcionFiltroDuro).filter(
        ExcepcionFiltroDuro.alumno_id == alumno_id, ExcepcionFiltroDuro.oferta_id == oferta_id,
        ExcepcionFiltroDuro.criterio == datos.criterio,
    ).first()
    if excepcion:
        # Ya existía (UniqueConstraint alumno+oferta+criterio) — se trata como
        # upsert del motivo en vez de devolver un error, para que la empresa
        # pueda actualizar la justificación sin tener que revocar y crear de
        # nuevo.
        excepcion.motivo = datos.motivo
    else:
        db.add(ExcepcionFiltroDuro(
            alumno_id=alumno_id, oferta_id=oferta_id, criterio=datos.criterio,
            motivo=datos.motivo, creada_por_empresa_id=empresa.id,
        ))
    db.commit()

    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True)
    item, aplica = _candidato_por_id(resultado, alumno_id)
    return {
        "mensaje": "Excepción guardada.",
        "aplica_ahora": bool(aplica),
        "candidato": _detalle_candidato(item, oferta) if item else None,
    }

@router.delete("/ofertas/{oferta_id}/candidatos/{alumno_id}/excepcion")
def revocar_excepcion_filtro_duro(
    oferta_id: int, alumno_id: int, criterio: str,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Revoca una excepción puntual — el alumno vuelve a estar sujeto a ese
    filtro duro normalmente. `criterio` va como query param (no hay body en
    un DELETE), ej. `?criterio=filtro_duro_anio_carrera_minimo`."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if criterio not in CRITERIOS_EXCEPCIONABLES:
        raise HTTPException(status_code=400, detail=f"Criterio inválido. Válidos: {', '.join(CRITERIOS_EXCEPCIONABLES)}.")

    excepcion = db.query(ExcepcionFiltroDuro).filter(
        ExcepcionFiltroDuro.alumno_id == alumno_id, ExcepcionFiltroDuro.oferta_id == oferta_id,
        ExcepcionFiltroDuro.criterio == criterio,
    ).first()
    if not excepcion:
        raise HTTPException(status_code=404, detail="No existe una excepción de ese criterio para este rookee en esta búsqueda.")
    db.delete(excepcion)
    db.commit()

    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True)
    item, aplica = _candidato_por_id(resultado, alumno_id)
    return {
        "mensaje": "Excepción revocada.",
        "aplica_ahora": bool(aplica),
        "candidato": _detalle_candidato(item, oferta) if item else None,
    }

@router.post("/ofertas/{oferta_id}/candidatos/excepcion-masiva")
def crear_excepcion_masiva(
    oferta_id: int, datos: ExcepcionMasivaInput,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Rescata a varios candidatos a la vez (ver
    claude/diseno-matcheabilidad-ia.md §2.1). Con `criterios=null` (el caso
    típico: la empresa tilda un grupo en "no aplican" y aprieta "rescatar
    seleccionados"), a cada alumno se le exceptúa TODO lo que esté
    incumpliendo hoy. Con `criterios=[...]`, se exceptúan específicamente
    esos criterios para todos los alumnos de la lista (sin error para el que
    no estuviera fallando alguno de ellos). Todo o nada: si algo falla antes
    del commit, no queda ninguna excepción a medio crear — no hay ningún
    commit intermedio en el loop."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    carreras_aceptadas = {c.carrera for c in oferta.carreras}
    universidades_aceptadas = {u.universidad for u in oferta.universidades}

    alumnos = db.query(Alumno).filter(Alumno.id.in_(datos.alumno_ids)).all()
    encontrados = {a.id: a for a in alumnos}
    faltantes = [aid for aid in datos.alumno_ids if aid not in encontrados]
    if faltantes:
        raise HTTPException(status_code=404, detail=f"Rookees no encontrados: {faltantes}.")
    es_premium = planes.evaluador_premium(db, empresa, oferta)
    if not all(es_premium(a) for a in encontrados.values()):
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_PREMIUM)
    fuera_de_carrera = [
        aid for aid, a in encontrados.items()
        if a.carrera not in carreras_aceptadas or not tipo_puesto.oferta_dirigida_al_alumno(a, oferta)
    ]
    if fuera_de_carrera:
        raise HTTPException(
            status_code=400,
            detail=f"Estos rookees no son de ninguna carrera aceptada por la búsqueda (o la búsqueda no está dirigida a ellos): {fuera_de_carrera}.",
        )
    if universidades_aceptadas:
        fuera_de_universidad = [aid for aid, a in encontrados.items() if a.universidad not in universidades_aceptadas]
        if fuera_de_universidad:
            raise HTTPException(
                status_code=400,
                detail=f"Estos rookees no son de ninguna universidad aceptada por la búsqueda: {fuera_de_universidad}.",
            )

    if datos.criterios is not None:
        # Explícito: los mismos criterios para todos los alumnos de la lista.
        criterios_por_alumno = {aid: set(datos.criterios) for aid in encontrados}
    else:
        # criterios=None: para cada alumno, todo lo que esté incumpliendo HOY
        # (se recalcula fresco, no se confía en nada que la empresa haya visto
        # antes de armar la selección).
        etiqueta_a_campo = {etiqueta: campo for campo, _funcion, etiqueta in CRITERIOS_FILTRO_DURO}
        resultado_actual = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
        criterios_por_alumno = {}
        for item in resultado_actual.get("no_aplican", []):
            aid = item["alumno"].id
            if aid in encontrados:
                criterios_por_alumno[aid] = {
                    etiqueta_a_campo[etq] for etq in item["filtros_incumplidos"] if etq in etiqueta_a_campo
                }
        # Los alumnos de la lista que ya aplican (no estaban en "no_aplican")
        # no tienen nada que exceptuar — se ignoran en silencio, no es un error.

    total_creadas = 0
    for alumno_id, criterios in criterios_por_alumno.items():
        for criterio in criterios:
            existente = db.query(ExcepcionFiltroDuro).filter(
                ExcepcionFiltroDuro.alumno_id == alumno_id, ExcepcionFiltroDuro.oferta_id == oferta_id,
                ExcepcionFiltroDuro.criterio == criterio,
            ).first()
            if existente:
                if datos.motivo is not None:
                    existente.motivo = datos.motivo
                continue
            db.add(ExcepcionFiltroDuro(
                alumno_id=alumno_id, oferta_id=oferta_id, criterio=criterio,
                motivo=datos.motivo, creada_por_empresa_id=empresa.id,
            ))
            total_creadas += 1
    db.commit()

    resultado_final = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=False)
    ids_pedidos = set(datos.alumno_ids)
    rescatados = [item for item in resultado_final["aplican"] if item["alumno"].id in ids_pedidos]
    return {
        "mensaje": f"Se procesaron {len(datos.alumno_ids)} rookees.",
        "excepciones_creadas": total_creadas,
        "candidatos_que_aplican_ahora": len(rescatados),
        "candidatos": [_detalle_candidato(item, oferta) for item in rescatados],
    }


# --- Búsqueda paga: renovar y comprar búsquedas (Ronda 87) -------------------

@router.post("/ofertas/{oferta_id}/renovar")
def renovar_busqueda(
    oferta_id: int, datos: RenovarBusquedaInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Renovar una búsqueda paga (desde 7 días antes de vencer) o pasar a paga
    una gratis. 60 días: con un crédito, o pedido si no le quedan. 30 días: a
    mitad de precio, siempre pedido (se cobra por fuera). Con premium manual
    se renueva sin crédito. La renovación cuenta desde el vencimiento si la
    búsqueda todavía no venció."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if oferta.programa_id is not None:
        # El plan es del programa: renovarlo renueva todos sus perfiles.
        oferta = oferta.programa
    motivo = planes.motivo_no_renovable(oferta)
    if motivo:
        raise HTTPException(status_code=409, detail=motivo)
    if any(p.estado == "pendiente" and p.oferta_id == oferta.id for p in empresa.pedidos_plan):
        raise HTTPException(status_code=409, detail="Ya pediste renovar esta búsqueda: la activamos en el día.")
    if planes.premium_manual(empresa) or (datos.dias == planes.DIAS_BUSQUEDA and datos.modo == "credito"):
        if not planes.premium_manual(empresa) and not planes.usar_credito(empresa):
            raise HTTPException(status_code=409, detail="No te quedan búsquedas disponibles.")
        era_gratis = oferta.plan_busqueda != planes.BUSQUEDA_PAGA
        mails = planes.activar_paga(db, oferta, datos.dias)
        postulaciones.marcar_actividad(oferta)
        programa_service.sincronizar_plan(oferta)
        db.commit()
        avisos.programar(background_tasks, mails)
        if era_gratis:
            background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, oferta.id)
        return {"mensaje": f"Listo: la búsqueda sigue hasta el {planes.fecha_ar(oferta.vence_el)}.", "vence_el": oferta.vence_el}
    _exigir_admin(empresa)
    pedido = PedidoPlan(empresa_id=empresa.id, tipo="renovacion", cantidad=1, dias=datos.dias, oferta_id=oferta.id)
    db.add(pedido)
    db.commit()
    if pedidos_service.aprobar_si_sin_cobro(db, pedido, background_tasks):
        return {"mensaje": f"Listo: la búsqueda sigue hasta el {planes.fecha_ar(oferta.vence_el)}.", "vence_el": oferta.vence_el}
    avisos.avisar_admins(
        db, background_tasks, "pedidos_plan", f"{avisos._nombre_empresa(empresa)} pidió renovar una búsqueda",
        f"\"{oferta.titulo}\": {datos.dias} días.", avisos.url_revision_admin("pedidos"),
    )
    return {"mensaje": "Pedimos la renovación: te escribimos para coordinar el pago y la activamos en el día.", "pendiente": True}


@router.post("/creditos/pedido", status_code=201)
def pedir_creditos(
    datos: PedirCreditosInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Comprar búsquedas juntas. Mientras no haya pago online, queda como
    pedido y la administración suma los créditos después de cobrar."""
    _exigir_admin(empresa)
    if any(p.estado == "pendiente" and p.tipo == "creditos" for p in empresa.pedidos_plan):
        raise HTTPException(status_code=409, detail="Ya tenés un pedido de búsquedas en curso: te escribimos para coordinar el pago.")
    pedido = PedidoPlan(empresa_id=empresa.id, tipo="creditos", cantidad=datos.cantidad)
    db.add(pedido)
    db.commit()
    if pedidos_service.aprobar_si_sin_cobro(db, pedido, background_tasks):
        return {"mensaje": f"Listo: ya tenés {datos.cantidad} búsqueda{'s' if datos.cantidad > 1 else ''} más para usar."}
    avisos.avisar_admins(
        db, background_tasks, "pedidos_plan", f"{avisos._nombre_empresa(empresa)} quiere comprar búsquedas",
        f"{datos.cantidad} búsqueda{'s' if datos.cantidad > 1 else ''}.", avisos.url_revision_admin("pedidos"),
    )
    return {"mensaje": "Recibimos tu pedido: te escribimos para coordinar el pago."}
