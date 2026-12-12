from datetime import datetime, timezone

from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, Text

from app.database import Base


class RegistroAdmin(Base):
    """Quién de la administración abrió o cambió una cuenta (2026-11-06). Cubre
    abrir el perfil completo, abrir sus archivos y editar datos; una edición
    guarda el motivo y el valor anterior y el nuevo de cada campo.

    Apunta a tres tablas, así que no tiene FK a la cuenta: `eliminar_cuenta` lo
    borra a mano, porque guarda datos personales. El email del admin se copia
    para que el registro se siga entendiendo si ese administrador deja de existir."""
    __tablename__ = "registro_admin"

    id = Column(Integer, primary_key=True)
    admin_id = Column(Integer, ForeignKey("administradores.id", ondelete="SET NULL"), nullable=True)
    admin_email = Column(String(255), nullable=False)
    cuenta_tipo = Column(String(10), nullable=False, index=True)  # alumno | empresa | facultad
    cuenta_id = Column(Integer, nullable=False, index=True)
    accion = Column(String(15), nullable=False)  # ver | ver_archivo | editar
    detalle = Column(String(255), nullable=True)  # nombre del archivo abierto
    motivo = Column(Text, nullable=True)
    cambios = Column(JSON, nullable=True)  # [{campo, rotulo, antes, despues}]
    fecha = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
