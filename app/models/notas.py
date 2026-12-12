from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.database import Base


class NotaCandidato(Base):
    """Nota privada de una empresa sobre un rookee (2026-11-05). Solo la ve esa
    empresa: nunca va en un endpoint del rookee ni de la facultad.

    Sigue al rookee entre las ofertas de la empresa, salvo las escritas sobre
    la postulación (carta y matcheabilidad, `solo_oferta=True`), que dependen
    de esa oferta. `oferta_id` es la oferta desde la que se escribió: queda en
    NULL si esa oferta se elimina (eliminar_oferta borra antes las solo_oferta).

    El anclaje al texto es por contenido, no por posición: `seccion` + `cita`
    más `prefijo`/`sufijo` para distinguir repeticiones (notasAnclas.js). Si el
    rookee cambia ese texto, la nota se conserva con la cita original."""
    __tablename__ = "notas_candidato"

    id = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="SET NULL"), nullable=True, index=True)
    solo_oferta = Column(Boolean, nullable=False, default=False)
    # general | postulacion | datos | educacion | perfil
    seccion = Column(String(20), nullable=False)
    cita = Column(Text, nullable=True)
    prefijo = Column(String(64), nullable=True)
    sufijo = Column(String(64), nullable=True)
    # favor | contra | neutro
    tipo = Column(String(10), nullable=False, default="neutro")
    texto = Column(Text, nullable=False)
    fecha_creacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    fecha_edicion = Column(DateTime(timezone=True), nullable=True)
    # Opinión que dejó alguien sin cuenta desde una preselección compartida
    # (Ronda 96): el nombre que puso y desde qué link. NULL = nota de la empresa.
    autor_externo = Column(String(80), nullable=True)
    compartido_id = Column(Integer, nullable=True, index=True)
    # Quién de la empresa la escribió (Ronda 98): id de UsuarioEmpresa sin FK
    # (se puede ir del equipo) + su nombre en ese momento. NULL en las viejas.
    autor_usuario_id = Column(Integer, nullable=True)
    autor_nombre     = Column(String(120), nullable=True)
    # Personas del equipo mencionadas con @ (Ronda 99): [{"id", "nombre"}]. El
    # nombre es el que quedó escrito en el texto ("@Ana Pérez"); con eso el
    # front lo resalta. Cada una recibe el aviso "mencion" una sola vez.
    menciones = Column(JSON().with_variant(JSONB(), "postgresql"), nullable=True)

    oferta = relationship("OfertaPasantia")


class PreseleccionCompartida(Base):
    """Link de solo lectura a la preselección de una búsqueda, para alguien de
    la empresa sin cuenta (Ronda 96, decisiones de Gonzalo 2026-11-21). Vence a
    los 30 días y la empresa lo puede cortar. Muestra el perfil y el CV de los
    preseleccionados (y las notas de la empresa si `incluir_notas`), y quien lo
    abre puede dejar una opinión corta, que la empresa ve como una nota.
    Ver app/routers/compartir.py."""
    __tablename__ = "preselecciones_compartidas"

    id = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(64), nullable=False, unique=True, index=True)
    # Para quién es ("Juan, jefe de Sistemas"); solo lo ve la empresa.
    nombre = Column(String(80), nullable=True)
    incluir_notas = Column(Boolean, nullable=False, default=False)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    vence_el = Column(DateTime(timezone=True), nullable=False)
    cortado_en = Column(DateTime(timezone=True), nullable=True)
