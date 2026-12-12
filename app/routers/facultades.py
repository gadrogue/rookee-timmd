"""Panel de facultades (2026-09-25): cada facultad/bolsa de trabajo ve a SUS
estudiantes (los de su universidad y carreras), verifica quién es alumno
regular y mira las ofertas dirigidas a sus carreras.

Desde 2026-10-29 la facultad ve además el perfil completo de sus estudiantes
(lo mismo que ve una empresa, más el email; nunca DNI, teléfono ni género), el
perfil de las empresas y el detalle de cada oferta dirigida a sus carreras con
sus estudiantes que aplican (premium) o que ya se postularon (tradicional).
Todo salvo `mi-cuenta` exige que un administrador haya aprobado la cuenta."""
import os
from app.almacenamiento import carpeta
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import and_, case, distinct, exists, func, or_
from sqlalchemy.orm import Session

from app.auth_jwt import get_facultad_actual, get_facultad_admin
from app.database import get_db
from app.models.alumnos import Alumno, ArchivoCertificado
from app.models.chat import Conversacion
from app.models.empresas import Empresa, OfertaCarrera, OfertaPasantia, OfertaUniversidad
from app.models.enums import EstadoInteraccion, EstadoOferta, EstadoVerificacionEstudiante as EV
from app.models.facultades import (
    CAMPOS_DATOS_FACULTAD, ArchivoLogoFacultad, Facultad, FacultadEmpresaRestringida, aplicar_datos_facultad,
)
from app.services import equipo_facultad as equipo_fac
from pydantic import BaseModel
from app.services import programa as programa_service
from app.services import planes, tipo_puesto
from app.services.situacion import ESTUDIANTE, GRADUADO
from app.services import situacion as situacion_service
from app.schemas.auth import DatosFacultadInput
from app.services.verificacion_empresa import verificar_cuit_facultad_bg
from app.services import avisos
from app.services.matching import get_candidatos_para_oferta
from app.services import seguimiento
from app.services.demo import es_demo, mismo_mundo
from app.services import preguntas as preguntas_service
from app.models.interacciones import InteraccionMatch
from app.schemas.chat import EmpresaPerfilPublicoOutput
# Mismo armado del perfil que ve la empresa en el detalle de un candidato.
from app.routers.empresas import _calcular_edad, _perfil_completo_candidato

router = APIRouter(prefix="/facultades", tags=["Facultades"])

POR_PAGINA = 25
VERIFICADOS = (EV.VERIFICADO_AUTOMATICO, EV.VERIFICADO_MANUAL)


def facultad_aprobada(facultad: Facultad = Depends(get_facultad_actual)) -> Facultad:
    if not facultad.aprobada:
        raise HTTPException(status_code=403, detail="Tu cuenta todavía está pendiente de aprobación.")
    return facultad


def facultad_aprobada_admin(facultad: Facultad = Depends(get_facultad_admin)) -> Facultad:
    """Aprobada y la persona es administradora del equipo (Ronda 101): para la
    revisión de postulaciones y limitar el acceso de una empresa."""
    return facultad_aprobada(facultad)


def _iso(d):
    return d.isoformat() if d else None


def _alumnos_de(db: Session, f: Facultad):
    """Estudiantes que pertenecen a esta bolsa (texto exacto, como el matching)."""
    q = db.query(Alumno).filter(
        Alumno.universidad == f.universidad, Alumno.eliminada_en.is_(None),
        Alumno.email_verificado.is_(True),  # un alta sin confirmar no cuenta (2026-12-02)
        mismo_mundo(Alumno.email, es_demo(f.email)),  # demo y reales no se ven (app/services/demo.py)
    )
    if not f.todas_las_carreras:
        q = q.filter(Alumno.carrera.in_(f.nombres_carreras or [""]))
    return q


# Filtro "perfil" del panel (2026-11-03): '' = todos, 'estudiante' o
# 'graduado'. Se aplica a Resumen, Rookees, Ofertas y Postulaciones.
PERFILES = ("", ESTUDIANTE, GRADUADO)


def _validar_perfil(perfil: str) -> str:
    if perfil not in PERFILES:
        raise HTTPException(status_code=400, detail="Perfil inválido.")
    return perfil


def _filtrar_alumnos_perfil(query, perfil: str):
    return query.filter(Alumno.situacion == perfil) if perfil else query


def _filtrar_ofertas_perfil(query, perfil: str):
    """Ofertas que ve ese perfil: las dirigidas a él o a ambos."""
    if not perfil:
        return query
    propio = tipo_puesto.ESTUDIANTES if perfil == ESTUDIANTE else tipo_puesto.GRADUADOS
    return query.filter(OfertaPasantia.dirigida_a.in_((propio, tipo_puesto.AMBOS)))


def _alumno_de_o_404(db: Session, f: Facultad, alumno_id: int) -> Alumno:
    a = _alumnos_de(db, f).filter(Alumno.id == alumno_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    return a


def _cuenta(f: Facultad):
    yo = getattr(f, "usuario_actual", None)
    return {
        "id": f.id, "email": f.email,
        "todas_las_carreras": f.todas_las_carreras, "carreras": f.nombres_carreras,
        "aprobada": f.aprobada, "fecha_registro": _iso(f.fecha_registro),
        "cuit_afip_valido": f.cuit_afip_valido, "logo_url": f.logo_url,
        "mediacion_activada": f.mediacion_activada,
        # Equipo (Ronda 101): quién usa la cuenta y cuántos son.
        "usuario_actual": {
            "id": yo.id, "rol": yo.rol, "nombre": yo.nombre_completo, "es_admin": yo.es_admin,
        } if yo else None,
        "equipo_cantidad": sum(1 for u in f.usuarios if u.aceptado_en is not None),
        **{c: getattr(f, c) for c in CAMPOS_DATOS_FACULTAD},
    }


def link_registro(f: Facultad) -> str:
    """Link para difundir entre los estudiantes (Ronda 101): el registro ya
    llega con la universidad y las carreras de la facultad."""
    from app.services.email import url_frontend
    return url_frontend(f"/registro?f={f.id}")


# --- Mi cuenta ------------------------------------------------------------

@router.get("/mi-cuenta")
def mi_cuenta(f: Facultad = Depends(get_facultad_actual)):
    return _cuenta(f)


@router.get("/mi-cuenta/alcance")
def alcance(db: Session = Depends(get_db), f: Facultad = Depends(get_facultad_actual)):
    """Lo que muestra "A quién cubre" y "Cómo trabajás con rookee" en el perfil
    (Ronda 101): cuántos rookees hay en cada carrera, el link de registro y las
    empresas con acceso limitado. Sin aprobar, sin números de rookees."""
    por_carrera = None
    total = None
    if f.aprobada:
        filas = dict(
            _alumnos_de(db, f).with_entities(Alumno.carrera, func.count(Alumno.id)).group_by(Alumno.carrera).all()
        )
        nombres = f.nombres_carreras if not f.todas_las_carreras else sorted(filas, key=lambda c: -filas[c])
        por_carrera = [{"carrera": c, "rookees": filas.get(c, 0)} for c in nombres]
        if not f.todas_las_carreras:
            por_carrera.sort(key=lambda x: (-x["rookees"], x["carrera"]))
        total = sum(filas.values())
    limitadas = (
        db.query(Empresa).join(FacultadEmpresaRestringida, FacultadEmpresaRestringida.empresa_id == Empresa.id)
        .filter(FacultadEmpresaRestringida.facultad_id == f.id).order_by(FacultadEmpresaRestringida.fecha).all()
    )
    return {
        "total": total, "por_carrera": por_carrera, "link_registro": link_registro(f),
        "empresas_limitadas": [{"id": e.id, "nombre": e.nombre_comercial or e.razon_social} for e in limitadas],
    }


@router.get("/mi-cuenta/qr")
def qr_registro(f: Facultad = Depends(get_facultad_actual)):
    """El link de registro como imagen QR (PNG), para carteleras y mails."""
    import io
    import qrcode
    from fastapi.responses import Response
    img = qrcode.make(link_registro(f), box_size=12, border=2)
    salida = io.BytesIO()
    img.save(salida, format="PNG")
    nombre = f"registro-rookee-{(f.sigla or 'facultad').lower().replace(' ', '-')}.png"
    return Response(salida.getvalue(), media_type="image/png",
                    headers={"Content-Disposition": f'attachment; filename="{nombre}"'})


@router.get("/registro/{facultad_id}")
def datos_registro(facultad_id: int, db: Session = Depends(get_db)):
    """Sin sesión: lo que el registro del rookee precarga cuando llega por el
    link de una facultad (`/registro?f=`). Solo facultades aprobadas."""
    f = db.get(Facultad, facultad_id)
    if not f or not f.aprobada or f.suspendido or f.eliminada_en:
        raise HTTPException(status_code=404, detail="Facultad no encontrada.")
    return {
        "nombre": f.nombre, "sigla": f.sigla, "universidad": f.universidad,
        "todas_las_carreras": bool(f.todas_las_carreras), "carreras": f.nombres_carreras,
    }


@router.put("/mi-cuenta")
def editar_mi_cuenta(datos: DatosFacultadInput, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(get_facultad_admin)):
    """Cambiar la universidad o las carreras que cubre cambia qué estudiantes
    ve, así que la cuenta vuelve a quedar pendiente de aprobación."""
    if not datos.todas_las_carreras and not datos.carreras:
        raise HTTPException(status_code=400, detail="Elegí al menos una carrera, o indicá que cubrís todas.")
    cambio_cuit = datos.cuit != f.cuit
    volvio_a_pendiente = False
    if aplicar_datos_facultad(f, datos):
        volvio_a_pendiente = bool(f.aprobada)
        f.aprobada = False
    if cambio_cuit:
        f.cuit_afip_valido = f.cuit_razon_social_afip = f.cuit_motivo = None
    db.commit()
    if volvio_a_pendiente:
        avisos.avisar_admins(
            db, background_tasks, "facultades_por_aprobar", f"{f.nombre} cambió su universidad o sus carreras",
            "Quedó pendiente de aprobación otra vez.", avisos.url_revision_admin("facultades"), boton="Revisar",
        )
    if cambio_cuit:
        background_tasks.add_task(verificar_cuit_facultad_bg, f.id)
    return _cuenta(f)


# --- Logo (2026-09-28) -----------------------------------------------------
# Mismo patrón que subir_logo/ver_logo_empresa en app/routers/empresas.py. Se
# sube desde el registro (RegistroFacultad.js, una vez creada la cuenta) y
# desde "Perfil de la facultad". No exige cuenta aprobada.

DIRECTORIO_LOGOS = carpeta("uploads_logos")
TAMANO_MAXIMO_LOGO_BYTES = 3 * 1024 * 1024


@router.post("/logo")
def subir_logo(archivo: UploadFile = File(...), db: Session = Depends(get_db), f: Facultad = Depends(get_facultad_admin)):
    nombre = (archivo.filename or "").lower()
    if not nombre.endswith((".jpg", ".jpeg", ".png")):
        raise HTTPException(status_code=400, detail="Solo se aceptan imágenes JPG o PNG.")
    contenido = archivo.file.read()
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > TAMANO_MAXIMO_LOGO_BYTES:
        raise HTTPException(status_code=400, detail="La imagen supera el tamaño máximo permitido (3 MB).")

    db.query(ArchivoLogoFacultad).filter(
        ArchivoLogoFacultad.facultad_id == f.id, ArchivoLogoFacultad.es_activo == True,
    ).update({"es_activo": False})
    os.makedirs(DIRECTORIO_LOGOS, exist_ok=True)
    extension = ".jpg" if nombre.endswith((".jpg", ".jpeg")) else ".png"
    nombre_almacenado = f"{uuid.uuid4().hex}{extension}"
    ruta = os.path.join(DIRECTORIO_LOGOS, nombre_almacenado)
    with open(ruta, "wb") as salida:
        salida.write(contenido)
    db.add(ArchivoLogoFacultad(
        facultad_id=f.id, nombre_original=archivo.filename or "logo", nombre_almacenado=nombre_almacenado,
        ruta_archivo=ruta, tamaño_bytes=len(contenido), es_activo=True,
    ))
    db.commit(); db.refresh(f)
    return {"logo_url": f.logo_url}


@router.get("/{facultad_id}/logo")
def ver_logo(facultad_id: int, db: Session = Depends(get_db)):
    """Sin sesión (se usa como `src` de un <img>), igual que el logo de empresa."""
    f = db.query(Facultad).filter(Facultad.id == facultad_id).first()
    logo = f.logo_activo if f else None
    if not logo or not os.path.exists(logo.ruta_archivo):
        raise HTTPException(status_code=404, detail="Logo no encontrado.")
    media_type = "image/jpeg" if logo.ruta_archivo.lower().endswith((".jpg", ".jpeg")) else "image/png"
    return FileResponse(logo.ruta_archivo, media_type=media_type)


# --- Estadísticas (rediseño 2026-11-20, boceto https://claude.ai/artifact/TQhjr7fKPVq1NQcc6hym6G) ---
# Ordenadas por las preguntas de una bolsa de trabajo. Lo que pasó con cada
# aplicación sale de seguimiento.py: solo lo que sabe el rookee (nunca
# preselecciones, descartes sin comunicar, notas ni matcheabilidad).
# El período vale para las aplicaciones y lo que salió de ellas (contactos,
# elegidos, empresas, carreras); registrados y verificación son siempre el total.

PERIODOS = ("", "anio", "3m")
# Estados del seguimiento en los que la empresa se comunicó con el rookee.
_CONTACTADOS = ("escribieron", "en_entrevista", "contacto_pedido", "seleccionado")
_NO_AVANZARON = ("no_avanzo", "eligieron_otra")
DIAS_SIN_NOVEDADES = 30


def _desde_periodo(periodo: str):
    ahora = datetime.now(timezone.utc)
    if periodo == "anio":
        return ahora.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
    if periodo == "3m":
        return ahora - timedelta(days=90)
    return None


def _con_tz(d):
    return d.replace(tzinfo=timezone.utc) if d and d.tzinfo is None else d


def _mes_siguiente(ym):
    return (ym[0] + 1, 1) if ym[1] == 12 else (ym[0], ym[1] + 1)


def _meses_atras(ym, n):
    y, m = ym
    m -= n
    while m < 1:
        m += 12
        y -= 1
    return (y, m)


@router.get("/resumen")
def resumen(perfil: str = "", periodo: str = "", db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    perfil = _validar_perfil(perfil)
    if periodo not in PERIODOS:
        raise HTTPException(status_code=400, detail="Período inválido.")
    desde = _desde_periodo(periodo)
    ahora = datetime.now(timezone.utc)

    alumnos = {a.id: a for a in _filtrar_alumnos_perfil(_alumnos_de(db, f), perfil).all()}

    def contar_verif(*estados):
        return sum(1 for a in alumnos.values() if a.estado_verificacion_estudiante in estados)

    ofertas_q = _filtrar_ofertas_perfil(_ofertas_de(db, f), perfil)
    activas = ofertas_q.filter(OfertaPasantia.estado == EstadoOferta.ACTIVA).all()

    # Aplicaciones de tus rookees a ofertas de la bolsa, dentro del período.
    q = db.query(InteraccionMatch).filter(
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
        InteraccionMatch.alumno_id.in_(list(alumnos) or [0]),
        InteraccionMatch.oferta_id.in_(ofertas_q.with_entities(OfertaPasantia.id)),
    )
    if desde:
        q = q.filter(InteraccionMatch.fecha_ultima_accion >= desde)
    aplicaciones = q.all()
    seg = seguimiento.seguimiento(db, aplicaciones)

    def que_paso(i):
        return (seg.get(i.id) or {}).get("que_paso")

    def sin_novedades(i):
        fecha = _con_tz(i.fecha_ultima_accion)
        return que_paso(i) == "enviada" and fecha is not None and (ahora - fecha).days > DIAS_SIN_NOVEDADES

    por_estado: dict[str, int] = {}
    for i in aplicaciones:
        por_estado[que_paso(i)] = por_estado.get(que_paso(i), 0) + 1

    # Aplicaciones por mes: desde la primera aplicación del período (sin meses
    # vacíos antes), como mucho 12 meses, hasta el mes en curso.
    fechas = [_con_tz(i.fecha_ultima_accion) for i in aplicaciones if i.fecha_ultima_accion]
    mes_actual = (ahora.year, ahora.month)
    inicio = min(((d.year, d.month) for d in fechas), default=mes_actual)
    inicio = max(inicio, _meses_atras(mes_actual, 11))
    conteo_mes: dict[tuple, int] = {}
    for d in fechas:
        conteo_mes[(d.year, d.month)] = conteo_mes.get((d.year, d.month), 0) + 1
    por_mes, ym = [], inicio
    while ym <= mes_actual:
        por_mes.append({"anio": ym[0], "mes": ym[1], "cantidad": conteo_mes.get(ym, 0)})
        ym = _mes_siguiente(ym)

    elegidos = sorted(
        (i for i in aplicaciones if que_paso(i) == "seleccionado"),
        key=lambda i: _con_tz(seg[i.id].get("fecha")) or ahora, reverse=True,
    )

    # Empresas: las que tienen ofertas activas para tus carreras o recibieron
    # aplicaciones de tus rookees en el período.
    restringidas = {
        eid for (eid,) in db.query(FacultadEmpresaRestringida.empresa_id)
        .filter(FacultadEmpresaRestringida.facultad_id == f.id).all()
    }
    por_empresa: dict[int, dict] = {}

    def fila_empresa(e):
        if e.id not in por_empresa:
            por_empresa[e.id] = {
                "id": e.id, "nombre": e.nombre_comercial or e.razon_social, "industria": e.industria,
                "restringida": e.id in restringidas, "ofertas_activas": 0, "busquedas_pagas_activas": 0,
                "aplicaciones": 0, "contactaron": 0, "elegidos": 0, "no_avanzaron": 0, "sin_novedades": 0,
            }
        return por_empresa[e.id]
    for o in activas:
        fila = fila_empresa(o.empresa)
        fila["ofertas_activas"] += 1
        if planes.busqueda_premium(o):
            fila["busquedas_pagas_activas"] += 1
    for i in aplicaciones:
        fila, estado = fila_empresa(i.oferta.empresa), que_paso(i)
        fila["aplicaciones"] += 1
        fila["contactaron"] += estado in ("escribieron", "en_entrevista", "contacto_pedido")
        fila["elegidos"] += estado == "seleccionado"
        fila["no_avanzaron"] += estado in _NO_AVANZARON
        fila["sin_novedades"] += sin_novedades(i)
    empresas = sorted(por_empresa.values(), key=lambda x: (-x["aplicaciones"], -x["ofertas_activas"], x["nombre"].lower()))

    # Carreras: las de la bolsa (o las de tus rookees, si la cuenta toma todas).
    if f.todas_las_carreras:
        carreras = sorted({a.carrera for a in alumnos.values() if a.carrera})
    else:
        carreras = list(f.nombres_carreras or [])
    filas_carrera = {c: {"carrera": c, "rookees": 0, "verificados": 0, "aplicaciones": 0, "ofertas_activas": 0} for c in carreras}
    for o in activas:
        for c in {oc.carrera for oc in o.carreras}:
            if c in filas_carrera:
                filas_carrera[c]["ofertas_activas"] += 1
    for a in alumnos.values():
        if a.carrera in filas_carrera:
            filas_carrera[a.carrera]["rookees"] += 1
            filas_carrera[a.carrera]["verificados"] += a.estado_verificacion_estudiante in VERIFICADOS
    for i in aplicaciones:
        c = alumnos[i.alumno_id].carrera
        if c in filas_carrera:
            filas_carrera[c]["aplicaciones"] += 1
    por_carrera = sorted(filas_carrera.values(), key=lambda x: (-x["rookees"], -x["ofertas_activas"], x["carrera"]))

    por_tipo: dict[str, int] = {}
    for o in activas:
        por_tipo[o.tipo_puesto] = por_tipo.get(o.tipo_puesto, 0) + 1

    def elegido(i):
        a, o = alumnos[i.alumno_id], i.oferta
        return {
            "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido, "carrera": a.carrera,
            "oferta_id": o.id, "oferta": o.titulo,
            "empresa_id": o.empresa_id, "empresa": o.empresa.nombre_comercial or o.empresa.razon_social,
            "fecha": _iso(seg[i.id].get("fecha")),
        }

    return {
        "rookees": {
            "registrados": len(alumnos),
            "aplicaron": len({i.alumno_id for i in aplicaciones}),
            "contactados": len({i.alumno_id for i in aplicaciones if que_paso(i) in _CONTACTADOS}),
            "elegidos": len({i.alumno_id for i in elegidos}),
        },
        "aplicaciones": {"total": len(aplicaciones), "por_estado": por_estado, "por_mes": por_mes},
        "elegidos": [elegido(i) for i in elegidos],
        "empresas": empresas,
        "dias_sin_novedades": DIAS_SIN_NOVEDADES,
        "por_carrera": por_carrera,
        "ofertas_por_tipo": por_tipo,
        "verificacion": {
            "verificados": contar_verif(*VERIFICADOS),
            "pendientes": contar_verif(EV.PENDIENTE_REVISION),
            "sin_certificado": contar_verif(EV.SIN_VERIFICAR),
        },
    }


# --- Inicio y modos revisión (2026-11-09) -------------------------------------
# El Inicio de la facultad (InicioFacultad.js) es una frase, un botón y una
# credencial con lo más urgente: postulaciones que esperan su decisión (se
# aprueban solas a los DIAS_MEDIACION_APROBAR días) y documentos que la IA no
# aprobó. Cada cosa se revisa de a una en ModoRevisionFacultad.js, con los
# mismos endpoints de decisión que las listas. Las estadísticas que antes
# estaban en "Resumen" pasaron a su propia sección y siguen usando /resumen.

def _dias_desde(fecha) -> int | None:
    if not fecha:
        return None
    if fecha.tzinfo is None:
        fecha = fecha.replace(tzinfo=timezone.utc)
    return max(0, (datetime.now(timezone.utc) - fecha).days)


def _postulaciones_pendientes(db: Session, f: Facultad) -> list[InteraccionMatch]:
    """Las que esperan la decisión de esta facultad, la más vieja primero
    (es la que antes se aprueba sola)."""
    return _mediaciones_de(db, f).filter(
        InteraccionMatch.estado_mediacion == planes.MEDIACION_PENDIENTE,
    ).order_by(InteraccionMatch.fecha_ultima_accion.asc()).all()


def _documentos_pendientes(db: Session, f: Facultad) -> list[Alumno]:
    alumnos = _alumnos_de(db, f).filter(Alumno.estado_verificacion_estudiante == EV.PENDIENTE_REVISION).all()
    lejos = datetime.max.replace(tzinfo=timezone.utc)

    def subida(a):
        c = a.constancia_activa
        if not c or not c.fecha_subida:
            return lejos
        return c.fecha_subida if c.fecha_subida.tzinfo else c.fecha_subida.replace(tzinfo=timezone.utc)
    return sorted(alumnos, key=subida)


def _resumen_oferta(o: OfertaPasantia):
    e = o.empresa
    return {
        "id": o.id, "titulo": o.titulo, "estado": o.estado.value,
        "empresa_id": e.id, "empresa": e.nombre_comercial or e.razon_social, "empresa_logo_url": e.logo_url,
        "tipo_puesto": o.tipo_puesto, "horas_diarias": o.horas_diarias, "horas_semanales": o.horas_semanales,
        "modalidad": o.modalidad.value, "esquema_hibrido": o.esquema_hibrido,
        "fecha_publicacion": _iso(o.fecha_publicacion),
    }


@router.get("/inicio")
def inicio(db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    from app.services.avisos_programados import DIAS_MEDIACION_APROBAR

    hace_7 = datetime.now(timezone.utc) - timedelta(days=7)
    alumnos = _alumnos_de(db, f)
    ids = alumnos.with_entities(Alumno.id)

    pendientes = _postulaciones_pendientes(db, f)
    mas_vieja = None
    if pendientes:
        i = pendientes[0]
        espera = _dias_desde(i.fecha_ultima_accion) or 0
        mas_vieja = {
            "oferta": _resumen_oferta(i.oferta), "dias_esperando": espera,
            "dias_para_aprobarse": max(0, DIAS_MEDIACION_APROBAR - espera),
        }

    documentos = _documentos_pendientes(db, f)
    doc_mas_viejo = None
    if documentos and documentos[0].constancia_activa:
        doc_mas_viejo = _dias_desde(documentos[0].constancia_activa.fecha_subida)

    activas = _ofertas_de(db, f).filter(OfertaPasantia.estado == EstadoOferta.ACTIVA)
    ultima = activas.order_by(OfertaPasantia.fecha_publicacion.desc()).first()
    destacada = None
    if ultima:
        destacada = {
            **_resumen_oferta(ultima),
            "aplicaron": db.query(func.count(distinct(InteraccionMatch.alumno_id))).filter(
                InteraccionMatch.oferta_id == ultima.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
                InteraccionMatch.alumno_id.in_(ids),
            ).scalar() or 0,
        }

    return {
        "dias_aprobacion_automatica": DIAS_MEDIACION_APROBAR,
        "postulaciones": {
            "pendientes": len(pendientes),
            "ofertas": len({i.oferta_id for i in pendientes}),
            "mas_vieja": mas_vieja,
            "sin_revisar": len(_sin_revisar(db, f)),
        },
        "documentos": {"pendientes": len(documentos), "dias_mas_viejo": doc_mas_viejo},
        "rookees": {
            "total": alumnos.count(),
            "nuevos_7_dias": alumnos.filter(Alumno.fecha_registro >= hace_7).count(),
            "aplicaron_7_dias": db.query(func.count(distinct(InteraccionMatch.alumno_id))).filter(
                InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
                InteraccionMatch.fecha_ultima_accion >= hace_7,
                InteraccionMatch.alumno_id.in_(ids),
            ).scalar() or 0,
        },
        "ofertas": {
            "activas": activas.count(),
            "nuevas_7_dias": activas.filter(OfertaPasantia.fecha_publicacion >= hace_7).count(),
            "ultima": destacada,
        },
    }


def _ficha_revision(a: Alumno):
    """Lo que muestra la tarjeta del modo revisión antes de abrir el perfil."""
    return {
        "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido, "email": a.email,
        "carrera": a.carrera, "universidad": a.universidad, "foto_url": a.foto_url,
        "edad": _calcular_edad(a.fecha_nacimiento), "verificacion": _verificacion(a),
        "presentacion_personal": a.presentacion_personal, **_condicion(a),
    }


@router.get("/revision/postulaciones")
def cola_postulaciones(db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    from app.services.avisos_programados import DIAS_MEDIACION_APROBAR

    salida = []
    for i in _postulaciones_pendientes(db, f):
        espera = _dias_desde(i.fecha_ultima_accion) or 0
        salida.append({
            "id": i.id, **_ficha_revision(i.alumno),
            "oferta": _resumen_oferta(i.oferta), "carta_presentacion": i.carta_presentacion, "respuestas_preguntas": preguntas_service.para_facultad(i),
            "fecha_interes": _iso(i.fecha_ultima_accion),
            "dias_para_aprobarse": max(0, DIAS_MEDIACION_APROBAR - espera),
            "sin_revisar": False,
        })
    # Después, las "sin revisar" (2026-11-19): la empresa ya las ve y nadie
    # decidió. Antes el modo revisión decía "No quedan postulaciones" mientras
    # el Inicio mostraba que había. Se deciden con el endpoint de la oferta.
    for i in sorted(_sin_revisar(db, f), key=lambda x: x.fecha_ultima_accion):
        salida.append({
            "id": i.id, **_ficha_revision(i.alumno),
            "oferta": _resumen_oferta(i.oferta), "carta_presentacion": i.carta_presentacion, "respuestas_preguntas": preguntas_service.para_facultad(i),
            "fecha_interes": _iso(i.fecha_ultima_accion),
            "dias_para_aprobarse": None, "sin_revisar": True,
        })
    return {"items": salida}


@router.get("/revision/documentos")
def cola_documentos(db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    salida = []
    for a in _documentos_pendientes(db, f):
        c = a.constancia_activa
        salida.append({
            **_ficha_revision(a),
            "tiene_documento": bool(c),
            "documento_tipo": c.tipo_documento if c else None,
            "documento_nombre": c.nombre_original if c else None,
            "fecha_subida": _iso(c.fecha_subida) if c else None,
            "revision_ia_estado": c.revision_ia_estado if c else None,
            "revision_ia_detalle": c.revision_ia_detalle if c else None,
        })
    return {"items": salida}


# --- Estudiantes ----------------------------------------------------------

def _condicion(a: Alumno):
    """Condición y avance, columnas de todas las tablas de rookees de la
    facultad (2026-11-03). Un graduado tiene 100% (normalizar_academico)."""
    graduado = a.situacion == GRADUADO
    return {
        "situacion": a.situacion, "fecha_egreso": _iso(a.fecha_egreso_estimada) if graduado else None,
        "porcentaje_materias_aprobadas": 100 if graduado else a.porcentaje_materias_aprobadas,
        # El chip dice "Constancia de alumno regular vencida" (2026-12-02).
        "certificado_vencido": a.certificado_vencido,
    }


def _estudiante_fila(a: Alumno):
    c = a.constancia_activa
    return {
        "id": a.id, "nombre": a.nombre, "apellido": a.apellido, "carrera": a.carrera, "email": a.email,
        "verificacion": a.estado_verificacion_estudiante.value if a.estado_verificacion_estudiante else None,
        "tiene_constancia": bool(c), "fecha_registro": _iso(a.fecha_registro),
        # Graduados (Ronda 65): la facultad los ve y modera igual que a sus
        # estudiantes. El documento puede ser título/analítico, y trae el
        # resultado de la pre-revisión con IA.
        **_condicion(a),
        "documento_tipo": c.tipo_documento if c else None,
        "revision_ia_estado": c.revision_ia_estado if c else None,
        "revision_ia_detalle": c.revision_ia_detalle if c else None,
    }


@router.get("/estudiantes")
def listar_estudiantes(
    q: str = "", verificacion: str = "", perfil: str = "", pagina: int = Query(1, ge=1),
    db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada),
):
    query = _filtrar_alumnos_perfil(_alumnos_de(db, f), _validar_perfil(perfil))
    if q.strip():
        patron = f"%{q.strip()}%"
        query = query.filter(or_(
            Alumno.nombre.ilike(patron), Alumno.apellido.ilike(patron), Alumno.email.ilike(patron), Alumno.carrera.ilike(patron),
        ))
    if verificacion:
        try:
            query = query.filter(Alumno.estado_verificacion_estudiante == EV(verificacion))
        except ValueError:
            raise HTTPException(status_code=400, detail="Estado de verificación inválido.")
    total = query.count()
    # Constancias pendientes primero (2026-09-28: se sacó la sección aparte
    # "Verificación de estudiantes"; todo se revisa desde esta lista).
    pendientes_primero = case((Alumno.estado_verificacion_estudiante == EV.PENDIENTE_REVISION, 0), else_=1)
    filas = query.order_by(pendientes_primero, Alumno.apellido, Alumno.nombre).offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA).all()
    return {"total": total, "por_pagina": POR_PAGINA, "items": [_estudiante_fila(a) for a in filas]}


def _firmar_verificacion(f: Facultad, a: Alumno) -> None:
    """Quién del equipo tocó la verificación (Ronda 101)."""
    _, nombre = equipo_fac.firma(getattr(f, "usuario_actual", None))
    a.verificacion_fac_id, a.verificacion_fac_por = f.id, nombre
    a.verificacion_fac_estado = a.estado_verificacion_estudiante.value
    a.verificacion_fac_fecha = datetime.now(timezone.utc)


def _verificacion_por(db: Session, f: Facultad, a: Alumno):
    """"Lo verificó Ana Pérez el …": solo si fue alguien de esta facultad, el
    estado sigue siendo el que dejó y el equipo tiene más de una persona."""
    actual = a.estado_verificacion_estudiante.value if a.estado_verificacion_estudiante else None
    if a.verificacion_fac_id != f.id or not a.verificacion_fac_por or a.verificacion_fac_estado != actual:
        return None
    if equipo_fac.cantidad(db, f.id) <= 1:
        return None
    return {"nombre": a.verificacion_fac_por, "fecha": _iso(a.verificacion_fac_fecha)}


def _avisar_verificacion(background_tasks: BackgroundTasks, db: Session, a: Alumno, aprobada: bool) -> None:
    avisos.programar(background_tasks, avisos.verificacion_estudiante(db, a, aprobada=aprobada))


@router.post("/estudiantes/{alumno_id}/verificar")
def verificar_estudiante(alumno_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    a = _alumno_de_o_404(db, f, alumno_id)
    ya_verificado = a.estado_verificacion_estudiante in (EV.VERIFICADO_MANUAL, EV.VERIFICADO_AUTOMATICO)
    a.estado_verificacion_estudiante = EV.VERIFICADO_MANUAL
    a.verificacion_manual_vence_el = situacion_service.vencimiento_verificacion_manual(a)
    _firmar_verificacion(f, a)
    db.commit()
    if not ya_verificado:
        _avisar_verificacion(background_tasks, db, a, aprobada=True)
    return _estudiante_fila(a)


@router.post("/estudiantes/{alumno_id}/quitar-verificacion")
def quitar_verificacion(alumno_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    """También sirve para rechazar una constancia: el estudiante vuelve a 'sin
    verificar' y puede subir otra. Solo se le avisa por mail en ese caso
    (constancia pendiente rechazada), no al quitar una verificación."""
    a = _alumno_de_o_404(db, f, alumno_id)
    rechaza_constancia = a.estado_verificacion_estudiante == EV.PENDIENTE_REVISION
    a.estado_verificacion_estudiante = EV.SIN_VERIFICAR
    a.verificacion_manual_vence_el = None
    _firmar_verificacion(f, a)
    db.commit()
    if rechaza_constancia:
        _avisar_verificacion(background_tasks, db, a, aprobada=False)
    return _estudiante_fila(a)


@router.get("/estudiantes/{alumno_id}/constancia")
def ver_constancia(alumno_id: int, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    a = _alumno_de_o_404(db, f, alumno_id)
    c = a.constancia_activa
    if not c or not os.path.exists(c.ruta_archivo):
        raise HTTPException(status_code=404, detail="Este rookee no subió ningún documento.")
    return FileResponse(c.ruta_archivo, filename=c.nombre_original)


# Perfil completo de un estudiante (2026-10-29): el mismo contenido que ve la
# empresa en DetalleCandidatoEmpresa.js (secciones de "Mi Perfil"), más el
# email que la facultad ya veía en la lista. Sin DNI, teléfono ni género.

def _perfil_estudiante(a: Alumno):
    return {
        **_estudiante_fila(a),
        "universidad": a.universidad, "edad": _calcular_edad(a.fecha_nacimiento), "foto_url": a.foto_url,
        "porcentaje_materias_aprobadas": a.porcentaje_materias_aprobadas, "promedio": a.promedio,
        "fecha_egreso_estimada": a.fecha_egreso_estimada, "disponible_desde": a.disponible_desde,
        "tipos_puesto_preferidos": a.tipos_puesto_preferidos,
        "presentacion_personal": a.presentacion_personal, "proyectos_destacados": a.proyectos_destacados,
        "intereses": a.intereses, "referencias": a.referencias, "pretension_salarial": a.pretension_salarial,
        "franjas_disponibles": [x.value for x in a.franjas_disponibles],
        "modalidades_disponibles": [m.value for m in a.modalidades_disponibles],
        "localidad": a.localidad, "provincia": a.provincia,
        "linkedin_url": a.linkedin_url, "portfolio_url": a.portfolio_url,
        "cv": {"id": a.cv_activo.id, "nombre_original": a.cv_activo.nombre_original} if a.cv_activo else None,
        "certificados": [
            {"id": c.id, "titulo": c.titulo, "tipo": c.tipo, "nombre_original": c.nombre_original}
            for c in a.certificados
        ],
        **_perfil_completo_candidato(a, con_nacimiento=True),
    }


@router.get("/estudiantes/{alumno_id}")
def ver_estudiante(alumno_id: int, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    a = _alumno_de_o_404(db, f, alumno_id)
    return {**_perfil_estudiante(a), "aplicaciones": _aplicaciones_del_rookee(db, f, a),
            "verificacion_por": _verificacion_por(db, f, a)}


def _aplicaciones_del_rookee(db: Session, f: Facultad, a: Alumno) -> list[dict]:
    """"Sus aplicaciones" del perfil (2026-11-19): las ofertas de la bolsa a las
    que aplicó, con qué pasó (solo lo que sabe el rookee) y, si la facultad la
    tuvo en revisión, su decisión. La más reciente primero."""
    interacciones = (
        db.query(InteraccionMatch).filter(
            InteraccionMatch.alumno_id == a.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
            InteraccionMatch.oferta_id.in_(_ofertas_de(db, f).with_entities(OfertaPasantia.id)),
        ).order_by(InteraccionMatch.fecha_ultima_accion.desc()).all()
    )
    seg = seguimiento.seguimiento(db, interacciones)
    autor = equipo_fac.autoria(db, f)
    salida = []
    for i in interacciones:
        o, s = i.oferta, seg.get(i.id) or {}
        salida.append({
            "oferta": {**_resumen_oferta(o), "localidad": o.localidad_trabajo, "provincia": o.provincia_trabajo,
                       "busqueda_paga": planes.busqueda_premium(o)},
            "fecha_interes": _iso(i.fecha_ultima_accion),
            "que_paso": s.get("que_paso"), "que_paso_fecha": _iso(s.get("fecha")),
            # La decisión de ESTA facultad (la de otra no se muestra).
            "revision": i.estado_mediacion if i.mediacion_facultad_id == f.id else None,
            "revision_fecha": _iso(i.mediacion_fecha) if i.mediacion_facultad_id == f.id else None,
            "revision_por": autor(i.mediacion_por_id, i.mediacion_por_nombre) if i.mediacion_facultad_id == f.id else None,
        })
    return salida


@router.get("/estudiantes/{alumno_id}/cv")
def ver_cv_estudiante(alumno_id: int, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    cv = _alumno_de_o_404(db, f, alumno_id).cv_activo
    if not cv or not os.path.exists(cv.ruta_archivo):
        raise HTTPException(status_code=404, detail="Este rookee no cargó ningún CV.")
    return FileResponse(cv.ruta_archivo, media_type="application/pdf", filename=cv.nombre_original)


@router.get("/estudiantes/{alumno_id}/certificados/{certificado_id}")
def ver_certificado_estudiante(alumno_id: int, certificado_id: int, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    _alumno_de_o_404(db, f, alumno_id)
    c = db.query(ArchivoCertificado).filter(
        ArchivoCertificado.id == certificado_id, ArchivoCertificado.alumno_id == alumno_id,
    ).first()
    if not c or not os.path.exists(c.ruta_archivo):
        raise HTTPException(status_code=404, detail="Certificado no encontrado.")
    return FileResponse(c.ruta_archivo, media_type="application/pdf", filename=c.nombre_original)


# --- Ofertas dirigidas a la bolsa -------------------------------------------

def _ofertas_de(db: Session, f: Facultad):
    """Ofertas que apuntan a alguna de las carreras de la bolsa y aceptan su
    universidad (una oferta sin universidades listadas acepta cualquiera)."""
    q = db.query(OfertaPasantia).filter(
        OfertaPasantia.empresa.has(and_(Empresa.eliminada_en.is_(None), mismo_mundo(Empresa.email, es_demo(f.email)))),
        # Programa de pasantías (Ronda 89): la facultad ve el programa, no sus perfiles.
        OfertaPasantia.programa_id.is_(None),
        or_(
            ~exists().where(OfertaUniversidad.oferta_id == OfertaPasantia.id),
            exists().where(and_(OfertaUniversidad.oferta_id == OfertaPasantia.id, OfertaUniversidad.universidad == f.universidad)),
        )
    )
    if f.todas_las_carreras:
        return q
    return q.filter(exists().where(and_(
        OfertaCarrera.oferta_id == OfertaPasantia.id, OfertaCarrera.carrera.in_(f.nombres_carreras or [""]),
    )))


@router.get("/ofertas")
def listar_ofertas(
    estado: str = "activa", perfil: str = "", pagina: int = Query(1, ge=1),
    db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada),
):
    perfil = _validar_perfil(perfil)
    query = _filtrar_ofertas_perfil(_ofertas_de(db, f), perfil)
    if estado:
        try:
            query = query.filter(OfertaPasantia.estado == EstadoOferta(estado))
        except ValueError:
            raise HTTPException(status_code=400, detail="Estado de oferta inválido.")
    total = query.count()
    ofertas = query.order_by(OfertaPasantia.fecha_publicacion.desc()).offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA).all()
    return {"total": total, "por_pagina": POR_PAGINA, "items": _ofertas_filas(db, f, ofertas, perfil)}


def _ofertas_filas(db: Session, f: Facultad, ofertas, perfil: str = ""):
    """Filas de la tabla de ofertas (sección Ofertas y perfil de una empresa),
    con cuántos estudiantes de la facultad marcaron interés y cuántas
    postulaciones le quedan por revisar a la facultad (contando solo ese
    perfil si viene filtrado)."""
    ids = [o.id for o in ofertas] or [0]
    empresas = {e.id: e for e in db.query(Empresa).filter(Empresa.id.in_({o.empresa_id for o in ofertas} or {0})).all()}

    def contar_por_oferta(*filtros):
        return dict(
            db.query(InteraccionMatch.oferta_id, func.count(distinct(InteraccionMatch.alumno_id)))
            .filter(InteraccionMatch.oferta_id.in_(ids), InteraccionMatch.estado == EstadoInteraccion.INTERESADO, *filtros)
            .group_by(InteraccionMatch.oferta_id).all()
        )
    alumnos_ids = _filtrar_alumnos_perfil(_alumnos_de(db, f), perfil).with_entities(Alumno.id)
    interesados = contar_por_oferta(InteraccionMatch.alumno_id.in_(alumnos_ids))
    pendientes = contar_por_oferta(
        InteraccionMatch.mediacion_facultad_id == f.id, InteraccionMatch.estado_mediacion == planes.MEDIACION_PENDIENTE,
        *([InteraccionMatch.alumno_id.in_(alumnos_ids)] if perfil else []),
    )
    sin_revisar = {}
    for i in _sin_revisar(db, f, perfil, oferta_ids=[o.id for o in ofertas]):
        sin_revisar[i.oferta_id] = sin_revisar.get(i.oferta_id, 0) + 1
    return [
        {
            "id": o.id, "titulo": o.titulo, "estado": o.estado.value, "empresa_id": o.empresa_id,
            "empresa": empresas[o.empresa_id].nombre_comercial or empresas[o.empresa_id].razon_social,
            "carreras": sorted(c.carrera for c in o.carreras),
            # Las de la oferta que son de esta bolsa (2026-11-21, tabla de Ofertas).
            "carreras_facultad": sorted(
                c.carrera for c in o.carreras if f.todas_las_carreras or c.carrera in (f.nombres_carreras or [])
            ),
            "localidad": o.localidad_trabajo, "provincia": o.provincia_trabajo, "modalidad": o.modalidad.value,
            "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a, "remuneracion_mensual": o.remuneracion_mensual, "remuneracion_maxima": o.remuneracion_maxima,
            "estudiantes_interesados": interesados.get(o.id, 0),
            "postulaciones_pendientes": pendientes.get(o.id, 0),
            "postulaciones_sin_revisar": sin_revisar.get(o.id, 0),
            "fecha_publicacion": _iso(o.fecha_publicacion),
        }
        for o in ofertas
    ]


def _oferta_de_o_404(db: Session, f: Facultad, oferta_id: int) -> OfertaPasantia:
    o = _ofertas_de(db, f).filter(OfertaPasantia.id == oferta_id).first()
    if not o:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    return o


def _restringida_por(db: Session, f: Facultad, empresa_id: int) -> bool:
    return db.query(FacultadEmpresaRestringida).filter(
        FacultadEmpresaRestringida.facultad_id == f.id, FacultadEmpresaRestringida.empresa_id == empresa_id,
    ).first() is not None


def _verificacion(a: Alumno):
    return a.estado_verificacion_estudiante.value if a.estado_verificacion_estudiante else None


def _postulacion_fila(i: InteraccionMatch, f: Facultad, autor=None):
    """Una postulación ("Me interesa") en plan tradicional, vista desde el
    detalle de la oferta. `estado_mediacion` None = la empresa ya la ve sin
    que ninguna facultad haya decidido nada (mediación apagada)."""
    a = i.alumno
    return {
        "interaccion_id": i.id, "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido,
        "carrera": a.carrera, "foto_url": a.foto_url, "verificacion": _verificacion(a),
        "estado_mediacion": i.estado_mediacion,
        "la_revisa_otra_facultad": i.mediacion_facultad_id not in (None, f.id),
        "carta_presentacion": i.carta_presentacion, "respuestas_preguntas": preguntas_service.para_facultad(i), **_condicion(a),
        "fecha_interes": _iso(i.fecha_ultima_accion), "fecha_decision": _iso(i.mediacion_fecha),
        "decidio_por": autor(i.mediacion_por_id, i.mediacion_por_nombre) if autor and i.mediacion_facultad_id == f.id else None,
    }


@router.get("/ofertas/{oferta_id}")
def ver_oferta(oferta_id: int, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    """Detalle de una oferta de la bolsa (2026-10-29) con los estudiantes de
    la facultad, según el plan con el que la empresa trabaja con cada uno
    (app/services/planes.py):
      - `aplican` (premium): los que cumplen los filtros de la oferta, los
        mismos que la empresa ve en su lista de candidatos. Solo lectura: si
        la facultad no quiere que la empresa los vea, la restringe.
      - `postulaciones` (tradicional): los que marcaron "Me interesa". La
        facultad las aprueba o rechaza, tenga o no la mediación activada
        (rechazada = la empresa deja de ver al estudiante)."""
    o = _oferta_de_o_404(db, f, oferta_id)
    e = o.empresa
    premium_con = planes.evaluador_premium(db, e, o)
    alumnos = _alumnos_de(db, f)

    interesados = (
        db.query(InteraccionMatch).filter(
            InteraccionMatch.oferta_id == o.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
            InteraccionMatch.alumno_id.in_(alumnos.with_entities(Alumno.id)),
        ).order_by(InteraccionMatch.fecha_ultima_accion.asc()).all()
    )
    # Qué pasó con cada aplicación, solo lo que sabe el rookee (2026-11-19,
    # app/services/seguimiento.py).
    seg = seguimiento.seguimiento(db, interesados)
    que_paso = {i.alumno_id: seg[i.id] for i in interesados if i.id in seg}

    def con_seguimiento(fila: dict, alumno_id: int) -> dict:
        s = que_paso.get(alumno_id)
        return {**fila, "que_paso": s["que_paso"] if s else None, "que_paso_fecha": _iso(s["fecha"]) if s else None}

    candidatos = get_candidatos_para_oferta(db, o, alumnos_base=alumnos, con_matcheabilidad=False)["aplican"]
    filas_premium = {
        a.id: {
            "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido, "carrera": a.carrera,
            "foto_url": a.foto_url, "verificacion": _verificacion(a), **_condicion(a),
            "estado_interaccion": item["estado_interaccion"], "fecha_interaccion": _iso(item["fecha_interaccion"]),
        }
        for item in candidatos if premium_con(a := item["alumno"])
    }
    # Un rookee que aplicó y ya no cumple algún requisito (cambió la búsqueda
    # o su perfil) sigue apareciendo: la aplicación existe y la empresa la ve.
    for i in interesados:
        if i.alumno_id not in filas_premium and premium_con(i.alumno):
            a = i.alumno
            filas_premium[a.id] = {
                "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido, "carrera": a.carrera,
                "foto_url": a.foto_url, "verificacion": _verificacion(a), **_condicion(a),
                "estado_interaccion": EstadoInteraccion.INTERESADO.value, "fecha_interaccion": _iso(i.fecha_ultima_accion),
            }
    aplican = sorted(
        (con_seguimiento(fila, aid) for aid, fila in filas_premium.items()),
        key=lambda x: (x["apellido"] or "", x["nombre"] or ""),
    )
    autor = equipo_fac.autoria(db, f)
    postulaciones = [con_seguimiento(_postulacion_fila(i, f, autor), i.alumno_id) for i in interesados if not premium_con(i.alumno)]

    return {
        "id": o.id, "titulo": o.titulo, "descripcion": o.descripcion, "area": ", ".join(programa_service.areas_de_oferta(o)) or None, "estado": o.estado.value,
        "carreras": sorted(c.carrera for c in o.carreras),
        "universidades": sorted(u.universidad for u in o.universidades),
        "franja_horaria_trabajo": o.franja_horaria_trabajo.value, "modalidad": o.modalidad.value,
        "localidad_trabajo": o.localidad_trabajo, "provincia_trabajo": o.provincia_trabajo,
        "tipo_puesto": o.tipo_puesto, "dirigida_a": o.dirigida_a, "horas_diarias": o.horas_diarias, "esquema_hibrido": o.esquema_hibrido, 
        "horas_semanales": o.horas_semanales, "remuneracion_mensual": o.remuneracion_mensual, "remuneracion_maxima": o.remuneracion_maxima,
        "vacantes_disponibles": o.vacantes_disponibles, "fecha_inicio_estimada": _iso(o.fecha_inicio_estimada),
        "duracion_meses": o.duracion_meses, "habilidades_deseadas": o.habilidades_deseadas,
        "beneficios": o.beneficios, "prompt_perfil_buscado": o.prompt_perfil_buscado,
        "experiencia_laboral_deseada_modo": o.experiencia_laboral_deseada_modo.value,
        "experiencia_laboral_deseada_detalle": o.experiencia_laboral_deseada_detalle,
        "porcentaje_minimo_materias": o.porcentaje_minimo_materias, "promedio_minimo": o.promedio_minimo,
        "anio_carrera_minimo": o.anio_carrera_minimo,
        "fecha_egreso_tipo": o.fecha_egreso_tipo.value if o.fecha_egreso_tipo else None,
        "fecha_egreso_referencia": _iso(o.fecha_egreso_referencia),
        "carta_presentacion_modo": o.carta_presentacion_modo.value,
        "fecha_publicacion": _iso(o.fecha_publicacion),
        # Lo pago es la búsqueda (Ronda 87), no la empresa: es lo mismo que
        # usa evaluador_premium para partir las tablas de abajo.
        "busqueda_paga": planes.busqueda_premium(o),
        # Si la búsqueda le muestra el avance al rookee: la facultad ve lo mismo.
        "mostrar_avance": bool(o.mostrar_avance),
        "empresa": {
            "id": e.id, "nombre": e.nombre_comercial or e.razon_social, "logo_url": e.logo_url,
            "industria": e.industria, "restringida": _restringida_por(db, f, e.id),
        },
        "aplican": aplican,
        "postulaciones": postulaciones,
    }


def _postulacion_de_oferta_o_404(db: Session, f: Facultad, oferta_id: int, alumno_id: int) -> InteraccionMatch:
    o = _oferta_de_o_404(db, f, oferta_id)
    a = _alumno_de_o_404(db, f, alumno_id)
    i = db.query(InteraccionMatch).filter(
        InteraccionMatch.oferta_id == o.id, InteraccionMatch.alumno_id == a.id,
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
    ).first()
    if not i:
        raise HTTPException(status_code=404, detail="Postulación no encontrada.")
    if planes.es_premium_con(db, o.empresa, a, oferta=o):
        raise HTTPException(
            status_code=400,
            detail="Con este rookee la empresa usa el plan premium: no hay postulación que aprobar. Si no querés que lo vea, restringí a la empresa.",
        )
    if i.mediacion_facultad_id not in (None, f.id):
        raise HTTPException(status_code=409, detail="Esta postulación la revisa otra facultad del rookee.")
    return i


@router.post("/ofertas/{oferta_id}/postulaciones/{alumno_id}/aprobar")
def aprobar_postulacion_oferta(oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    i = _postulacion_de_oferta_o_404(db, f, oferta_id, alumno_id)
    _decidir_postulacion(db, f, i, True, background_tasks)
    return _postulacion_fila(i, f, equipo_fac.autoria(db, f))


@router.post("/ofertas/{oferta_id}/postulaciones/{alumno_id}/rechazar")
def rechazar_postulacion_oferta(oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    i = _postulacion_de_oferta_o_404(db, f, oferta_id, alumno_id)
    _decidir_postulacion(db, f, i, False, background_tasks)
    return _postulacion_fila(i, f, equipo_fac.autoria(db, f))


# --- Mediación (2026-10-28, ver app/services/planes.py) ---------------------
# Con la mediación activada, cada "Me interesa" de un estudiante de la
# facultad en una oferta de una empresa que con él funciona en plan
# tradicional queda "pendiente" hasta que alguien de la facultad lo aprueba;
# recién ahí la empresa puede ver su perfil. Rechazado = la empresa no lo ve.

class ConfigMediacionInput(BaseModel):
    mediacion_activada: bool


@router.put("/mediacion/configuracion")
def configurar_mediacion(
    datos: ConfigMediacionInput, background_tasks: BackgroundTasks,
    db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada_admin),
):
    """Desactivarla aprueba sola las que quedaron pendientes (pedido de
    Gonzalo, 2026-10-28): la empresa pasa a verlas y le llega el aviso de
    "nuevo interesado" de cada una."""
    f.mediacion_activada = datos.mediacion_activada
    pendientes = []
    if not datos.mediacion_activada:
        pendientes = _mediaciones_de(db, f).filter(InteraccionMatch.estado_mediacion == planes.MEDIACION_PENDIENTE).all()
        ahora = datetime.now(timezone.utc)
        for i in pendientes:
            i.estado_mediacion = planes.MEDIACION_APROBADA
            i.mediacion_fecha = ahora
    db.commit()
    mails = []
    for i in pendientes:
        mails += avisos.interes_nuevo(db, i.oferta, i.alumno, commit=False)
        mails += avisos.postulacion_decidida(db, i, f, aprobada=True, commit=False)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {**_cuenta(f), "aprobadas_automaticamente": len(pendientes)}


def _mediaciones_de(db: Session, f: Facultad, perfil: str = ""):
    # Solo las que siguen en "Me interesa": si el estudiante después marcó
    # "No me interesa", ya no hay nada que revisar.
    q = db.query(InteraccionMatch).filter(
        InteraccionMatch.mediacion_facultad_id == f.id,
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
    )
    if perfil:
        q = q.filter(InteraccionMatch.alumno_id.in_(db.query(Alumno.id).filter(Alumno.situacion == perfil)))
    return q


def _mediacion_fila(i: InteraccionMatch, autor=None):
    a, o = i.alumno, i.oferta
    return {
        "id": i.id, "estado": i.estado_mediacion,
        "alumno_id": a.id, "nombre": a.nombre, "apellido": a.apellido, "carrera": a.carrera, "email": a.email,
        "verificacion": a.estado_verificacion_estudiante.value if a.estado_verificacion_estudiante else None,
        "oferta_id": o.id, "oferta_titulo": o.titulo, "oferta_estado": o.estado.value,
        "empresa_id": o.empresa_id, "empresa": o.empresa.nombre_comercial or o.empresa.razon_social,
        "carta_presentacion": i.carta_presentacion, "respuestas_preguntas": preguntas_service.para_facultad(i), **_condicion(a),
        "fecha_interes": _iso(i.fecha_ultima_accion), "fecha_decision": _iso(i.mediacion_fecha),
        "decidio_por": autor(i.mediacion_por_id, i.mediacion_por_nombre) if autor else None,
    }


# "Sin revisar" (2026-11-07): postulaciones en plan tradicional de los
# rookees de la facultad que la empresa YA ve, porque nadie las revisó (la
# mediación estaba apagada cuando marcaron "Me interesa"). No son
# "pendientes" (esas la empresa todavía no las ve), pero la facultad las
# puede aceptar o rechazar igual, como desde el detalle de la oferta.
SIN_REVISAR = "sin_revisar"


def _sin_revisar(db: Session, f: Facultad, perfil: str = "", oferta_ids=None) -> list[InteraccionMatch]:
    alumnos_ids = _filtrar_alumnos_perfil(_alumnos_de(db, f), perfil).with_entities(Alumno.id)
    q = db.query(InteraccionMatch).filter(
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
        InteraccionMatch.estado_mediacion.is_(None),
        InteraccionMatch.alumno_id.in_(alumnos_ids),
        InteraccionMatch.oferta_id.in_(
            [oid for oid in oferta_ids] if oferta_ids is not None else _ofertas_de(db, f).with_entities(OfertaPasantia.id)
        ),
    )
    evaluadores = {}
    salida = []
    for i in q.all():
        e = i.oferta.empresa
        if i.oferta_id not in evaluadores:
            evaluadores[i.oferta_id] = planes.evaluador_premium(db, e, i.oferta)
        if not evaluadores[i.oferta_id](i.alumno):
            salida.append(i)
    return salida


@router.get("/mediacion")
def listar_mediaciones(
    estado: str = planes.MEDIACION_PENDIENTE, perfil: str = "", pagina: int = Query(1, ge=1),
    db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada),
):
    if estado == SIN_REVISAR:
        filas = sorted(_sin_revisar(db, f, _validar_perfil(perfil)), key=lambda i: i.fecha_ultima_accion)
        pagina_filas = filas[(pagina - 1) * POR_PAGINA: pagina * POR_PAGINA]
        return {"total": len(filas), "por_pagina": POR_PAGINA, "items": [_mediacion_fila(i, equipo_fac.autoria(db, f)) for i in pagina_filas]}
    if estado not in (planes.MEDIACION_PENDIENTE, planes.MEDIACION_APROBADA, planes.MEDIACION_RECHAZADA):
        raise HTTPException(status_code=400, detail="Estado inválido.")
    query = _mediaciones_de(db, f, _validar_perfil(perfil)).filter(InteraccionMatch.estado_mediacion == estado)
    total = query.count()
    if estado == planes.MEDIACION_PENDIENTE:
        orden = InteraccionMatch.fecha_ultima_accion.asc()
    else:
        orden = InteraccionMatch.mediacion_fecha.desc()
    filas = query.order_by(orden).offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA).all()
    return {"total": total, "por_pagina": POR_PAGINA, "items": [_mediacion_fila(i, equipo_fac.autoria(db, f)) for i in filas]}


def _mediacion_o_404(db: Session, f: Facultad, interaccion_id: int) -> InteraccionMatch:
    i = _mediaciones_de(db, f).filter(InteraccionMatch.id == interaccion_id).first()
    if not i:
        raise HTTPException(status_code=404, detail="Postulación no encontrada.")
    return i


def _decidir_postulacion(db: Session, f: Facultad, i: InteraccionMatch, aprobar: bool, background_tasks: BackgroundTasks) -> None:
    """Compartida por "Postulaciones" y el detalle de la oferta. La decisión
    queda a nombre de esta facultad (así aparece en "Postulaciones" aunque la
    mediación esté apagada) y aplicar_mediacion la respeta si el estudiante
    vuelve a marcar interés."""
    ya_visible = planes.interes_visible(i)
    i.estado_mediacion = planes.MEDIACION_APROBADA if aprobar else planes.MEDIACION_RECHAZADA
    i.mediacion_facultad_id = f.id
    i.mediacion_fecha = datetime.now(timezone.utc)
    i.mediacion_por_id, i.mediacion_por_nombre = equipo_fac.firma(getattr(f, "usuario_actual", None))
    db.commit()
    mails = avisos.postulacion_decidida(db, i, f, aprobada=aprobar)
    if aprobar and not ya_visible:
        # El aviso de "nuevo interesado" que no se le mandó a la empresa al
        # marcar "Me interesa" (ver marcar_interes en app/routers/alumnos.py).
        mails += avisos.interes_nuevo(db, i.oferta, i.alumno)
    avisos.programar(background_tasks, mails)


@router.post("/mediacion/{interaccion_id}/aprobar")
def aprobar_mediacion(interaccion_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    i = _mediacion_o_404(db, f, interaccion_id)
    _decidir_postulacion(db, f, i, True, background_tasks)
    return _mediacion_fila(i, equipo_fac.autoria(db, f))


@router.post("/mediacion/{interaccion_id}/rechazar")
def rechazar_mediacion(interaccion_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    i = _mediacion_o_404(db, f, interaccion_id)
    _decidir_postulacion(db, f, i, False, background_tasks)
    return _mediacion_fila(i, equipo_fac.autoria(db, f))


# --- Empresas restringidas (2026-10-28) --------------------------------------
# La facultad puede no permitirle el plan premium a una empresa con sus
# estudiantes: con ellos esa empresa funciona como plan tradicional. La
# empresa ve un aviso en su panel (Empresa.facultades_que_restringen).

def _ofertas_activas_por_empresa(db: Session, f: Facultad, empresa_ids) -> dict[int, list[OfertaPasantia]]:
    """Ofertas activas para las carreras de la facultad, agrupadas por empresa.
    Desde la Ronda 87 lo pago es cada búsqueda, no la empresa: la lista y el
    perfil de una empresa cuentan cuántas de esas son pagas."""
    salida: dict[int, list[OfertaPasantia]] = {}
    for o in _ofertas_de(db, f).filter(
        OfertaPasantia.empresa_id.in_(empresa_ids), OfertaPasantia.estado == EstadoOferta.ACTIVA,
    ).all():
        salida.setdefault(o.empresa_id, []).append(o)
    return salida


@router.get("/empresas")
def listar_empresas(
    q: str = "", solo_restringidas: bool = False, pagina: int = Query(1, ge=1),
    db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada),
):
    restringidas = {
        eid: fecha for eid, fecha in db.query(FacultadEmpresaRestringida.empresa_id, FacultadEmpresaRestringida.fecha)
        .filter(FacultadEmpresaRestringida.facultad_id == f.id).all()
    }
    ids_restringidas = list(restringidas) or [0]
    query = db.query(Empresa).filter(Empresa.suspendido == False, Empresa.eliminada_en.is_(None))  # noqa: E712
    if solo_restringidas:
        query = query.filter(Empresa.id.in_(ids_restringidas))
    else:
        # Las verificadas y, aunque ya no lo estén, las que la facultad restringió.
        query = query.filter(or_(Empresa.verificada == True, Empresa.id.in_(ids_restringidas)))  # noqa: E712
    if q.strip():
        patron = f"%{q.strip()}%"
        query = query.filter(or_(
            Empresa.razon_social.ilike(patron), Empresa.nombre_comercial.ilike(patron), Empresa.industria.ilike(patron),
        ))
    total = query.count()
    empresas = (
        query.order_by(func.coalesce(Empresa.nombre_comercial, Empresa.razon_social))
        .offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA).all()
    )
    ids = [e.id for e in empresas] or [0]
    activas = _ofertas_activas_por_empresa(db, f, ids)
    return {
        "total": total, "por_pagina": POR_PAGINA,
        "items": [
            {
                "id": e.id, "nombre": e.nombre_comercial or e.razon_social, "razon_social": e.razon_social,
                "industria": e.industria, "logo_url": e.logo_url,
                "ofertas_activas_dirigidas": len(activas.get(e.id, [])),
                "busquedas_pagas_activas": sum(1 for o in activas.get(e.id, []) if planes.busqueda_premium(o)),
                "restringida": e.id in restringidas, "fecha_restriccion": _iso(restringidas.get(e.id)),
            }
            for e in empresas
        ],
    }


@router.get("/empresas/{empresa_id}")
def ver_empresa(empresa_id: int, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada)):
    """Perfil de una empresa (2026-10-29): lo mismo que ve un estudiante
    (EmpresaPerfilPublicoOutput, sin datos de contacto) más su plan, si la
    facultad la restringió y todas sus ofertas dirigidas a la bolsa. Solo las
    que la facultad ya puede ver en "Empresas" o en "Ofertas"."""
    e = db.query(Empresa).filter(Empresa.id == empresa_id, Empresa.suspendido == False, Empresa.eliminada_en.is_(None)).first()  # noqa: E712
    if not e:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    ofertas = _ofertas_de(db, f).filter(OfertaPasantia.empresa_id == e.id).order_by(OfertaPasantia.fecha_publicacion.desc()).all()
    restriccion = db.query(FacultadEmpresaRestringida).filter(
        FacultadEmpresaRestringida.facultad_id == f.id, FacultadEmpresaRestringida.empresa_id == e.id,
    ).first()
    restringida = restriccion is not None
    if not (e.verificada or restringida or ofertas):
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    datos = EmpresaPerfilPublicoOutput.model_validate(e).model_dump(mode="json", exclude={"ofertas_activas"})
    pagas = sum(1 for o in ofertas if o.estado == EstadoOferta.ACTIVA and planes.busqueda_premium(o))
    return {
        **datos, "busquedas_pagas_activas": pagas, "restringida": restringida,
        "fecha_restriccion": _iso(restriccion.fecha) if restriccion else None,
        "ofertas": _ofertas_filas(db, f, ofertas),
    }


@router.post("/empresas/{empresa_id}/restringir")
def restringir_empresa(empresa_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada_admin)):
    if not db.query(Empresa).filter(Empresa.id == empresa_id).first():
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    existe = db.query(FacultadEmpresaRestringida).filter(
        FacultadEmpresaRestringida.facultad_id == f.id, FacultadEmpresaRestringida.empresa_id == empresa_id,
    ).first()
    if not existe:
        db.add(FacultadEmpresaRestringida(facultad_id=f.id, empresa_id=empresa_id))
        db.commit()
        avisos.avisar(
            db, background_tasks, "empresa", empresa_id, "cuenta",
            f"{f.sigla or f.nombre} limitó tu acceso a sus rookees",
            "Con los estudiantes y jóvenes profesionales de esa facultad tus búsquedas funcionan como gratis, "
            "aunque sean pagas: solo ves a quienes aplican, sin matcheabilidad ni chat.",
            "/panel-empresa?tab=inicio", boton="Ir a rookee",
        )
    return {"mensaje": "Acceso limitado: con tus rookees, la empresa solo ve a quienes aplican."}


@router.delete("/empresas/{empresa_id}/restringir")
def quitar_restriccion_empresa(empresa_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), f: Facultad = Depends(facultad_aprobada_admin)):
    borradas = db.query(FacultadEmpresaRestringida).filter(
        FacultadEmpresaRestringida.facultad_id == f.id, FacultadEmpresaRestringida.empresa_id == empresa_id,
    ).delete()
    db.commit()
    if borradas:
        avisos.avisar(
            db, background_tasks, "empresa", empresa_id, "cuenta",
            f"{f.sigla or f.nombre} te devolvió el acceso a sus rookees",
            "Con sus rookees tus búsquedas pagas vuelven a funcionar como pagas.", "/panel-empresa?tab=inicio", boton="Ir a rookee",
        )
    return {"mensaje": "Acceso devuelto."}
