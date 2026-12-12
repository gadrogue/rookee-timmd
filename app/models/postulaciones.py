"""Seguimiento de postulaciones (Ronda 74, 2026-11-05, anti-ghosting). Ver
app/services/postulaciones.py."""
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Integer, UniqueConstraint

from app.database import Base


class ContactoPedido(Base):
    """La empresa pidió el contacto de un rookee para una búsqueda (solo pares
    sin chat, o sea que no son premium). Tope por búsqueda en
    `postulaciones.TOPE_CONTACTOS`."""
    __tablename__ = "contactos_pedidos"
    id = Column(Integer, primary_key=True, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    fecha = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (UniqueConstraint("oferta_id", "alumno_id", name="uq_contacto_oferta_alumno"),)


class Contratacion(Base):
    """A quién dijo la empresa que contrató al marcar la búsqueda como cubierta."""
    __tablename__ = "contrataciones"
    id = Column(Integer, primary_key=True, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    fecha = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (UniqueConstraint("oferta_id", "alumno_id", name="uq_contratacion_oferta_alumno"),)
