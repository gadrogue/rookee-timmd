from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Index, UniqueConstraint, text
from sqlalchemy.orm import relationship
from app.database import Base

class CarpetaEmpresa(Base):
    """SIN USO desde el 2026-11-22: se borraron sus endpoints y la carpeta de
    preselección que se armaba sola (no tenían pantalla). La tabla queda con
    lo que ya tenía; lo mismo CarpetaAlumno.

    Carpeta de propósito general que la empresa arma para guardar alumnos
    que le interesan, sin que estén atados a ninguna oferta puntual (pedido
    de Gonzalo, 2026-08-14: "crear carpetas con alumnos que les interesen
    para ofertas a futuro"). Tiene un nombre elegido por la empresa y es
    independiente de ShortlistOferta (que sí está atada a una oferta) — un
    mismo alumno puede estar en varias carpetas a la vez (ver CarpetaAlumno,
    sin restricción de "una sola carpeta por alumno").

    `oferta_id` (2026-08-14, segunda vuelta del mismo pedido) distingue las
    carpetas comunes (NULL, las arma la empresa a mano desde la pestaña
    "Carpetas") de las carpetas-shortlist AUTOGENERADAS: cuando la empresa
    agrega el primer alumno a la shortlist de una oferta, se crea sola una
    carpeta llamada "Shortlist - <título de la oferta>" con este campo
    apuntando a esa oferta; los siguientes alumnos shortlisteados se suman a
    la MISMA carpeta en vez de crear una nueva (ver
    _obtener_o_crear_carpeta_shortlist en app/routers/carpetas.py). Esto le
    da a la empresa un lugar navegable ("Ver shortlist" en Mis Ofertas / Ver
    candidatos) donde ver a todos los shortlisteados de una oferta juntos,
    sin duplicar el concepto de ShortlistOferta (que sigue siendo la fuente
    de verdad de "está en la shortlist", ver en_shortlist en las tarjetas de
    candidato) — agregar/sacar de una punta se refleja en la otra (ver
    agregar_a_shortlist/sacar_de_shortlist/sacar_alumno_de_carpeta).
    SET NULL si se borra la oferta: la carpeta y los alumnos que ya tenía no
    se pierden, solo deja de estar "enganchada" a nada.

    `orden` (2026-08-21, pedido de Gonzalo: poder reordenar las carpetas a
    mano) — posición manual dentro de las carpetas ACTIVAS de la empresa
    (no hay ordenamiento automático por nombre/fecha una vez que la empresa
    reordenó algo). Nuevo default: al crear una carpeta se le asigna
    max(orden) + 1 entre las activas de esa empresa, así que las nuevas
    aparecen al final — ver crear_carpeta en app/routers/carpetas.py.

    `eliminada_en` (mismo pedido: poder eliminar carpetas, con una papelera
    de 30 días para recuperarlas por si se borran sin querer) — NULL =
    carpeta activa (el caso de siempre); con timestamp = en la papelera
    desde esa fecha. "Eliminar" pasó de ser un DELETE real a este soft-delete;
    el borrado definitivo pasa recién cuando se cumplen 30 días desde acá
    (barrido perezoso, mismo patrón que _archivar_vencidas_automaticamente
    en app/routers/alumnos.py para "Históricas" — no hay scheduler real en
    este proyecto) o si la empresa la borra a mano desde la papelera antes
    de eso. Sin límite de carpetas ni de alumnos por carpeta — pedido
    explícito de Gonzalo de no ponerle tope a ninguna de las dos cosas."""
    __tablename__ = "carpetas_empresa"
    id         = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre     = Column(String(150), nullable=False)
    oferta_id  = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="SET NULL"), nullable=True, index=True)
    orden      = Column(Integer, nullable=False, default=0)
    eliminada_en = Column(DateTime(timezone=True), nullable=True, index=True)
    fecha_creacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (
        # A partir de la Ronda 44 (papelera con recuperación de 30 días) estas
        # dos uniqueness quedan escopeadas SOLO a las carpetas activas —
        # índices únicos parciales en vez de UniqueConstraint de tabla
        # completa, para que una carpeta que está en la papelera no bloquee
        # crear una carpeta nueva (o restaurar otra) con el mismo nombre, ni
        # una carpeta-shortlist en la papelera bloquee que se cree una nueva
        # para la misma oferta si vuelve a hacer falta. `postgresql_where`/
        # `sqlite_where` para que funcione igual contra Postgres (real) y
        # SQLite (tests ad-hoc) — ver migrar_ronda44.py para la migración que
        # reemplaza las UniqueConstraint viejas por estos índices.
        Index(
            "uq_carpeta_empresa_nombre_activa", "empresa_id", "nombre", unique=True,
            postgresql_where=text("eliminada_en IS NULL"),
            sqlite_where=text("eliminada_en IS NULL"),
        ),
        Index(
            "uq_carpeta_empresa_oferta_activa", "empresa_id", "oferta_id", unique=True,
            postgresql_where=text("eliminada_en IS NULL"),
            sqlite_where=text("eliminada_en IS NULL"),
        ),
    )
    empresa = relationship("Empresa", back_populates="carpetas")
    alumnos = relationship("CarpetaAlumno", back_populates="carpeta", cascade="all, delete-orphan")
    oferta  = relationship("OfertaPasantia")

class CarpetaAlumno(Base):
    """Un alumno puntual dentro de una carpeta — tabla puente, sin límite de
    cuántas carpetas puede integrar un mismo alumno (a diferencia de, por
    ejemplo, ArchivoCV.es_activo que sí es exclusivo). UniqueConstraint evita
    duplicar al mismo alumno dos veces en la misma carpeta; agregarlo de
    nuevo es un no-op (ver agregar_alumno_a_carpeta en
    app/routers/carpetas.py)."""
    __tablename__ = "carpetas_alumnos"
    id         = Column(Integer, primary_key=True, index=True)
    carpeta_id = Column(Integer, ForeignKey("carpetas_empresa.id", ondelete="CASCADE"), nullable=False, index=True)
    alumno_id  = Column(Integer, ForeignKey("alumnos.id",         ondelete="CASCADE"), nullable=False, index=True)
    fecha_agregado = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (UniqueConstraint("carpeta_id", "alumno_id", name="uq_carpeta_alumno"),)
    carpeta = relationship("CarpetaEmpresa", back_populates="alumnos")
    alumno  = relationship("Alumno")

class ShortlistOferta(Base):
    """Shortlist de candidatos de UNA oferta puntual (pedido de Gonzalo,
    2026-08-14: "armar shortlists de alumnos para cada oferta"). A
    diferencia de CarpetaEmpresa (nombre libre, sin oferta asociada, para
    guardar alumnos "para ofertas a futuro"), acá no hay nombre — la oferta
    misma es el agrupador. Solo tiene sentido agregar a la shortlist a un
    alumno que efectivamente aparece como candidato de esa oferta (aplica o
    no un filtro duro) — ver agregar_a_shortlist en
    app/routers/carpetas.py, que valida esto reusando
    get_candidatos_para_oferta, igual que ya hace crear_excepcion_filtro_duro
    en app/routers/empresas.py."""
    __tablename__ = "shortlist_ofertas"
    id        = Column(Integer, primary_key=True, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id",          ondelete="CASCADE"), nullable=False, index=True)
    fecha_agregado = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # Etapa "Entrevista" (Ronda 95): cuándo la empresa lo pasó a entrevista.
    # NULL = solo preseleccionado. Se va con la fila al sacarlo de la preselección.
    entrevista_en = Column(DateTime(timezone=True), nullable=True)
    # Quién de la empresa lo preseleccionó y quién lo pasó a entrevista
    # (Ronda 98, varios usuarios por empresa). Id de UsuarioEmpresa sin FK (la
    # persona se puede ir del equipo) + el nombre que tenía en ese momento.
    preseleccionado_por_id     = Column(Integer, nullable=True)
    preseleccionado_por_nombre = Column(String(120), nullable=True)
    entrevista_por_id          = Column(Integer, nullable=True)
    entrevista_por_nombre      = Column(String(120), nullable=True)
    __table_args__ = (UniqueConstraint("oferta_id", "alumno_id", name="uq_shortlist_oferta_alumno"),)
    oferta = relationship("OfertaPasantia", back_populates="shortlist")
    alumno = relationship("Alumno")

class DescarteCandidato(Base):
    """Candidato descartado por la EMPRESA para UNA oferta puntual (Ronda 54,
    2026-09-17, pedido de Gonzalo: botón "Descartar" al lado de "Agregar a
    preselección"). Mismo patrón que ShortlistOferta, pero es lo opuesto: no
    arma ninguna carpeta, es solo la fuente de verdad de "esta empresa no
    quiere seguir considerando a este alumno para esta oferta" — separado a
    propósito de InteraccionMatch.estado_interaccion=='descartado' (ver
    app/models/interacciones.py), que es el ALUMNO descartando la OFERTA
    (dijo "no me interesa"), no la empresa descartando al alumno. Un mismo
    alumno puede estar en shortlist y descartado a la vez (2026-11-05, pedido
    de Gonzalo); preseleccionar a un descartado sí le saca el descarte (ver
    agregar_a_descarte/sacar_de_descarte en app/routers/carpetas.py)."""
    __tablename__ = "descartes_candidatos"
    id        = Column(Integer, primary_key=True, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id",          ondelete="CASCADE"), nullable=False, index=True)
    fecha_descarte = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # Quién lo descartó (Ronda 98, mismo criterio que ShortlistOferta).
    descartado_por_id     = Column(Integer, nullable=True)
    descartado_por_nombre = Column(String(120), nullable=True)
    __table_args__ = (UniqueConstraint("oferta_id", "alumno_id", name="uq_descarte_oferta_alumno"),)
    oferta = relationship("OfertaPasantia", back_populates="descartes")
    alumno = relationship("Alumno")
