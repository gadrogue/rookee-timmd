"""Guías de primera vez (2026-11-15).

Las ventanitas que explican cada pantalla la primera vez que alguien entra
(`frontend/src/Guia.js`, textos en `frontend/src/guias.js`). Acá solo se
guarda qué guías ya vio cada usuario, así no se repiten al cambiar de
navegador o de dispositivo. Tabla nueva: la crean `init_db.py` /
`preparar_base.py`, sin migración.
"""
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Integer, String, UniqueConstraint

from app.database import Base


class GuiaVista(Base):
    __tablename__ = "guias_vistas"
    __table_args__ = (UniqueConstraint("usuario_tipo", "usuario_id", "clave", name="uq_guia_vista"),)

    id = Column(Integer, primary_key=True)
    usuario_tipo = Column(String(10), nullable=False)   # alumno | empresa | facultad | admin
    usuario_id = Column(Integer, nullable=False, index=True)
    clave = Column(String(40), nullable=False)          # ej. "busquedas", "detalle-busqueda"
    fecha = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
