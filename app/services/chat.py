from datetime import datetime, timedelta, timezone
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.models.alumnos import Alumno
from app.models.empresas import Empresa, OfertaPasantia
from app.models.chat import Conversacion, MensajeChat, ReporteConversacion, VersionMensajeChat
from app.services import matching, planes
from app.models.interacciones import InteraccionMatch

# Motivos predefinidos para reportar una conversación (2026-08-23,
# "Sugerencias adicionales" del roadmap) — mismo criterio que
# MOTIVO_DESCARTE_LABELS del lado del alumno (PanelAlumno.js): categorías
# fijas + detalle de texto libre opcional, en vez de un campo 100% libre.
MOTIVOS_REPORTE_VALIDOS = {
    "spam": "Spam o publicidad no solicitada",
    "contenido_inapropiado": "Contenido inapropiado u ofensivo",
    "acoso": "Acoso o comportamiento intimidante",
    "estafa": "Intento de estafa o fraude",
    "otro": "Otro motivo",
}

# Servicio compartido por los dos lados del chat (empresa y alumno) — ver
# app/routers/chat.py, que expone un endpoint espejado por rol (mismo
# patrón que app/services/matching.py: la lógica vive acá una sola vez,
# los routers solo hacen el chequeo de ownership/auth de cada rol y
# arman la respuesta). Diseño completo en
# claude/diseno-chat-empresa-alumno.md.


def get_o_crear_conversacion(db: Session, empresa: Empresa, alumno_id: int, oferta_id: int | None) -> tuple[Conversacion, bool]:
    """Solo la empresa puede llamar esto (botón "Contactar" en el detalle de
    un candidato) — es el único punto de entrada que CREA una conversación.
    Si la empresa ya le había escrito antes a este alumno, reusa la misma
    conversación (no se abre un hilo nuevo por cada oferta) y no pisa el
    `oferta_id` original con el nuevo, para no perder la referencia de por
    qué se contactaron la primera vez.

    Devuelve (conversacion, es_nueva)."""
    alumno = db.query(Alumno).filter(Alumno.id == alumno_id, Alumno.eliminada_en.is_(None)).first()
    if not alumno:
        raise ValueError("alumno_no_encontrado")

    conversacion = (
        db.query(Conversacion)
        .filter(Conversacion.empresa_id == empresa.id, Conversacion.alumno_id == alumno_id)
        .first()
    )
    if conversacion:
        return conversacion, False

    if oferta_id is not None:
        oferta_valida = (
            db.query(OfertaPasantia)
            .filter(OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa.id)
            .first()
        )
        if not oferta_valida:
            # No es una oferta propia de esta empresa — se ignora en vez de
            # rechazar todo el pedido, es solo un dato informativo.
            oferta_id = None

    conversacion = Conversacion(empresa_id=empresa.id, alumno_id=alumno_id, oferta_id=oferta_id)
    db.add(conversacion)
    db.commit()
    db.refresh(conversacion)
    return conversacion, True


def poner_nombre(texto: str, alumno: Alumno) -> str:
    """Reemplaza "{nombre}" por el nombre de pila del rookee (lo usa
    "Contactar" a varios). str.replace y no str.format, para que otras
    llaves sueltas en el texto no hagan fallar nada."""
    return texto.replace("{nombre}", alumno.nombre)


def _nombre_alumno(alumno: Alumno) -> str:
    return f"{alumno.nombre} {alumno.apellido}"


def _nombre_empresa(empresa: Empresa) -> str:
    return empresa.nombre_comercial or empresa.razon_social


def resumen_conversacion(db: Session, conv: Conversacion, viendo_como: str) -> dict:
    """`viendo_como` es 'empresa' o 'alumno' — determina qué datos de la
    OTRA parte se muestran, y desde qué lado se cuentan los no leídos."""
    alumno = conv.alumno
    empresa = conv.empresa
    ultimo = (
        db.query(MensajeChat)
        .filter(MensajeChat.conversacion_id == conv.id)
        .order_by(MensajeChat.fecha_envio.desc())
        .first()
    )
    remitente_ajeno = "alumno" if viendo_como == "empresa" else "empresa"
    no_leidos = (
        db.query(MensajeChat)
        .filter(
            MensajeChat.conversacion_id == conv.id,
            MensajeChat.remitente_tipo == remitente_ajeno,
            MensajeChat.leido.is_(False),
        )
        .count()
    )
    if viendo_como == "empresa":
        otra_parte_nombre = _nombre_alumno(alumno)
        otra_parte_subtitulo = " · ".join(filter(None, [alumno.carrera, alumno.universidad]))
        otra_parte_foto = alumno.foto_url
    else:
        otra_parte_nombre = _nombre_empresa(empresa)
        otra_parte_subtitulo = empresa.industria
        otra_parte_foto = empresa.logo_url
    # Bloqueo mutuo (2026-08-23) — "bloqueada_por_mi" es relativo a
    # `viendo_como`, así el frontend no tiene que comparar strings ("alumno"/
    # "empresa") contra su propio rol: solo quien bloqueó puede desbloquear,
    # así que esta bandera es la que decide si se muestra "Desbloquear" o
    # simplemente "Conversación bloqueada por la otra parte" (sin acción).
    ultimo_contenido = None
    if ultimo:
        if ultimo.eliminado:
            ultimo_contenido = "Mensaje eliminado"
        elif not ultimo.contenido and ultimo.archivo_url:
            ultimo_contenido = "📎 Archivo adjunto"
        else:
            ultimo_contenido = ultimo.contenido
    return {
        "id": conv.id,
        "alumno_id": conv.alumno_id,
        "empresa_id": conv.empresa_id,
        "otra_parte_nombre": otra_parte_nombre,
        "otra_parte_subtitulo": otra_parte_subtitulo or None,
        "otra_parte_foto": otra_parte_foto,
        "oferta_id": conv.oferta_id,
        "oferta_titulo": conv.oferta.titulo if conv.oferta else None,
        "ultimo_mensaje_contenido": ultimo_contenido,
        "ultimo_mensaje_fecha": ultimo.fecha_envio if ultimo else None,
        "ultimo_mensaje_es_propio": (ultimo.remitente_tipo == viendo_como) if ultimo else None,
        "no_leidos": no_leidos,
        "marcada_no_leida": getattr(conv, f"marcada_no_leida_{viendo_como}"),
        "fecha_creacion": conv.fecha_creacion,
        "bloqueada": conv.bloqueada_por is not None,
        "bloqueada_por_mi": conv.bloqueada_por == viendo_como,
        "cerrada": conv.cerrada_por is not None,
        "cerrada_por_mi": conv.cerrada_por == viendo_como,
    }


def _sin_papelera():
    """Una cuenta en la papelera desaparece de los chats (app/services/cuenta.py)."""
    return Conversacion.alumno.has(Alumno.eliminada_en.is_(None)), Conversacion.empresa.has(Empresa.eliminada_en.is_(None))


def total_no_leidos(db: Session, viendo_como: str, usuario_id: int) -> int:
    """Suma de mensajes sin leer de la OTRA parte en todas las conversaciones
    del usuario — mismo criterio que `no_leidos` de resumen_conversacion,
    pero en una sola query (sin armar la bandeja completa). Una conversación
    marcada como no leída y sin mensajes nuevos cuenta como 1."""
    remitente_ajeno = "alumno" if viendo_como == "empresa" else "empresa"
    columna = Conversacion.empresa_id if viendo_como == "empresa" else Conversacion.alumno_id
    mensajes = (
        db.query(MensajeChat)
        .join(Conversacion, Conversacion.id == MensajeChat.conversacion_id)
        .filter(
            columna == usuario_id,
            *_sin_papelera(),
            MensajeChat.remitente_tipo == remitente_ajeno,
            MensajeChat.leido.is_(False),
        )
        .count()
    )
    hay_sin_leer = db.query(MensajeChat.id).filter(
        MensajeChat.conversacion_id == Conversacion.id,
        MensajeChat.remitente_tipo == remitente_ajeno,
        MensajeChat.leido.is_(False),
    ).exists()
    solo_marcadas = db.query(Conversacion).filter(
        columna == usuario_id,
        *_sin_papelera(),
        getattr(Conversacion, f"marcada_no_leida_{viendo_como}").is_(True),
        ~hay_sin_leer,
    ).count()
    return mensajes + solo_marcadas


def listar_conversaciones_empresa(db: Session, empresa: Empresa) -> list[dict]:
    convs = (
        db.query(Conversacion)
        .filter(Conversacion.empresa_id == empresa.id, *_sin_papelera())
        .order_by(Conversacion.ultimo_mensaje_fecha.desc().nullslast(), Conversacion.fecha_creacion.desc())
        .all()
    )
    return [resumen_conversacion(db, c, "empresa") for c in convs]


def listar_conversaciones_alumno(db: Session, alumno: Alumno) -> list[dict]:
    # A diferencia del lado empresa, acá solo se listan conversaciones que
    # ya tienen al menos un mensaje: la empresa puede apretar "Contactar" y
    # quedarse pensando qué escribir sin que al alumno le aparezca de golpe
    # un hilo vacío en su bandeja — recién se le muestra cuando la empresa
    # efectivamente le mandó algo.
    convs = (
        db.query(Conversacion)
        .filter(Conversacion.alumno_id == alumno.id, Conversacion.ultimo_mensaje_fecha.isnot(None), *_sin_papelera())
        .order_by(Conversacion.ultimo_mensaje_fecha.desc())
        .all()
    )
    return [resumen_conversacion(db, c, "alumno") for c in convs]


def _obtener_conversacion_de(db: Session, conversacion_id: int, *, empresa_id: int | None = None, alumno_id: int | None = None) -> Conversacion | None:
    q = db.query(Conversacion).filter(Conversacion.id == conversacion_id, *_sin_papelera())
    if empresa_id is not None:
        q = q.filter(Conversacion.empresa_id == empresa_id)
    if alumno_id is not None:
        q = q.filter(Conversacion.alumno_id == alumno_id)
    return q.first()


def obtener_conversacion_de_empresa(db: Session, empresa: Empresa, conversacion_id: int) -> Conversacion | None:
    return _obtener_conversacion_de(db, conversacion_id, empresa_id=empresa.id)


def obtener_conversacion_de_alumno(db: Session, alumno: Alumno, conversacion_id: int) -> Conversacion | None:
    return _obtener_conversacion_de(db, conversacion_id, alumno_id=alumno.id)


def obtener_mensaje_de_conversacion(db: Session, conversacion: Conversacion, mensaje_id: int) -> MensajeChat | None:
    """Un mensaje puntual dentro de una conversación ya validada como propia
    (ownership) — usado para borrar un mensaje y para descargar su adjunto.
    No hace falta otro chequeo de ownership acá: si `conversacion` ya pasó
    por obtener_conversacion_de_empresa/alumno, el mensaje es visible para
    quien pide esto."""
    return db.query(MensajeChat).filter(MensajeChat.id == mensaje_id, MensajeChat.conversacion_id == conversacion.id).first()


# Perfil de la otra parte, mostrado al apretar su nombre dentro del hilo de
# chat (2026-08-13, pedido de Gonzalo). Gating: solo se puede ver el perfil
# de alguien con quien YA existe una conversación — evita que se use el chat
# como puerta trasera para mirar el perfil de cualquier alumno/empresa sin
# pasar por el flujo normal (candidatos de una oferta / ofertas publicadas).
def obtener_alumno_visible_para_empresa(db: Session, empresa: Empresa, alumno_id: int) -> Alumno | None:
    """2026-08-15 (pedido de Gonzalo, "Ver perfil completo" desde "Mis
    Ofertas"/"Históricas"): antes esto SOLO devolvía al alumno si ya existía
    una conversación (empresas que ya le escribieron). Ahora también es
    visible si el alumno es candidato de alguna oferta ACTIVA de esta
    empresa — mismo criterio que ya usa "Ver candidatos"
    (matching.ofertas_activas_que_aplica_en_empresa, ver ese docstring para
    el detalle) — así el botón "Ver perfil completo" en la tarjeta de un
    candidato funciona aunque la empresa nunca le haya mandado un mensaje."""
    alumno = db.query(Alumno).filter(Alumno.id == alumno_id, Alumno.eliminada_en.is_(None)).first()
    if not alumno:
        return None
    existe_conversacion = (
        db.query(Conversacion)
        .filter(Conversacion.empresa_id == empresa.id, Conversacion.alumno_id == alumno_id)
        .first()
    )
    if existe_conversacion:
        return alumno
    ofertas = matching.ofertas_activas_que_aplica_en_empresa(db, alumno, empresa.id)
    if not ofertas:
        return None
    # Plan tradicional con este estudiante (2026-10-28, ver
    # app/services/planes.py): además tiene que haber marcado "Me interesa"
    # (visible) en alguna de esas ofertas.
    if planes.es_premium_con(db, empresa, alumno):
        return alumno
    interacciones = db.query(InteraccionMatch).filter(
        InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id.in_([o["id"] for o in ofertas]),
    ).all()
    return alumno if any(planes.interes_visible(i) for i in interacciones) else None


def obtener_empresa_visible_para_alumno(db: Session, alumno: Alumno, empresa_id: int) -> Empresa | None:
    """2026-08-15 (mismo pedido que arriba, del otro lado): antes solo
    visible si ya existía una conversación. Ahora también es visible si el
    alumno aplica a alguna oferta ACTIVA de esta empresa — así el link al
    nombre de la empresa dentro de una tarjeta de oferta ("Ofertas"/"Mis
    intereses"/"No me interesa"/"Históricas") funciona sin que la empresa
    le haya escrito antes."""
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id, Empresa.eliminada_en.is_(None)).first()
    if not empresa:
        return None
    existe_conversacion = (
        db.query(Conversacion)
        .filter(Conversacion.alumno_id == alumno.id, Conversacion.empresa_id == empresa_id)
        .first()
    )
    if existe_conversacion:
        return empresa
    if matching.ofertas_activas_que_aplica_en_empresa(db, alumno, empresa_id):
        return empresa
    return None


def de_otra_persona(m: MensajeChat, yo_id: int | None) -> bool:
    """Mensaje de la empresa que mandó OTRA persona del equipo (Ronda 98): no
    se puede editar ni eliminar en su nombre. Los de antes (sin autor) los
    puede tocar cualquiera, como siempre."""
    return (m.remitente_tipo == "empresa" and m.autor_usuario_id is not None
            and yo_id is not None and m.autor_usuario_id != yo_id)


def mensaje_a_dict(m: MensajeChat, viendo_como: str, autoria=None, yo_id: int | None = None) -> dict:
    """`autoria`/`yo_id` solo del lado de la empresa (Ronda 98): quién del
    equipo mandó cada mensaje (equipo.autoria) y quién está mirando. El rookee
    nunca ve el autor: para él escribe la empresa."""
    ajeno = viendo_como == "empresa" and de_otra_persona(m, yo_id)
    """2026-08-23: suma adjunto (archivo_*) y el tombstone de borrado — un
    mensaje eliminado se devuelve con `contenido=None` y sin ningún dato del
    archivo (ya se limpiaron en la fila, ver eliminar_mensaje), independiente
    de quién lo esté mirando: "eliminar para todos" significa que la otra
    parte tampoco lo puede seguir viendo, no es un ocultamiento solo del
    lado de quien mira."""
    return {
        "id": m.id,
        "remitente_tipo": m.remitente_tipo,
        "contenido": None if m.eliminado else m.contenido,
        "leido": m.leido,
        "fecha_envio": m.fecha_envio,
        "es_propio": m.remitente_tipo == viendo_como,
        "archivo_url": None if m.eliminado else m.archivo_url,
        "archivo_nombre_original": None if m.eliminado else m.archivo_nombre_original,
        "archivo_tipo_mime": None if m.eliminado else m.archivo_tipo_mime,
        "archivo_tamano_bytes": None if m.eliminado else m.archivo_tamano_bytes,
        "eliminado": m.eliminado,
        "eliminado_por_mi": m.eliminado and m.eliminado_por == viendo_como,
        "responde_a": _cita(m.responde_a, viendo_como) if m.responde_a_id else None,
        "reenviado": bool(m.reenviado),
        "editado": m.editado_en is not None and not m.eliminado,
        "editado_en": None if m.eliminado else m.editado_en,
        "editable_hasta": None if ajeno else _editable_hasta(m, viendo_como),
        "autor": autoria(m.autor_usuario_id, m.autor_nombre) if (autoria and viendo_como == "empresa" and m.remitente_tipo == "empresa") else None,
        "eliminable": m.remitente_tipo == viendo_como and not m.eliminado and not ajeno,
    }


# Editar un mensaje (Ronda 85): hasta 15 minutos después de enviarlo. Corto a
# propósito: lo escrito en una búsqueda (sueldo, modalidad, una propuesta) es
# el respaldo de cada parte y no se tiene que poder reescribir días después.
VENTANA_EDICION = timedelta(minutes=15)


def _aware(fecha: datetime) -> datetime:
    return fecha if fecha.tzinfo else fecha.replace(tzinfo=timezone.utc)


def _editable_hasta(m: MensajeChat, viendo_como: str) -> datetime | None:
    """Hasta cuándo puede editarlo quien mira; None si no puede. Solo el texto
    propio, no eliminado y no reenviado (un "Reenviado" con otro texto
    engañaría sobre lo que decía el original)."""
    if (m.remitente_tipo != viendo_como or m.eliminado or m.reenviado
            or not (m.contenido or "").strip()):
        return None
    limite = _aware(m.fecha_envio) + VENTANA_EDICION
    return limite if datetime.now(timezone.utc) < limite else None


class EdicionNoPermitida(Exception):
    """El router la traduce a un 400 con el texto de `args[0]`."""


def editar_mensaje(db: Session, conversacion: Conversacion, mensaje: MensajeChat, rol: str, contenido: str) -> MensajeChat:
    """Guarda el texto anterior en VersionMensajeChat (solo lo ve el admin) y
    marca `editado_en`. Mismo texto = no hace nada."""
    if mensaje.remitente_tipo != rol:
        raise NoAutorizadoParaEliminar("no_sos_el_remitente")
    if conversacion.bloqueada_por is not None or conversacion.cerrada_por is not None:
        raise EdicionNoPermitida("Esta conversación está bloqueada o cerrada: no se pueden editar mensajes.")
    if mensaje.eliminado:
        raise EdicionNoPermitida("Ese mensaje fue eliminado.")
    if mensaje.reenviado:
        raise EdicionNoPermitida("Un mensaje reenviado no se puede editar.")
    if not (mensaje.contenido or "").strip():
        raise EdicionNoPermitida("Ese mensaje no tiene texto para editar.")
    if _editable_hasta(mensaje, rol) is None:
        raise EdicionNoPermitida("Pasaron más de 15 minutos: ese mensaje ya no se puede editar.")
    if contenido == mensaje.contenido:
        return mensaje
    ahora = datetime.now(timezone.utc)
    db.add(VersionMensajeChat(mensaje_id=mensaje.id, contenido=mensaje.contenido, reemplazado_en=ahora))
    mensaje.contenido = contenido
    mensaje.editado_en = ahora
    db.commit()
    db.refresh(mensaje)
    return mensaje


def _cita(original: MensajeChat | None, viendo_como: str) -> dict | None:
    """Lo que se muestra arriba de una respuesta (Ronda 81). Un original
    eliminado para ambos se cita sin contenido."""
    if original is None:
        return None
    return {
        "id": original.id,
        "contenido": None if original.eliminado else original.contenido,
        "es_propio": original.remitente_tipo == viendo_como,
        "eliminado": original.eliminado,
        "archivo_nombre_original": None if original.eliminado else original.archivo_nombre_original,
    }


def validar_respuesta(db: Session, conversacion: Conversacion, responde_a_id: int | None) -> int | None:
    """Solo se puede responder a un mensaje de la misma conversación."""
    if responde_a_id is None:
        return None
    existe = db.query(MensajeChat.id).filter(
        MensajeChat.id == responde_a_id, MensajeChat.conversacion_id == conversacion.id,
    ).first()
    if not existe:
        raise ValueError("respuesta_invalida")
    return responde_a_id


def marcar_no_leida(db: Session, conversacion: Conversacion, viendo_como: str) -> Conversacion:
    setattr(conversacion, f"marcada_no_leida_{viendo_como}", True)
    db.commit()
    db.refresh(conversacion)
    return conversacion


def listar_mensajes(db: Session, conversacion: Conversacion, viendo_como: str, abrir: bool = False,
                    autoria=None, yo_id: int | None = None) -> list[dict]:
    """Devuelve los mensajes del hilo y, de paso, marca como leídos los que
    mandó la OTRA parte (efecto secundario intencional — abrir el chat
    equivale a "visto", mismo criterio simple que el resto del proyecto,
    sin un endpoint separado de "marcar leído"). `abrir` es solo para cuando
    la persona entra a la conversación, no para el polling: si no, un pedido
    en camino podría borrar el "no leído" que se acaba de marcar."""
    remitente_ajeno = "alumno" if viendo_como == "empresa" else "empresa"
    if abrir:
        setattr(conversacion, f"marcada_no_leida_{viendo_como}", False)
    (
        db.query(MensajeChat)
        .filter(
            MensajeChat.conversacion_id == conversacion.id,
            MensajeChat.remitente_tipo == remitente_ajeno,
            MensajeChat.leido.is_(False),
        )
        .update({"leido": True}, synchronize_session=False)
    )
    db.commit()
    mensajes = (
        db.query(MensajeChat)
        .filter(MensajeChat.conversacion_id == conversacion.id)
        .order_by(MensajeChat.fecha_envio.asc())
        .all()
    )
    return [mensaje_a_dict(m, viendo_como, autoria, yo_id) for m in mensajes]


# "Ya no sigo en este proceso" (Ronda 75): ya no se puede cerrar una
# conversación (2026-11-23); queda reabrir las que se cerraron antes.
def reabrir_conversacion(db: Session, conversacion: Conversacion) -> None:
    conversacion.cerrada_por = None
    conversacion.cerrada_en = None
    conversacion.motivo_cierre = None
    db.commit()


class ConversacionBloqueadaError(Exception):
    """Se intentó mandar un mensaje en un hilo bloqueado (ver
    Conversacion.bloqueada_por) — el router la traduce a un 400."""
    pass


def enviar_mensaje(
    db: Session, conversacion: Conversacion, remitente_tipo: str, contenido: str,
    *, archivo_url: str | None = None, archivo_nombre_original: str | None = None,
    archivo_tipo_mime: str | None = None, archivo_tamano_bytes: int | None = None,
    responde_a_id: int | None = None, reenviado: bool = False,
) -> MensajeChat:
    """`contenido` puede venir vacío ("") cuando el mensaje es solo un
    adjunto sin texto (ver POST .../mensajes/adjunto en
    app/routers/chat.py) — la validación de "no puede estar vacío" del
    schema (EnviarMensajeInput) no aplica a ese endpoint, que arma el
    mensaje directo acá sin pasar por ese schema."""
    if conversacion.bloqueada_por is not None or conversacion.cerrada_por is not None:
        raise ConversacionBloqueadaError("conversacion_bloqueada")
    # Quién de la empresa lo manda (Ronda 98): la persona de la sesión, que
    # get_empresa_actual deja en la empresa (misma instancia en la sesión).
    autor_id, autor_nombre = (None, None)
    if remitente_tipo == "empresa":
        from app.services.equipo import firma
        autor_id, autor_nombre = firma(getattr(conversacion.empresa, "usuario_actual", None))
    mensaje = MensajeChat(
        conversacion_id=conversacion.id, remitente_tipo=remitente_tipo, contenido=contenido,
        archivo_url=archivo_url, archivo_nombre_original=archivo_nombre_original,
        archivo_tipo_mime=archivo_tipo_mime, archivo_tamano_bytes=archivo_tamano_bytes,
        responde_a_id=responde_a_id, reenviado=reenviado,
        autor_usuario_id=autor_id, autor_nombre=autor_nombre,
    )
    db.add(mensaje)
    conversacion.ultimo_mensaje_fecha = datetime.now(timezone.utc)
    db.commit()
    db.refresh(mensaje)
    return mensaje


def bloquear_conversacion(db: Session, conversacion: Conversacion, rol: str) -> Conversacion:
    """Bloqueo mutuo (confirmado con Gonzalo vía AskUserQuestion): mientras
    `bloqueada_por` no sea None, NINGUNA de las dos partes puede mandar
    mensajes nuevos (ver enviar_mensaje) — no es un "silenciar" unidireccional.
    Solo quien bloqueó puede desbloquear (ver desbloquear_conversacion).
    Bloquear una conversación ya bloqueada por la OTRA parte no hace nada
    (idempotente, no le "roba" el bloqueo a la otra parte ni lo duplica)."""
    if conversacion.bloqueada_por is None:
        conversacion.bloqueada_por = rol
        conversacion.bloqueada_en = datetime.now(timezone.utc)
        db.commit()
        db.refresh(conversacion)
    return conversacion


class NoAutorizadoParaDesbloquear(Exception):
    """Alguien que no es quien bloqueó intentó desbloquear — el router la
    traduce a un 403."""
    pass


def desbloquear_conversacion(db: Session, conversacion: Conversacion, rol: str) -> Conversacion:
    if conversacion.bloqueada_por is None:
        return conversacion
    if conversacion.bloqueada_por != rol:
        raise NoAutorizadoParaDesbloquear("no_sos_quien_bloqueo")
    conversacion.bloqueada_por = None
    conversacion.bloqueada_en = None
    db.commit()
    db.refresh(conversacion)
    return conversacion


def reportar_conversacion(db: Session, conversacion: Conversacion, rol: str, motivo: str, detalle: str | None) -> ReporteConversacion:
    """No bloquea la conversación por sí solo — reportar y bloquear son
    acciones independientes, cada una con su propio botón del lado del
    frontend (quien reporta puede además bloquear si quiere, son dos
    decisiones separadas)."""
    reporte = ReporteConversacion(
        conversacion_id=conversacion.id, reportado_por=rol, motivo=motivo, detalle=detalle,
    )
    db.add(reporte)
    db.commit()
    db.refresh(reporte)
    return reporte


class NoAutorizadoParaEliminar(Exception):
    """Alguien intentó borrar un mensaje que no mandó — el router la
    traduce a un 403."""
    pass


def eliminar_mensaje(db: Session, mensaje: MensajeChat, rol: str) -> MensajeChat:
    """"Eliminar para todos" (confirmado con Gonzalo vía AskUserQuestion) —
    solo el propio remitente puede borrar su mensaje. Se limpia `contenido`
    y los 4 campos de adjunto en la fila (no queda nada recuperable ahí,
    a diferencia de un simple flag "oculto"), y se deja el tombstone
    (eliminado/eliminado_por/eliminado_en) para que el hilo muestre "Este
    mensaje fue eliminado" en el lugar que ocupaba, sin correr el resto de
    la conversación de orden."""
    if mensaje.remitente_tipo != rol:
        raise NoAutorizadoParaEliminar("no_sos_el_remitente")
    if mensaje.eliminado:
        return mensaje
    mensaje.eliminado = True
    mensaje.eliminado_por = rol
    mensaje.eliminado_en = datetime.now(timezone.utc)
    mensaje.contenido = ""
    mensaje.archivo_url = None
    mensaje.archivo_nombre_original = None
    mensaje.archivo_tipo_mime = None
    mensaje.archivo_tamano_bytes = None
    # Sin textos anteriores tampoco: eliminar para ambos no deja nada.
    mensaje.versiones.clear()
    db.commit()
    db.refresh(mensaje)
    return mensaje
