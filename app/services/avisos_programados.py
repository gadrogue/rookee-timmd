"""Tarea diaria de avisos (Ronda 70, 2026-11-04): recordatorios y resúmenes.

Corre dentro de la misma API (un hilo que arranca con la app, ver
`iniciar`), así no hace falta un servicio aparte en Railway. Una vez por día,
después de las 9 de la mañana de Argentina:

1. arma los recordatorios (mensajes sin responder hace más de 2 días, ofertas
   sin "Me interesa" en la última semana, interesados sin revisar hace más de
   10 días), pregunta si siguen vigentes las búsquedas sin actividad y resuelve
   las postulaciones que una facultad no revisó (Ronda 74);
2. manda el resumen diario a quien tenga avisos pendientes de resumen;
3. los lunes, además, el resumen semanal.

Con más de un proceso corriendo, `_reclamar` (un UPDATE condicional sobre
`tareas_programadas`) garantiza que la tarea corra una sola vez por día.
Para probarla a mano: `python enviar_resumenes.py`.
"""
import os
import threading
import time
from datetime import datetime, timedelta, timezone
from html import escape

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.avisos import Aviso, TareaProgramada
from app.services import avisos as av
from app.services.email import LINEA, SECUNDARIO, TEXTO, comillas, url_frontend

HORA_LOCAL = 9            # hora de Argentina a partir de la cual sale el resumen
INTERVALO_SEGUNDOS = 600  # cada cuánto se fija si ya toca
DIAS_SIN_RESPUESTA = 2
DIAS_SEGUNDO_RECORDATORIO = 7
DIAS_MAX_RECORDATORIO = 14  # conversaciones más viejas no se recuerdan
DIAS_INTERESADO_SIN_REVISAR = 10
# Antes de esta fecha no se registraba si la empresa abrió el perfil: un interés
# más viejo no se puede dar por "sin revisar".
INICIO_REGISTRO_VISTAS = datetime(2026, 11, 5, tzinfo=timezone.utc)
# Rookee que no entra hace mucho: se le pregunta y, sin respuesta, se pausa su búsqueda.
DIAS_SEGUIS_BUSCANDO, DIAS_PAUSAR_BUSQUEDA = 60, 74
# Vencimiento de una búsqueda, contando desde la última actividad de la empresa:
DIAS_VIGENCIA_AVISO_1, DIAS_VIGENCIA_AVISO_2 = 30, 34
DIAS_VIGENCIA_PAUSA, DIAS_VIGENCIA_CIERRE = 37, 67
# Postulación que la facultad no revisa:
DIAS_MEDIACION_RECORDATORIO, DIAS_MEDIACION_APROBAR = 7, 14
CLAVE_TAREA = "avisos_diarios"


def _ahora():
    return datetime.now(timezone.utc)


def _utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _hora_ar(dt: datetime) -> datetime:
    return dt - timedelta(hours=3)


# ----------------------------------------------------------- recordatorios --

def generar_recordatorios_mensajes(db: Session) -> list[av.Mail]:
    from app.models.chat import Conversacion, MensajeChat
    from app.services import planes
    ahora = _ahora()
    convs = db.query(Conversacion).filter(
        Conversacion.ultimo_mensaje_fecha <= ahora - timedelta(days=DIAS_SIN_RESPUESTA),
        Conversacion.ultimo_mensaje_fecha >= ahora - timedelta(days=DIAS_MAX_RECORDATORIO),
        Conversacion.bloqueada_por.is_(None),
        Conversacion.cerrada_por.is_(None),
    ).all()
    mails: list[av.Mail] = []
    for c in convs:
        ultimo = (
            db.query(MensajeChat).filter(MensajeChat.conversacion_id == c.id, MensajeChat.eliminado == False)  # noqa: E712
            .order_by(MensajeChat.fecha_envio.desc()).first()
        )
        if not ultimo:
            continue
        fe = ultimo.fecha_envio if ultimo.fecha_envio.tzinfo else ultimo.fecha_envio.replace(tzinfo=timezone.utc)
        # Dos recordatorios por mensaje sin responder: a los 2 días y a los 7 (Ronda 75).
        ref_1, ref_2 = f"rec:{c.id}:{ultimo.id}", f"rec:{c.id}:{ultimo.id}:2"
        ya = {r for (r,) in db.query(Aviso.ref).filter(Aviso.ref.in_([ref_1, ref_2]))}
        if ref_2 in ya or (ref_1 in ya and (ahora - fe).days < DIAS_SEGUNDO_RECORDATORIO):
            continue
        ref = ref_2 if ref_1 in ya else ref_1
        if not planes.chat_con(db, c.empresa, c.alumno):
            continue  # el chat no está habilitado: no tiene sentido pedir que responda
        dias = max(DIAS_SIN_RESPUESTA, round((ahora - fe).total_seconds() / 86400))
        if ultimo.remitente_tipo == "empresa":
            nombre = av._nombre_empresa(c.empresa)
            mails += av.notificar(
                db, "alumno", c.alumno_id, "recordatorio_mensajes",
                f"{nombre} te escribió hace {dias} días", "Todavía no le respondiste.",
                f"/panel-alumno?vista=mensajes&conversacion={c.id}", ref=ref, boton="Responder", commit=False,
            )
        else:
            a = c.alumno
            mails += av.notificar(
                db, "empresa", c.empresa_id, "recordatorio_mensajes",
                f"{a.nombre} {a.apellido} espera tu respuesta",
                f"Te escribió hace {dias} días y todavía no le contestaste.",
                f"/panel-empresa?tab=mensajes&conversacion={c.id}", ref=ref, boton="Responder", commit=False,
            )
    db.commit()
    return mails


def generar_ofertas_sin_movimiento(db: Session) -> list[av.Mail]:
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoOferta, EstadoInteraccion
    from app.models.interacciones import InteraccionMatch
    ahora = _ahora()
    hace_7 = ahora - timedelta(days=7)
    mails: list[av.Mail] = []
    ofertas = db.query(OfertaPasantia).filter(
        OfertaPasantia.estado == EstadoOferta.ACTIVA, OfertaPasantia.fecha_publicacion <= hace_7,
        # El programa no: la empresa ve y maneja sus perfiles, que ya cuentan.
        OfertaPasantia.es_programa.is_(False),
    ).all()
    # Un solo aviso por empresa con todas sus búsquedas quietas (2026-11-07):
    # antes salía uno por búsqueda y una empresa con seis veía seis avisos
    # casi iguales seguidos.
    # Desde la Ronda 99, uno por empresa y responsable: a cada persona le
    # llegan sus búsquedas (None = sin responsable, a todo el equipo).
    quietas_por_empresa: dict[tuple, list] = {}
    for o in ofertas:
        hubo_interes = db.query(InteraccionMatch.id).filter(
            InteraccionMatch.oferta_id == o.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
            InteraccionMatch.fecha_ultima_accion >= hace_7,
        ).first()
        if not hubo_interes:
            personas = av.personas_de_busqueda(db, o)
            clave = (o.empresa_id, personas[0] if personas else None)
            quietas_por_empresa.setdefault(clave, []).append(o)
    consejo = "Revisá los requisitos y los filtros: a veces un filtro muy exigente deja afuera a buenos rookees."
    for (empresa_id, persona), quietas in quietas_por_empresa.items():
        ref = f"sinmov:empresa:{empresa_id}" + (f":{persona}" if persona else "")
        if db.query(Aviso.id).filter(Aviso.ref == ref, Aviso.fecha_creacion >= hace_7).first():
            continue
        if len(quietas) == 1:
            o = quietas[0]
            titulo, cuerpo = f"\"{o.titulo}\" no tuvo aplicaciones esta semana", consejo
            url, boton = f"/panel-empresa/ofertas/{o.id}", "Ver la búsqueda"
        else:
            nombres = ", ".join(f"\"{o.titulo}\"" for o in quietas[:3])
            resto = len(quietas) - 3
            if resto > 0:
                nombres += f" y {resto} más"
            titulo = f"{len(quietas)} búsquedas no tuvieron aplicaciones esta semana"
            cuerpo = f"{nombres}. {consejo}"
            url, boton = "/panel-empresa?tab=mis-ofertas", "Ver mis búsquedas"
        mails += av.notificar_varios(
            db, "empresa", [empresa_id], "ofertas_sin_movimiento", titulo, cuerpo,
            url, ref=ref, boton=boton, commit=False, personas=[persona] if persona else None,
        )
    db.commit()
    return mails


def generar_interesados_sin_revisar(db: Session) -> list[av.Mail]:
    """Un aviso por búsqueda con aplicaciones de hace más de 10 días que siguen
    sin revisar (`postulaciones.sin_revisar`: sin preselección, descarte, chat
    ni contacto pedido; la misma regla que la tarjeta de la búsqueda)."""
    from app.models.alumnos import Alumno
    from app.models.carpetas import DescarteCandidato, ShortlistOferta
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoInteraccion, EstadoOferta
    from app.models.interacciones import InteraccionMatch
    from app.services import planes, postulaciones
    filas = db.query(InteraccionMatch).join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id).join(
        Alumno, Alumno.id == InteraccionMatch.alumno_id,
    ).filter(
        OfertaPasantia.estado == EstadoOferta.ACTIVA,
        # Las aplicaciones a un programa se revisan en sus perfiles (copias).
        OfertaPasantia.es_programa.is_(False),
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
        InteraccionMatch.fecha_ultima_accion <= _ahora() - timedelta(days=DIAS_INTERESADO_SIN_REVISAR),
        InteraccionMatch.fecha_ultima_accion >= INICIO_REGISTRO_VISTAS,
        Alumno.suspendido.is_(False), Alumno.eliminada_en.is_(None),
    ).all()
    por_oferta: dict[int, list] = {}
    for i in filas:
        por_oferta.setdefault(i.oferta_id, []).append(i)
    mails: list[av.Mail] = []
    for oferta_id, interacciones in por_oferta.items():
        o = interacciones[0].oferta
        preseleccionados = {aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(ShortlistOferta.oferta_id == oferta_id)}
        descartados = {aid for (aid,) in db.query(DescarteCandidato.alumno_id).filter(DescarteCandidato.oferta_id == oferta_id)}
        contactados = (postulaciones.alumnos_con_conversacion(db, o.empresa_id)
                       | postulaciones.alumnos_contactados(db, o.empresa_id))
        es_premium = planes.evaluador_premium(db, o.empresa, o)
        pendientes = [
            i for i in interacciones
            if postulaciones.sin_revisar(True, i.alumno_id in preseleccionados, i.alumno_id in descartados, i.alumno_id in contactados)
            and (es_premium(i.alumno) or planes.interes_visible(i))
        ]
        if not pendientes:
            continue
        # Un mismo grupo de interesados se recuerda una sola vez.
        ref = f"sinrev:{oferta_id}:{max(i.id for i in pendientes)}"
        if db.query(Aviso.id).filter(Aviso.ref == ref).first():
            continue
        n = len(pendientes)
        titulo = (f"Un rookee espera que revises su aplicación a \"{o.titulo}\"" if n == 1
                  else f"{n} rookees esperan que revises su aplicación a \"{o.titulo}\"")
        mails += av.notificar_busqueda(
            db, o, "interesados_sin_revisar", titulo,
            f"Aplicaron hace más de {DIAS_INTERESADO_SIN_REVISAR} días y todavía no los preseleccionaste ni descartaste.",
            f"/panel-empresa/ofertas/{oferta_id}", ref=ref, boton="Ver rookees", commit=False,
        )
    db.commit()
    return mails


def generar_vencimientos(db: Session) -> list[av.Mail]:
    """Una búsqueda nunca se cierra de golpe: pregunta dos veces, se pausa y
    recién un mes después se cierra, y todo se puede revertir. Cada aviso sale
    una sola vez por ciclo de inactividad, y no se pausa sin haber avisado dos
    veces aunque la tarea no haya corrido algún día."""
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoOferta
    from app.services import planes
    from app.services import postulaciones as pos
    ahora = _ahora()
    mails: list[av.Mail] = []
    ofertas = db.query(OfertaPasantia).filter(
        OfertaPasantia.estado.in_([EstadoOferta.ACTIVA, EstadoOferta.PAUSADA]),
        # Programa de pasantías: se mira el programa entero (abajo), no cada
        # perfil; pausar o cerrar el programa arrastra a sus perfiles.
        OfertaPasantia.programa_id.is_(None),
    ).all()
    for o in ofertas:
        if o.estado == EstadoOferta.PAUSADA and not o.pausada_por_vencimiento:
            continue  # la pausó la empresa a propósito
        if planes.vencida(o) or o.plan_busqueda == planes.BUSQUEDA_PENDIENTE:
            continue  # la maneja el plan (generar_vencimientos_plan), no la inactividad
        paga = planes.paga_vigente(o)
        if paga and o.estado == EstadoOferta.PAUSADA:
            continue  # pausada por inactividad antes de esta regla: no se cierra antes de vencer
        fechas = [o.ultima_actividad_empresa or o.fecha_publicacion]
        if o.es_programa:
            # Lo que la empresa hace en cualquier perfil cuenta para el programa.
            fechas += [p.ultima_actividad_empresa for p in o.perfiles]
        actividad = max(_utc(f) for f in fechas if f is not None)
        dias = (ahora - actividad).days
        if dias < DIAS_VIGENCIA_AVISO_1:
            continue
        ciclo = f"venc:{o.id}:{int(actividad.timestamp())}"
        url_panel = f"/panel-empresa/ofertas/{o.id}"
        if o.estado == EstadoOferta.PAUSADA:
            if dias < DIAS_VIGENCIA_CIERRE:
                continue
            mails += pos.cambiar_estado(db, o, EstadoOferta.CERRADA, por_vencimiento=True)
            mails += av.notificar_busqueda(
                db, o, "vigencia_busqueda", f"Cerramos \"{o.titulo}\" por falta de actividad",
                "Estaba pausada hace un mes sin novedades. Si sigue vigente, podés reactivarla desde Búsquedas → Cerradas sin perder nada.",
                url_panel, boton="Ver la búsqueda", commit=False,
            )
            continue
        ya = {r for (r,) in db.query(Aviso.ref).filter(Aviso.ref.in_([f"{ciclo}:1", f"{ciclo}:2"]))}
        confirmar = f"/busqueda-vigente?t={pos.token_vigencia(o.id)}"
        if paga:
            # Una paga vigente no se pausa: un solo recordatorio por ciclo, para
            # que la cierre o la cubra si ya no está abierta (anti-ghosting).
            if f"{ciclo}:1" not in ya:
                mails += av.notificar_busqueda(
                    db, o, "vigencia_busqueda", f"¿\"{o.titulo}\" sigue vigente?",
                    f"Hace {dias} días que no hay actividad tuya en esta búsqueda. Si ya no está abierta, "
                    "cerrala o marcala como cubierta, así los rookees que aplicaron se enteran.",
                    confirmar, ref=f"{ciclo}:1", boton="Sí, sigue vigente", commit=False,
                )
            continue
        if f"{ciclo}:1" not in ya:
            mails += av.notificar_busqueda(
                db, o, "vigencia_busqueda", f"¿\"{o.titulo}\" sigue vigente?",
                f"Hace {dias} días que no hay actividad tuya en esta búsqueda. Si sigue abierta, confirmalo con un click. "
                "Si no, en una semana la vamos a pausar: no perdés nada y la reactivás cuando quieras.",
                confirmar, ref=f"{ciclo}:1", boton="Sí, sigue vigente", commit=False,
            )
        elif f"{ciclo}:2" not in ya:
            if dias >= DIAS_VIGENCIA_AVISO_2:
                mails += av.notificar_busqueda(
                    db, o, "vigencia_busqueda", f"\"{o.titulo}\" se va a pausar en unos días",
                    "Todavía no nos confirmaste si sigue vigente. Si sigue abierta, confirmalo con un click.",
                    confirmar, ref=f"{ciclo}:2", boton="Sí, sigue vigente", commit=False,
                )
        elif dias >= DIAS_VIGENCIA_PAUSA:
            mails += pos.cambiar_estado(db, o, EstadoOferta.PAUSADA, por_vencimiento=True)
            mails += av.notificar_busqueda(
                db, o, "vigencia_busqueda", f"Pausamos \"{o.titulo}\" por falta de actividad",
                "Dejó de mostrarse a rookees nuevos, pero conservás todo. Reactivala con un click; si no, en un mes la cerramos.",
                confirmar, boton="Reactivar la búsqueda", commit=False,
            )
    db.commit()
    return mails


def generar_vencimientos_plan(db: Session) -> list[av.Mail]:
    """Búsqueda gratis o paga de 60 días (Ronda 87, ver app/services/planes.py):
    avisa 7 días antes, al vencer la pausa (deja de verse) y a los 7 días la
    cierra si la empresa no la cubrió ni la renovó. Cerrarla les avisa a los
    rookees que no avanzaron, como cualquier cierre."""
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoOferta
    from app.services import planes
    from app.services import postulaciones as pos
    ahora = _ahora()
    mails: list[av.Mail] = []
    ofertas = db.query(OfertaPasantia).filter(
        OfertaPasantia.vence_el.isnot(None),
        OfertaPasantia.plan_busqueda.in_([planes.BUSQUEDA_GRATIS, planes.BUSQUEDA_PAGA]),
        OfertaPasantia.estado.in_([EstadoOferta.ACTIVA, EstadoOferta.PAUSADA]),
        # Programa de pasantías (Ronda 89): vence el programa y arrastra a sus perfiles.
        OfertaPasantia.programa_id.is_(None),
    ).all()
    for o in ofertas:
        vence = _utc(o.vence_el)
        url_panel = f"/panel-empresa/ofertas/{o.id}"
        if vence > ahora:
            if o.estado != EstadoOferta.ACTIVA or (vence - ahora).days >= planes.DIAS_AVISO_VENCIMIENTO:
                continue
            ref = f"plan:vence:{o.id}:{int(vence.timestamp())}"
            if db.query(Aviso.id).filter(Aviso.ref == ref).first():
                continue
            if o.plan_busqueda == planes.BUSQUEDA_PAGA:
                texto = "Si todavía no la cubriste, podés renovarla: 60 días con una búsqueda o 30 días a mitad de precio."
            else:
                texto = "Si todavía no la cubriste, podés pasarla a paga para que siga 60 días más."
            mails += av.notificar(
                db, "empresa", o.empresa_id, "plan_busqueda", f"\"{o.titulo}\" vence el {planes.fecha_ar(vence)}",
                texto, url_panel, ref=ref, boton="Ver la búsqueda", commit=False,
            )
            continue
        cierre = vence + timedelta(days=planes.DIAS_CIERRE_TRAS_VENCER)
        if o.estado == EstadoOferta.ACTIVA:
            mails += pos.cambiar_estado(db, o, EstadoOferta.PAUSADA, por_vencimiento=True)
            texto = (
                f"Ya no la ven los rookees, pero conservás la lista, tus notas y la preselección. "
                f"Marcala como cubierta o renovala antes del {planes.fecha_ar(cierre)}; si no, la cerramos y les avisamos a los que aplicaron."
            )
            db.flush()
            if not planes.cuenta_premium(o.empresa) and planes.cuenta_premium(o.empresa, con_gracia=True):
                fin_chat = planes.fin_busquedas_pagas(o.empresa) + timedelta(days=planes.DIAS_GRACIA_CHAT)
                texto += f" El chat sigue abierto hasta el {planes.fecha_ar(fin_chat)} para las conversaciones que ya tenés."
            mails += av.notificar(
                db, "empresa", o.empresa_id, "plan_busqueda", f"\"{o.titulo}\" venció",
                texto, url_panel, boton="Ver la búsqueda", commit=False,
            )
        elif planes.vencida(o) and cierre <= ahora:
            mails += pos.cambiar_estado(db, o, EstadoOferta.CERRADA, por_vencimiento=True)
            mails += av.notificar(
                db, "empresa", o.empresa_id, "plan_busqueda", f"Cerramos \"{o.titulo}\"",
                "Venció hace una semana y no la cubriste ni la renovaste. Les avisamos a los rookees que aplicaron. "
                "Si sigue vigente, podés renovarla desde la búsqueda.",
                url_panel, boton="Ver la búsqueda", commit=False,
            )
    db.commit()
    return mails


def generar_regalo_por_vencer(db: Session) -> list[av.Mail]:
    """Primera búsqueda paga de regalo (Ronda 100): un aviso 7 días antes de
    que venza sin usarse. Uno por regalo (`ref`)."""
    from app.models.creditos import LoteCreditos
    from app.services import planes
    ahora = _ahora()
    mails: list[av.Mail] = []
    lotes = db.query(LoteCreditos).filter(
        LoteCreditos.es_regalo.is_(True),
        LoteCreditos.usados < LoteCreditos.cantidad,
        LoteCreditos.vence_el > ahora,
        LoteCreditos.vence_el <= ahora + timedelta(days=planes.DIAS_AVISO_VENCIMIENTO),
    ).all()
    for lote in lotes:
        ref = f"regalo:vence:{lote.id}"
        if db.query(Aviso.id).filter(Aviso.ref == ref).first():
            continue
        mails += av.notificar(
            db, "empresa", lote.empresa_id, "plan_busqueda",
            f"Tu búsqueda paga de regalo vence el {planes.fecha_ar(lote.vence_el)}",
            "Si no la usás antes, se pierde. Con ella ves a todos los rookees compatibles y les podés escribir por el chat.",
            "/panel-empresa?tab=crear", ref=ref, boton="Publicar mi búsqueda de regalo", commit=False,
        )
    db.commit()
    return mails


def generar_documentos_por_vencer(db: Session) -> list[av.Mail]:
    """Constancia de alumno regular o de título en trámite (2026-12-02): vale 12
    meses desde que se emitió. 15 días antes se le avisa al rookee y, al vencer,
    deja de estar verificado y se le avisa. Un aviso de cada uno por documento
    (`ref`). Solo mira la verificación que salió de ese documento: el más
    reciente que subió (`constancia_activa`).

    Ronda 104 (2026-12-03): la verificación a mano de una facultad o el admin
    sin un documento vigente vence igual, a los 12 meses
    (`Alumno.verificacion_manual_vence_el`), con los mismos dos avisos."""
    from sqlalchemy import and_, or_
    from app.models.alumnos import Alumno, ArchivoConstancia
    from app.models.enums import EstadoVerificacionEstudiante as EV
    from app.services.situacion import DIAS_AVISO_VENCIMIENTO_DOCUMENTO, TIPOS_DOCUMENTO, vencimiento_verificacion
    hoy = _hora_ar(_ahora()).date()
    limite = hoy + timedelta(days=DIAS_AVISO_VENCIMIENTO_DOCUMENTO)
    mails: list[av.Mail] = []
    alumnos = (
        db.query(Alumno)
        .filter(
            Alumno.estado_verificacion_estudiante.in_([EV.VERIFICADO_AUTOMATICO, EV.VERIFICADO_MANUAL]),
            Alumno.eliminada_en.is_(None),
            or_(
                and_(Alumno.estado_verificacion_estudiante == EV.VERIFICADO_MANUAL,
                     Alumno.verificacion_manual_vence_el <= limite),
                Alumno.constancias.any(and_(ArchivoConstancia.vence_el.isnot(None), ArchivoConstancia.vence_el <= limite)),
            ),
        )
        .all()
    )
    for a in alumnos:
        vence = vencimiento_verificacion(a)
        if vence is None or vence > limite:
            continue
        fecha = vence.strftime("%d/%m/%Y")
        manual = a.estado_verificacion_estudiante == EV.VERIFICADO_MANUAL and a.verificacion_manual_vence_el is not None
        if manual:
            # Sin documento: se le pide la constancia que nunca subió.
            clave = f"verif:{a.id}:{vence.isoformat()}"
            titulo_vencio = "Tu verificación de estudiante venció"
            texto_vencio = "Tu perfil ya no muestra la verificación a las empresas. Subí tu constancia de alumno regular desde Mi Perfil."
            titulo_vence = f"Tu verificación de estudiante vence el {fecha}"
            texto_vence = "Subí tu constancia de alumno regular antes de esa fecha para que tu perfil siga mostrando la verificación a las empresas."
            boton = "Subir constancia"
        else:
            c = a.constancia_activa
            documento = TIPOS_DOCUMENTO.get(c.tipo_documento, "documento").lower()
            clave = f"doc:{c.id}"
            titulo_vencio = f"Tu {documento} venció"
            texto_vencio = "Tu perfil ya no muestra la verificación a las empresas. Subí una nueva desde Mi Perfil."
            titulo_vence = f"Tu {documento} vence el {fecha}"
            texto_vence = "Subí una nueva antes de esa fecha para que tu perfil siga mostrando la verificación a las empresas."
            boton = "Subir la nueva"
        # Mismas ref que antes para los documentos ("doc:vence:<id>").
        prefijo, resto = clave.split(":", 1)
        if vence <= hoy:
            a.estado_verificacion_estudiante = EV.SIN_VERIFICAR
            ref, titulo, texto = f"{prefijo}:vencio:{resto}", titulo_vencio, texto_vencio
        else:
            ref, titulo, texto = f"{prefijo}:vence:{resto}", titulo_vence, texto_vence
        if db.query(Aviso.id).filter(Aviso.ref == ref).first():
            continue
        mails += av.notificar(
            db, "alumno", a.id, "cuenta", titulo, texto,
            "/panel-alumno?vista=perfil", ref=ref, boton=boton, commit=False,
        )
    db.commit()
    return mails


def generar_seguis_buscando(db: Session) -> list[av.Mail]:
    """Rookee sin entrar hace 60 días: se le pregunta si sigue buscando. Si a los 74
    no respondió ni entró, se pausa su búsqueda: deja de aparecerles a las empresas
    y de recibir ofertas nuevas, hasta que vuelva a entrar."""
    from app.models.alumnos import Alumno
    from app.models.enums import EstadoBusqueda
    from app.services import postulaciones as pos
    ahora = _ahora()
    filas = db.query(Alumno).filter(
        Alumno.estado_busqueda == EstadoBusqueda.ACTIVO,
        Alumno.suspendido.is_(False), Alumno.eliminada_en.is_(None),
        Alumno.ultima_actividad <= ahora - timedelta(days=DIAS_SEGUIS_BUSCANDO),
    ).all()
    mails: list[av.Mail] = []
    for a in filas:
        actividad = _utc(a.ultima_actividad)
        ref = f"seguis:{a.id}:{int(actividad.timestamp())}"
        if not db.query(Aviso.id).filter(Aviso.ref == ref).first():
            mails += av.notificar(
                db, "alumno", a.id, "seguis_buscando", "¿Seguís buscando?",
                "Hace un tiempo que no entrás a rookee. Contanos si seguís buscando, así las empresas saben si pueden contar con vos.",
                f"/seguis-buscando?t={pos.token_seguis_buscando(a.id)}", ref=ref, boton="Responder", commit=False,
            )
        elif (ahora - actividad).days >= DIAS_PAUSAR_BUSQUEDA:
            a.estado_busqueda = EstadoBusqueda.PAUSADO
            a.busqueda_pausada_auto = True
            mails += av.notificar(
                db, "alumno", a.id, "seguis_buscando", "Pausamos tu búsqueda en rookee",
                "Como no entraste, las empresas dejan de verte en sus listas y no te mandamos ofertas nuevas. Entrá cuando quieras y se reactiva sola.",
                "/panel-alumno?vista=perfil", boton="Entrar a rookee", commit=False,
            )
    db.commit()
    return mails


def generar_mediaciones_vencidas(db: Session) -> list[av.Mail]:
    """Postulaciones que una facultad tiene en revisión: recordatorio a los 7
    días y aprobación automática a los 14, para que el rookee no quede trabado
    por una demora administrativa."""
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoInteraccion, EstadoOferta
    from app.models.interacciones import InteraccionMatch
    from app.services import planes
    ahora = _ahora()
    filas = db.query(InteraccionMatch).join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id).filter(
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
        InteraccionMatch.estado_mediacion == planes.MEDIACION_PENDIENTE,
        InteraccionMatch.mediacion_facultad_id.isnot(None),
        OfertaPasantia.estado.in_([EstadoOferta.ACTIVA, EstadoOferta.PAUSADA]),
        InteraccionMatch.fecha_ultima_accion <= ahora - timedelta(days=DIAS_MEDIACION_RECORDATORIO),
    ).all()
    por_facultad: dict[int, dict] = {}
    mails: list[av.Mail] = []
    for i in filas:
        grupo = por_facultad.setdefault(i.mediacion_facultad_id, {"recordar": [], "aprobadas": 0})
        if (ahora - _utc(i.fecha_ultima_accion)).days < DIAS_MEDIACION_APROBAR:
            grupo["recordar"].append(i)
            continue
        i.estado_mediacion = planes.MEDIACION_APROBADA
        i.mediacion_fecha = ahora
        grupo["aprobadas"] += 1
        o = i.oferta
        mails += av.notificar(
            db, "alumno", i.alumno_id, "postulacion_facultad", f"Tu aplicación a \"{o.titulo}\" ya le llegó a la empresa",
            f"{av._nombre_empresa(o.empresa)} ya puede ver tu perfil.",
            av.url_oferta_alumno(o.id), boton="Ver la oferta", commit=False,
        )
        mails += av.interes_nuevo(db, o, i.alumno, commit=False)
    url = "/panel-facultad?seccion=postulaciones"
    for facultad_id, grupo in por_facultad.items():
        if grupo["aprobadas"]:
            n = grupo["aprobadas"]
            mails += av.notificar(
                db, "facultad", facultad_id, "postulaciones_pendientes",
                f"Se aprobaron solas {n} postulación{'es' if n != 1 else ''} sin revisar",
                f"Pasaron {DIAS_MEDIACION_APROBAR} días sin una decisión, así que la empresa ya puede ver esos perfiles.",
                url, boton="Ver postulaciones", commit=False,
            )
        if grupo["recordar"]:
            n = len(grupo["recordar"])
            ref = f"medrec:{facultad_id}:{max(i.id for i in grupo['recordar'])}"
            if not db.query(Aviso.id).filter(Aviso.ref == ref).first():
                mails += av.notificar(
                    db, "facultad", facultad_id, "postulaciones_pendientes",
                    f"{n} postulación{'es esperan' if n != 1 else ' espera'} tu revisión hace más de {DIAS_MEDIACION_RECORDATORIO} días",
                    f"A los {DIAS_MEDIACION_APROBAR} días sin una decisión se aprueban solas.",
                    url, ref=ref, boton="Revisar", commit=False,
                )
    db.commit()
    return mails


# --------------------------------------------------------------- resúmenes --

def _armar_resumen(d: av.Destinatario, avisos: list[Aviso], semanal: bool) -> av.Mail:
    n = len(avisos)
    periodo = "esta semana" if semanal else "desde el último resumen"
    asunto = (f"Tu resumen semanal de rookee: {n} novedad{'es' if n != 1 else ''}" if semanal
              else f"Tu resumen de rookee: {n} novedad{'es' if n != 1 else ''}")
    cuerpo = f"{av._saludo(d)}\n\nEsto pasó {periodo}:"
    texto_lista = ""
    items = ""
    for a in avisos[:30]:
        link = url_frontend(a.url or av.RUTA_PANEL[d.tipo])
        texto_lista += f"\n\n• {a.titulo}" + (f"\n  {a.texto}" if a.texto else "") + f"\n  {link}"
        items += (
            f'<tr><td style="padding:12px 0;border-top:1px solid {LINEA}">'
            f'<a href="{escape(link, quote=True)}" style="color:{TEXTO};font-weight:bold;text-decoration:none">{escape(comillas(a.titulo))}</a>'
            + (f'<div style="color:{SECUNDARIO};font-size:14px;margin-top:2px">{escape(a.texto)}</div>' if a.texto else "")
            + "</td></tr>"
        )
    if n > 30:
        texto_lista += f"\n\n… y {n - 30} más."
        items += f'<tr><td style="padding:12px 0;border-top:1px solid {LINEA};color:{SECUNDARIO}">… y {n - 30} más.</td></tr>'
    html_extra = f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 0">{items}</table>'
    opciones = {
        "boton": ("Ver todo en rookee", url_frontend(av.RUTA_PANEL[d.tipo])),
        "links_pie": [("Configurar notificaciones", url_frontend(av.RUTA_AJUSTES[d.tipo]))],
        "html_extra": html_extra,
        "titulo": f"{n} novedad{'es' if n != 1 else ''} {periodo}",
        "preheader": avisos[0].titulo,
    }
    # El cuerpo de texto lleva la lista; el HTML la lleva como tabla (html_extra).
    return av.Mail(d.email, asunto, cuerpo + texto_lista, {**opciones, "cuerpo_html": av._saludo(d)})


def enviar_resumenes(db: Session, frecuencia: str) -> list[av.Mail]:
    pendientes = db.query(Aviso).filter(Aviso.email_estado == frecuencia).order_by(Aviso.fecha_creacion).all()
    por_usuario: dict[tuple[str, int], list[Aviso]] = {}
    for a in pendientes:
        por_usuario.setdefault((a.destinatario_tipo, a.destinatario_id), []).append(a)
    mails: list[av.Mail] = []
    ahora = _ahora()
    for (tipo, id_), lista in por_usuario.items():
        d = av._destinatarios(db, tipo, [id_]).get(id_)
        guardados = av._valores_guardados(db, tipo, [id_]).get(id_, {})
        incluir = []
        for a in lista:
            try:
                cat = av.categoria(tipo, a.categoria)
            except KeyError:
                a.email_estado = "omitido"
                continue
            actual = av.frecuencia_de(guardados, cat)
            if a.leido or not d or not d.activo or not d.email or actual == av.NUNCA:
                a.email_estado = "omitido"   # ya lo vio en la plataforma o ya no lo quiere
            elif frecuencia == av.DIARIO and actual == av.SEMANAL:
                a.email_estado = av.SEMANAL  # cambió a semanal: espera al lunes
            else:
                incluir.append(a)
        if incluir:
            mails.append(_armar_resumen(d, incluir, semanal=frecuencia == av.SEMANAL))
            for a in incluir:
                a.email_estado, a.fecha_email = "enviado", ahora
    db.commit()
    return mails


def limpiar_viejos(db: Session) -> None:
    db.query(Aviso).filter(Aviso.fecha_creacion < _ahora() - timedelta(days=180)).delete(synchronize_session=False)
    db.commit()


def correr_tarea_diaria(db: Session, semanal: bool | None = None) -> dict:
    if semanal is None:
        semanal = _hora_ar(_ahora()).weekday() == 0  # lunes
    mails = generar_recordatorios_mensajes(db)
    mails += generar_ofertas_sin_movimiento(db)
    mails += generar_interesados_sin_revisar(db)
    mails += generar_vencimientos(db)
    mails += generar_vencimientos_plan(db)
    mails += generar_regalo_por_vencer(db)
    mails += generar_seguis_buscando(db)
    mails += generar_mediaciones_vencidas(db)
    mails += generar_documentos_por_vencer(db)
    mails += enviar_resumenes(db, av.DIARIO)
    if semanal:
        mails += enviar_resumenes(db, av.SEMANAL)
    limpiar_viejos(db)
    from app.services.sistema import limpiar_errores_viejos
    limpiar_errores_viejos(db)
    av.enviar_mails(mails)
    from app.services.cuenta import purgar_papelera, purgar_altas_sin_confirmar
    purgar_papelera(db)
    purgar_altas_sin_confirmar(db)
    # Las justificaciones guardadas que todavía hablen de "el alumno" o "la búsqueda".
    from app.services.matcheabilidad import corregir_explicaciones_guardadas
    corregidas = corregir_explicaciones_guardadas(db)
    # Sedes que Georef no pudo ubicar (estaba caído o la sede es vieja).
    from app.models.empresas import SedeEmpresa
    from app.services.sedes import ubicar_sedes
    sedes_ubicadas = ubicar_sedes(db, db.query(SedeEmpresa).filter(SedeEmpresa.latitud.is_(None)).limit(200).all())
    return {"mails": len(mails), "semanal": semanal, "justificaciones_corregidas": corregidas, "sedes_ubicadas": sedes_ubicadas}


# ------------------------------------------------------------- programador --

def _reclamar(db: Session) -> bool:
    """True si este proceso ganó la corrida de hoy."""
    ahora = _ahora()
    local = _hora_ar(ahora)
    if local.hour < HORA_LOCAL:
        return False
    inicio_hoy = datetime(local.year, local.month, local.day, tzinfo=timezone.utc) + timedelta(hours=3)
    if not db.get(TareaProgramada, CLAVE_TAREA):
        try:
            db.add(TareaProgramada(clave=CLAVE_TAREA, ultima_ejecucion=None))
            db.commit()
        except IntegrityError:
            db.rollback()
    filas = db.query(TareaProgramada).filter(
        TareaProgramada.clave == CLAVE_TAREA,
        (TareaProgramada.ultima_ejecucion.is_(None)) | (TareaProgramada.ultima_ejecucion < inicio_hoy),
    ).update({"ultima_ejecucion": ahora}, synchronize_session=False)
    db.commit()
    return filas == 1


def _anotar_fin(db: Session, resultado: dict | None, error: Exception | None) -> None:
    """Cómo terminó la corrida de hoy, para "Estado del sistema" del admin
    (antes solo quedaba cuándo arrancó)."""
    import json
    from app.services import sistema
    try:
        fila = db.get(TareaProgramada, CLAVE_TAREA)
        if fila:
            fila.terminada_en = _ahora()
            fila.resultado = json.dumps(resultado, ensure_ascii=False) if resultado is not None else None
            fila.error = str(error)[:2000] if error else None
            db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        print(f"[avisos] no se pudo anotar el fin de la tarea: {e}")
    if error:
        sistema.registrar_error("tarea", str(error))


def _bucle():
    from app.database import SessionLocal
    while True:
        db = SessionLocal()
        try:
            if _reclamar(db):
                try:
                    r = correr_tarea_diaria(db)
                except Exception as e:  # noqa: BLE001
                    db.rollback()
                    _anotar_fin(db, None, e)
                    raise
                print(f"[avisos] tarea diaria: {r}")
                _anotar_fin(db, r, None)
        except Exception as e:  # noqa: BLE001 — el hilo no se puede morir
            print(f"[avisos] falló la tarea diaria: {e}")
            db.rollback()
        finally:
            db.close()
        time.sleep(INTERVALO_SEGUNDOS)


_iniciado = False


def iniciar() -> None:
    """Arranca el hilo (una vez por proceso). `AVISOS_PROGRAMADOS=false` lo apaga."""
    global _iniciado
    if _iniciado or os.getenv("AVISOS_PROGRAMADOS", "true").lower() in ("false", "0", "no"):
        return
    _iniciado = True
    threading.Thread(target=_bucle, name="avisos-diarios", daemon=True).start()
