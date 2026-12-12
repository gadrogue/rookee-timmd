"""MFA obligatorio (TOTP) y administradores — auditoría de seguridad 2026-09-25.

Tabla nueva: alcanza con `python init_db.py`, sin migración."""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text, UniqueConstraint
from app.database import Base


def _ahora():
    return datetime.now(timezone.utc)


class MfaUsuario(Base):
    """Segundo factor de un usuario. Una fila por (tipo, user_id); el `tipo`
    es 'alumno' | 'empresa' | 'admin' (no hay FK porque apunta a tres tablas)."""
    __tablename__ = "mfa_usuarios"
    __table_args__ = (UniqueConstraint("tipo", "user_id", name="uq_mfa_tipo_user"),)

    id = Column(Integer, primary_key=True)
    tipo = Column(String(10), nullable=False)
    user_id = Column(Integer, nullable=False)
    # Secreto TOTP cifrado con Fernet (ver app/services/mfa.py) — nunca en claro.
    secreto_cifrado = Column(Text, nullable=False)
    confirmado = Column(Boolean, nullable=False, default=False)
    # Último paso de 30 s aceptado: evita reusar el mismo código (replay).
    ultimo_paso = Column(Integer, nullable=True)
    # JSON con los SHA-256 de los códigos de recuperación aún no usados.
    recovery_hashes = Column(Text, nullable=True)
    creado_en = Column(DateTime(timezone=True), default=_ahora)


class Administrador(Base):
    """Admin del panel de administración (/panel-admin). Reemplaza al token fijo ADMIN_PANEL_TOKEN.
    Se crea con `python crear_admin.py` (no hay registro público)."""
    __tablename__ = "administradores"

    id = Column(Integer, primary_key=True)
    email = Column(String(255), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    activo = Column(Boolean, nullable=False, default=True)
    creado_en = Column(DateTime(timezone=True), default=_ahora)
