"""Comentarios del botón flotante (2026-11-27): errores y sugerencias que
cargan rookees, empresas y facultades mientras usan la plataforma, con
capturas de pantalla. Los revisa el admin en la sección "Comentarios".

Sin FK a la cuenta (apunta a tres tablas, como `aceptaciones_legales`):
`cuenta_tipo` + `cuenta_id` dicen de qué cuenta es (en una empresa, la
empresa; `persona_id` es quién del equipo lo escribió). `eliminar_cuenta`
los borra con sus capturas. Nombre y email son los de ese momento.

Tablas nuevas: las crea `init_db.py` / `preparar_base.py`."""
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


def _ahora():
    return datetime.now(timezone.utc)


class ComentarioUsuario(Base):
    __tablename__ = "comentarios_usuario"

    id = Column(Integer, primary_key=True, index=True)
    cuenta_tipo = Column(String(10), nullable=False)  # alumno | empresa | facultad
    cuenta_id = Column(Integer, nullable=False)
    persona_id = Column(Integer, nullable=True)  # UsuarioEmpresa.id en una empresa
    nombre = Column(String(200), nullable=True)
    email = Column(String(255), nullable=True)
    tipo = Column(String(15), nullable=False)  # error | sugerencia | otro
    texto = Column(Text, nullable=False)
    pantalla = Column(String(500), nullable=True)  # ruta + query donde estaba
    navegador = Column(String(300), nullable=True)
    tamano_pantalla = Column(String(30), nullable=True)  # "1536×730"
    estado = Column(String(10), nullable=False, default="nuevo")  # nuevo | visto | resuelto
    nota_admin = Column(String(1000), nullable=True)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=_ahora)
    resuelto_en = Column(DateTime(timezone=True), nullable=True)

    capturas = relationship("CapturaComentario", cascade="all, delete-orphan", order_by="CapturaComentario.id")

    __table_args__ = (Index("ix_comentarios_cuenta", "cuenta_tipo", "cuenta_id"),)


class CapturaComentario(Base):
    __tablename__ = "capturas_comentario"

    id = Column(Integer, primary_key=True, index=True)
    comentario_id = Column(Integer, ForeignKey("comentarios_usuario.id", ondelete="CASCADE"), nullable=False, index=True)
    ruta_archivo = Column(String(500), nullable=False)
    tipo_contenido = Column(String(30), nullable=False)
