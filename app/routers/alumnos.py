import io
import os
from app.almacenamiento import carpeta
from app.services.fotos import token_foto_valido
import unicodedata
import uuid
from urllib.parse import quote
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from app.rate_limit import limitar
from fastapi.responses import FileResponse, HTMLResponse, Response
from sqlalchemy.orm import Session, selectinload
from app.database import get_db
from app.auth_jwt import get_alumno_actual
from app.models.alumnos import (
    Alumno, AlumnoFranjaHoraria, AlumnoModalidad, ArchivoCV, ArchivoFoto, ArchivoCertificado,
    ArchivoConstancia, ExperienciaLaboral, EducacionAlumno, OtraExperienciaAlumno, HobbyAlumno,
    IdiomaAlumno, HabilidadAlumno,
)
from app.models.empresas import Empresa
from app.models.interacciones import InteraccionMatch
from app.models.enums import EstadoBusqueda, EstadoInteraccion, EstadoCertificado, EstadoOferta, CartaPresentacionModo, EstadoVerificacionEstudiante
from app.rate_limit import limitar
from app.schemas.alumnos import DejarTipoPuestoInput, EstadoBusquedaInput, InteresAutomaticoInput, SeguisBuscandoInput
from app.services.matching import (
    get_ofertas_para_alumno, alumno_cumple_requisitos_oferta, precalcular_matcheabilidad_alumno_bg,
    ofertas_activas_que_aplica_en_empresa,
)
from app.services.matcheabilidad import calcular_matcheabilidad
from app.services import interes_automatico, planes, postulaciones
from app.services.demo import es_demo, mismo_mundo
from app.services import preguntas as preguntas_service
from app.services.cv_parser import extraer_texto_pdf, parsear_cv, PDFSinTextoLegible
from app.services import cv_biblioteca
from app.services.cv_generador import (
    SECCIONES_CV, descargar_pdf_cv, obtener_o_crear_cv_generado, CVGeneradoInexistente,
    armar_vista_previa_html, aplicar_borrador, SinCambios, listar_versiones_cv, snapshot_de_version,
    estado_aplicado, texto_original_seccion, redactar_seccion_desde_perfil, proponer_retoque,
    listar_cvs_alumno, crear_cv_generado, renombrar_cv_generado, eliminar_cv_generado,
)
from app.schemas.alumnos import (
    AlumnoPerfilOutput, ActualizarAlumnoInput, DescartarOfertaInput, MarcarInteresInput,
    SubidaCVOutput, CamposSugeridosCV,
    DescarteMasivoInput, EditarMotivoDescarteInput,
    ArchivarMasivoInput, RestaurarMasivoInput,
    SubidaCertificadoOutput, ArchivoCertificadoResumen,
    SubidaConstanciaOutput, ArchivoConstanciaResumen,
    EditarCartaPresentacionInput,
    ArchivoFotoResumen, SubidaFotoOutput, PlantillaCVOutput,
    CVGeneradoOutput, SeccionCVGeneradoOutput, FuenteCVOutput,
    BorradorCV, AplicarCVOutput, VersionCVOutput, TextoIACVOutput, PropuestaRetoqueInput,
    CVResumenOutput, CrearCVInput, RenombrarCVInput,
)
from app.services import avisos
from app.services import programa as programa_service
from app.services import situacion as situacion_service
from app.services.revision_documentos import revisar_documento_bg
# Mismo schema "público" que ya usa el perfil de empresa visto desde el chat
# (ver claude/diseno-chat-empresa-alumno.md) — ninguno de estos campos es un
# dato de contacto directo, así que reusarlo acá para "Explorar empresas"
# (2026-08-14, pedido de Gonzalo) mantiene el mismo criterio de privacidad
# sin duplicar el shape.
from app.schemas.chat import EmpresaPerfilPublicoOutput

router = APIRouter(prefix="/alumnos", tags=["Panel del Alumno"])

# "Históricas" (2026-08-13, ver claude/diseno-filtros-alumno.md): si pasaron
# estos días desde que una oferta dejó de estar ACTIVA (OfertaPasantia.
# fecha_cierre, seteada en cambiar_estado_oferta de app/routers/empresas.py)
# sin que el alumno haya movido a mano la interacción ni la haya restaurado
# antes, se archiva sola. No hay un scheduler real en este proyecto (ver
# el resto de los "lazy sweep" del codebase, ej. matcheabilidad) — el
# barrido corre cada vez que el alumno abre alguna de las tres vistas
# (mis-intereses, no-me-interesan, historicas).
UMBRAL_DIAS_AUTO_ARCHIVADO = 30

# Búsquedas del rookee (2026-11-17, pedido de Gonzalo): las listas dependen
# solo del estado que puso la empresa. Activas = activas y pausadas
# (/mis-intereses, /no-me-interesan); Cerradas = cerradas y cubiertas
# (/historicas). El archivado a mano o a los 30 días (InteraccionMatch.archivada)
# dejó de usarse: la columna y los endpoints archivar/restaurar quedaron sin UI.
ESTADOS_VIGENTES = (EstadoOferta.ACTIVA, EstadoOferta.PAUSADA)
ESTADOS_CERRADOS = (EstadoOferta.CERRADA, EstadoOferta.CUBIERTA)

def _archivar_vencidas_automaticamente(db: Session, alumno: Alumno):
    from app.models.empresas import OfertaPasantia
    limite = datetime.now(timezone.utc) - timedelta(days=UMBRAL_DIAS_AUTO_ARCHIVADO)
    candidatas = (
        db.query(InteraccionMatch)
        .join(OfertaPasantia, InteraccionMatch.oferta_id == OfertaPasantia.id)
        .filter(
            InteraccionMatch.alumno_id == alumno.id,
            InteraccionMatch.estado.in_([EstadoInteraccion.INTERESADO, EstadoInteraccion.DESCARTADO]),
            InteraccionMatch.archivada == False,
            InteraccionMatch.restaurada_manualmente == False,
            OfertaPasantia.estado != EstadoOferta.ACTIVA,
            OfertaPasantia.fecha_cierre.isnot(None),
            OfertaPasantia.fecha_cierre <= limite,
        )
        .all()
    )
    if not candidatas:
        return
    for interaccion in candidatas:
        interaccion.archivada = True
    db.commit()

def _campos_oferta_extendidos(o):
    # Campos "extra" de la oferta que la empresa puede completar (todos opcionales),
    # compartidos entre /mis-ofertas, /mis-intereses y /no-me-interesan para que el
    # alumno vea la misma información en las tres vistas.
    return {
        "franja_horaria_trabajo": o.franja_horaria_trabajo.value,
        "porcentaje_minimo_materias": o.porcentaje_minimo_materias,
        "promedio_minimo": o.promedio_minimo,
        "anio_carrera_minimo": o.anio_carrera_minimo,
        "habilidades_deseadas": o.habilidades_deseadas,
        # Beneficios y perfil buscado (2026-08-15, Ronda 34) — antes
        # `beneficios` vivía en el perfil de la empresa, ver
        # app/models/empresas.py. `prompt_perfil_buscado` es informativo acá
        # (el alumno no puede "cumplirlo" ni "no cumplirlo", solo entender
        # qué está buscando la empresa) — la IA lo usa aparte para sumar a
        # la matcheabilidad, ver app/services/matcheabilidad.py.
        "beneficios": o.beneficios,
        "prompt_perfil_buscado": o.prompt_perfil_buscado,
        # Experiencia laboral previa deseada (auditoría 2026-08-27) — antes
        # solo se usaba para armar el prompt de matcheabilidad IA (ver
        # app/services/matcheabilidad.py), nunca se le mostraba al alumno
        # qué pidió la empresa acá (pedido de Gonzalo, 2026-09-13).
        "experiencia_laboral_deseada_modo": o.experiencia_laboral_deseada_modo.value,
        "experiencia_laboral_deseada_detalle": o.experiencia_laboral_deseada_detalle,
        "duracion_meses": o.duracion_meses,
        "fecha_egreso_tipo": o.fecha_egreso_tipo.value if o.fecha_egreso_tipo else None,
        "fecha_egreso_referencia": o.fecha_egreso_referencia,
        "universidades_aceptadas": [u.universidad for u in o.universidades],
        # Ver claude/diseno-filtros-alumno.md, pedido de Gonzalo del
        # 2026-08-13: si/cómo la empresa pide carta de presentación para
        # esta oferta (no_incluida/optativa/obligatoria).
        "carta_presentacion_modo": o.carta_presentacion_modo.value,
        # Preguntas de la empresa (Ronda 94), sin la respuesta esperada: el
        # rookee no tiene que saber qué quiere escuchar la empresa.
        "preguntas_aplicar": preguntas_service.para_rookee(o),
        # Fechas pedidas por Gonzalo el 2026-08-13 (ver
        # claude/diseno-filtros-alumno.md): cuándo se publicó la oferta, y
        # cuándo la empresa cambió su estado por última vez (None = nunca
        # cambió desde que se publicó).
        "fecha_publicacion": o.fecha_publicacion,
        "fecha_ultimo_cambio_estado": o.fecha_ultimo_cambio_estado,
        # Programa de pasantías (Ronda 89): los perfiles van en `perfiles`.
        "es_programa": o.es_programa,
    }

# --- CV automático (Fase A, ver claude/diseno-cv-automatico.md) --------------
# Directorio local donde se guardan los PDFs subidos. En este entorno de
# desarrollo no hay almacenamiento en la nube conectado todavía (mismo
# criterio que verificacion.py con el envío de mails/SMS) — se guarda en
# disco, al lado del proyecto, y se agrega a .gitignore.
DIRECTORIO_CVS = carpeta("uploads_cvs")
TAMANO_MAXIMO_CV_BYTES = 5 * 1024 * 1024  # 5 MB, generoso para un CV en PDF

# Certificados de habilidades/idiomas (pedido de Gonzalo, 2026-08-13, ver
# claude/roadmap-pendientes.md "Verificación de idiomas/habilidades vía
# certificados") — mismo criterio de storage que los CVs: PDF en disco local,
# directorio separado y también gitignored.
DIRECTORIO_CERTIFICADOS = carpeta("uploads_certificados")
TAMANO_MAXIMO_CERTIFICADO_BYTES = 5 * 1024 * 1024  # 5 MB, mismo tope que el CV

# --- Foto de perfil (Fase B1 del CV automático, ver claude/diseno-cv-automatico.md
# §2.3) — mismo criterio de storage que el CV: disco local, directorio
# gitignored aparte. A diferencia del CV, acá se aceptan solo imágenes, y el
# tope de tamaño es más chico (una foto de perfil no necesita pesar tanto
# como un PDF con texto/formato).
DIRECTORIO_FOTOS = carpeta("uploads_fotos")
TAMANO_MAXIMO_FOTO_BYTES = 3 * 1024 * 1024  # 3 MB
EXTENSIONES_FOTO_PERMITIDAS = (".jpg", ".jpeg", ".png")

# Constancia de alumno regular (2026-09-14, pedido de Gonzalo — fallback de
# verificación de estudiante para emails personales, ver
# app/services/verificacion_dominio.py). Mismo criterio de storage que el
# resto: disco local, directorio gitignored aparte. Acepta PDF o imagen,
# mismo tope que un certificado.
DIRECTORIO_CONSTANCIAS = carpeta("uploads_constancias")
TAMANO_MAXIMO_CONSTANCIA_BYTES = 5 * 1024 * 1024  # 5 MB
EXTENSIONES_CONSTANCIA_PERMITIDAS = (".pdf", ".jpg", ".jpeg", ".png")

@router.get("/mi-perfil", response_model=AlumnoPerfilOutput)
def ver_mi_perfil(alumno: Alumno = Depends(get_alumno_actual)):
    return alumno

# Facultades (aprobadas) que cubren al estudiante, para mostrar su logo junto
# al de rookee en la barra superior del panel (2026-10-29).
@router.get("/mis-facultades")
def ver_mis_facultades(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    return [
        {"id": f.id, "nombre": f.nombre, "sigla": f.sigla, "logo_url": f.logo_url}
        for f in planes.facultades_del_alumno(db, alumno)
    ]

# "Explorar empresas" (2026-08-14, pedido de Gonzalo: "puede ser que falta
# que apliques cosas? tipo el campo de buscar empresas para el alumno").
# Hasta ahora la única forma de ver el perfil de una empresa era desde un
# hilo de chat ya abierto (ver_perfil_empresa_desde_chat en
# app/routers/chat.py), lo que en la práctica significaba "solo empresas
# que ya te contactaron" — y el único "buscador de empresas" que existía
# era el filtro de texto de la pestaña Ofertas, que filtra OFERTAS por
# nombre de empresa, no deja explorar empresas en sí. Este endpoint nuevo
# lista todas las empresas verificadas (mismo criterio que el resto del
# proyecto: solo `verificada=True` es visible hacia afuera), sin depender
# de ninguna oferta ni conversación previa. Filtrado por texto queda del
# lado del frontend (mismo patrón que "Ofertas"/"Mis intereses"/etc.:
# se trae la lista completa una vez y se filtra en el cliente).
# "Cómo te ve una empresa" (2026-11-07): el perfil del rookee armado con las
# mismas funciones que el detalle del candidato de la empresa
# (_detalle_candidato + _perfil_completo_candidato), así la vista previa de
# "Mi Perfil" coincide con lo que ve una empresa de verdad. Sin búsqueda: no
# hay matcheabilidad ni carta de presentación, que dependen de cada una.
@router.get("/vista-empresa")
def vista_para_empresa(alumno: Alumno = Depends(get_alumno_actual)):
    from collections import defaultdict
    from app.routers.empresas import _detalle_candidato, _perfil_completo_candidato
    item = defaultdict(lambda: None, {"alumno": alumno})
    detalle = _detalle_candidato(item, None)
    detalle.update(_perfil_completo_candidato(alumno))
    # Como lo ve una empresa antes de contactarlo: el LinkedIn bloqueado.
    from app.services.postulaciones import ocultar_linkedin
    return ocultar_linkedin(detalle, "vista_previa")


@router.get("/empresas", response_model=list[EmpresaPerfilPublicoOutput])
def explorar_empresas(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    empresas = (
        db.query(Empresa)
        .options(selectinload(Empresa.sedes), selectinload(Empresa.redes_sociales))
        .filter(Empresa.verificada == True, Empresa.eliminada_en.is_(None), mismo_mundo(Empresa.email, es_demo(alumno.email)))
        .order_by(Empresa.nombre_comercial, Empresa.razon_social)
        .all()
    )
    # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo"): cada tarjeta del
    # buscador ya trae de una las ofertas activas a las que el alumno
    # aplica, para que abrir el perfil de la empresa (que reusa esta misma
    # data, ver abrirPerfilEmpresaDirecto en PanelAlumno.js) no dependa de un
    # segundo pedido al servidor.
    salida = []
    for empresa in empresas:
        datos = EmpresaPerfilPublicoOutput.model_validate(empresa).model_dump()
        datos["ofertas_activas"] = ofertas_activas_que_aplica_en_empresa(db, alumno, empresa.id)
        salida.append(datos)
    return salida

# Campos de texto del perfil del alumno que alimentan el prompt de IA de
# matcheabilidad (ver _entradas_texto en app/services/matcheabilidad.py) —
# si la edición no toca ninguno de estos, no hace falta recalcular nada
# (el resto de los campos, como promedio o disponible_desde, se evalúan en
# vivo en cada llamada a calcular_matcheabilidad, no están cacheados).
_CAMPOS_ALUMNO_QUE_DISPARAN_RECALCULO = {
    "habilidades", "experiencia_laboral", "otras_experiencias", "presentacion_personal", "intereses", "carrera",
    "situacion",  # Ronda 65: cambia a qué ofertas aplica
    "tipos_puesto_preferidos",  # Ronda 66, idem
    # Entradas estructuradas (2026-08-18/19) — "experiencias_laborales",
    # "educaciones", "otras_experiencias_lista" y "habilidades_lista" son las
    # que efectivamente alimentan el prompt de matcheabilidad hoy
    # (_entradas_texto en app/services/matcheabilidad.py se conectó a estas
    # listas en la ronda 40, 2026-08-20 — antes de eso seguía leyendo los
    # campos de texto libre viejos, ya deprecados/sin editar desde la UI).
    # Los campos de texto libre de la primera línea (habilidades,
    # experiencia_laboral, otras_experiencias) se dejan en el set solo por
    # las dudas de que algún alumno viejo los siga teniendo cargados y algo
    # los toque, aunque _entradas_texto ya no los lee. idiomas_lista NO se
    # agrega: "idiomas" nunca fue parte del prompt de matcheabilidad, ver
    # ese mismo archivo.
    "experiencias_laborales", "educaciones", "otras_experiencias_lista", "habilidades_lista",
}

@router.put("/mi-perfil", response_model=AlumnoPerfilOutput)
def actualizar_mi_perfil(
    datos: ActualizarAlumnoInput, background_tasks: BackgroundTasks,
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    _CAMPOS_LISTA_ESTRUCTURADA = {
        "experiencias_laborales", "educaciones", "otras_experiencias_lista", "hobbies_lista",
        "idiomas_lista", "habilidades_lista",
    }
    datos_dict = datos.model_dump(
        exclude_none=True,
        exclude={"franjas_disponibles", "modalidades_disponibles", *_CAMPOS_LISTA_ESTRUCTURADA},
    )
    situacion_anterior = alumno.situacion
    for campo, valor in datos_dict.items():
        setattr(alumno, campo, valor)
    # Estudiante / graduado (Ronda 65): se valida sobre el estado final.
    error = situacion_service.validar_situacion(alumno.situacion, alumno.fecha_egreso_estimada)
    if error:
        db.rollback()
        raise HTTPException(status_code=422, detail=error)
    situacion_service.normalizar_academico(alumno)
    alumno.tipos_puesto_preferidos = situacion_service.limpiar_tipos_buscados(alumno.situacion, alumno.tipos_puesto_preferidos)
    if alumno.situacion != situacion_anterior:
        # Cambia el documento que lo verifica (constancia ↔ título).
        alumno.estado_verificacion_estudiante = situacion_service.estado_verificacion_inicial(alumno.situacion, alumno.email)
    if datos.franjas_disponibles is not None:
        db.query(AlumnoFranjaHoraria).filter(AlumnoFranjaHoraria.alumno_id == alumno.id).delete()
        for franja in datos.franjas_disponibles:
            db.add(AlumnoFranjaHoraria(alumno_id=alumno.id, franja=franja))
    if datos.modalidades_disponibles is not None:
        db.query(AlumnoModalidad).filter(AlumnoModalidad.alumno_id == alumno.id).delete()
        for modalidad in datos.modalidades_disponibles:
            db.add(AlumnoModalidad(alumno_id=alumno.id, modalidad=modalidad))
    # Entradas estructuradas de experiencia/educación (2026-08-18, ver
    # claude/diseno-cv-automatico.md) — mismo patrón "borrar todo y volver a
    # crear" que franjas/modalidades arriba, pero acá el orden de la lista
    # que manda el frontend SÍ importa: es el orden que el alumno definió a
    # mano (no hay auto-orden por fecha), así que `orden` se reasigna según
    # la posición de cada entrada en la lista recibida.
    if datos.experiencias_laborales is not None:
        db.query(ExperienciaLaboral).filter(ExperienciaLaboral.alumno_id == alumno.id).delete()
        for i, entrada in enumerate(datos.experiencias_laborales):
            db.add(ExperienciaLaboral(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    if datos.educaciones is not None:
        db.query(EducacionAlumno).filter(EducacionAlumno.alumno_id == alumno.id).delete()
        for i, entrada in enumerate(datos.educaciones):
            db.add(EducacionAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    if datos.otras_experiencias_lista is not None:
        db.query(OtraExperienciaAlumno).filter(OtraExperienciaAlumno.alumno_id == alumno.id).delete()
        for i, entrada in enumerate(datos.otras_experiencias_lista):
            db.add(OtraExperienciaAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    if datos.hobbies_lista is not None:
        db.query(HobbyAlumno).filter(HobbyAlumno.alumno_id == alumno.id).delete()
        for i, entrada in enumerate(datos.hobbies_lista):
            db.add(HobbyAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    # Entradas estructuradas de "Idiomas"/"Habilidades" (2026-08-19) — mismo
    # patrón "borrar todo y volver a crear" que las tres de arriba.
    if datos.idiomas_lista is not None:
        db.query(IdiomaAlumno).filter(IdiomaAlumno.alumno_id == alumno.id).delete()
        for i, entrada in enumerate(datos.idiomas_lista):
            db.add(IdiomaAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    if datos.habilidades_lista is not None:
        db.query(HabilidadAlumno).filter(HabilidadAlumno.alumno_id == alumno.id).delete()
        for i, entrada in enumerate(datos.habilidades_lista):
            db.add(HabilidadAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    alumno.ultima_actualizacion = datetime.now(timezone.utc)
    db.commit(); db.refresh(alumno)
    # Se usa exclude_unset (no datos_dict, que es exclude_none) para detectar
    # el disparador: si el alumno mandó explícitamente habilidades=null (para
    # borrar el campo), igual conviene recalcular — el texto cambió (a vacío).
    campos_provistos = datos.model_dump(exclude_unset=True).keys()
    if _CAMPOS_ALUMNO_QUE_DISPARAN_RECALCULO & campos_provistos:
        # Wrapper `_bg` (recibe el id, no el objeto ni la sesión de este
        # request) — fix ronda 29, ver el comentario largo en
        # app/services/matching.py junto a los wrappers.
        background_tasks.add_task(precalcular_matcheabilidad_alumno_bg, alumno.id)
    return alumno

@router.post("/cv", response_model=SubidaCVOutput)
def subir_cv(
    archivo: UploadFile = File(...),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """Sube un CV en PDF y devuelve los campos que la IA pudo inferir, para
    que el frontend prellene el formulario de "Editar perfil" — NUNCA se
    guarda nada directo en el Alumno acá (ver claude/diseno-cv-automatico.md
    §1.5, decisión confirmada: siempre revisión manual antes de guardar).
    El PDF en sí sí se guarda (queda un registro de ArchivoCV, útil a
    futuro para Fase B de generación de CV), independientemente de si la
    IA pudo o no procesarlo."""
    if archivo.content_type != "application/pdf" and not (archivo.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF.")
    contenido = archivo.file.read()
    if len(contenido) > TAMANO_MAXIMO_CV_BYTES:
        raise HTTPException(status_code=400, detail="El archivo supera el tamaño máximo permitido (5 MB).")
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    # El CV nuevo pasa a ser el activo del alumno — los anteriores quedan
    # es_activo=False (se conservan en la base, no se borran, por si hace
    # falta el historial más adelante).
    db.query(ArchivoCV).filter(ArchivoCV.alumno_id == alumno.id, ArchivoCV.es_activo == True).update({"es_activo": False})

    os.makedirs(DIRECTORIO_CVS, exist_ok=True)
    nombre_almacenado = f"{uuid.uuid4().hex}.pdf"
    ruta_archivo = os.path.join(DIRECTORIO_CVS, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)

    try:
        texto = extraer_texto_pdf(io.BytesIO(contenido))
    except PDFSinTextoLegible as e:
        cv = ArchivoCV(
            alumno_id=alumno.id, nombre_original=archivo.filename or "cv.pdf",
            nombre_almacenado=nombre_almacenado, ruta_archivo=ruta_archivo,
            tamaño_bytes=len(contenido), es_activo=True, ia_procesado=False,
        )
        db.add(cv); db.commit(); db.refresh(cv)
        return SubidaCVOutput(
            archivo_cv_id=cv.id, nombre_original=cv.nombre_original,
            procesado=False, error=str(e), campos_sugeridos=CamposSugeridosCV(),
        )

    resultado = parsear_cv(texto)
    campos = resultado["campos"]
    cv = ArchivoCV(
        alumno_id=alumno.id, nombre_original=archivo.filename or "cv.pdf",
        nombre_almacenado=nombre_almacenado, ruta_archivo=ruta_archivo,
        tamaño_bytes=len(contenido), es_activo=True,
        ia_procesado=resultado["error"] is None,
        # No hay columnas propias para cada uno de los 13 campos sugeridos en
        # ArchivoCV (esos quedan solo en la respuesta, para el frontend) —
        # acá se guarda un resumen aprovechando las columnas ya existentes
        # del modelo, pensadas justo para esto (ver app/models/alumnos.py).
        ia_resumen_extraido=campos.get("presentacion_personal") if resultado["error"] is None else None,
        # "habilidades" pasó a ser una lista de entradas (habilidades_lista,
        # 2026-08-19) — esta columna es solo un resumen interno (no se
        # muestra en el formulario), así que se arma uniendo las
        # habilidades detectadas en un string, mismo criterio que antes.
        ia_skills_detectadas=(
            ", ".join(h["habilidad"] for h in (campos.get("habilidades_lista") or []))
            if resultado["error"] is None and campos.get("habilidades_lista") else None
        ),
        ia_fecha_procesamiento=datetime.now(timezone.utc) if resultado["error"] is None else None,
    )
    db.add(cv); db.commit(); db.refresh(cv)
    return SubidaCVOutput(
        archivo_cv_id=cv.id, nombre_original=cv.nombre_original,
        procesado=resultado["error"] is None, error=resultado["error"], campos_sugeridos=campos,
    )

@router.get("/cv/{archivo_cv_id}/descargar")
def descargar_cv(archivo_cv_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Descarga de nuevo un PDF de CV ya subido (ronda 23, pedido de Gonzalo:
    "que quede en algún lado el nombre del archivo... y al apretarlo lo
    descarga de nuevo"). Solo el propio alumno dueño del archivo puede
    descargarlo — sirve tanto para el CV activo como para cualquiera de los
    históricos (es_activo=False), aunque por ahora el panel solo muestra un
    link para el activo (ver Alumno.cv_activo)."""
    cv = db.query(ArchivoCV).filter(ArchivoCV.id == archivo_cv_id, ArchivoCV.alumno_id == alumno.id).first()
    if not cv:
        raise HTTPException(status_code=404, detail="CV no encontrado.")
    if not os.path.exists(cv.ruta_archivo):
        # No debería pasar en producción, pero en dev es fácil borrar
        # uploads_cvs/ a mano sin darse cuenta — mejor un 404 claro que un
        # 500 crudo de FileResponse.
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    return FileResponse(cv.ruta_archivo, media_type="application/pdf", filename=cv.nombre_original)

# --- Foto de perfil (Fase B1 del CV automático) -------------------------------

@router.post("/foto", response_model=SubidaFotoOutput)
def subir_foto(
    archivo: UploadFile = File(...),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """Sube la foto de perfil como archivo real, reemplazando a
    `foto_perfil_url` (que queda como estaba, sin migrar — ver
    Alumno.foto_activa en app/models/alumnos.py). Mismo patrón que
    subir_cv: solo jpg/png, tope de 3 MB, la nueva foto pasa a ser la
    activa y la anterior (si había) queda es_activo=False sin borrarse."""
    nombre = (archivo.filename or "").lower()
    if not nombre.endswith(EXTENSIONES_FOTO_PERMITIDAS):
        raise HTTPException(status_code=400, detail="Solo se aceptan imágenes JPG o PNG.")
    contenido = archivo.file.read()
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > TAMANO_MAXIMO_FOTO_BYTES:
        raise HTTPException(status_code=400, detail="La imagen supera el tamaño máximo permitido (3 MB).")

    db.query(ArchivoFoto).filter(ArchivoFoto.alumno_id == alumno.id, ArchivoFoto.es_activo == True).update({"es_activo": False})

    os.makedirs(DIRECTORIO_FOTOS, exist_ok=True)
    extension = ".jpg" if nombre.endswith((".jpg", ".jpeg")) else ".png"
    nombre_almacenado = f"{uuid.uuid4().hex}{extension}"
    ruta_archivo = os.path.join(DIRECTORIO_FOTOS, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)

    foto = ArchivoFoto(
        alumno_id=alumno.id, nombre_original=archivo.filename or "foto",
        nombre_almacenado=nombre_almacenado, ruta_archivo=ruta_archivo,
        tamaño_bytes=len(contenido), es_activo=True,
    )
    db.add(foto); db.commit(); db.refresh(foto)
    return SubidaFotoOutput(foto=foto)

@router.get("/{alumno_id}/foto")
def ver_foto_alumno(alumno_id: int, t: str = "", db: Session = Depends(get_db)):
    """Sirve la foto de perfil activa de un rookee. No pide sesión porque se usa
    como `src` de un `<img>`, pero exige la clave firmada de `Alumno.foto_url`,
    que solo recibe quien tiene permiso para ver ese perfil (app/services/fotos.py).
    Sin clave válida da 404 como si no existiera, para no revelar quién tiene foto."""
    alumno = db.query(Alumno).filter(Alumno.id == alumno_id, Alumno.eliminada_en.is_(None)).first()
    foto = alumno.foto_activa if alumno else None
    if not foto or not token_foto_valido(t, alumno.id, foto.id):
        raise HTTPException(status_code=404, detail="Foto no encontrada.")
    if not os.path.exists(foto.ruta_archivo):
        # Mismo criterio que descargar_cv: mejor un 404 claro que un 500
        # crudo de FileResponse si el archivo se borró a mano en dev.
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    media_type = "image/jpeg" if foto.ruta_archivo.lower().endswith((".jpg", ".jpeg")) else "image/png"
    return FileResponse(foto.ruta_archivo, media_type=media_type, headers={"Cache-Control": "private, max-age=86400"})

# --- CV generado — rediseño de la Ronda 68 (2026-11-04): borrador + aplicar +
# historial de versiones del CV completo. Ver la nota grande de la Ronda 68 en
# app/services/cv_generador.py. -----------------------------------------------

@router.get("/cv-generado/plantillas", response_model=list[PlantillaCVOutput])
def listar_plantillas_cv(db: Session = Depends(get_db)):
    """Plantillas ACTIVAS para el selector (tabla `plantillas_cv`, ver
    app/services/cv_biblioteca.py). Una plantilla desactivada sigue
    funcionando para los CVs que ya la tenían elegida, pero no aparece acá.
    No expone el HTML/CSS de la plantilla, solo su metadata."""
    return [
        PlantillaCVOutput(
            id=p.clave, nombre=p.nombre, descripcion=p.descripcion,
            color_default=p.color_default, fuente_default=p.fuente_default,
            fondo_default=p.fondo_default, columnas=bool(p.columnas),
        )
        for p in cv_biblioteca.listar_plantillas(db, solo_activas=True)
    ]

@router.get("/cv-generado/fuentes", response_model=list[FuenteCVOutput])
def listar_fuentes_cv(db: Session = Depends(get_db)):
    """Fuentes curadas activas para el selector de tipografía (tabla `fuentes_cv`)."""
    return [
        FuenteCVOutput(id=f.clave, nombre=f.nombre, css_stack=f.css_stack, google_fonts=f.google_fonts,
                       css_stack_titulos=f.css_stack_titulos)
        for f in cv_biblioteca.listar_fuentes(db, solo_activas=True)
    ]

def _cv_generado_a_output(cv, alumno) -> CVGeneradoOutput:
    estado = estado_aplicado(cv)
    secciones = [
        SeccionCVGeneradoOutput(
            clave_seccion=clave, modo=s["modo"], texto=s["texto"],
            texto_original=texto_original_seccion(clave, alumno),
        )
        for clave, s in estado["secciones"].items()
    ]
    ultima = cv.versiones_cv[0] if cv.versiones_cv else None
    return CVGeneradoOutput(
        id=cv.id, nombre=cv.nombre, plantilla=cv.plantilla, color_acento=cv.color_acento, fuente_id=cv.fuente_id,
        color_fondo=cv.color_fondo, orden_secciones=estado["orden_secciones"],
        secciones_ocultas=estado["secciones_ocultas"], secciones=secciones,
        version_actual=ultima.numero if ultima else None, version_fecha=ultima.creado_en if ultima else None,
        tiene_pdf=bool(cv.ruta_pdf), pdf_generado_en=cv.pdf_generado_en,
    )

def _version_a_output(v) -> VersionCVOutput:
    return VersionCVOutput(id=v.id, numero=v.numero, resumen=v.resumen, creado_en=v.creado_en, borrador=snapshot_de_version(v))

def _manejar_error_biblioteca(e: Exception):
    """PlantillaCVInexistente/FuenteCVInexistente (ver cv_biblioteca.py) se
    traducen a 400 — es una elección inválida del alumno, no un error del
    servidor."""
    if type(e).__name__ in ("PlantillaCVInexistente", "FuenteCVInexistente"):
        raise HTTPException(status_code=400, detail=str(e))
    raise e


@router.get("/cv-generado/lista", response_model=list[CVResumenOutput])
def listar_cvs_endpoint(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Todos los CVs del alumno, más nuevo editado primero — para el
    selector de la pestaña "Mi CV". Autoprovisiona el primero si el alumno
    todavía no tiene ninguno (nunca devuelve una lista vacía)."""
    cvs = listar_cvs_alumno(db, alumno)
    return [CVResumenOutput(id=cv.id, nombre=cv.nombre, plantilla=cv.plantilla, actualizado_en=cv.actualizado_en) for cv in cvs]

@router.post("/cv-generado/lista", response_model=CVGeneradoOutput, status_code=status.HTTP_201_CREATED)
def crear_cv_endpoint(datos: CrearCVInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Botón "+ Nuevo CV" — crea un CV adicional (plantilla default, texto
    del perfil, sin IA), con su "Primera versión" en el historial."""
    cv = crear_cv_generado(db, alumno, nombre=datos.nombre)
    return _cv_generado_a_output(cv, alumno)

@router.put("/cv-generado/{cv_id}/nombre", response_model=CVGeneradoOutput)
def renombrar_cv_endpoint(cv_id: int, datos: RenombrarCVInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    try:
        cv = renombrar_cv_generado(db, alumno, cv_id, datos.nombre)
    except CVGeneradoInexistente as e:
        raise HTTPException(status_code=404, detail=str(e))
    return _cv_generado_a_output(cv, alumno)

@router.delete("/cv-generado/{cv_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_cv_endpoint(cv_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Borra un CV puntual (con su historial). Se puede borrar aunque sea el
    último — la próxima vez que se entre a "Mi CV" se autoprovisiona uno."""
    try:
        eliminar_cv_generado(db, alumno, cv_id)
    except CVGeneradoInexistente as e:
        raise HTTPException(status_code=404, detail=str(e))
    return Response(status_code=status.HTTP_204_NO_CONTENT)

@router.get("/cv-generado", response_model=CVGeneradoOutput)
def ver_cv_generado(
    cv_id: int | None = Query(None, description="CV puntual a ver (ver GET .../lista) — si no se manda, el editado más recientemente."),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """Lo aplicado de un CV, con el texto del perfil de cada sección
    (`texto_original`) para que el frontend arme el borrador. Con `cv_id`
    puede dar 404 si ese CV no existe o no es del alumno."""
    try:
        cv = obtener_o_crear_cv_generado(db, alumno, cv_id=cv_id)
    except CVGeneradoInexistente as e:
        raise HTTPException(status_code=404, detail=str(e))
    return _cv_generado_a_output(cv, alumno)

@router.post("/cv-generado/vista-previa", response_class=HTMLResponse)
def vista_previa_cv_generado(
    datos: BorradorCV,
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """HTML de un borrador (o de una versión vieja que se está mirando), para
    el <iframe> de la vista previa. No guarda nada ni pasa por Playwright.
    Precarga todas las fuentes activas para que el frontend cambie
    --accent/--font-stack/fondo en vivo sobre este mismo HTML."""
    try:
        html_str = armar_vista_previa_html(db, alumno, datos.model_dump())
    except Exception as e:
        _manejar_error_biblioteca(e)
    return HTMLResponse(content=html_str)

@router.post("/cv-generado/aplicar", response_model=AplicarCVOutput)
def aplicar_cv_generado(
    datos: BorradorCV,
    cv_id: int | None = Query(None, description="CV puntual a aplicar — si no se manda, el editado más recientemente."),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """"Aplicar cambios": guarda el borrador como lo aplicado del CV y suma
    una versión al historial. 409 si no hay nada distinto de lo aplicado.
    Nunca llama a la IA ni renderiza el PDF."""
    try:
        resultado = aplicar_borrador(db, alumno, datos.model_dump(), cv_id=cv_id)
    except CVGeneradoInexistente as e:
        raise HTTPException(status_code=404, detail=str(e))
    except SinCambios as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception as e:
        _manejar_error_biblioteca(e)
    return AplicarCVOutput(
        cv_generado=_cv_generado_a_output(resultado["cv_generado"], alumno),
        version=_version_a_output(resultado["version"]),
    )

@router.get("/cv-generado/versiones", response_model=list[VersionCVOutput])
def listar_versiones_cv_endpoint(
    cv_id: int | None = Query(None, description="CV puntual — si no se manda, el editado más recientemente."),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """Historial de versiones aplicadas del CV, la más nueva primero. Cada
    una trae su estado completo (`borrador`), para verla o restaurarla."""
    try:
        versiones = listar_versiones_cv(db, alumno, cv_id=cv_id)
    except CVGeneradoInexistente as e:
        raise HTTPException(status_code=404, detail=str(e))
    return [_version_a_output(v) for v in versiones]

@router.get("/cv-generado/descargar")
def descargar_cv_generado(
    cv_id: int | None = Query(None, description="CV puntual a descargar — si no se manda, el editado más recientemente."),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """El PDF de lo aplicado (Playwright) — la única acción que lo renderiza.
    404 si `cv_id` no existe o no es del alumno."""
    try:
        resultado = descargar_pdf_cv(db, alumno, cv_id=cv_id)
    except CVGeneradoInexistente as e:
        raise HTTPException(status_code=404, detail=str(e))
    nombre_descarga = f"CV - {alumno.nombre} {alumno.apellido}.pdf"
    # Los headers HTTP van en latin-1: un nombre con tilde ("Gómez") rompía
    # el header. Va una versión ASCII de respaldo + el nombre real en UTF-8
    # (RFC 5987), que es el que usan los navegadores.
    nombre_ascii = unicodedata.normalize("NFKD", nombre_descarga).encode("ascii", "ignore").decode("ascii").replace('"', "")
    return Response(
        content=resultado["pdf_bytes"], media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=\"{nombre_ascii}\"; filename*=UTF-8''{quote(nombre_descarga)}"},
    )

def _validar_seccion_narrativa(clave: str):
    if clave not in SECCIONES_CV:
        raise HTTPException(status_code=404, detail=f"La sección '{clave}' no existe en el CV.")

@router.post("/cv-generado/secciones/{clave}/redaccion-ia", response_model=TextoIACVOutput)
def redaccion_ia_seccion_endpoint(
    clave: str, request: Request,
    alumno: Alumno = Depends(get_alumno_actual),
):
    """"Versión IA" de una sección a partir del texto del perfil. No guarda
    nada: el texto va al borrador del frontend y se guarda al aplicar."""
    _validar_seccion_narrativa(clave)
    limitar(request, "cv-ia", maximo=40, ventana_seg=600, extra=str(alumno.id))
    return TextoIACVOutput(**redactar_seccion_desde_perfil(alumno, clave))

@router.post("/cv-generado/secciones/{clave}/propuesta", response_model=TextoIACVOutput)
def propuesta_seccion_endpoint(
    clave: str, datos: PropuestaRetoqueInput, request: Request,
    alumno: Alumno = Depends(get_alumno_actual),
):
    """"Pedir un cambio": la IA reescribe el texto que el alumno ve hoy en
    esa sección según su pedido. Devuelve una propuesta que el alumno acepta
    o rechaza — no guarda nada."""
    _validar_seccion_narrativa(clave)
    limitar(request, "cv-ia", maximo=40, ventana_seg=600, extra=str(alumno.id))
    return TextoIACVOutput(**proponer_retoque(clave, datos.texto_actual, datos.instruccion))

# --- Certificados de habilidades/idiomas (pedido de Gonzalo, 2026-08-13) ----
# Mismo patrón que el bloque de CV de arriba, con dos diferencias: acá el
# alumno puede tener varios a la vez (no hay "activo" que desactivar al subir
# uno nuevo), y no pasan por ningún parseo de IA — son solo un respaldo que
# la empresa puede revisar, no alimentan el matching ni el autocompletado.

@router.post("/certificados", response_model=SubidaCertificadoOutput, status_code=201)
def subir_certificado(
    archivo: UploadFile = File(...),
    titulo: str | None = Form(None),
    tipo: str = Form(...),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """Sube un PDF de certificado (idioma, curso, habilidad, etc.) para
    respaldar lo que el alumno ya declaró en `idiomas`/`habilidades` (texto
    libre, sin verificación — ver esa idea en el roadmap). No reemplaza nada
    existente: el alumno puede acumular varios certificados distintos."""
    if tipo not in ("idioma", "habilidad"):
        raise HTTPException(status_code=400, detail="Indicá si el certificado es de un idioma o de una habilidad.")
    if archivo.content_type != "application/pdf" and not (archivo.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF.")
    contenido = archivo.file.read()
    if len(contenido) > TAMANO_MAXIMO_CERTIFICADO_BYTES:
        raise HTTPException(status_code=400, detail="El archivo supera el tamaño máximo permitido (5 MB).")
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    os.makedirs(DIRECTORIO_CERTIFICADOS, exist_ok=True)
    nombre_almacenado = f"{uuid.uuid4().hex}.pdf"
    ruta_archivo = os.path.join(DIRECTORIO_CERTIFICADOS, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)

    certificado = ArchivoCertificado(
        alumno_id=alumno.id,
        titulo=(titulo or "").strip() or None, tipo=tipo,
        nombre_original=archivo.filename or "certificado.pdf",
        nombre_almacenado=nombre_almacenado, ruta_archivo=ruta_archivo,
        tamaño_bytes=len(contenido),
    )
    db.add(certificado); db.commit(); db.refresh(certificado)
    return SubidaCertificadoOutput(certificado=certificado)

@router.get("/certificados/{certificado_id}/descargar")
def descargar_certificado(certificado_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Descarga de nuevo un certificado ya subido. Solo el propio alumno
    dueño del archivo puede descargarlo por acá — la empresa tiene su propio
    endpoint equivalente en app/routers/empresas.py, con su propio chequeo de
    que el alumno sea candidato suyo en alguna oferta."""
    certificado = db.query(ArchivoCertificado).filter(
        ArchivoCertificado.id == certificado_id, ArchivoCertificado.alumno_id == alumno.id,
    ).first()
    if not certificado:
        raise HTTPException(status_code=404, detail="Certificado no encontrado.")
    if not os.path.exists(certificado.ruta_archivo):
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    return FileResponse(certificado.ruta_archivo, media_type="application/pdf", filename=certificado.nombre_original)

@router.delete("/certificados/{certificado_id}")
def borrar_certificado(certificado_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Borra un certificado propio — a diferencia del CV (donde 'reemplazar'
    ya lo cubre subir uno nuevo, que desactiva el anterior), acá hace falta un
    borrado explícito porque pueden convivir varios al mismo tiempo."""
    certificado = db.query(ArchivoCertificado).filter(
        ArchivoCertificado.id == certificado_id, ArchivoCertificado.alumno_id == alumno.id,
    ).first()
    if not certificado:
        raise HTTPException(status_code=404, detail="Certificado no encontrado.")
    if os.path.exists(certificado.ruta_archivo):
        os.remove(certificado.ruta_archivo)
    db.delete(certificado); db.commit()
    return {"mensaje": "Certificado eliminado."}

@router.post("/constancia", response_model=SubidaConstanciaOutput, status_code=201)
def subir_constancia(
    background_tasks: BackgroundTasks,
    archivo: UploadFile = File(...),
    tipo_documento: str = Form("constancia_alumno_regular"),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    """Sube una constancia de alumno regular — fallback de verificación de
    estudiante para alumnos con email personal (2026-09-14, pedido de
    Gonzalo, ver app/services/verificacion_dominio.py). No autoverifica: deja
    la cuenta en PENDIENTE_REVISION hasta que un admin la revise a mano desde
    /admin/panel. Mismo patrón que subir_certificado, sin `es_activo` — se
    puede volver a subir sin borrar los intentos previos (ver
    Alumno.constancia_activa, que toma la más reciente).

    Ronda 65: también sirve para que un graduado suba su título, analítico o
    constancia de título en trámite (`tipo_documento`, tiene que
    corresponder a su situación), y cada documento pasa por una
    pre-revisión con IA en background (app/services/revision_documentos.py)
    que verifica sola si todo coincide, o lo deja para el admin/la facultad
    con el motivo."""
    if tipo_documento not in situacion_service.DOCUMENTOS_POR_SITUACION[alumno.situacion]:
        validos = ", ".join(situacion_service.TIPOS_DOCUMENTO[t].lower() for t in situacion_service.DOCUMENTOS_POR_SITUACION[alumno.situacion])
        raise HTTPException(status_code=400, detail=f"Con tu situación podés subir: {validos}.")
    nombre = (archivo.filename or "").lower()
    if not nombre.endswith(EXTENSIONES_CONSTANCIA_PERMITIDAS):
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF, JPG o PNG.")
    contenido = archivo.file.read()
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > TAMANO_MAXIMO_CONSTANCIA_BYTES:
        raise HTTPException(status_code=400, detail="El archivo supera el tamaño máximo permitido (5 MB).")

    os.makedirs(DIRECTORIO_CONSTANCIAS, exist_ok=True)
    extension = os.path.splitext(nombre)[1]
    nombre_almacenado = f"{uuid.uuid4().hex}{extension}"
    ruta_archivo = os.path.join(DIRECTORIO_CONSTANCIAS, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)

    constancia = ArchivoConstancia(
        alumno_id=alumno.id,
        nombre_original=archivo.filename or "constancia",
        nombre_almacenado=nombre_almacenado, ruta_archivo=ruta_archivo,
        tamaño_bytes=len(contenido), tipo_documento=tipo_documento,
        # Provisorio: la revisión con IA lo corrige con la fecha de emisión.
        vence_el=situacion_service.vencimiento_documento(tipo_documento, subido=datetime.now(timezone.utc)),
    )
    db.add(constancia)
    # Todo documento nuevo se revisa, también el que renueva uno vencido o
    # por vencer (2026-12-02; antes uno ya verificado no se revisaba).
    alumno.estado_verificacion_estudiante = EstadoVerificacionEstudiante.PENDIENTE_REVISION
    alumno.verificacion_manual_vence_el = None
    db.commit(); db.refresh(constancia)
    background_tasks.add_task(revisar_documento_bg, constancia.id)
    return SubidaConstanciaOutput(constancia=constancia)

def _oferta_dict_basico(item):
    o = item["oferta"]
    return {
        "id": o.id, "titulo": o.titulo, "descripcion": o.descripcion,
        "area": o.area, "areas": programa_service.areas_de_oferta(o), "nombre_empresa": item["nombre_empresa"],
        "logo_empresa": item["logo_empresa"],
        # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo"): para que
        # el nombre de la empresa en la tarjeta sea un link clickeable
        # que abra su perfil completo (GET /chat/alumno/empresa/{id}/perfil).
        "empresa_id": o.empresa_id,
        "modalidad": o.modalidad.value, "localidad_trabajo": o.localidad_trabajo,
        "provincia_trabajo": o.provincia_trabajo, "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a, "horas_diarias": o.horas_diarias, "esquema_hibrido": o.esquema_hibrido, "horas_semanales": o.horas_semanales,
        "remuneracion_mensual": o.remuneracion_mensual,
        "remuneracion_maxima": o.remuneracion_maxima,
        "fecha_inicio_estimada": o.fecha_inicio_estimada,
        "carreras_aceptadas": item["carreras_aceptadas"],
        "estado_interaccion": item["estado_interaccion"].value if item["estado_interaccion"] else None,
        # Solo se calcula/muestra para ofertas que el alumno aplica (esta
        # lista, por diseño, ya excluye las que no aplica) — sin ninguna
        # marca de si hubo una excepción de filtro duro de por medio (ver
        # claude/diseno-matcheabilidad-ia.md §2, confirmado con Gonzalo).
        "matcheabilidad": item["matcheabilidad"],
        "matcheabilidad_explicacion": item["matcheabilidad_explicacion"],
        "matcheabilidad_detalle": item["matcheabilidad_detalle"],
        "carta_presentacion": item["carta_presentacion"],
        # Cuándo el alumno marcó por última vez que le interesaba esta
        # oferta (None si todavía no tocó "Me interesa" acá) — ver
        # claude/diseno-filtros-alumno.md, pedido de Gonzalo del
        # 2026-08-13.
        "fecha_interaccion": item["fecha_interaccion"],
        "motivo_descarte": item["motivo_descarte"],
        "comentario_descarte": item["comentario_descarte"],
        "estado_mediacion": item["estado_mediacion"],
        "estado_postulacion": item["estado_postulacion"],
        "interes_automatico": item["interes_automatico"],
        "perfiles": item.get("perfiles"),
        **_campos_oferta_extendidos(o),
    }

@router.get("/mis-ofertas")
def ver_mis_ofertas(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    if not alumno.perfil_completo:
        raise HTTPException(status_code=400, detail="Completá tu perfil para ver ofertas.")
    if not alumno.email_verificado:
        raise HTTPException(status_code=403, detail="Verificá tu email para activar tu perfil y ver ofertas.")
    # Devuelve también las ya respondidas: PanelAlumno.js (ofertasDisponibles)
    # las saca de "Pendientes" y las muestra en "Activas".
    resultados = get_ofertas_para_alumno(db, alumno, incluir_descartadas=True)
    salida = [_oferta_dict_basico(item) for item in resultados]
    return {"total": len(salida), "ofertas": salida}

# Página standalone de una oferta puntual (2026-08-16, pedido de Gonzalo):
# desde el perfil de una empresa (ver "Ofertas activas a las que aplicás" en
# EmpresaPerfilPublicoOutput), cada oferta ahora es un link que abre esta
# vista en una pestaña nueva, con las mismas acciones de "Me interesa"/"No me
# interesa" que la lista principal. Reusa get_ofertas_para_alumno (que ya
# filtra a las ofertas que el alumno aplica) en vez de un query directo por
# id, así la respuesta es exactamente la misma forma que ver_mis_ofertas —
# nunca expone una oferta a la que el alumno no aplica. incluir_descartadas=True
# por el mismo motivo que ver_mis_ofertas de arriba.
@router.get("/mis-ofertas/{oferta_id}")
def ver_oferta_individual(oferta_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    if not alumno.perfil_completo:
        raise HTTPException(status_code=400, detail="Completá tu perfil para ver ofertas.")
    if not alumno.email_verificado:
        raise HTTPException(status_code=403, detail="Verificá tu email para activar tu perfil y ver ofertas.")
    resultados = get_ofertas_para_alumno(db, alumno, incluir_descartadas=True)
    item = next((r for r in resultados if r["oferta"].id == oferta_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    return _oferta_dict_basico(item)

@router.get("/ofertas/{oferta_id}/seccion")
def seccion_de_oferta(oferta_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """En qué pestaña del panel está una oferta, para que una notificación o un
    mail lleven hasta ella (`?oferta=<id>` en PanelAlumno.js). Sigue los mismos
    criterios que las listas: si no aparece en ninguna, 404."""
    interaccion = db.query(InteraccionMatch).filter(
        InteraccionMatch.alumno_id == alumno.id,
        InteraccionMatch.oferta_id == oferta_id,
        InteraccionMatch.estado.in_([EstadoInteraccion.INTERESADO, EstadoInteraccion.DESCARTADO]),
    ).first()
    if interaccion:
        if interaccion.oferta.estado in ESTADOS_CERRADOS:
            return {"vista": "historicas"}
        if alumno_cumple_requisitos_oferta(db, alumno, interaccion.oferta):
            return {"vista": "intereses" if interaccion.estado == EstadoInteraccion.INTERESADO else "no-interesan"}
    elif alumno.perfil_completo and alumno.email_verificado and any(
        r["oferta"].id == oferta_id for r in get_ofertas_para_alumno(db, alumno)
    ):
        return {"vista": "ofertas"}
    raise HTTPException(status_code=404, detail="Oferta no encontrada.")

def _dias_para_archivado_automatico(o):
    # Solo tiene sentido para ofertas ya no-activas, con fecha_cierre seteada
    # (ver cambiar_estado_oferta en app/routers/empresas.py) — cuántos días
    # faltan para que el barrido automático la mande sola a "Históricas",
    # para que el frontend pueda mostrar algo tipo "se archiva en 12 días"
    # si quiere. None si la oferta sigue activa (no aplica) o si por algún
    # motivo no tiene fecha_cierre cargada.
    if o.estado == EstadoOferta.ACTIVA or not o.fecha_cierre:
        return None
    fecha_cierre = o.fecha_cierre
    if fecha_cierre.tzinfo is None:
        # SQLite (usado en tests) no preserva el offset de un DateTime(timezone=True)
        # y lo devuelve naive al releerlo — en Postgres (producción) esto no pasa.
        # Se asume UTC, que es como se guardó siempre (datetime.now(timezone.utc)).
        fecha_cierre = fecha_cierre.replace(tzinfo=timezone.utc)
    limite = fecha_cierre + timedelta(days=UMBRAL_DIAS_AUTO_ARCHIVADO)
    restantes = (limite - datetime.now(timezone.utc)).days
    return max(restantes, 0)

# --- ¿Seguís buscando? (Ronda 75, anti-ghosting) -----------------------------

@router.put("/estado-busqueda")
def cambiar_estado_busqueda(datos: EstadoBusquedaInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    postulaciones.fijar_estado_busqueda(alumno, datos.estado)
    db.commit()
    return {"estado_busqueda": alumno.estado_busqueda.value}


@router.post("/tipos-puesto/dejar")
def dejar_tipo_puesto(datos: DejarTipoPuestoInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Saca un tipo de puesto de los que busca (2026-11-23). Sin preferencia
    guardada busca todos, así que se parte de todos los que le corresponden.
    No deja la lista vacía: vacía quiere decir "todos"."""
    from app.services.situacion import limpiar_tipos_buscados
    from app.services.tipo_puesto import TIPOS_PUESTO
    actuales = limpiar_tipos_buscados(alumno.situacion, alumno.tipos_puesto_preferidos or list(TIPOS_PUESTO))
    if datos.tipo in actuales:
        nuevos = [t for t in actuales if t != datos.tipo]
        if not nuevos:
            raise HTTPException(status_code=409, detail="Es el único tipo de puesto que buscás. Cambialo desde Mi Perfil.")
        alumno.tipos_puesto_preferidos = nuevos
        db.commit()
    return {"tipos_puesto_preferidos": alumno.tipos_puesto_preferidos}


@router.put("/interes-automatico")
def configurar_interes_automatico(datos: InteresAutomaticoInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    alumno.interes_auto_activo = datos.activo
    alumno.interes_auto_sueldo_minimo = datos.sueldo_minimo
    alumno.interes_auto_matcheabilidad_minima = datos.matcheabilidad_minima
    alumno.interes_auto_filtros = datos.filtros.model_dump()
    db.commit()
    return {"activo": alumno.interes_auto_activo}


@router.post("/seguis-buscando")
def responder_seguis_buscando(datos: SeguisBuscandoInput, request: Request, db: Session = Depends(get_db)):
    """Desde el link del mail, sin sesión. El link abre una página con botones: un
    GET no puede cambiar nada, porque los filtros de correo abren los links."""
    limitar(request, "seguis-buscando", maximo=30, ventana_seg=3600)
    alumno_id = postulaciones.leer_token_seguis_buscando(datos.token)
    alumno = db.get(Alumno, alumno_id) if alumno_id else None
    if not alumno or alumno.eliminada_en:
        raise HTTPException(status_code=400, detail="Este link ya no es válido. Podés cambiarlo desde Mi Perfil.")
    postulaciones.fijar_estado_busqueda(alumno, EstadoBusqueda.ACTIVO if datos.buscando else EstadoBusqueda.NO_DISPONIBLE)
    db.commit()
    return {"estado_busqueda": alumno.estado_busqueda.value}


def _interes_automatico(db, alumno, oferta, matcheabilidad):
    """Marca "Interés automático" en Aplicaciones, Descartadas y Archivadas,
    con el mismo criterio que /mis-ofertas (solo pares premium)."""
    return (
        interes_automatico.cumple_condiciones(alumno, oferta, matcheabilidad)
        and planes.es_premium_con(db, oferta.empresa, alumno, oferta=oferta)
    )


@router.get("/mis-intereses")
def ver_mis_intereses(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    from app.models.empresas import OfertaPasantia
    interacciones = (
        db.query(InteraccionMatch)
        .join(OfertaPasantia, InteraccionMatch.oferta_id == OfertaPasantia.id)
        .filter(
            InteraccionMatch.alumno_id == alumno.id,
            InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
            OfertaPasantia.estado.in_(ESTADOS_VIGENTES),
            OfertaPasantia.programa_id.is_(None),
        )
        .order_by(InteraccionMatch.fecha_ultima_accion.desc())
        .all()
    )
    datos_postulacion = postulaciones.datos_de_alumno(db, alumno.id, [i.oferta_id for i in interacciones])
    salida = []
    for i in interacciones:
        o = i.oferta
        # Desde 2026-08-13 (pedido de Gonzalo, ver claude/diseno-filtros-alumno.md,
        # actualización del mismo día): esta pestaña ya NO se filtra por
        # oferta.estado — muestra tanto activas como inactivas (mientras no
        # estén archivadas), para que el alumno pueda decidir él mismo cuándo
        # moverlas a "Históricas" (o esperar el barrido automático de los 30
        # días). Por eso el frontend necesita el filtro activas/inactivas acá
        # (ver "activa" abajo) para poder diferenciarlas.
        if not alumno_cumple_requisitos_oferta(db, alumno, o):
            continue
        resultado_match = calcular_matcheabilidad(db, alumno, o)
        salida.append({
            "oferta_id": o.id, "titulo": o.titulo, "descripcion": o.descripcion,
            "area": o.area, "areas": programa_service.areas_de_oferta(o), "carreras_aceptadas": [c.carrera for c in o.carreras],
            "nombre_empresa": o.empresa.nombre_comercial or o.empresa.razon_social,
            "logo_empresa": o.empresa.logo_url,
            # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo"): mismo
            # motivo que en /mis-ofertas — link clickeable al perfil de la
            # empresa desde esta tarjeta también.
            "empresa_id": o.empresa_id,
            "modalidad": o.modalidad.value, "localidad_trabajo": o.localidad_trabajo,
            "provincia_trabajo": o.provincia_trabajo, "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a, "horas_diarias": o.horas_diarias, "esquema_hibrido": o.esquema_hibrido, "horas_semanales": o.horas_semanales,
            "remuneracion_mensual": o.remuneracion_mensual,
            "remuneracion_maxima": o.remuneracion_maxima,
            "fecha_inicio_estimada": o.fecha_inicio_estimada,
            "estado_oferta": o.estado.value, "activa": o.estado == EstadoOferta.ACTIVA,
            "restaurada_manualmente": i.restaurada_manualmente,
            "dias_para_archivado_automatico": _dias_para_archivado_automatico(o),
            "fecha_interes": i.fecha_ultima_accion,
            # Carta de presentación que el alumno mandó al postularse (si la
            # oferta la pedía) — para que pueda revisar qué escribió.
            "carta_presentacion": i.carta_presentacion,
            # Mediación de la facultad (2026-10-28): None / pendiente /
            # aprobada / rechazada — el estudiante ve el estado en la tarjeta.
            "estado_mediacion": i.estado_mediacion,
            "estado_postulacion": postulaciones.estado_postulacion(i, o, datos_postulacion),
            "matcheabilidad": resultado_match["score"],
            "matcheabilidad_explicacion": resultado_match["explicacion"],
            "matcheabilidad_detalle": resultado_match["detalle"],
            "perfiles": resultado_match.get("perfiles"),
            "interes_automatico": _interes_automatico(db, alumno, o, resultado_match["score"]),
            **_campos_oferta_extendidos(o),
        })
    return {"total": len(salida), "intereses": salida}

@router.get("/no-me-interesan")
def ver_no_me_interesan(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    from app.models.empresas import OfertaPasantia
    interacciones = (
        db.query(InteraccionMatch)
        .join(OfertaPasantia, InteraccionMatch.oferta_id == OfertaPasantia.id)
        .filter(
            InteraccionMatch.alumno_id == alumno.id,
            InteraccionMatch.estado == EstadoInteraccion.DESCARTADO,
            OfertaPasantia.estado.in_(ESTADOS_VIGENTES),
            OfertaPasantia.programa_id.is_(None),
        )
        .order_by(InteraccionMatch.fecha_ultima_accion.desc())
        .all()
    )
    salida = []
    for i in interacciones:
        o = i.oferta
        # Mismo criterio que /mis-intereses desde 2026-08-13: ya no se filtra
        # por oferta.estado, solo por archivada — ver comentario de arriba.
        if not alumno_cumple_requisitos_oferta(db, alumno, o):
            continue
        resultado_match = calcular_matcheabilidad(db, alumno, o)
        salida.append({
            "oferta_id": o.id, "titulo": o.titulo, "descripcion": o.descripcion,
            "area": o.area, "areas": programa_service.areas_de_oferta(o), "carreras_aceptadas": [c.carrera for c in o.carreras],
            "nombre_empresa": o.empresa.nombre_comercial or o.empresa.razon_social,
            "logo_empresa": o.empresa.logo_url,
            # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo"): mismo
            # motivo que en /mis-ofertas — link clickeable al perfil de la
            # empresa desde esta tarjeta también.
            "empresa_id": o.empresa_id,
            "modalidad": o.modalidad.value, "localidad_trabajo": o.localidad_trabajo,
            "provincia_trabajo": o.provincia_trabajo, "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a, "horas_diarias": o.horas_diarias, "esquema_hibrido": o.esquema_hibrido, "horas_semanales": o.horas_semanales,
            "remuneracion_mensual": o.remuneracion_mensual,
            "remuneracion_maxima": o.remuneracion_maxima,
            "fecha_inicio_estimada": o.fecha_inicio_estimada,
            "estado_oferta": o.estado.value, "activa": o.estado == EstadoOferta.ACTIVA,
            "restaurada_manualmente": i.restaurada_manualmente,
            "dias_para_archivado_automatico": _dias_para_archivado_automatico(o),
            "motivo_descarte": i.motivo_descarte, "comentario_descarte": i.comentario_descarte,
            "fecha_descarte": i.fecha_ultima_accion,
            "matcheabilidad": resultado_match["score"],
            "matcheabilidad_explicacion": resultado_match["explicacion"],
            "matcheabilidad_detalle": resultado_match["detalle"],
            "perfiles": resultado_match.get("perfiles"),
            "interes_automatico": _interes_automatico(db, alumno, o, resultado_match["score"]),
            **_campos_oferta_extendidos(o),
        })
    return {"total": len(salida), "descartes": salida}

@router.get("/historicas")
def ver_historicas(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Pestaña "Cerradas" de Búsquedas: las búsquedas que el rookee respondió
    (aplicó o descartó) y que la empresa cerró o marcó como cubierta. Desde el
    2026-11-17 depende solo del estado que puso la empresa, no del archivado.
    No se vuelve a chequear alumno_cumple_requisitos_oferta: es un registro de
    lo que pasó, no una lista de búsquedas vigentes."""
    from app.models.empresas import OfertaPasantia
    interacciones = (
        db.query(InteraccionMatch)
        .join(OfertaPasantia, InteraccionMatch.oferta_id == OfertaPasantia.id)
        .filter(
            InteraccionMatch.alumno_id == alumno.id,
            InteraccionMatch.estado.in_([EstadoInteraccion.INTERESADO, EstadoInteraccion.DESCARTADO]),
            OfertaPasantia.estado.in_(ESTADOS_CERRADOS),
            OfertaPasantia.programa_id.is_(None),
        )
        .order_by(InteraccionMatch.fecha_ultima_accion.desc())
        .all()
    )
    datos_postulacion = postulaciones.datos_de_alumno(db, alumno.id, [i.oferta_id for i in interacciones])
    salida = []
    for i in interacciones:
        o = i.oferta
        salida.append({
            "oferta_id": o.id, "titulo": o.titulo, "descripcion": o.descripcion,
            "area": o.area, "areas": programa_service.areas_de_oferta(o), "carreras_aceptadas": [c.carrera for c in o.carreras],
            "nombre_empresa": o.empresa.nombre_comercial or o.empresa.razon_social,
            "logo_empresa": o.empresa.logo_url,
            # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo"): mismo
            # motivo que en /mis-ofertas — link clickeable al perfil de la
            # empresa desde esta tarjeta también.
            "empresa_id": o.empresa_id,
            "modalidad": o.modalidad.value, "localidad_trabajo": o.localidad_trabajo,
            "provincia_trabajo": o.provincia_trabajo, "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a, "horas_diarias": o.horas_diarias, "esquema_hibrido": o.esquema_hibrido, "horas_semanales": o.horas_semanales,
            "remuneracion_mensual": o.remuneracion_mensual,
            "remuneracion_maxima": o.remuneracion_maxima,
            "fecha_inicio_estimada": o.fecha_inicio_estimada,
            "estado_oferta": o.estado.value,
            "tipo_interaccion": i.estado.value,  # "interesado" | "descartado"
            "estado_postulacion": postulaciones.estado_postulacion(i, o, datos_postulacion),
            "motivo_descarte": i.motivo_descarte if i.estado == EstadoInteraccion.DESCARTADO else None,
            "comentario_descarte": i.comentario_descarte if i.estado == EstadoInteraccion.DESCARTADO else None,
            "fecha_ultima_accion": i.fecha_ultima_accion,
            "interes_automatico": _interes_automatico(db, alumno, o, None),
            **_campos_oferta_extendidos(o),
        })
    return {"total": len(salida), "historicas": salida}

_MENSAJES_OFERTA_NO_EDITABLE = {
    EstadoOferta.PAUSADA: "La empresa pausó esta oferta. No podés cambiar tu interés mientras esté pausada.",
    EstadoOferta.CERRADA: "Esta oferta ya fue cerrada por la empresa. No podés cambiar tu interés.",
    EstadoOferta.CUBIERTA: "La empresa ya seleccionó a otro rookee para esta oferta. No podés cambiar tu interés.",
}

def _verificar_oferta_editable(db, oferta_id):
    # El alumno puede cambiar de opinión (interés/descarte) libremente mientras
    # la búsqueda siga ACTIVA. Desde 2026-08-13 esto se generalizó a los tres
    # estados no-activa (antes solo bloqueaba CERRADA) — ninguno de los tres
    # acepta nuevas postulaciones (ver claude/diseno-filtros-alumno.md), así
    # que ninguno debería dejar cambiar el interés tampoco.
    from app.models.empresas import OfertaPasantia
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id).first()
    # Un perfil de un programa no se responde suelto: se aplica al programa.
    if not oferta or oferta.programa_id is not None:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    if oferta.estado != EstadoOferta.ACTIVA:
        raise HTTPException(status_code=400, detail=_MENSAJES_OFERTA_NO_EDITABLE[oferta.estado])
    return oferta

@router.post("/ofertas/{oferta_id}/interes")
def marcar_interes(oferta_id: int, background_tasks: BackgroundTasks, datos: MarcarInteresInput | None = None, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    oferta = _verificar_oferta_editable(db, oferta_id)
    interaccion = db.query(InteraccionMatch).filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id == oferta_id).first()
    ya_interesado = interaccion is not None and interaccion.estado == EstadoInteraccion.INTERESADO
    carta_texto = None
    if datos and datos.carta_presentacion:
        carta_texto = datos.carta_presentacion.strip() or None
    # Si ya estaba interesado, no le volvemos a exigir la carta (return
    # temprano más abajo, sin tocar nada) — la validación solo aplica a la
    # acción que efectivamente lo marca como interesado ahora.
    if not ya_interesado and oferta.carta_presentacion_modo == CartaPresentacionModo.OBLIGATORIA and not carta_texto:
        raise HTTPException(status_code=400, detail="Esta oferta requiere una carta de presentación para poder postularte.")
    # Preguntas de la empresa: obligatorias al aplicar. Si vuelve a aplicar
    # después de un descarte y ya las había contestado todas, se conservan.
    respuestas = None
    if not ya_interesado and oferta.preguntas_aplicar:
        enviadas = datos.respuestas_preguntas if datos else None
        previas = (interaccion.respuestas_preguntas or {}) if interaccion else {}
        if not enviadas and all(p["id"] in previas for p in oferta.preguntas_aplicar):
            respuestas = previas
        else:
            respuestas = preguntas_service.respuestas_validadas(oferta.preguntas_aplicar, enviadas)
    ahora = datetime.now(timezone.utc)
    if interaccion:
        if interaccion.estado == EstadoInteraccion.INTERESADO:
            return {"mensaje": "Ya marcaste interés en esta oferta."}
        estado_anterior = interaccion.estado
        interaccion.estado = EstadoInteraccion.INTERESADO
        interaccion.fecha_ultima_accion = ahora
        interaccion.fecha_aplicacion = ahora
        if carta_texto is not None:
            interaccion.carta_presentacion = carta_texto
        if respuestas is not None:
            interaccion.respuestas_preguntas = respuestas
        if estado_anterior == EstadoInteraccion.DESCARTADO:
            # El alumno había descartado esta oferta y ahora la reconsideró.
            # El motivo/comentario de descarte ya no describen su situación
            # actual — antes quedaban pegados y la empresa seguía viendo
            # "Motivo por el que no le interesa" para alguien que ya
            # aparece entre los interesados. Se limpian y, si mandó una
            # justificación de por qué cambió de opinión, se guarda aparte
            # (comentario_reconsideracion), sin mezclarla con el motivo viejo.
            interaccion.motivo_descarte = None
            interaccion.comentario_descarte = None
            interaccion.comentario_reconsideracion = datos.comentario_reconsideracion if datos else None
    else:
        estado_anterior = None
        interaccion = InteraccionMatch(
            alumno_id=alumno.id, oferta_id=oferta_id, estado=EstadoInteraccion.INTERESADO,
            carta_presentacion=carta_texto, respuestas_preguntas=respuestas,
            fecha_primera_vista=ahora, fecha_ultima_accion=ahora, fecha_aplicacion=ahora,
        )
        db.add(interaccion)
    # "¿Cómo conociste a la empresa?" — se pregunta tanto en un "Me
    # interesa" nuevo como en una reconsideración ("Me interesa después de
    # todo", ver COMO_CONOCIO_OPCIONES/modalCarta/modalReconsiderar en
    # PanelAlumno.js). El guard evita pisar una respuesta ya guardada con
    # None si por algún motivo no viene en el body.
    if datos and datos.como_conocio_empresa:
        interaccion.como_conocio_empresa = datos.como_conocio_empresa
    # "¿Por qué te interesa?" — mismo guard que arriba.
    if datos and datos.motivo_interes:
        interaccion.motivo_interes = datos.motivo_interes
    # Mediación de la facultad (2026-10-28, ver app/services/planes.py): en
    # plan tradicional, si la facultad del estudiante la tiene activada, el
    # interés queda en revisión y la empresa todavía no lo ve.
    planes.aplicar_mediacion(db, oferta.empresa, alumno, interaccion, oferta)
    # Postularse es volver a buscar (Ronda 75).
    if not postulaciones.rookee_buscando(alumno):
        postulaciones.fijar_estado_busqueda(alumno, EstadoBusqueda.ACTIVO)
    empresa_lo_ve = planes.empresa_ve_interaccion(db, oferta.empresa, alumno, interaccion, oferta)
    solicitar = False
    if alumno.estado_certificado == EstadoCertificado.PENDIENTE:
        alumno.estado_certificado = EstadoCertificado.SOLICITADO
        solicitar = True
    db.commit()
    # Aviso por mail a la empresa (2026-09-28), armado acá y enviado en
    # background. Si la facultad lo tiene en revisión, se manda recién
    # cuando lo aprueba (ver aprobar_mediacion en app/routers/facultades.py).
    if empresa_lo_ve:
        avisos.programar(background_tasks, avisos.interes_nuevo(
            db, oferta, alumno, reconsideracion=estado_anterior == EstadoInteraccion.DESCARTADO,
        ))
    elif interaccion.estado_mediacion == planes.MEDIACION_PENDIENTE and interaccion.mediacion_facultad_id:
        # La postulación espera a la facultad: se le avisa (Ronda 70).
        avisos.avisar(
            db, background_tasks, "facultad", interaccion.mediacion_facultad_id, "postulaciones_pendientes",
            f"{alumno.nombre} {alumno.apellido} aplicó a \"{oferta.titulo}\"",
            f"{oferta.empresa.nombre_comercial or oferta.empresa.razon_social} · Revisala para que la empresa vea su perfil.",
            "/panel-facultad?seccion=revisar&tipo=postulaciones", boton="Revisar",
        )
    resp = {"mensaje": "¡Interés registrado!"}
    if interaccion.estado_mediacion == planes.MEDIACION_PENDIENTE:
        resp["mensaje"] = "¡Interés registrado! Tu facultad lo va a revisar antes de que la empresa vea tu perfil."
    resp["estado_mediacion"] = interaccion.estado_mediacion
    if solicitar: resp["accion_requerida"] = "Para confirmar tu postulación necesitamos tu certificado de alumno regular. Podés subirlo desde tu perfil."
    return resp

def _avisar_descarte_preseleccionado(db: Session, background_tasks: BackgroundTasks, ofertas: list, alumno: Alumno) -> None:
    """Ronda 70: el "No me interesa" ya no le llega a la empresa por mail,
    salvo que tuviera al rookee en la preselección de esa oferta."""
    from app.models.carpetas import ShortlistOferta
    if not ofertas:
        return
    preseleccionadas = {
        oid for (oid,) in db.query(ShortlistOferta.oferta_id).filter(
            ShortlistOferta.alumno_id == alumno.id, ShortlistOferta.oferta_id.in_([o.id for o in ofertas]),
        )
    }
    nombre = f"{alumno.nombre} {alumno.apellido}"
    mails = []
    for o in ofertas:
        if o.id in preseleccionadas:
            mails += avisos.notificar(
                db, "empresa", o.empresa_id, "descarte_preseleccionado",
                f"{nombre}, que preseleccionaste, marcó \"No me interesa\"",
                f"En \"{o.titulo}\".",
                avisos.url_candidato(o.id, alumno.id), boton="Ver su perfil",
            )
    avisos.programar(background_tasks, mails)


@router.post("/ofertas/{oferta_id}/descarte")
def marcar_descarte(oferta_id: int, datos: DescartarOfertaInput, background_tasks: BackgroundTasks, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    oferta = _verificar_oferta_editable(db, oferta_id)
    interaccion = db.query(InteraccionMatch).filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id == oferta_id).first()
    ya_descartada = interaccion is not None and interaccion.estado == EstadoInteraccion.DESCARTADO
    # Solo se le avisa a la empresa si hoy puede ver a este estudiante (en
    # plan tradicional, si ya lo veía por su "Me interesa").
    empresa_lo_ve = planes.empresa_ve_interaccion(db, oferta.empresa, alumno, interaccion, oferta)
    ahora = datetime.now(timezone.utc)
    if interaccion:
        interaccion.estado = EstadoInteraccion.DESCARTADO
        interaccion.motivo_descarte = datos.motivo_descarte
        interaccion.comentario_descarte = datos.comentario
        # Si había una justificación de una reconsideración anterior ("me
        # interesa después de todo"), ya no aplica — el alumno volvió a
        # descartar la oferta. Mismo criterio que al revés en marcar_interes.
        interaccion.comentario_reconsideracion = None
        # El motivo de interés anterior tampoco aplica más.
        interaccion.motivo_interes = None
        interaccion.fecha_ultima_accion = ahora
    else:
        db.add(InteraccionMatch(alumno_id=alumno.id, oferta_id=oferta_id, estado=EstadoInteraccion.DESCARTADO, motivo_descarte=datos.motivo_descarte, comentario_descarte=datos.comentario, fecha_primera_vista=ahora, fecha_ultima_accion=ahora))
    db.commit()
    if not ya_descartada and empresa_lo_ve:
        _avisar_descarte_preseleccionado(db, background_tasks, [oferta], alumno)
    return {"mensaje": "Oferta descartada."}

@router.post("/ofertas/descarte-masivo")
def descarte_masivo(datos: DescarteMasivoInput, background_tasks: BackgroundTasks, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Descarta varias ofertas de una sola vez con el mismo motivo/comentario
    para todas (ver claude/diseno-filtros-alumno.md §2) — pensado para cuando
    el alumno filtra la lista por alguna característica y aprieta "No me
    interesa" sobre el lote filtrado/seleccionado. Mismo patrón transaccional
    que POST /empresas/ofertas/{id}/candidatos/excepcion-masiva (todo o nada:
    se valida todo ANTES de tocar nada, sin commits intermedios en el loop)."""
    from app.models.empresas import OfertaPasantia
    ofertas = db.query(OfertaPasantia).filter(OfertaPasantia.id.in_(datos.oferta_ids)).all()
    encontradas = {o.id: o for o in ofertas}
    faltantes = [oid for oid in datos.oferta_ids if oid not in encontradas]
    if faltantes:
        raise HTTPException(status_code=404, detail=f"Ofertas no encontradas: {faltantes}.")
    no_editables = [oid for oid, o in encontradas.items() if o.estado != EstadoOferta.ACTIVA]
    if no_editables:
        raise HTTPException(status_code=400, detail=f"Estas ofertas ya no aceptan cambios de interés (no están activas): {no_editables}.")

    interacciones_existentes = {
        i.oferta_id: i for i in db.query(InteraccionMatch).filter(
            InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id.in_(datos.oferta_ids),
        ).all()
    }
    ahora = datetime.now(timezone.utc)
    nuevas_descartadas = [
        encontradas[oid] for oid in dict.fromkeys(datos.oferta_ids)
        if not (oid in interacciones_existentes and interacciones_existentes[oid].estado == EstadoInteraccion.DESCARTADO)
        and planes.empresa_ve_interaccion(db, encontradas[oid].empresa, alumno, interacciones_existentes.get(oid), encontradas[oid])
    ]
    for oferta_id in datos.oferta_ids:
        interaccion = interacciones_existentes.get(oferta_id)
        if interaccion:
            interaccion.estado = EstadoInteraccion.DESCARTADO
            interaccion.motivo_descarte = datos.motivo_descarte
            interaccion.comentario_descarte = datos.comentario
            interaccion.comentario_reconsideracion = None
            interaccion.motivo_interes = None
            interaccion.fecha_ultima_accion = ahora
        else:
            db.add(InteraccionMatch(
                alumno_id=alumno.id, oferta_id=oferta_id, estado=EstadoInteraccion.DESCARTADO,
                motivo_descarte=datos.motivo_descarte, comentario_descarte=datos.comentario,
                fecha_primera_vista=ahora, fecha_ultima_accion=ahora,
            ))
    db.commit()
    _avisar_descarte_preseleccionado(db, background_tasks, nuevas_descartadas, alumno)
    return {"mensaje": f"{len(datos.oferta_ids)} ofertas descartadas.", "oferta_ids": datos.oferta_ids}

@router.put("/ofertas/{oferta_id}/motivo-descarte")
def editar_motivo_descarte(oferta_id: int, datos: EditarMotivoDescarteInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Edita el motivo/comentario de una oferta YA descartada, sin re-disparar
    ningún efecto secundario del descarte normal (no toca fechas ni manda
    notificaciones) — pedido explícito de Gonzalo: poder afinar el motivo
    más tarde, en particular el que se pre-cargó solo al descartar en bloque
    (ver claude/diseno-filtros-alumno.md §3). 400 si la interacción no está
    en estado DESCARTADO: para eso ya existen los flujos de descartar/
    reconsiderar, "editar el motivo" de algo que no fue descartado no tiene
    sentido."""
    interaccion = db.query(InteraccionMatch).filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id == oferta_id).first()
    if not interaccion:
        raise HTTPException(status_code=404, detail="No descartaste esta oferta.")
    if interaccion.estado != EstadoInteraccion.DESCARTADO:
        raise HTTPException(status_code=400, detail="Esta oferta no está descartada actualmente.")
    interaccion.motivo_descarte = datos.motivo_descarte
    interaccion.comentario_descarte = datos.comentario
    db.commit()
    return {"mensaje": "Motivo actualizado."}

@router.put("/ofertas/{oferta_id}/carta-presentacion")
def editar_carta_presentacion(oferta_id: int, datos: EditarCartaPresentacionInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Carga o edita la carta de presentación de una oferta en la que el
    alumno YA marcó interés — pensado para el caso de que la haya dejado
    vacía al aplicar (o directamente no la haya visto, si marcó "Me
    interesa" muy rápido) y quiera completarla o corregirla después desde
    "Mis intereses", sin tener que pasar de nuevo por el flujo de
    descartar/reconsiderar (ver claude/diseno-filtros-alumno.md, pedido de
    Gonzalo del 2026-08-13). 400 si la interacción no está en estado
    INTERESADO (no tiene sentido cargar una carta para algo que no
    aplicaste o ya descartaste), o si la oferta la pide como obligatoria y
    el texto viene vacío (mismo chequeo que en marcar_interes)."""
    from app.models.empresas import OfertaPasantia
    interaccion = db.query(InteraccionMatch).filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id == oferta_id).first()
    if not interaccion:
        raise HTTPException(status_code=404, detail="No marcaste interés en esta oferta.")
    if interaccion.estado != EstadoInteraccion.INTERESADO:
        raise HTTPException(status_code=400, detail="Esta oferta no está entre tus intereses actualmente.")
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id).first()
    if not oferta:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    if oferta.carta_presentacion_modo == CartaPresentacionModo.NO_INCLUIDA:
        raise HTTPException(status_code=400, detail="Esta oferta no pide carta de presentación.")
    carta_texto = datos.carta_presentacion.strip() if datos.carta_presentacion else None
    if not carta_texto and oferta.carta_presentacion_modo == CartaPresentacionModo.OBLIGATORIA:
        raise HTTPException(status_code=400, detail="Esta oferta requiere una carta de presentación para poder postularte.")
    interaccion.carta_presentacion = carta_texto
    db.commit()
    return {"mensaje": "Carta de presentación actualizada."}

@router.post("/ofertas/archivar-masivo")
def archivar_masivo(datos: ArchivarMasivoInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Mueve a mano una o varias interacciones a "Históricas" (ver
    claude/diseno-filtros-alumno.md, actualización 2026-08-13) — pensado
    para la selección + botón "Mover a históricas" en "Mis intereses"/"No
    me interesa". Solo tiene sentido para ofertas que ya no están ACTIVA
    (si sigue activa, el alumno todavía puede cambiar de opinión ahí mismo,
    no tiene sentido "archivarla"). Todo o nada, mismo patrón que
    descarte-masivo."""
    interacciones = (
        db.query(InteraccionMatch)
        .filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id.in_(datos.oferta_ids))
        .all()
    )
    encontradas = {i.oferta_id: i for i in interacciones}
    faltantes = [oid for oid in datos.oferta_ids if oid not in encontradas]
    if faltantes:
        raise HTTPException(status_code=404, detail=f"No tenés una interacción registrada con estas ofertas: {faltantes}.")
    no_validas = [
        oid for oid, i in encontradas.items()
        if i.estado not in (EstadoInteraccion.INTERESADO, EstadoInteraccion.DESCARTADO)
    ]
    if no_validas:
        raise HTTPException(status_code=400, detail=f"Estas búsquedas no están en 'Aplicaciones' ni en 'Descartadas': {no_validas}.")
    activas = [oid for oid, i in encontradas.items() if i.oferta.estado == EstadoOferta.ACTIVA]
    if activas:
        raise HTTPException(status_code=400, detail=f"Estas ofertas todavía están activas, no se pueden mover a Archivadas: {activas}.")
    for i in encontradas.values():
        i.archivada = True
        # Si la había restaurado a mano antes y ahora la vuelve a archivar,
        # ya no tiene sentido seguir protegiéndola del barrido automático —
        # queda como una nueva decisión explícita del alumno.
        i.restaurada_manualmente = False
    db.commit()
    return {"mensaje": f"{len(datos.oferta_ids)} búsquedas movidas a Archivadas.", "oferta_ids": datos.oferta_ids}

@router.post("/ofertas/restaurar-masivo")
def restaurar_masivo(datos: RestaurarMasivoInput, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Saca a mano una o varias interacciones de "Históricas" y las devuelve
    a "Mis intereses" o "No me interesa" (según su estado actual, sin
    tocarlo). Queda protegida para siempre del barrido automático de los 30
    días (ver claude/diseno-filtros-alumno.md — decisión confirmada con
    Gonzalo: "se queda para siempre"), salvo que la oferta vuelva a
    activarse y se cierre de nuevo más adelante (ver cambiar_estado_oferta
    en app/routers/empresas.py)."""
    interacciones = (
        db.query(InteraccionMatch)
        .filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id.in_(datos.oferta_ids))
        .all()
    )
    encontradas = {i.oferta_id: i for i in interacciones}
    faltantes = [oid for oid in datos.oferta_ids if oid not in encontradas]
    if faltantes:
        raise HTTPException(status_code=404, detail=f"No tenés una interacción registrada con estas ofertas: {faltantes}.")
    no_archivadas = [oid for oid, i in encontradas.items() if not i.archivada]
    if no_archivadas:
        raise HTTPException(status_code=400, detail=f"Estas búsquedas no están en Archivadas: {no_archivadas}.")
    for i in encontradas.values():
        i.archivada = False
        i.restaurada_manualmente = True
    db.commit()
    return {"mensaje": f"{len(datos.oferta_ids)} ofertas restauradas.", "oferta_ids": datos.oferta_ids}

# Las notificaciones viejas (GET /alumnos/notificaciones) se reemplazaron por /avisos (Ronda 70).
