"""Panel de administración (2026-09-25): métricas globales, gestión de
estudiantes y empresas (buscar, suspender, eliminar), moderación de ofertas y
revisión de reportes de conversaciones. Todo protegido por `verificar_admin`.

La verificación de estudiantes/empresas y el CRUD de plantillas/fuentes del CV
viven en app/routers/admin.py. Los endpoints devuelven dicts simples (sin
schemas Pydantic dedicados) porque solo los consume el panel de administración."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.admin_auth import verificar_admin
from app.database import get_db
from app.models.alumnos import Alumno
from app.models.chat import Conversacion, MensajeChat, ReporteConversacion
from app.models.empresas import Empresa, OfertaPasantia
from app.models.postulaciones import ContactoPedido, Contratacion
from app.services.avisos_programados import DIAS_INTERESADO_SIN_REVISAR, DIAS_SEGUNDO_RECORDATORIO, INICIO_REGISTRO_VISTAS
from app.services import planes
from app.models.creditos import LoteCreditos, PedidoPlan
from app.models.enums import (
    EstadoBusqueda, EstadoInteraccion, EstadoOferta, EstadoVerificacionEmpresa, EstadoVerificacionEstudiante,
)
from app.models.interacciones import InteraccionMatch
from app.models.facultades import Facultad, FacultadEmpresaRestringida
from app.services.verificacion_empresa import razon_social_coincide_universidad
from app.services.cuenta import eliminar_cuenta, fecha_borrado
from app.services.registro_admin import registrar
from app.services import postulaciones
from app.routers.contacto import EMAIL_CONTACTO
from app.services.verificacion_dominio import es_dominio_institucional
from app.services.chat import MOTIVOS_REPORTE_VALIDOS
from app.services import avisos

router = APIRouter(prefix="/admin", tags=["Admin — Panel"], dependencies=[Depends(verificar_admin)])

POR_PAGINA = 25


def _iso(d):
    return d.isoformat() if d else None


def _ahora():
    return datetime.now(timezone.utc)


def _papelera(cuenta) -> dict:
    """Si la cuenta está en la papelera y cuándo se borra sola (el admin no la
    distinguía de una cuenta activa)."""
    return {
        "en_papelera": cuenta.eliminada_en is not None,
        "se_borra_el": _iso(fecha_borrado(cuenta.eliminada_en)) if cuenta.eliminada_en else None,
    }


def _filtrar_estado(query, modelo, estado: str):
    """Filtro de estado común a las listas de cuentas: '' (todas),
    'suspendidas', 'papelera' y, en facultades, 'pendientes'."""
    if estado == "suspendidas":
        return query.filter(modelo.suspendido == True)  # noqa: E712
    if estado == "papelera":
        return query.filter(modelo.eliminada_en.isnot(None))
    if estado == "pendientes" and modelo is Facultad:
        return query.filter(Facultad.aprobada == False)  # noqa: E712
    if estado:
        raise HTTPException(status_code=400, detail="Filtro de estado inválido.")
    return query


class MotivoInput(BaseModel):
    motivo: str | None = None


def _motivo(datos, obligatorio: bool) -> str | None:
    m = ((datos.motivo if datos else None) or "").strip()
    if obligatorio and len(m) < 5:
        raise HTTPException(status_code=422, detail="Escribí el motivo: se lo mandamos al usuario.")
    return m[:500] or None


def _cambiar_suspension(db: Session, background_tasks: BackgroundTasks, admin, tipo: str, cuenta, suspender: bool, motivo: str | None):
    """Suspende o reactiva una cuenta, le avisa (aviso fijo `cuenta`) y lo
    deja en el registro de la administración. El aviso de suspensión sale
    antes de marcarla: una cuenta suspendida ya no recibe avisos."""
    if bool(cuenta.suspendido) == suspender:
        return
    if suspender:
        mails = avisos.suspension_cuenta(db, tipo, cuenta.id, True, motivo, EMAIL_CONTACTO)
        cuenta.suspendido = True
    else:
        cuenta.suspendido = False
        db.flush()
        mails = avisos.suspension_cuenta(db, tipo, cuenta.id, False, motivo, EMAIL_CONTACTO)
    registrar(db, admin, tipo, cuenta.id, "suspender" if suspender else "reactivar", motivo=motivo)
    db.commit()
    avisos.programar(background_tasks, mails)


def _pagina(query, pagina: int):
    total = query.count()
    filas = query.offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA).all()
    return total, filas


# --- Estadísticas (2026-11-20) -------------------------------------------
# Ordenadas por cuatro preguntas (¿crece?, ¿funciona?, ¿se cobra?, ¿las
# facultades suman?). Cada número de un período viene también del período
# anterior del mismo largo, y el front muestra la diferencia. Los totales y
# "dónde se traba" son el estado de hoy, sin comparación.

PERIODOS_ESTADISTICAS = (7, 30, 90)
SEMANAS_GRAFICO = 12
HUSO_AR = timezone(timedelta(hours=-3))


def _empresas_sin_cobro(db: Session) -> set[int]:
    """Cuentas de demostración (`PEDIDOS_SIN_COBRO_EMAILS`): sus pedidos se
    aprueban sin cobrar, así que no cuentan como ventas."""
    from app.services.pedidos import _emails_sin_cobro
    emails = _emails_sin_cobro()
    if not emails:
        return set()
    return {i for (i,) in db.query(Empresa.id).filter(func.lower(Empresa.email).in_(emails))}


def _primeros_mensajes_empresa(db: Session) -> dict[int, datetime]:
    """Cuándo escribió la empresa por primera vez en cada conversación."""
    return dict(
        db.query(MensajeChat.conversacion_id, func.min(MensajeChat.fecha_envio))
        .filter(MensajeChat.remitente_tipo == "empresa").group_by(MensajeChat.conversacion_id).all()
    )


def _periodo(db: Session, desde: datetime, hasta: datetime, ctx: dict) -> dict:
    def en(col):
        return [col >= desde, col < hasta]

    def contar(col, *filtros):
        return db.query(func.count(col)).filter(*filtros).scalar() or 0

    sueltas = OfertaPasantia.es_programa.is_(False)  # búsquedas y perfiles, sin el programa

    # ¿Funciona? Una aplicación a un programa se copia a sus perfiles: se cuenta
    # en el programa (programa_id NULL) y una vista, una por rookee y programa.
    aplicaciones = (
        db.query(func.count(InteraccionMatch.id))
        .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
        .filter(OfertaPasantia.programa_id.is_(None), *en(InteraccionMatch.fecha_aplicacion)).scalar() or 0
    )
    vistas = {}
    for alumno_id, oferta_id, programa_id, vista, aplico in (
        db.query(InteraccionMatch.alumno_id, OfertaPasantia.id, OfertaPasantia.programa_id,
                 InteraccionMatch.fecha_vista_empresa, InteraccionMatch.fecha_aplicacion)
        .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
        .filter(*en(InteraccionMatch.fecha_vista_empresa))
    ):
        vistas.setdefault((alumno_id, programa_id or oferta_id), (vista, aplico))
    dias = [(v - a).total_seconds() / 86400 for (v, a) in vistas.values() if a and v >= a]

    primeros = ctx["primeros_mensajes"]
    iniciadas = [c for c, f in primeros.items() if desde <= f < hasta]
    pares = set()
    if iniciadas:
        pares |= set(db.query(Conversacion.empresa_id, Conversacion.alumno_id).filter(Conversacion.id.in_(iniciadas)))
    pares |= set(
        db.query(OfertaPasantia.empresa_id, ContactoPedido.alumno_id)
        .join(OfertaPasantia, OfertaPasantia.id == ContactoPedido.oferta_id).filter(*en(ContactoPedido.fecha))
    )
    con_respuesta = sum(1 for c in iniciadas if c in ctx["con_respuesta"])

    cubiertas = dict(
        db.query(OfertaPasantia.contratacion_tipo, func.count(OfertaPasantia.id))
        .filter(OfertaPasantia.estado == EstadoOferta.CUBIERTA, sueltas, *en(OfertaPasantia.fecha_cierre))
        .group_by(OfertaPasantia.contratacion_tipo).all()
    )

    # ¿Se cobra? Solo pedidos aprobados de empresas que pagan de verdad.
    excluir = ctx["sin_cobro"]
    pedidos = [
        {"tipo": p.tipo, "cantidad": p.cantidad, "dias": p.dias}
        for p in db.query(PedidoPlan).filter(PedidoPlan.estado == "aprobado", *en(PedidoPlan.resuelto_en))
        if p.empresa_id not in excluir
    ]
    primeras = {e: f for e, f in ctx["primer_pago"].items() if desde <= f < hasta}
    con_gratis = 0
    for empresa_id, fecha in primeras.items():
        if db.query(OfertaPasantia.id).filter(
            OfertaPasantia.empresa_id == empresa_id, OfertaPasantia.plan_busqueda == "gratis",
            OfertaPasantia.fecha_publicacion < fecha,
        ).first():
            con_gratis += 1
    publicadas = db.query(OfertaPasantia.empresa_id, OfertaPasantia.plan_busqueda).filter(
        sueltas, or_(OfertaPasantia.plan_busqueda.is_(None), OfertaPasantia.plan_busqueda != "pendiente"),
        *en(OfertaPasantia.fecha_publicacion),
    ).all()

    # ¿Las facultades suman? La parte de los rookees que cae bajo una
    # facultad aprobada, mirando a los que ya estaban al final del período.
    hasta_entonces = [a for a, f in ctx["alumnos"].items() if f < hasta]
    de_facultad = sum(1 for a in hasta_entonces if a in ctx["de_facultad"])

    return {
        "rookees_nuevos": contar(Alumno.id, Alumno.eliminada_en.is_(None), *en(Alumno.fecha_registro)),
        "empresas_nuevas": contar(Empresa.id, Empresa.eliminada_en.is_(None), *en(Empresa.fecha_registro)),
        "busquedas_publicadas": len(publicadas),
        "facultades_nuevas": contar(Facultad.id, Facultad.aprobada.is_(True), Facultad.eliminada_en.is_(None), *en(Facultad.fecha_registro)),
        "aplicaciones": aplicaciones,
        "vistas": len(vistas),
        "contactos": len(pares),
        "contrataciones": contar(Contratacion.id, *en(Contratacion.fecha)),
        "cubiertas": {
            "rookee": cubiertas.get("rookee", 0), "externo": cubiertas.get("externo", 0),
            "no_informa": cubiertas.get("no_informa", 0) + cubiertas.get(None, 0),
        },
        "dias_hasta_ver": round(sum(dias) / len(dias), 1) if dias else None,
        "chats_iniciados": len(iniciadas),
        "chats_con_respuesta": con_respuesta,
        "pagas_publicadas": sum(1 for (e, plan) in publicadas if plan == "paga" and e not in excluir),
        "pedidos": pedidos,
        "primera_vez_pagan": len(primeras),
        "primera_vez_con_gratis": con_gratis,
        "rookees_de_facultad": de_facultad,
        "rookees_hasta": len(hasta_entonces),
        "decisiones_facultad": (
            db.query(func.count(InteraccionMatch.id))
            .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
            .filter(
                OfertaPasantia.programa_id.is_(None), InteraccionMatch.mediacion_facultad_id.isnot(None),
                InteraccionMatch.estado_mediacion.in_([planes.MEDIACION_APROBADA, planes.MEDIACION_RECHAZADA]),
                *en(InteraccionMatch.mediacion_fecha),
            ).scalar() or 0
        ),
        "accesos_limitados": contar(FacultadEmpresaRestringida.id, *en(FacultadEmpresaRestringida.fecha)),
    }


def _semanas(db: Session, ahora: datetime) -> dict:
    """Altas por semana (de lunes a domingo, hora de Argentina), con la
    semana en curso al final."""
    hoy = ahora.astimezone(HUSO_AR).date()
    lunes = hoy - timedelta(days=hoy.weekday())
    inicios = [lunes - timedelta(weeks=SEMANAS_GRAFICO - 1 - i) for i in range(SEMANAS_GRAFICO)]
    desde = datetime.combine(inicios[0], datetime.min.time(), HUSO_AR)

    def por_semana(col, *filtros):
        cuenta = [0] * SEMANAS_GRAFICO
        for (f,) in db.query(col).filter(col >= desde, *filtros):
            i = (f.astimezone(HUSO_AR).date() - inicios[0]).days // 7
            if 0 <= i < SEMANAS_GRAFICO:
                cuenta[i] += 1
        return cuenta

    return {
        "inicios": [d.isoformat() for d in inicios],
        "rookees": por_semana(Alumno.fecha_registro, Alumno.eliminada_en.is_(None)),
        "empresas": por_semana(Empresa.fecha_registro, Empresa.eliminada_en.is_(None)),
    }


def _trabas(db: Session, ahora: datetime) -> dict:
    """Lo que hoy está esperando a alguien (sin comparación)."""
    ultimos = db.query(func.max(MensajeChat.id)).filter(MensajeChat.eliminado.is_(False)).group_by(MensajeChat.conversacion_id)
    esperando = dict(
        db.query(MensajeChat.remitente_tipo, func.count(MensajeChat.id))
        .join(Conversacion, Conversacion.id == MensajeChat.conversacion_id)
        .filter(
            MensajeChat.id.in_(ultimos), MensajeChat.fecha_envio <= ahora - timedelta(days=DIAS_SEGUNDO_RECORDATORIO),
            Conversacion.cerrada_por.is_(None), Conversacion.bloqueada_por.is_(None),
        ).group_by(MensajeChat.remitente_tipo).all()
    )
    abiertas = (OfertaPasantia.estado.in_([EstadoOferta.ACTIVA, EstadoOferta.PAUSADA]), OfertaPasantia.es_programa.is_(False))
    return {
        "aplicaciones_sin_ver": (
            db.query(func.count(InteraccionMatch.id))
            .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
            .filter(
                *abiertas, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
                InteraccionMatch.fecha_vista_empresa.is_(None),
                InteraccionMatch.fecha_aplicacion >= INICIO_REGISTRO_VISTAS,
                InteraccionMatch.fecha_aplicacion <= ahora - timedelta(days=DIAS_INTERESADO_SIN_REVISAR),
            ).scalar() or 0
        ),
        "busquedas_sin_movimiento": db.query(func.count(OfertaPasantia.id)).filter(
            OfertaPasantia.estado == EstadoOferta.ACTIVA, OfertaPasantia.es_programa.is_(False),
            OfertaPasantia.ultima_actividad_empresa <= ahora - timedelta(days=30),
        ).scalar() or 0,
        "empresa_sin_responder": esperando.get("alumno", 0),
        "rookee_sin_responder": esperando.get("empresa", 0),
    }


@router.get("/metricas")
def metricas(dias: int = Query(30), db: Session = Depends(get_db)):
    if dias not in PERIODOS_ESTADISTICAS:
        raise HTTPException(status_code=400, detail="Período inválido.")
    from app.routers.facultades import _alumnos_de
    ahora = _ahora()
    desde = ahora - timedelta(days=dias)

    def contar(col, *filtros):
        return db.query(func.count(col)).filter(*filtros).scalar() or 0

    excluir = _empresas_sin_cobro(db)
    primer_pago = {}
    for empresa_id, fecha in (
        db.query(PedidoPlan.empresa_id, func.min(PedidoPlan.resuelto_en))
        .filter(PedidoPlan.estado == "aprobado").group_by(PedidoPlan.empresa_id)
    ):
        if empresa_id not in excluir and fecha:
            primer_pago[empresa_id] = fecha

    facultades = (
        db.query(Facultad).filter(Facultad.aprobada.is_(True), Facultad.eliminada_en.is_(None), Facultad.suspendido.is_(False))
        .order_by(Facultad.nombre).all()
    )
    alumnos_por_facultad = {f.id: {a.id: a.fecha_registro for a in _alumnos_de(db, f)} for f in facultades}
    de_facultad = set().union(*alumnos_por_facultad.values()) if alumnos_por_facultad else set()

    ctx = {
        "sin_cobro": excluir,
        "primer_pago": primer_pago,
        "primeros_mensajes": _primeros_mensajes_empresa(db),
        "con_respuesta": {c for (c,) in db.query(MensajeChat.conversacion_id).filter(MensajeChat.remitente_tipo == "alumno").distinct()},
        "alumnos": dict(db.query(Alumno.id, Alumno.fecha_registro).filter(Alumno.eliminada_en.is_(None)).all()),
        "de_facultad": de_facultad,
    }

    def fila_facultad(f):
        ids = alumnos_por_facultad[f.id]
        aplicaciones = 0
        if ids:
            aplicaciones = (
                db.query(func.count(InteraccionMatch.id))
                .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
                .filter(OfertaPasantia.programa_id.is_(None), InteraccionMatch.alumno_id.in_(list(ids)),
                        InteraccionMatch.fecha_aplicacion >= desde).scalar() or 0
            )
        return {
            "id": f.id, "nombre": f.nombre, "sigla": f.sigla, "universidad": f.universidad,
            "rookees": len(ids),
            "nuevos": sum(1 for fecha in ids.values() if fecha and fecha >= desde),
            "aplicaciones": aplicaciones,
            "decisiones": (
                db.query(func.count(InteraccionMatch.id))
                .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
                .filter(OfertaPasantia.programa_id.is_(None), InteraccionMatch.mediacion_facultad_id == f.id,
                        InteraccionMatch.mediacion_fecha >= desde).scalar() or 0
            ),
            "revision_activada": bool(f.mediacion_activada),
        }

    lotes = db.query(LoteCreditos).filter(LoteCreditos.vence_el > ahora).all()
    sin_usar = [(l.cantidad - (l.usados or 0), l.vence_el) for l in lotes if l.empresa_id not in excluir]
    sueltas = OfertaPasantia.es_programa.is_(False)

    return {
        "dias": dias,
        "actual": _periodo(db, desde, ahora, ctx),
        "anterior": _periodo(db, desde - timedelta(days=dias), desde, ctx),
        "totales": {
            "rookees": len(ctx["alumnos"]),
            "buscando": contar(Alumno.id, Alumno.eliminada_en.is_(None), Alumno.estado_busqueda == EstadoBusqueda.ACTIVO),
            "empresas": contar(Empresa.id, Empresa.eliminada_en.is_(None)),
            "verificadas": contar(Empresa.id, Empresa.eliminada_en.is_(None), Empresa.verificada.is_(True)),
            "busquedas_activas": contar(OfertaPasantia.id, sueltas, OfertaPasantia.estado == EstadoOferta.ACTIVA),
            "busquedas_pausadas": contar(OfertaPasantia.id, sueltas, OfertaPasantia.estado == EstadoOferta.PAUSADA),
            "facultades_aprobadas": len(facultades),
            "facultades_pendientes": contar(Facultad.id, Facultad.aprobada.is_(False), Facultad.eliminada_en.is_(None)),
            "accesos_limitados": contar(FacultadEmpresaRestringida.id),
            "facultades_que_limitan": db.query(func.count(func.distinct(FacultadEmpresaRestringida.facultad_id))).scalar() or 0,
            "compradas_sin_usar": sum(n for n, _ in sin_usar if n > 0),
            "compradas_vencen_30": sum(n for n, v in sin_usar if n > 0 and v <= ahora + timedelta(days=30)),
        },
        "semanas": _semanas(db, ahora),
        "trabas": _trabas(db, ahora),
        "facultades": [fila_facultad(f) for f in facultades],
    }


# --- Inicio (2026-11-19) ------------------------------------------------
# La portada del admin, como la de los otros paneles: qué está esperando y
# desde cuándo. Cada cola se revisa de a uno en ModoRevisionAdmin.js con los
# mismos endpoints de las listas. Las métricas están en /admin/metricas
# (sección Estadísticas).

def _desde(fecha) -> dict:
    return {"desde": _iso(fecha), "dias": max(0, (_ahora() - fecha).days) if fecha else None}


@router.get("/inicio")
def inicio(db: Session = Depends(get_db)):
    from app.models.alumnos import ArchivoConstancia
    hace_7 = _ahora() - timedelta(days=7)

    reportes = db.query(ReporteConversacion).filter(ReporteConversacion.resuelto == False)  # noqa: E712
    pedidos = db.query(PedidoPlan).filter(PedidoPlan.estado == "pendiente")
    facultades = db.query(Facultad).filter(Facultad.aprobada == False, Facultad.eliminada_en.is_(None))  # noqa: E712
    documentos = db.query(Alumno).filter(
        Alumno.estado_verificacion_estudiante == EstadoVerificacionEstudiante.PENDIENTE_REVISION, Alumno.constancias.any(),
    )
    empresas = db.query(Empresa).filter(
        Empresa.estado_verificacion_empresa.in_([EstadoVerificacionEmpresa.PENDIENTE_REVISION, EstadoVerificacionEmpresa.RECHAZADO]),
        Empresa.eliminada_en.is_(None),
        Empresa.verificacion_rechazo_admin.is_(False),  # ya decidida a mano (Ronda 103)
    )
    primer_reporte = reportes.order_by(ReporteConversacion.fecha_creacion).first()
    primer_pedido = pedidos.order_by(PedidoPlan.creado_en).first()
    primera_facultad = facultades.order_by(Facultad.fecha_registro).first()
    primer_documento = (
        db.query(func.min(ArchivoConstancia.fecha_subida))
        .join(Alumno, Alumno.id == ArchivoConstancia.alumno_id)
        .filter(Alumno.estado_verificacion_estudiante == EstadoVerificacionEstudiante.PENDIENTE_REVISION).scalar()
    )
    primera_empresa = empresas.order_by(Empresa.fecha_registro).first()

    def contar(col, *filtros):
        return db.query(func.count(col)).filter(*filtros).scalar() or 0

    return {
        "reportes": {
            "total": reportes.count(), **_desde(primer_reporte.fecha_creacion if primer_reporte else None),
            "primero": _reporte_fila(primer_reporte) if primer_reporte else None,
        },
        "pedidos": {
            "total": pedidos.count(), **_desde(primer_pedido.creado_en if primer_pedido else None),
            "primero": _pedido_fila(primer_pedido) if primer_pedido else None,
        },
        "facultades": {
            "total": facultades.count(), **_desde(primera_facultad.fecha_registro if primera_facultad else None),
            "primera": {"nombre": primera_facultad.nombre, "universidad": primera_facultad.universidad} if primera_facultad else None,
        },
        "documentos": {"total": documentos.count(), **_desde(primer_documento)},
        "empresas": {
            "total": empresas.count(), **_desde(primera_empresa.fecha_registro if primera_empresa else None),
        },
        "semana": {
            "rookees": contar(Alumno.id, Alumno.fecha_registro >= hace_7),
            "empresas": contar(Empresa.id, Empresa.fecha_registro >= hace_7),
            "busquedas": contar(OfertaPasantia.id, OfertaPasantia.fecha_publicacion >= hace_7, OfertaPasantia.programa_id.is_(None)),
            "aplicaciones": contar(
                InteraccionMatch.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
                InteraccionMatch.fecha_ultima_accion >= hace_7,
            ),
        },
    }


# --- Estudiantes --------------------------------------------------------

def _alumno_fila(a: Alumno):
    return {
        "id": a.id, "nombre": f"{a.nombre} {a.apellido}", "email": a.email,
        "universidad": a.universidad, "carrera": a.carrera,
        "email_verificado": a.email_verificado,
        "verificacion_estudiante": a.estado_verificacion_estudiante.value if a.estado_verificacion_estudiante else None,
        "situacion": a.situacion, "certificado_vencido": a.certificado_vencido,
        "suspendido": a.suspendido, "fecha_registro": _iso(a.fecha_registro), **_papelera(a),
    }


@router.get("/estudiantes")
def listar_estudiantes(
    q: str = "", estado: str = "", pagina: int = Query(1, ge=1), db: Session = Depends(get_db),
):
    query = db.query(Alumno)
    if q.strip():
        patron = f"%{q.strip()}%"
        query = query.filter(or_(
            Alumno.nombre.ilike(patron), Alumno.apellido.ilike(patron), Alumno.email.ilike(patron),
            Alumno.universidad.ilike(patron), Alumno.carrera.ilike(patron),
        ))
    query = _filtrar_estado(query, Alumno, estado)
    total, filas = _pagina(query.order_by(Alumno.fecha_registro.desc()), pagina)
    return {"total": total, "por_pagina": POR_PAGINA, "items": [_alumno_fila(a) for a in filas]}


def _alumno_o_404(db, alumno_id) -> Alumno:
    a = db.query(Alumno).filter(Alumno.id == alumno_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    return a


@router.post("/estudiantes/{alumno_id}/suspender")
def suspender_estudiante(alumno_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    a = _alumno_o_404(db, alumno_id)
    _cambiar_suspension(db, background_tasks, admin, "alumno", a, True, _motivo(datos, True))
    return _alumno_fila(a)


@router.post("/estudiantes/{alumno_id}/reactivar")
def reactivar_estudiante(alumno_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    a = _alumno_o_404(db, alumno_id)
    _cambiar_suspension(db, background_tasks, admin, "alumno", a, False, _motivo(datos, False))
    return _alumno_fila(a)


@router.delete("/estudiantes/{alumno_id}", status_code=204)
def eliminar_estudiante(alumno_id: int, db: Session = Depends(get_db)):
    """Borra la cuenta y todo lo que cuelga de ella (irreversible). El MFA no
    tiene FK (apunta a tres tablas), así que se limpia a mano."""
    eliminar_cuenta(db, "alumno", _alumno_o_404(db, alumno_id))


# --- Empresas -----------------------------------------------------------

def _empresa_fila(e: Empresa, ofertas: int | None = None):
    fila = {
        "id": e.id, "razon_social": e.razon_social, "nombre_comercial": e.nombre_comercial,
        "email": e.email, "cuit": e.cuit, "industria": e.industria,
        "verificada": e.verificada,
        "verificacion_empresa": e.estado_verificacion_empresa.value if e.estado_verificacion_empresa else None,
        "suspendido": e.suspendido, "fecha_registro": _iso(e.fecha_registro), **_papelera(e),
    }
    if ofertas is not None:
        fila["ofertas"] = ofertas
    return fila


@router.get("/empresas")
def listar_empresas(
    q: str = "", estado: str = "", pagina: int = Query(1, ge=1), db: Session = Depends(get_db),
):
    query = db.query(Empresa)
    if q.strip():
        patron = f"%{q.strip()}%"
        query = query.filter(or_(
            Empresa.razon_social.ilike(patron), Empresa.nombre_comercial.ilike(patron),
            Empresa.email.ilike(patron), Empresa.cuit.ilike(patron),
        ))
    query = _filtrar_estado(query, Empresa, estado)
    total, filas = _pagina(query.order_by(Empresa.fecha_registro.desc()), pagina)
    conteo = dict(
        db.query(OfertaPasantia.empresa_id, func.count(OfertaPasantia.id))
        .filter(OfertaPasantia.empresa_id.in_([e.id for e in filas] or [0]))
        .group_by(OfertaPasantia.empresa_id).all()
    )
    return {"total": total, "por_pagina": POR_PAGINA, "items": [_empresa_fila(e, conteo.get(e.id, 0)) for e in filas]}


def _empresa_o_404(db, empresa_id) -> Empresa:
    e = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    return e


@router.post("/empresas/{empresa_id}/suspender")
def suspender_empresa(empresa_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    e = _empresa_o_404(db, empresa_id)
    _cambiar_suspension(db, background_tasks, admin, "empresa", e, True, _motivo(datos, True))
    return _empresa_fila(e)


@router.post("/empresas/{empresa_id}/reactivar")
def reactivar_empresa(empresa_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    e = _empresa_o_404(db, empresa_id)
    _cambiar_suspension(db, background_tasks, admin, "empresa", e, False, _motivo(datos, False))
    return _empresa_fila(e)


@router.delete("/empresas/{empresa_id}", status_code=204)
def eliminar_empresa(empresa_id: int, db: Session = Depends(get_db)):
    eliminar_cuenta(db, "empresa", _empresa_o_404(db, empresa_id))


# --- Ofertas (moderación) -----------------------------------------------

def _oferta_fila(o: OfertaPasantia, empresa_nombre: str):
    return {
        "id": o.id, "titulo": o.titulo, "empresa_id": o.empresa_id, "empresa": empresa_nombre,
        "estado": o.estado.value, "provincia": o.provincia_trabajo, "localidad": o.localidad_trabajo,
        "area": o.area, "descripcion": o.descripcion,
        "fecha_publicacion": _iso(o.fecha_publicacion),
        "plan_busqueda": o.plan_busqueda, "vence_el": _iso(o.vence_el),
        "no_reactivable": motivo_no_reactivable(o),
    }


@router.get("/ofertas")
def listar_ofertas(
    q: str = "", estado: str = "", pagina: int = Query(1, ge=1), db: Session = Depends(get_db),
):
    query = db.query(OfertaPasantia, Empresa).join(Empresa, Empresa.id == OfertaPasantia.empresa_id)
    if q.strip():
        patron = f"%{q.strip()}%"
        query = query.filter(or_(
            OfertaPasantia.titulo.ilike(patron), Empresa.razon_social.ilike(patron),
            Empresa.nombre_comercial.ilike(patron),
        ))
    if estado:
        try:
            query = query.filter(OfertaPasantia.estado == EstadoOferta(estado))
        except ValueError:
            raise HTTPException(status_code=400, detail="Estado de oferta inválido.")
    total, filas = _pagina(query.order_by(OfertaPasantia.fecha_publicacion.desc()), pagina)
    return {
        "total": total, "por_pagina": POR_PAGINA,
        "items": [_oferta_fila(o, e.nombre_comercial or e.razon_social) for o, e in filas],
    }


class CambiarEstadoOfertaInput(BaseModel):
    estado: str
    motivo: str | None = None


def motivo_no_reactivable(o: OfertaPasantia) -> str | None:
    """Por qué la administración no puede volver a publicar esta búsqueda (None = puede)."""
    if o.estado == EstadoOferta.ACTIVA:
        return None
    if o.estado == EstadoOferta.CUBIERTA:
        return "Una búsqueda cubierta solo la puede reactivar la empresa."
    if o.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
        return "La búsqueda espera que actives su pedido en Búsquedas pagas."
    if planes.vencida(o):
        return "La búsqueda venció: la empresa tiene que renovarla."
    return None


@router.post("/ofertas/{oferta_id}/estado")
def cambiar_estado_oferta_admin(oferta_id: int, datos: CambiarEstadoOfertaInput, background_tasks: BackgroundTasks,
                                db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Pausar, cerrar o reactivar una búsqueda por moderación. Pasa por
    `postulaciones.cambiar_estado`, como cualquier cambio de estado: así se
    sincroniza un programa con sus perfiles y a los rookees les llegan los
    mismos avisos que cuando lo hace la empresa. A la empresa se le avisa con el
    motivo (obligatorio al pausar o cerrar) y queda en el registro de la
    administración. Marcar como cubierta es solo de la empresa."""
    try:
        nuevo = EstadoOferta(datos.estado)
    except ValueError:
        raise HTTPException(status_code=400, detail="Estado de oferta inválido.")
    if nuevo == EstadoOferta.CUBIERTA:
        raise HTTPException(status_code=400, detail="Marcar una búsqueda como cubierta es una decisión de la empresa.")
    o = db.query(OfertaPasantia).filter(OfertaPasantia.id == oferta_id).first()
    if not o:
        raise HTTPException(status_code=404, detail="Oferta no encontrada.")
    motivo = _motivo(datos, nuevo != EstadoOferta.ACTIVA)
    if o.estado != nuevo:
        problema = motivo_no_reactivable(o) if nuevo == EstadoOferta.ACTIVA else None
        if problema:
            raise HTTPException(status_code=409, detail=problema)
        mails = postulaciones.cambiar_estado(db, o, nuevo)
        verbo = avisos.VERBO_ESTADO_OFERTA.get(nuevo.value, nuevo.value)
        registrar(db, admin, "empresa", o.empresa_id, "moderar", detalle=f'{verbo.capitalize()} "{o.titulo}"'[:255], motivo=motivo)
        db.commit()
        mails += avisos.moderacion_oferta(db, o, nuevo, motivo)
        avisos.programar(background_tasks, mails)
    e = db.query(Empresa).filter(Empresa.id == o.empresa_id).first()
    return _oferta_fila(o, e.nombre_comercial or e.razon_social)


# --- Reportes de conversaciones -----------------------------------------

def _reporte_fila(r: ReporteConversacion):
    c = r.conversacion
    return {
        "id": r.id, "conversacion_id": r.conversacion_id,
        "reportado_por": r.reportado_por,
        "motivo": r.motivo, "motivo_texto": MOTIVOS_REPORTE_VALIDOS.get(r.motivo, r.motivo),
        "detalle": r.detalle, "fecha": _iso(r.fecha_creacion),
        "resuelto": r.resuelto, "nota_admin": r.nota_admin, "resuelto_en": _iso(r.resuelto_en),
        "alumno_id": c.alumno_id, "alumno": f"{c.alumno.nombre} {c.alumno.apellido}",
        "empresa_id": c.empresa_id, "empresa": c.empresa.nombre_comercial or c.empresa.razon_social,
        "bloqueada_por": c.bloqueada_por,
    }


@router.get("/reportes")
def listar_reportes(resueltos: bool = False, pagina: int = Query(1, ge=1), db: Session = Depends(get_db)):
    query = (
        db.query(ReporteConversacion)
        .filter(ReporteConversacion.resuelto == resueltos)
        # Los pendientes son una cola: primero el que más espera.
        .order_by(ReporteConversacion.fecha_creacion.desc() if resueltos else ReporteConversacion.fecha_creacion.asc())
    )
    total, filas = _pagina(query, pagina)
    return {"total": total, "por_pagina": POR_PAGINA, "items": [_reporte_fila(r) for r in filas]}


@router.get("/reportes/{reporte_id}/mensajes")
def mensajes_de_reporte(reporte_id: int, db: Session = Depends(get_db)):
    """Últimos 100 mensajes de la conversación reportada, para que el admin
    juzgue con contexto. Los adjuntos no se sirven: solo se indica su nombre."""
    r = db.query(ReporteConversacion).filter(ReporteConversacion.id == reporte_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reporte no encontrado.")
    mensajes = (
        db.query(MensajeChat).filter(MensajeChat.conversacion_id == r.conversacion_id)
        .order_by(MensajeChat.fecha_envio.desc()).limit(100).all()
    )
    return [
        {
            "id": m.id, "remitente": m.remitente_tipo, "fecha": _iso(m.fecha_envio),
            "contenido": None if m.eliminado else m.contenido, "eliminado": m.eliminado,
            "adjunto": m.archivo_nombre_original,
            # Ronda 85: textos anteriores a cada edición (solo los ve el admin).
            "editado_en": _iso(m.editado_en) if m.editado_en else None,
            "versiones": [
                {"contenido": v.contenido, "hasta": _iso(v.reemplazado_en)} for v in m.versiones
            ],
        }
        for m in reversed(mensajes)
    ]


class ResolverReporteInput(BaseModel):
    nota: str | None = None


@router.post("/reportes/{reporte_id}/resolver")
def resolver_reporte(reporte_id: int, datos: ResolverReporteInput, db: Session = Depends(get_db)):
    r = db.query(ReporteConversacion).filter(ReporteConversacion.id == reporte_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reporte no encontrado.")
    r.resuelto = True
    r.nota_admin = (datos.nota or "").strip()[:1000] or None
    r.resuelto_en = _ahora()
    db.commit()
    return _reporte_fila(r)


@router.post("/reportes/{reporte_id}/reabrir")
def reabrir_reporte(reporte_id: int, db: Session = Depends(get_db)):
    r = db.query(ReporteConversacion).filter(ReporteConversacion.id == reporte_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reporte no encontrado.")
    r.resuelto = False
    r.resuelto_en = None
    db.commit()
    return _reporte_fila(r)


# --- Facultades ---------------------------------------------------------
# Las facultades se registran solas, pero no ven datos de estudiantes hasta
# que un administrador las aprueba (ver app/models/facultades.py).

def _facultad_fila(f: Facultad):
    return {
        "id": f.id, "nombre": f.nombre, "email": f.email, "universidad": f.universidad,
        "todas_las_carreras": f.todas_las_carreras, "carreras": f.nombres_carreras,
        "dominio_institucional": es_dominio_institucional(f.email),
        "sigla": f.sigla, "sitio_web": f.sitio_web, "telefono": f.telefono,
        "provincia": f.provincia, "localidad": f.localidad, "direccion": f.direccion,
        "cuit": f.cuit, "cuit_afip_valido": f.cuit_afip_valido, "cuit_razon_social_afip": f.cuit_razon_social_afip,
        "cuit_motivo": f.cuit_motivo,
        "cuit_coincide_universidad": razon_social_coincide_universidad(f.universidad, f.cuit_razon_social_afip),
        "aprobada": f.aprobada, "suspendido": f.suspendido, "fecha_registro": _iso(f.fecha_registro), **_papelera(f),
    }


def _facultad_o_404(db, facultad_id) -> Facultad:
    f = db.query(Facultad).filter(Facultad.id == facultad_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Facultad no encontrada.")
    return f


@router.get("/facultades")
def listar_facultades(
    q: str = "", estado: str = "", pagina: int = Query(1, ge=1), db: Session = Depends(get_db),
):
    query = db.query(Facultad)
    if q.strip():
        patron = f"%{q.strip()}%"
        query = query.filter(or_(Facultad.nombre.ilike(patron), Facultad.email.ilike(patron), Facultad.universidad.ilike(patron)))
    query = _filtrar_estado(query, Facultad, estado)
    total, filas = _pagina(query.order_by(Facultad.aprobada, Facultad.fecha_registro.desc()), pagina)
    return {"total": total, "por_pagina": POR_PAGINA, "items": [_facultad_fila(f) for f in filas]}


@router.post("/facultades/{facultad_id}/aprobar")
def aprobar_facultad(facultad_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    f = _facultad_o_404(db, facultad_id)
    ya_aprobada = f.aprobada
    f.aprobada = True
    if not ya_aprobada:
        registrar(db, admin, "facultad", f.id, "aprobar")
    db.commit()
    if not ya_aprobada:
        avisos.avisar(
            db, background_tasks, "facultad", f.id, "cuenta", "Tu facultad ya está aprobada",
            "Ya podés ver a tus estudiantes y jóvenes profesionales, las ofertas dirigidas a tus carreras y las postulaciones.",
            "/panel-facultad?seccion=inicio", boton="Ir al panel",
        )
    return _facultad_fila(f)


@router.post("/facultades/{facultad_id}/suspender")
def suspender_facultad(facultad_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    f = _facultad_o_404(db, facultad_id)
    _cambiar_suspension(db, background_tasks, admin, "facultad", f, True, _motivo(datos, True))
    return _facultad_fila(f)


@router.post("/facultades/{facultad_id}/reactivar")
def reactivar_facultad(facultad_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    f = _facultad_o_404(db, facultad_id)
    _cambiar_suspension(db, background_tasks, admin, "facultad", f, False, _motivo(datos, False))
    return _facultad_fila(f)


@router.delete("/facultades/{facultad_id}", status_code=204)
def eliminar_facultad(facultad_id: int, db: Session = Depends(get_db)):
    eliminar_cuenta(db, "facultad", _facultad_o_404(db, facultad_id))


# --- Búsquedas pagas y créditos (Ronda 87, ver app/services/planes.py) -------
# Mientras no haya pago online, la empresa pide y la administración aprueba
# después de cobrar por fuera (transferencia y factura).

def _pedido_fila(p: PedidoPlan):
    e = p.empresa
    return {
        "id": p.id, "tipo": p.tipo, "cantidad": p.cantidad, "dias": p.dias, "estado": p.estado,
        "creado_en": _iso(p.creado_en), "resuelto_en": _iso(p.resuelto_en),
        "empresa_id": e.id, "empresa": e.nombre_comercial or e.razon_social, "email": e.email,
        "oferta_id": p.oferta_id, "oferta": p.oferta.titulo if p.oferta else None,
    }


@router.get("/planes")
def ver_planes(db: Session = Depends(get_db)):
    pendientes = db.query(PedidoPlan).filter(PedidoPlan.estado == "pendiente").order_by(PedidoPlan.creado_en).all()
    recientes = (
        db.query(PedidoPlan).filter(PedidoPlan.estado != "pendiente")
        .order_by(PedidoPlan.resuelto_en.desc()).limit(20).all()
    )
    ahora = _ahora()
    pagas = (
        db.query(OfertaPasantia).filter(
            OfertaPasantia.plan_busqueda == planes.BUSQUEDA_PAGA, OfertaPasantia.vence_el.isnot(None),
            OfertaPasantia.vence_el > ahora - timedelta(days=planes.DIAS_CIERRE_TRAS_VENCER),
        ).order_by(OfertaPasantia.vence_el).all()
    )
    lotes = db.query(LoteCreditos).filter(LoteCreditos.usados < LoteCreditos.cantidad, LoteCreditos.vence_el > ahora).all()
    creditos = {}
    for l in lotes:
        e = l.empresa
        fila = creditos.setdefault(e.id, {"empresa_id": e.id, "empresa": e.nombre_comercial or e.razon_social, "creditos": 0, "vencen_el": None})
        fila["creditos"] += l.cantidad - l.usados
        if fila["vencen_el"] is None or l.vence_el < fila["vencen_el"]:
            fila["vencen_el"] = l.vence_el
    return {
        "pendientes": [_pedido_fila(p) for p in pendientes],
        "recientes": [_pedido_fila(p) for p in recientes],
        "busquedas_pagas": [
            {
                "id": o.id, "titulo": o.titulo, "estado": o.estado.value, "vence_el": _iso(o.vence_el),
                "vencida": planes.vencida(o), "empresa_id": o.empresa_id,
                "empresa": o.empresa.nombre_comercial or o.empresa.razon_social,
            } for o in pagas
        ],
        "creditos": [dict(f, vencen_el=_iso(f["vencen_el"])) for f in sorted(creditos.values(), key=lambda f: f["empresa"])],
    }


def _detalle_pedido(p: PedidoPlan) -> str:
    tipo = {"busqueda": "búsqueda paga", "renovacion": f"renovación de {p.dias} días", "programa": "programa",
            "creditos": f"{p.cantidad} búsquedas"}.get(p.tipo, p.tipo)
    return (f"Pedido de {tipo}" + (f' para "{p.oferta.titulo}"' if p.oferta else ""))[:255]


def _pedido_o_404(db, pedido_id) -> PedidoPlan:
    p = db.query(PedidoPlan).filter(PedidoPlan.id == pedido_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Pedido no encontrado.")
    if p.estado != "pendiente":
        raise HTTPException(status_code=409, detail="Ese pedido ya se resolvió.")
    return p


@router.post("/pedidos-plan/{pedido_id}/aprobar")
def aprobar_pedido_plan(pedido_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Aprobar = ya se cobró (ver app/services/pedidos.py)."""
    from app.services import pedidos as pedidos_service
    p = _pedido_o_404(db, pedido_id)
    registrar(db, admin, "empresa", p.empresa_id, "activar_pedido", detalle=_detalle_pedido(p))
    pedidos_service.aprobar(db, p, background_tasks)
    return _pedido_fila(p)


@router.post("/pedidos-plan/{pedido_id}/rechazar")
def rechazar_pedido_plan(pedido_id: int, background_tasks: BackgroundTasks, datos: MotivoInput | None = None,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Rechazar = no se cobró. Una búsqueda que esperaba activación vuelve a
    quedar sin plan: la empresa la puede publicar gratis o con un crédito
    desde el detalle (renovar)."""
    p = _pedido_o_404(db, pedido_id)
    motivo = _motivo(datos, False)
    p.estado, p.resuelto_en = "rechazado", _ahora()
    registrar(db, admin, "empresa", p.empresa_id, "rechazar_pedido", detalle=_detalle_pedido(p), motivo=motivo)
    if p.tipo == "programa" and p.oferta and p.oferta.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
        # Un programa sin cobrar no se publica: queda cerrado (nadie lo vio).
        from app.services import postulaciones
        postulaciones.cambiar_estado(db, p.oferta, EstadoOferta.CERRADA)
    if p.tipo == "busqueda" and p.oferta and p.oferta.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
        # Queda pausada y vencida: se puede "renovar" (pasar a paga) más adelante.
        p.oferta.plan_busqueda = planes.BUSQUEDA_GRATIS
        p.oferta.vence_el = _ahora()
    db.commit()
    avisos.avisar(
        db, background_tasks, "empresa", p.empresa_id, "plan_busqueda", "No pudimos activar tu pedido",
        (f"{motivo.rstrip('.')}. " if motivo else "") + "Escribinos si querés retomarlo.", "/panel-empresa?tab=mis-ofertas", boton="Ir a rookee",
    )
    return _pedido_fila(p)


class SumarCreditosInput(BaseModel):
    cantidad: int
    nota: str | None = None


@router.post("/empresas/{empresa_id}/creditos")
def sumar_creditos_admin(empresa_id: int, datos: SumarCreditosInput, background_tasks: BackgroundTasks,
                         db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Sumar búsquedas a mano (cortesía, un acuerdo cerrado por fuera)."""
    if not 1 <= datos.cantidad <= 50:
        raise HTTPException(status_code=400, detail="Entre 1 y 50 búsquedas.")
    e = _empresa_o_404(db, empresa_id)
    planes.sumar_creditos(db, e, datos.cantidad, nota=datos.nota)
    registrar(db, admin, "empresa", e.id, "sumar_busquedas",
              detalle=f"Sumó {datos.cantidad} búsqueda{'s' if datos.cantidad > 1 else ''}", motivo=datos.nota)
    db.commit()
    avisos.avisar(
        db, background_tasks, "empresa", e.id, "plan_busqueda",
        f"Ya tenés {datos.cantidad} búsqueda{'s' if datos.cantidad > 1 else ''} para usar",
        "Las usás cuando quieras durante los próximos 12 meses.", "/panel-empresa?tab=crear", boton="Ir a rookee",
    )
    return {"creditos": planes.creditos_disponibles(e)}
