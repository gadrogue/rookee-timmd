"""Centro de notificaciones (Ronda 70, 2026-11-04).

Reemplaza a `notificaciones` (solo estudiantes, nunca se mostró en el front) y a
las preferencias por columnas (`preferencias_notificacion`,
`preferencias_notificacion_empresa`), que quedan sin uso. Las tres tablas de
acá son nuevas: `init_db.py` / `preparar_base.py` las crean solas.

- `Aviso`: una notificación para cualquier rol (rookee, empresa, facultad,
  admin). Se ve en la campanita de la barra superior y, según la preferencia
  de la categoría, también sale por mail al instante o en un resumen.
- `PreferenciaAviso`: clave/valor por usuario. Una fila solo si difiere del
  default del catálogo (`app/services/avisos.py`), así sumar una categoría no
  necesita migración.
- `TareaProgramada`: marca de la última corrida de cada tarea diaria (los
  resúmenes), para que con varios procesos corra una sola vez.
"""
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, UniqueConstraint, Index
from app.database import Base


def _ahora():
    return datetime.now(timezone.utc)


class Aviso(Base):
    __tablename__ = "avisos"
    id = Column(Integer, primary_key=True)
    destinatario_tipo = Column(String(10), nullable=False)   # alumno | empresa | facultad | admin
    destinatario_id = Column(Integer, nullable=False)
    categoria = Column(String(40), nullable=False)            # clave del catálogo
    titulo = Column(String(250), nullable=False)
    texto = Column(Text, nullable=True)
    url = Column(String(300), nullable=True)                  # ruta del frontend, ej. "/panel-empresa?tab=mensajes"
    ref = Column(String(80), nullable=True)                   # para no repetir recordatorios, ej. "conv:12:345"
    leido = Column(Boolean, nullable=False, default=False)
    fecha_creacion = Column(DateTime(timezone=True), nullable=False, default=_ahora)
    fecha_lectura = Column(DateTime(timezone=True), nullable=True)
    # Mail: no | instante | diario | semanal (pendiente de resumen) | enviado | omitido
    email_estado = Column(String(10), nullable=False, default="no")
    fecha_email = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_avisos_destinatario", "destinatario_tipo", "destinatario_id", "fecha_creacion"),
        Index("ix_avisos_email_estado", "email_estado"),
    )


class PreferenciaAviso(Base):
    __tablename__ = "preferencias_aviso"
    id = Column(Integer, primary_key=True)
    destinatario_tipo = Column(String(10), nullable=False)
    destinatario_id = Column(Integer, nullable=False)
    clave = Column(String(40), nullable=False)
    valor = Column(String(20), nullable=False)
    __table_args__ = (UniqueConstraint("destinatario_tipo", "destinatario_id", "clave", name="uq_preferencia_aviso"),)


class TareaProgramada(Base):
    __tablename__ = "tareas_programadas"
    clave = Column(String(40), primary_key=True)
    ultima_ejecucion = Column(DateTime(timezone=True), nullable=True)
    # Ronda 93 (`migrar_ronda93.py`): cómo terminó la última corrida, para
    # "Estado del sistema" del panel admin. `resultado` = JSON de lo que hizo.
    terminada_en = Column(DateTime(timezone=True), nullable=True)
    resultado = Column(Text, nullable=True)
    error = Column(Text, nullable=True)
