"""Estado del sistema e invitaciones a facultades (2026-11-21, panel admin).

- `ContadorDiario`: cuántas veces pasó algo cada día (mails enviados y
  fallidos, consultas a AfipSDK). Ver app/services/sistema.py.
- `ErrorSistema`: los últimos errores de mails, la tarea diaria y AfipSDK
  (antes solo se imprimían en la consola). Se borran a los 90 días.
- `InvitacionFacultad`: a qué facultades se les mandó el link de registro
  desde el panel admin, para saber cuáles se registraron.

Tablas nuevas: las crea `init_db.py` / `preparar_base.py`."""
from datetime import datetime, timezone

from sqlalchemy import Column, Date, DateTime, Integer, String, Text

from app.database import Base


def _ahora():
    return datetime.now(timezone.utc)


class ContadorDiario(Base):
    __tablename__ = "contadores_diarios"
    dia = Column(Date, primary_key=True)
    clave = Column(String(30), primary_key=True)  # mail_enviado | mail_fallido | afip_consulta
    cantidad = Column(Integer, nullable=False, default=0, server_default="0")


class ErrorSistema(Base):
    __tablename__ = "errores_sistema"
    id = Column(Integer, primary_key=True)
    fecha = Column(DateTime(timezone=True), nullable=False, default=_ahora, index=True)
    origen = Column(String(10), nullable=False)  # mail | tarea | afip | pdf
    detalle = Column(Text, nullable=False)


class InvitacionFacultad(Base):
    __tablename__ = "invitaciones_facultad"
    id = Column(Integer, primary_key=True)
    email = Column(String(255), nullable=False, unique=True, index=True)
    nombre = Column(String(200), nullable=True)
    admin_email = Column(String(255), nullable=False)
    creada_en = Column(DateTime(timezone=True), nullable=False, default=_ahora)
    enviada_en = Column(DateTime(timezone=True), nullable=False, default=_ahora)
    envios = Column(Integer, nullable=False, default=1, server_default="1")
