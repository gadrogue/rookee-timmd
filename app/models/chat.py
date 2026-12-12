from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base

# Chat entre empresa y alumno (2026-08-13, pedido de Gonzalo — ver
# claude/diseno-chat-empresa-alumno.md). Diseño deliberadamente simple:
# UNA conversación por par (empresa, alumno) — no una por oferta. Si la
# misma empresa contacta al mismo alumno de nuevo más adelante (por otra
# oferta), reusa la conversación existente en vez de abrir un hilo nuevo;
# `oferta_id` queda solo como referencia informativa de con qué oferta se
# originó el primer contacto, no participa de ningún filtro ni de la
# identidad de la conversación (ver UniqueConstraint más abajo).
#
# Solo la empresa puede INICIAR una conversación (botón "Contactar" en el
# detalle de un candidato) — ver get_or_crear_conversacion en
# app/services/chat.py. Una vez que existe, el alumno puede responder
# libremente desde su pestaña "Mensajes", pero no puede arrancar un chat
# nuevo con una empresa que nunca lo contactó.
class Conversacion(Base):
    __tablename__ = "conversaciones"
    id         = Column(Integer, primary_key=True, index=True)
    alumno_id  = Column(Integer, ForeignKey("alumnos.id",  ondelete="CASCADE"), nullable=False, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    # Oferta desde la que la empresa apretó "Contactar" la primera vez.
    # Puramente informativo ("le escribiste por: <oferta>") — si la oferta
    # se borra, la conversación no se pierde (SET NULL, no CASCADE).
    oferta_id  = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="SET NULL"), nullable=True)
    fecha_creacion        = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    ultimo_mensaje_fecha  = Column(DateTime(timezone=True), nullable=True, index=True, comment="Denormalizado desde MensajeChat.fecha_envio para poder ordenar/listar conversaciones sin tener que traer todos los mensajes. Se actualiza en cada envío (ver enviar_mensaje en app/services/chat.py).")
    # Bloqueo mutuo (2026-08-23, "Sugerencias adicionales" del roadmap,
    # pedido de Gonzalo). `bloqueada_por` es "alumno" | "empresa" | None —
    # quién de las dos partes bloqueó el hilo. Mientras no sea None, NINGUNA
    # de las dos partes puede mandar mensajes nuevos (ver enviar_mensaje en
    # app/services/chat.py) — es mutuo a propósito, no un "silenciar" de un
    # solo lado (confirmado con Gonzalo vía AskUserQuestion). Solo quien
    # bloqueó puede desbloquear (ver desbloquear_conversacion) — la otra
    # parte no tiene ningún botón para forzar el desbloqueo.
    bloqueada_por = Column(String(10), nullable=True)
    bloqueada_en  = Column(DateTime(timezone=True), nullable=True)
    # "Ya no sigo en este proceso" (Ronda 75): "alumno" | "empresa" | None. Mientras
    # esté cerrada nadie escribe ni hay recordatorios; solo quien cerró la reabre.
    cerrada_por   = Column(String(10), nullable=True)
    cerrada_en    = Column(DateTime(timezone=True), nullable=True)
    motivo_cierre = Column(String(30), nullable=True)
    # "Marcar como no leído" (Ronda 79): personal de cada lado. No toca
    # MensajeChat.leido, así que la otra parte sigue viendo que se leyó.
    marcada_no_leida_empresa = Column(Boolean, nullable=False, default=False, server_default="false")
    marcada_no_leida_alumno  = Column(Boolean, nullable=False, default=False, server_default="false")
    __table_args__ = (
        # Una sola conversación por par empresa-alumno — "Contactar" de
        # nuevo sobre el mismo alumno reabre la misma, no crea otra.
        UniqueConstraint("alumno_id", "empresa_id", name="uq_conversacion_alumno_empresa"),
    )
    alumno   = relationship("Alumno")
    empresa  = relationship("Empresa")
    oferta   = relationship("OfertaPasantia", foreign_keys=[oferta_id])
    mensajes = relationship(
        "MensajeChat", back_populates="conversacion", cascade="all, delete-orphan",
        order_by="MensajeChat.fecha_envio",
    )
    reportes = relationship(
        "ReporteConversacion", back_populates="conversacion", cascade="all, delete-orphan",
    )

class MensajeChat(Base):
    __tablename__ = "mensajes_chat"
    id              = Column(Integer, primary_key=True, index=True)
    conversacion_id = Column(Integer, ForeignKey("conversaciones.id", ondelete="CASCADE"), nullable=False, index=True)
    # "alumno" | "empresa" — quién mandó este mensaje puntual. No hace falta
    # una FK a cada tabla por separado: ya sabemos de qué alumno/empresa es
    # gracias a conversacion.alumno_id/empresa_id (la conversación es 1 a 1
    # entre ambos), esto solo distingue el remitente dentro del hilo.
    remitente_tipo  = Column(String(10), nullable=False)
    contenido       = Column(Text, nullable=False)
    leido           = Column(Boolean, nullable=False, default=False)
    fecha_envio     = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc), index=True)
    # Adjunto opcional (2026-08-23, "Sugerencias adicionales" del roadmap) —
    # un archivo por mensaje, PDF o imagen (JPG/PNG), hasta 5 MB. Mismo
    # patrón de storage en disco que ArchivoCV/ArchivoFoto/ArchivoCertificado
    # (app/models/alumnos.py), pero como columnas nullable acá en vez de una
    # tabla aparte: a diferencia de esos archivos, un adjunto de chat no
    # tiene concepto de "versión" ni "activo" — es 1 a 1 e inmutable con el
    # mensaje que lo trae, así que no hace falta una tabla propia.
    archivo_url             = Column(String(500), nullable=True, comment="Ruta en disco del adjunto (uploads_mensajes_chat/), None si el mensaje no tiene adjunto.")
    archivo_nombre_original = Column(String(255), nullable=True)
    archivo_tipo_mime       = Column(String(100), nullable=True)
    archivo_tamano_bytes    = Column(Integer, nullable=True)
    # Borrado "para ambos" (2026-08-23, pedido de Gonzalo, confirmado vía
    # AskUserQuestion: visible para la otra parte como "Este mensaje fue
    # eliminado", no un ocultamiento solo del lado de quien borra). Solo el
    # propio remitente puede borrar su mensaje (ver eliminar_mensaje en
    # app/services/chat.py). Al borrar se limpia `contenido` y el adjunto
    # (columnas de arriba) — no queda ningún dato recuperable en la fila,
    # solo el tombstone (eliminado=True + quién + cuándo).
    eliminado       = Column(Boolean, nullable=False, default=False)
    eliminado_por   = Column(String(10), nullable=True)
    eliminado_en    = Column(DateTime(timezone=True), nullable=True)
    # Responder y reenviar (Ronda 81, 2026-11-09, migrar_ronda81.py).
    # `responde_a_id` es siempre un mensaje de la MISMA conversación (lo
    # valida el router); `reenviado` marca una copia mandada desde otra.
    responde_a_id   = Column(Integer, ForeignKey("mensajes_chat.id", ondelete="SET NULL"), nullable=True)
    reenviado       = Column(Boolean, nullable=False, default=False, server_default="false")
    # Editar (Ronda 85, 2026-11-12, migrar_ronda85.py): solo el remitente, hasta
    # 15 minutos después de enviarlo (VENTANA_EDICION en app/services/chat.py).
    # Las dos partes ven "Editado"; los textos anteriores quedan en
    # VersionMensajeChat y solo los ve el admin al revisar un reporte.
    editado_en      = Column(DateTime(timezone=True), nullable=True)
    # Quién de la empresa lo mandó (Ronda 98). Solo lo ve la empresa; el
    # rookee sigue viendo el nombre de la empresa. NULL en los del rookee y en
    # los de antes.
    autor_usuario_id = Column(Integer, nullable=True)
    autor_nombre     = Column(String(120), nullable=True)
    conversacion    = relationship("Conversacion", back_populates="mensajes")
    responde_a      = relationship("MensajeChat", remote_side=[id], foreign_keys=[responde_a_id])
    versiones       = relationship(
        "VersionMensajeChat", back_populates="mensaje", cascade="all, delete-orphan",
        order_by="VersionMensajeChat.reemplazado_en",
    )


class VersionMensajeChat(Base):
    """Texto que tenía un mensaje antes de cada edición (Ronda 85). No lo ve
    ninguna de las dos partes: es para que el admin, al revisar un reporte,
    sepa qué decía de verdad. Eliminar el mensaje borra también sus versiones
    (eliminar para ambos no deja nada recuperable, ver eliminar_mensaje)."""
    __tablename__ = "versiones_mensaje_chat"
    id             = Column(Integer, primary_key=True, index=True)
    mensaje_id     = Column(Integer, ForeignKey("mensajes_chat.id", ondelete="CASCADE"), nullable=False, index=True)
    contenido      = Column(Text, nullable=False)
    # Cuándo dejó de ser el texto vigente (el momento de la edición).
    reemplazado_en = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    mensaje        = relationship("MensajeChat", back_populates="versiones")


class ReporteConversacion(Base):
    """Reporte de una conversación por conducta indebida (spam, acoso,
    contenido inapropiado, etc. — 2026-08-23, "Sugerencias adicionales" del
    roadmap). Cualquiera de las dos partes puede reportar. Hoy el proyecto
    no tiene ningún panel de administración, así que esto NO dispara ningún
    aviso ni acción automática — queda como un registro en la base que
    Gonzalo puede revisar manualmente (ej. una consulta SQL directa) hasta
    que exista un lugar dedicado para verlos. No bloquea la conversación por
    sí solo (bloquear es una acción aparte, ver Conversacion.bloqueada_por)."""
    __tablename__ = "reportes_conversacion"
    id                = Column(Integer, primary_key=True, index=True)
    conversacion_id   = Column(Integer, ForeignKey("conversaciones.id", ondelete="CASCADE"), nullable=False, index=True)
    reportado_por     = Column(String(10), nullable=False, comment="'alumno' | 'empresa' — quién hizo el reporte.")
    motivo            = Column(String(30), nullable=False, comment="Categoría predefinida — ver MOTIVOS_REPORTE_VALIDOS en app/services/chat.py.")
    detalle           = Column(Text, nullable=True, comment="Texto libre opcional, ampliando el motivo.")
    fecha_creacion    = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # Revisión por un administrador (2026-09-25, panel admin).
    resuelto          = Column(Boolean, nullable=False, default=False, server_default='false')
    nota_admin        = Column(Text, nullable=True)
    resuelto_en       = Column(DateTime(timezone=True), nullable=True)
    conversacion      = relationship("Conversacion", back_populates="reportes")
