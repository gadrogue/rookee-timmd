"""Seguimiento de postulaciones y vigencia de búsquedas (Ronda 74, 2026-11-05,
anti-ghosting). Decisiones de Gonzalo:

- El rookee ve en qué estado está su postulación. "Vista" y "En evaluación"
  solo si la empresa lo deja (`OfertaPasantia.mostrar_avance`, prendido por defecto desde 2026-11-20).
- El descarte de la empresa NO se avisa solo: lo comunica ella cuando quiere
  (`comunicar_descartes`) y, si no, el rookee se entera al cerrarse la búsqueda.
- En un par sin chat (plan tradicional o facultad que restringió a la empresa)
  el contacto se pide, con un tope por búsqueda. Hasta pedirlo, el CV va
  bloqueado. No busca impedir el contacto, solo hacerlo menos cómodo que con
  el plan premium.
- El LinkedIn no lo ve ninguna empresa hasta que hubo contacto (2026-11-11).
"""
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.models.carpetas import DescarteCandidato, ShortlistOferta
from app.models.chat import Conversacion
from app.models.empresas import OfertaPasantia
from app.models.enums import EstadoBusqueda, EstadoInteraccion, EstadoOferta
from app.models.interacciones import InteraccionMatch
from app.models.postulaciones import ContactoPedido, Contratacion
from app.services import avisos, planes

TOPE_CONTACTOS = 5
CONTRATO_ROOKEE, CONTRATO_EXTERNO, CONTRATO_NO_INFORMA = "rookee", "externo", "no_informa"
TIPOS_CONTRATACION = (CONTRATO_ROOKEE, CONTRATO_EXTERNO, CONTRATO_NO_INFORMA)
DIAS_VALIDEZ_TOKEN_VIGENCIA = 90
DIAS_ROOKEE_INACTIVO = 60


def ahora() -> datetime:
    return datetime.now(timezone.utc)


def marcar_actividad(oferta: OfertaPasantia) -> None:
    """Cualquier cosa que haga la empresa con la búsqueda reinicia el plazo de
    "¿sigue vigente?". No hace commit. En un perfil de programa también cuenta
    para el programa, que es lo que mira la tarea diaria."""
    momento = ahora()
    oferta.ultima_actividad_empresa = momento
    if oferta.programa_id is not None and oferta.programa is not None:
        oferta.programa.ultima_actividad_empresa = momento


# ----------------------------------------------------------- estado visible --

@dataclass
class DatosPostulacion:
    preseleccionadas: set = field(default_factory=set)
    descartadas: set = field(default_factory=set)
    contactadas: set = field(default_factory=set)
    contratadas: set = field(default_factory=set)
    entrevistas: set = field(default_factory=set)


def datos_de_alumno(db: Session, alumno_id: int, oferta_ids: list[int]) -> DatosPostulacion:
    """Se trae una sola vez por listado (sin una consulta por oferta)."""
    if not oferta_ids:
        return DatosPostulacion()

    def ids(modelo):
        return {oid for (oid,) in db.query(modelo.oferta_id).filter(
            modelo.alumno_id == alumno_id, modelo.oferta_id.in_(oferta_ids),
        )}
    entrevistas = {oid for (oid,) in db.query(ShortlistOferta.oferta_id).filter(
        ShortlistOferta.alumno_id == alumno_id, ShortlistOferta.oferta_id.in_(oferta_ids),
        ShortlistOferta.entrevista_en.isnot(None),
    )}
    return DatosPostulacion(ids(ShortlistOferta), ids(DescarteCandidato), ids(ContactoPedido), ids(Contratacion), entrevistas)


def estado_postulacion(i: InteraccionMatch | None, o: OfertaPasantia, d: DatosPostulacion) -> str | None:
    """None = no hay nada propio que mostrar (no se postuló, la facultad la
    tiene en revisión o la rechazó, o la búsqueda se cerró sin más datos: el
    chip ya dice su estado). El orden importa: el resultado le gana al avance.
    Un descarte sin comunicar nunca se filtra: se ve como si no hubiera pasado."""
    if i is None or i.estado != EstadoInteraccion.INTERESADO or i.estado_mediacion in planes.MEDIACION_OCULTA:
        return None
    if o.id in d.contratadas:
        return "seleccionado"
    if i.descarte_comunicado_en:
        return "no_avanzo"
    if o.estado == EstadoOferta.CUBIERTA:
        return "eligieron_otra" if o.contratacion_tipo in (CONTRATO_ROOKEE, CONTRATO_EXTERNO) else None
    if o.estado == EstadoOferta.CERRADA:
        return None
    # Entrevista (Ronda 95): el rookee ya lo sabe, así que se muestra aunque la
    # empresa no muestre el avance. No mira el descarte: uno sin comunicar no
    # se filtra (el chip seguiría igual).
    if o.id in d.entrevistas:
        return "en_entrevista"
    if o.id in d.contactadas:
        return "contacto_pedido"
    if not o.mostrar_avance:
        return "enviada"
    if o.id in d.preseleccionadas and o.id not in d.descartadas:
        return "en_evaluacion"
    return "vista" if i.fecha_vista_empresa else "enviada"


# ----------------------------------------------------------------- contacto --

def alumnos_contactados(db: Session, empresa_id: int) -> set[int]:
    """Con pedirlo una vez alcanza: el email ya lo tiene para todas sus búsquedas."""
    return {aid for (aid,) in db.query(ContactoPedido.alumno_id).join(
        OfertaPasantia, OfertaPasantia.id == ContactoPedido.oferta_id,
    ).filter(OfertaPasantia.empresa_id == empresa_id)}


def contactos_usados(db: Session, oferta_id: int) -> int:
    return db.query(ContactoPedido).filter(ContactoPedido.oferta_id == oferta_id).count()


def alumnos_con_conversacion(db: Session, empresa_id: int) -> set[int]:
    return {aid for (aid,) in db.query(Conversacion.alumno_id).filter(Conversacion.empresa_id == empresa_id)}


def sin_revisar(aplico: bool, preseleccionado: bool, descartado: bool, contactado: bool) -> bool:
    """La única definición de "aplicación sin revisar" (2026-11-20): aplicó y la
    empresa todavía no lo preseleccionó, no lo descartó y no se contactó con él
    (chat, o el contacto pedido en una búsqueda gratis). Abrir su perfil no
    cuenta. La usan la tarjeta de la búsqueda, el `sin_revisar` de cada rookee
    (Inicio, modo revisión, lista, estadísticas) y el recordatorio de la tarea
    diaria. Chat y contacto pedido son por empresa, no por búsqueda."""
    return aplico and not preseleccionado and not descartado and not contactado


def motivo_no_contactar(db: Session, empresa_id: int, alumno_id: int, oferta_id: int | None) -> str | None:
    """Con búsqueda paga la empresa puede escribirle a cualquier rookee
    compatible, salvo desde una búsqueda a la que le dijo "No me interesa"
    (2026-11-17, decisión de Gonzalo). Desde otra búsqueda suya que no haya
    descartado, sí. Devuelve el texto para mostrar, o None si se puede.

    A propósito NO mira el motivo del descarte: es anónimo (solo suma a las
    estadísticas) y bloquear distinto según el motivo se lo revelaría a la
    empresa. Una conversación que ya existe no pasa por acá (el rookee la
    bloquea si quiere)."""
    interacciones = db.query(InteraccionMatch).join(
        OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id,
    ).filter(
        InteraccionMatch.alumno_id == alumno_id, OfertaPasantia.empresa_id == empresa_id,
    ).all()
    descartes = [i for i in interacciones if i.estado == EstadoInteraccion.DESCARTADO]
    if oferta_id is not None:
        if any(i.oferta_id == oferta_id for i in descartes):
            return "Este rookee indicó que no le interesa esta búsqueda."
        # Quien dijo que no está buscando no recibe mensajes nuevos, salvo que
        # haya aplicado a esta búsqueda o esté preseleccionado en ella (mismo
        # criterio que la lista de rookees, Ronda 75; 2026-11-19).
        from app.models.alumnos import Alumno
        alumno = db.get(Alumno, alumno_id)
        if alumno is not None and not rookee_buscando(alumno):
            aplico = any(i.oferta_id == oferta_id and i.estado == EstadoInteraccion.INTERESADO for i in interacciones)
            preseleccionado = db.query(ShortlistOferta.id).filter(
                ShortlistOferta.oferta_id == oferta_id, ShortlistOferta.alumno_id == alumno_id,
            ).first() is not None
            if not aplico and not preseleccionado:
                return "Este rookee indicó que por ahora no está buscando."
        return None
    # Sin búsqueda de referencia: solo si descartó todas las que respondió.
    if descartes and len(descartes) == len([i for i in interacciones if i.estado != EstadoInteraccion.VISTO]):
        return "Este rookee indicó que no le interesan tus búsquedas."
    return None


def linkedin_visible(alumno_id: int, contactados: set[int], con_conversacion: set[int]) -> bool:
    """El LinkedIn es un canal para hablarle al rookee por afuera de rookee
    (2026-11-11, decisión de Gonzalo): ninguna empresa lo ve, de ningún plan,
    hasta que hubo contacto (una conversación o el contacto pedido)."""
    return alumno_id in contactados or alumno_id in con_conversacion


def ocultar_linkedin(detalle: dict, motivo: str) -> dict:
    """`motivo` le dice al front qué texto mostrar: "contacto" (tiene que
    pedirlo) o "chat" (se ve cuando le escriba)."""
    if detalle.get("linkedin_url"):
        detalle["linkedin_bloqueado"] = True
        detalle["linkedin_bloqueo_motivo"] = motivo
    detalle["linkedin_url"] = None
    return detalle


def aplicar_bloqueo_contacto(detalle: dict, item: dict, contactados: set[int], con_conversacion: set[int]) -> dict:
    """Saca el CV de lo que ve una empresa sin chat con este rookee, hasta que
    pida el contacto (con el contacto pedido suma el email). El LinkedIn no lo
    ve ninguna empresa hasta que hubo contacto (`linkedin_visible`)."""
    a = item["alumno"]
    sin_chat = not item.get("plan_premium", True)
    pedido = a.id in contactados
    bloqueado = sin_chat and not pedido
    detalle["contacto_pedido"] = sin_chat and pedido
    detalle["contacto_bloqueado"] = bloqueado
    detalle["email_contacto"] = a.email if (sin_chat and pedido) else None
    if bloqueado:
        detalle["cv_bloqueado"] = bool(detalle.get("cv"))
        detalle["cv"] = None
    if not linkedin_visible(a.id, contactados, con_conversacion):
        ocultar_linkedin(detalle, "contacto" if sin_chat else "chat")
    return detalle


# ------------------------------------------------------------------ descarte --

def comunicar_descartes(db: Session, oferta: OfertaPasantia, interacciones: list[InteraccionMatch]) -> list[avisos.Mail]:
    if not interacciones:
        return []
    momento = ahora()
    for i in interacciones:
        i.descarte_comunicado_en = momento
    nombre = avisos._nombre_empresa(oferta.empresa)
    return avisos.notificar_varios(
        db, "alumno", [i.alumno_id for i in interacciones], "resultado_postulacion",
        f"{nombre} no va a avanzar con tu aplicación a \"{oferta.titulo}\"",
        "Podés seguir aplicando a otras ofertas en rookee.",
        avisos.url_oferta_alumno(oferta.id), boton="Ver la oferta", commit=False,
    )


def descartes_sin_comunicar(db: Session, oferta_id: int) -> list[InteraccionMatch]:
    """Solo quien marcó "Me interesa": al resto no hay nada que avisarle."""
    return db.query(InteraccionMatch).join(
        DescarteCandidato,
        (DescarteCandidato.oferta_id == InteraccionMatch.oferta_id)
        & (DescarteCandidato.alumno_id == InteraccionMatch.alumno_id),
    ).filter(
        InteraccionMatch.oferta_id == oferta_id,
        InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
        InteraccionMatch.descarte_comunicado_en.is_(None),
    ).all()


def revertir_descarte_comunicado(db: Session, oferta: OfertaPasantia, alumno_id: int) -> list[avisos.Mail]:
    """La empresa reconsideró a alguien a quien ya le había avisado: hay que
    decírselo, porque cree que quedó afuera. No hace commit."""
    i = db.query(InteraccionMatch).filter(
        InteraccionMatch.oferta_id == oferta.id, InteraccionMatch.alumno_id == alumno_id,
    ).first()
    if not i or not i.descarte_comunicado_en:
        return []
    i.descarte_comunicado_en = None
    return avisos.notificar(
        db, "alumno", alumno_id, "resultado_postulacion",
        f"{avisos._nombre_empresa(oferta.empresa)} volvió a considerar tu aplicación a \"{oferta.titulo}\"",
        "Tu aplicación sigue en curso.", avisos.url_oferta_alumno(oferta.id), boton="Ver la oferta", commit=False,
    )


# -------------------------------------------------------------------- cierre --

def destinatarios_cierre(db: Session, oferta_id: int) -> set[int]:
    """A quién le importa que una búsqueda termine: interesados, preseleccionados,
    contactados y quienes conversaron por ella. No incluye a quien ya sabe que
    quedó afuera (descarte comunicado)."""
    ids = {aid for (aid,) in db.query(InteraccionMatch.alumno_id).filter(
        InteraccionMatch.oferta_id == oferta_id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
    )}
    for modelo in (ShortlistOferta, ContactoPedido, Conversacion):
        ids |= {aid for (aid,) in db.query(modelo.alumno_id).filter(modelo.oferta_id == oferta_id)}
    ids -= {aid for (aid,) in db.query(InteraccionMatch.alumno_id).filter(
        InteraccionMatch.oferta_id == oferta_id, InteraccionMatch.descarte_comunicado_en.isnot(None),
    )}
    return ids


def cambiar_estado(
    db: Session, oferta: OfertaPasantia, nuevo: EstadoOferta, *,
    contratacion_tipo: str | None = None, contratados: list[int] | None = None,
    por_vencimiento: bool = False,
) -> list[avisos.Mail]:
    """Único lugar que cambia el estado de una búsqueda y avisa a los rookees.
    No hace commit. `por_vencimiento` = lo hizo la tarea diaria, no la empresa.

    Programa de pasantías (Ronda 89, ver app/services/programa.py): pausar o
    reanudar un perfil abierto pausa o reanuda todo el programa; lo que le pasa
    al programa se copia a sus perfiles; cubrir o cerrar el último perfil
    abierto cierra el programa."""
    from app.services import programa as prog
    padre = oferta.programa if oferta.programa_id is not None else None
    if padre is not None and nuevo in prog.ABIERTOS and oferta.estado in prog.ABIERTOS and padre.estado in prog.ABIERTOS:
        return cambiar_estado(db, padre, nuevo, por_vencimiento=por_vencimiento)
    anterior, cambio_anterior = oferta.estado, oferta.fecha_ultimo_cambio_estado
    mails = _cambiar_estado_una(db, oferta, nuevo, contratacion_tipo=contratacion_tipo,
                                contratados=contratados, por_vencimiento=por_vencimiento)
    if anterior == nuevo:
        return mails
    if oferta.es_programa:
        prog.cascada_desde_programa(oferta, anterior, nuevo, por_vencimiento, cambio_anterior)
    elif padre is not None:
        if nuevo in prog.ABIERTOS and padre.estado not in prog.ABIERTOS:
            _cambiar_estado_una(db, padre, nuevo)
        elif nuevo not in prog.ABIERTOS:
            prog.cerrar_si_no_queda_ninguno(oferta)
    return mails


def _cambiar_estado_una(
    db: Session, oferta: OfertaPasantia, nuevo: EstadoOferta, *,
    contratacion_tipo: str | None = None, contratados: list[int] | None = None,
    por_vencimiento: bool = False,
) -> list[avisos.Mail]:
    anterior = oferta.estado
    if nuevo == anterior:
        return []
    momento = ahora()
    oferta.estado = nuevo
    oferta.fecha_ultimo_cambio_estado = momento
    oferta.pausada_por_vencimiento = por_vencimiento and nuevo == EstadoOferta.PAUSADA
    if not por_vencimiento:
        marcar_actividad(oferta)
    if anterior == EstadoOferta.ACTIVA:
        oferta.fecha_cierre = momento
    elif nuevo == EstadoOferta.ACTIVA:
        # Empieza un ciclo nuevo: nada queda archivado ni protegido por una
        # restauración manual, y deja de valer quién había sido contratado.
        oferta.fecha_cierre = None
        oferta.contratacion_tipo = None
        db.query(Contratacion).filter(Contratacion.oferta_id == oferta.id).delete(synchronize_session=False)
        db.query(InteraccionMatch).filter(InteraccionMatch.oferta_id == oferta.id).update(
            {"archivada": False, "restaurada_manualmente": False}, synchronize_session=False,
        )

    nombre = avisos._nombre_empresa(oferta.empresa)
    # El rookee nunca ve un perfil suelto: el link va al programa.
    url = avisos.url_oferta_alumno(oferta.programa_id or oferta.id)
    if nuevo in (EstadoOferta.ACTIVA, EstadoOferta.PAUSADA):
        if {anterior, nuevo} != {EstadoOferta.ACTIVA, EstadoOferta.PAUSADA}:
            return []
        ids = [aid for (aid,) in db.query(InteraccionMatch.alumno_id).filter(
            InteraccionMatch.oferta_id == oferta.id, InteraccionMatch.estado == EstadoInteraccion.INTERESADO,
        )]
        if nuevo == EstadoOferta.ACTIVA:
            titulo, texto = f"\"{oferta.titulo}\" volvió a estar activa", f"{nombre} reactivó una oferta a la que aplicaste."
        else:
            titulo = f"\"{oferta.titulo}\" está pausada"
            texto = f"{nombre} pausó la oferta por ahora. Tu aplicación sigue guardada: te avisamos si la reactiva."
        return avisos.notificar_varios(db, "alumno", ids, "cambios_oferta", titulo, texto, url,
                                       boton="Ver la oferta", commit=False)

    resto = destinatarios_cierre(db, oferta.id)
    mails: list[avisos.Mail] = []
    if nuevo == EstadoOferta.CERRADA:
        titulo, texto = f"{nombre} cerró la oferta \"{oferta.titulo}\"", "Seguí explorando otras oportunidades en rookee."
    else:
        oferta.contratacion_tipo = contratacion_tipo
        elegidos = list(contratados or [])
        for aid in elegidos:
            db.add(Contratacion(oferta_id=oferta.id, alumno_id=aid))
        if elegidos:
            mails += avisos.notificar_varios(
                db, "alumno", elegidos, "resultado_postulacion",
                f"¡{nombre} te eligió para \"{oferta.titulo}\"!",
                "Felicitaciones. La empresa nos contó que te eligió para este puesto.",
                url, boton="Ver la oferta", commit=False,
            )
        resto -= set(elegidos)
        if contratacion_tipo in (CONTRATO_ROOKEE, CONTRATO_EXTERNO):
            titulo, texto = f"{nombre} eligió a otra persona para \"{oferta.titulo}\"", "Seguí explorando otras oportunidades en rookee."
        else:
            titulo, texto = f"{nombre} cubrió el puesto de \"{oferta.titulo}\"", "La oferta terminó. Seguí explorando otras oportunidades en rookee."
    mails += avisos.notificar_varios(db, "alumno", resto, "cambios_oferta", titulo, texto, url,
                                     boton="Ver la oferta", commit=False)
    return mails


# --------------------------------------------------- ¿el rookee sigue buscando? --

def rookee_buscando(alumno) -> bool:
    return alumno.estado_busqueda == EstadoBusqueda.ACTIVO


def fijar_estado_busqueda(alumno, estado: EstadoBusqueda) -> None:
    """Una decisión del propio rookee: deja de valer la pausa automática. No hace commit."""
    alumno.estado_busqueda = estado
    alumno.busqueda_pausada_auto = False
    alumno.ultima_actividad = ahora()


def sin_actividad_reciente(alumno) -> bool:
    ultima = alumno.ultima_actividad
    if ultima is None:
        return False
    if ultima.tzinfo is None:
        ultima = ultima.replace(tzinfo=timezone.utc)
    return ahora() - ultima > timedelta(days=DIAS_ROOKEE_INACTIVO)


def token_seguis_buscando(alumno_id: int) -> str:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    return jwt.encode(
        {"tipo": "seguis_buscando", "a": alumno_id, "exp": ahora() + timedelta(days=DIAS_VALIDEZ_TOKEN_VIGENCIA)},
        SECRET_KEY, algorithm=ALGORITHM,
    )


def leer_token_seguis_buscando(token: str) -> int | None:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        datos = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    return int(datos["a"]) if datos.get("tipo") == "seguis_buscando" and "a" in datos else None


# ------------------------------------------------------------------- vigencia --

def token_vigencia(oferta_id: int) -> str:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    return jwt.encode(
        {"tipo": "vigencia", "o": oferta_id, "exp": ahora() + timedelta(days=DIAS_VALIDEZ_TOKEN_VIGENCIA)},
        SECRET_KEY, algorithm=ALGORITHM,
    )


def leer_token_vigencia(token: str) -> int | None:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        datos = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    return int(datos["o"]) if datos.get("tipo") == "vigencia" and "o" in datos else None
