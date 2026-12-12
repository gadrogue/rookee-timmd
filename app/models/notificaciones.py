"""SIN USO desde la Ronda 70 (2026-11-04): reemplazado por app/models/avisos.py.
Las tablas quedan en la base (no se borran datos); migrar_ronda70.py copia
las preferencias de mail que alguien había apagado."""
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from app.database import Base

class Notificacion(Base):
    __tablename__ = "notificaciones"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id",          ondelete="CASCADE"),  nullable=False, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="SET NULL"), nullable=True)
    tipo      = Column(String(50),  nullable=False)
    titulo    = Column(String(200), nullable=False)
    mensaje   = Column(Text,        nullable=False)
    leida          = Column(Boolean,                 nullable=False, default=False)
    fecha_creacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    fecha_lectura  = Column(DateTime(timezone=True), nullable=True)
    alumno = relationship("Alumno",         back_populates="notificaciones")
    oferta = relationship("OfertaPasantia", foreign_keys=[oferta_id])


class PreferenciasNotificacion(Base):
    """Qué avisos por mail quiere recibir cada alumno (2026-09-20). Una fila
    por alumno, creada recién cuando cambia algo: sin fila valen los defaults
    de abajo (todo activado), así que no hace falta migrar a los alumnos
    existentes. Para sumar un aviso nuevo se agrega una columna con default
    True (ver `migrar_rondaNN.py`) y se registra en
    (SIN USO desde la Ronda 70: ver app/models/avisos.py)."""
    __tablename__ = "preferencias_notificacion"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    email_mensajes_nuevos = Column(Boolean, nullable=False, default=True)
    email_cambios_oferta  = Column(Boolean, nullable=False, default=True)
    # 2026-09-28 (migrar_ronda61.py):
    email_oferta_pausada          = Column(Boolean, nullable=False, default=True, server_default='true')
    email_ofertas_nuevas          = Column(Boolean, nullable=False, default=True, server_default='true')
    email_preseleccion            = Column(Boolean, nullable=False, default=True, server_default='true')
    email_verificacion_estudiante = Column(Boolean, nullable=False, default=True, server_default='true')


class PreferenciasNotificacionEmpresa(Base):
    """Igual que PreferenciasNotificacion pero para empresas (2026-09-20,
    pestaña "Notificaciones" de Perfil Empresa). Sin fila valen los defaults
    (todo activado). Tabla aparte porque la clave es empresa_id."""
    __tablename__ = "preferencias_notificacion_empresa"
    id         = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    email_mensajes_nuevos = Column(Boolean, nullable=False, default=True)
    # 2026-09-28 (migrar_ronda61.py):
    email_interes_nuevo       = Column(Boolean, nullable=False, default=True, server_default='true')
    email_descarte_estudiante = Column(Boolean, nullable=False, default=True, server_default='true')
    email_verificacion_cuenta = Column(Boolean, nullable=False, default=True, server_default='true')
    email_moderacion_ofertas  = Column(Boolean, nullable=False, default=True, server_default='true')
