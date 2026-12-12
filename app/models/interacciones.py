from datetime import datetime, timezone
from sqlalchemy import JSON, Column, Integer, String, Boolean, DateTime, Enum as SAEnum, ForeignKey, UniqueConstraint, Text
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB
from app.database import Base

# JSONB en Postgres: a diferencia de JSON se puede comparar, y hay consultas
# con SELECT DISTINCT sobre esta tabla (con JSON fallan).
JSON_COMPARABLE = JSON().with_variant(JSONB(), "postgresql")
from app.models.enums import EstadoInteraccion

class InteraccionMatch(Base):
    __tablename__ = "interacciones_match"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id",          ondelete="CASCADE"), nullable=False, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    estado    = Column(SAEnum(EstadoInteraccion), nullable=False, default=EstadoInteraccion.VISTO, index=True)
    motivo_descarte     = Column(String(100), nullable=True)
    comentario_descarte = Column(Text,        nullable=True)
    # Cuando el alumno había descartado la oferta y después vuelve a marcar
    # interés ("me interesa después de todo"), motivo_descarte/comentario_descarte
    # se limpian (dejaron de aplicar) y opcionalmente se guarda acá por qué
    # reconsideró. Campo separado a propósito, para no mezclarlo con el
    # motivo de descarte (que la empresa ve con una etiqueta negativa) — ver
    # app/routers/alumnos.py, marcar_interes.
    comentario_reconsideracion = Column(Text, nullable=True)
    # Texto de la carta de presentación que el alumno adjuntó al marcar
    # interés (2026-08-13, pedido de Gonzalo — ver
    # claude/diseno-filtros-alumno.md). Solo tiene sentido si la oferta
    # configuró carta_presentacion_modo distinto de NO_INCLUIDA — ver
    # OfertaPasantia.carta_presentacion_modo y marcar_interes en
    # app/routers/alumnos.py, que valida "obligatoria" antes de guardar acá.
    carta_presentacion = Column(Text, nullable=True)
    # Respuestas a las preguntas de la empresa (Ronda 94):
    # {pregunta_id: {"texto", "tipo", "valor"}}, con el texto de la pregunta
    # tal como la vio el rookee (la empresa puede editarla después).
    respuestas_preguntas = Column(JSON_COMPARABLE, nullable=True)
    # "¿Cómo conociste a la empresa?" (2026-09-13, pedido de Gonzalo): se
    # pregunta tanto al marcar "Me interesa" por primera vez como al
    # reconsiderar un descarte ("Me interesa después de todo") — ver
    # marcar_interes en app/routers/alumnos.py. Texto corto libre, sin enum
    # de Postgres — mismo criterio que motivo_descarte (el frontend arma el
    # valor a partir de una lista fija de opciones, ver COMO_CONOCIO_OPCIONES
    # en PanelAlumno.js).
    como_conocio_empresa = Column(String(50), nullable=True)
    # "¿Por qué te interesa?" (2026-09-18, pedido de Gonzalo): espejo de
    # motivo_descarte para el "Me interesa" — mismas categorías separadas por
    # coma (armadas por el frontend, ver MOTIVOS_INTERES en PanelAlumno.js),
    # más "empresa". Se llena en marcar_interes y se limpia si el alumno
    # después descarta la oferta (ver marcar_descarte/descarte_masivo).
    motivo_interes = Column(String(100), nullable=True)
    # Mediación de la facultad (2026-10-28, `migrar_ronda63.py`, ver
    # app/services/planes.py): None = no pasa por la facultad; "pendiente" =
    # la empresa todavía no lo ve; "aprobada"/"rechazada" = lo que decidió la
    # facultad (mediacion_facultad_id). Se fija al marcar "Me interesa" y no
    # se vuelve a pedir si ya hubo una decisión.
    estado_mediacion      = Column(String(20), nullable=True)
    mediacion_facultad_id = Column(Integer, ForeignKey("facultades.id", ondelete="SET NULL"), nullable=True, index=True)
    mediacion_fecha       = Column(DateTime(timezone=True), nullable=True)
    # Quién de la facultad la decidió (Ronda 101): id de UsuarioFacultad sin FK
    # (se puede ir del equipo) y su nombre en ese momento. NULL = decisión
    # automática o de antes de los equipos.
    mediacion_por_id      = Column(Integer, nullable=True)
    mediacion_por_nombre  = Column(String(120), nullable=True)
    # Anti-ghosting (Ronda 74, ver app/services/postulaciones.py): cuándo la
    # empresa abrió el detalle de este rookee y cuándo le comunicó que no avanza.
    fecha_vista_empresa    = Column(DateTime(timezone=True), nullable=True)
    # Cuándo marcó "Aplicar" (la última vez). `migrar_ronda92.py`; las de
    # antes del 2026-11-20 se completaron con fecha_ultima_accion.
    fecha_aplicacion       = Column(DateTime(timezone=True), nullable=True)
    descarte_comunicado_en = Column(DateTime(timezone=True), nullable=True)
    # "Históricas" (2026-08-13, pedido de Gonzalo — ver claude/diseno-filtros-alumno.md):
    # una interacción (interesado o descartado) pasa a la pestaña "Históricas"
    # cuando la oferta ya no está ACTIVA y el alumno la archivó a mano, o
    # cuando pasaron 30 días desde que dejó de estar activa
    # (OfertaPasantia.fecha_cierre) sin que el alumno la haya movido —
    # ver _archivar_vencidas_automaticamente en app/routers/alumnos.py, que
    # corre el barrido de forma perezosa (no hay scheduler real en este
    # proyecto) cada vez que el alumno abre alguna de las tres vistas.
    archivada = Column(Boolean, nullable=False, default=False)
    # Si el alumno restauró esta interacción a mano desde "Históricas"
    # (POST /alumnos/ofertas/restaurar-masivo), queda protegida para
    # siempre del barrido automático de los 30 días — solo se resetea si
    # la oferta vuelve a ACTIVA y se cierra de nuevo más adelante (ver
    # cambiar_estado_oferta en app/routers/empresas.py), o si el alumno
    # la vuelve a archivar a mano.
    restaurada_manualmente = Column(Boolean, nullable=False, default=False)
    fecha_primera_vista  = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    fecha_ultima_accion  = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (UniqueConstraint("alumno_id", "oferta_id", name="uq_interaccion_alumno_oferta"),)
    alumno = relationship("Alumno",         back_populates="interacciones")
    oferta = relationship("OfertaPasantia", back_populates="interacciones")
