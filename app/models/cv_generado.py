"""
Fase B1 del CV automático — generación de un CV estandarizado a partir del
perfil del alumno (ver claude/diseno-cv-automatico.md §2.3 en el Project de
Cowork para el diseño técnico completo).

Tres tablas nuevas, ninguna toca el esquema existente — alcanza con
`python init_db.py`, no hace falta `reset_db.py`:

- CVGenerado: una fila por alumno (relación 1 a 1). Guarda qué plantilla
  eligió, la personalización visual (color/fuente — nullable, se completa
  recién en la Fase B2) y dónde quedó el último PDF renderizado.
- SeccionCVGenerado: una fila por sección narrativa del CV generado (ver
  SECCIONES_CV en app/services/cv_generador.py). Guarda el toggle "que la
  redacte la IA o uso mi texto tal cual" y un puntero a cuál versión de
  VersionSeccionCV es la vigente hoy.
- VersionSeccionCV: el historial completo de versiones de una sección —
  ya armado desde la Fase B1 (aunque todavía no hay UI para verlo/volver
  atrás, eso es Fase B3) para no tener que migrar esta tabla más adelante.
  "Volver a una versión anterior" (B3) va a ser simplemente reapuntar
  SeccionCVGenerado.version_vigente_id a una fila existente acá, sin
  duplicar texto ni borrar nada.
"""
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from app.database import Base


class CVGenerado(Base):
    __tablename__ = "cv_generado"
    id            = Column(Integer, primary_key=True, index=True)
    # Ronda 47 (2026-08-23): dejó de ser único por alumno — un alumno puede
    # tener varios CVs guardados en paralelo (ej. uno más formal para un
    # rubro y otro más creativo para otro), cada uno con su propia
    # plantilla/orden/colores/secciones/historial de texto. El índice
    # simple (no único) sigue sirviendo para listar "los CVs de este
    # alumno" rápido.
    alumno_id     = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    # Nombre/etiqueta que el alumno le pone a ESTE CV puntual para
    # distinguirlo de los demás (ej. "CV para tech", "CV creativo") —
    # Ronda 47. Los CVs autoprovisionados (el primero de cada alumno, y
    # cualquiera creado sin nombre explícito) arrancan con "Mi CV" /
    # "CV nuevo", editable en cualquier momento.
    nombre        = Column(String(100), nullable=False, default="Mi CV")
    # Clave de PlantillaCV.clave (app/models/cv_biblioteca.py) — desde la
    # Ronda 47 las plantillas viven en la base, no en código (ver ese
    # modelo y app/services/cv_biblioteca.py).
    plantilla     = Column(String(50), nullable=False)
    # Personalización visual (Fase B2) — nullable a propósito: hasta que
    # exista esa fase, se usa el color/fuente por defecto de la plantilla.
    color_acento  = Column(String(7), nullable=True, comment="Hex del color de acento elegido por el alumno (Fase B2). Null = default de la plantilla.")
    fuente_id     = Column(String(50), nullable=True, comment="Clave de FUENTES_CV elegida por el alumno (Fase B2). Null = default de la plantilla.")
    # Color de fondo (banda oscura de sidebar/corporativo) — agregado en una
    # segunda vuelta de B2 (2026-08-17, pedido de Gonzalo tras probar el
    # selector de color de acento: "me gustaría poder cambiar el azul
    # también"). Nullable, mismo criterio que los otros dos: Null = default
    # de la plantilla (PLANTILLAS_CV[...]["fondo_default"], None para
    # "minimalista", que no tiene bloque de fondo oscuro). Columna nueva en
    # tabla existente — requiere migrar_ronda38.py, no alcanza con
    # init_db.py (ver ese script).
    color_fondo   = Column(String(7), nullable=True, comment="Hex del color de fondo elegido por el alumno (Fase B2, segunda vuelta). Null = default de la plantilla (o sin fondo personalizable, ej. minimalista).")
    # orden_secciones (Ronda 42, 2026-08-20, pedido de Gonzalo: "los campos
    # sean reorganizables en cuanto a su orden, al igual que las
    # habilidades... las cuales se pueden arrastrar o mover", con un ejemplo
    # concreto de mover "Presentación" a la columna izquierda). JSON (string,
    # no columnas relacionales — mismo criterio simple que ya usa el resto
    # de "configuración chica" del proyecto): lista de objetos
    # {"clave": <una de CLAVES_BLOQUES_CV, cv_render.py>, "columna":
    # "izquierda"|"derecha"} en el orden elegido por el alumno. La columna
    # solo tiene efecto en las plantillas de dos columnas (sidebar/
    # corporativo) — en "minimalista" se ignora y el orden se aplica de
    # arriba a abajo tal cual esta lista (ver cv_render._armar_columnas).
    # Null = usa cv_render.ORDEN_SECCIONES_DEFAULT (un único orden default,
    # igual para las 3 plantillas).
    orden_secciones = Column(Text, nullable=True, comment="JSON: lista de {clave, columna} con el orden/columna de los 8 bloques reordenables del CV. Null = orden default (ver ORDEN_SECCIONES_DEFAULT en cv_render.py).")
    ruta_pdf         = Column(String(500), nullable=True, comment="Último PDF renderizado, cacheado en disco (uploads_cv_generados/) — se regenera en cada descarga desde la Ronda 42 (antes se regeneraba en cada acción), así que este campo es más que nada informativo (fecha del último PDF pedido).")
    pdf_generado_en  = Column(DateTime(timezone=True), nullable=True)
    fecha_creacion   = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # actualizado_en (Ronda 47): se toca en cada escritura de layout/
    # contenido/retoque de este CV puntual — es lo que decide cuál de los
    # varios CVs del alumno se abre por defecto al entrar a "Mi CV" (el
    # último editado, sin que el alumno tenga que marcar ninguno como
    # "principal" a mano — decisión confirmada con Gonzalo).
    actualizado_en   = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    # Ronda 47: "alumno" pasó a apuntar a la relación plural cv_generados
    # (ver app/models/alumnos.py) — un alumno puede tener varios CVs.
    # Rediseño de "Mi CV" (Ronda 68, 2026-11-04): bloques que el alumno sacó
    # de ESTE CV (no se muestran en la hoja). JSON con una lista de claves de
    # CLAVES_BLOQUES_CV; null = no sacó ninguno. Columna nueva →
    # migrar_ronda68.py.
    secciones_ocultas = Column(Text, nullable=True, comment="JSON: lista de claves de bloques que el alumno sacó de este CV. Null = ninguno.")
    alumno    = relationship("Alumno", back_populates="cv_generados")
    secciones = relationship("SeccionCVGenerado", back_populates="cv_generado", cascade="all, delete-orphan")
    versiones_cv = relationship(
        "VersionCV", back_populates="cv_generado", cascade="all, delete-orphan",
        order_by="VersionCV.numero.desc()",
    )


class SeccionCVGenerado(Base):
    __tablename__ = "seccion_cv_generado"
    id               = Column(Integer, primary_key=True, index=True)
    cv_generado_id   = Column(Integer, ForeignKey("cv_generado.id", ondelete="CASCADE"), nullable=False, index=True)
    # Uno de SECCIONES_CV (app/services/cv_generador.py): presentacion_personal,
    # experiencia_laboral, otras_experiencias, educacion, proyectos_destacados.
    clave_seccion    = Column(String(50), nullable=False)
    usa_redaccion_ia = Column(Boolean, nullable=False, default=True, comment="Toggle del alumno: True = que la redacte/pula la IA a partir de su texto crudo, False = usar el texto del perfil tal cual.")
    # Ronda 68 (rediseño de "Mi CV"): qué texto va en el CV — 'original' (el
    # del perfil, siempre en vivo: si el alumno edita su perfil, el CV lo
    # refleja), 'ia' (redacción de la IA, guardada en la versión vigente) o
    # 'retocado' (un cambio puntual pedido a la IA, también guardado). Null
    # en las filas de antes de la Ronda 68: se deduce de usa_redaccion_ia
    # (ver cv_generador._modo_seccion).
    modo = Column(String(20), nullable=True, comment="'original' | 'ia' | 'retocado'. Null = deducir de usa_redaccion_ia.")
    version_vigente_id = Column(Integer, ForeignKey("version_seccion_cv.id", ondelete="SET NULL"), nullable=True)
    cv_generado  = relationship("CVGenerado", back_populates="secciones")
    versiones    = relationship(
        "VersionSeccionCV", back_populates="seccion", cascade="all, delete-orphan",
        foreign_keys="VersionSeccionCV.seccion_id", order_by="VersionSeccionCV.creado_en",
    )
    version_vigente = relationship("VersionSeccionCV", foreign_keys=[version_vigente_id], post_update=True)


class VersionSeccionCV(Base):
    __tablename__ = "version_seccion_cv"
    id           = Column(Integer, primary_key=True, index=True)
    seccion_id   = Column(Integer, ForeignKey("seccion_cv_generado.id", ondelete="CASCADE"), nullable=False, index=True)
    texto        = Column(Text, nullable=False)
    # None = versión inicial autogenerada al llamar POST /alumnos/cv-generado.
    # En la Fase B3, cada retoque va a guardar acá la indicación libre del
    # alumno que produjo esta versión ("hacela más corta", etc.).
    instruccion  = Column(Text, nullable=True)
    creado_en    = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    seccion = relationship("SeccionCVGenerado", back_populates="versiones", foreign_keys=[seccion_id])


class VersionCV(Base):
    """Rediseño de "Mi CV" (Ronda 68, 2026-11-04): una versión APLICADA del
    CV completo. Cada vez que el alumno aprieta "Aplicar cambios" se guarda
    una fila con todo lo necesario para volver a armar ese CV tal cual
    (`snapshot`, JSON con plantilla/colores/fuente/orden/secciones sacadas y
    el modo + texto de cada sección narrativa — en modo 'original' el texto
    va en null, porque sale del perfil en vivo). Restaurar una versión vieja
    no borra nada: el frontend la carga como borrador y, al aplicarla, se
    crea una versión nueva. Reemplaza al historial por sección
    (VersionSeccionCV sigue guardando el texto vigente de cada sección).
    Tabla nueva → `python init_db.py` (o migrar_ronda68.py, que la crea)."""
    __tablename__ = "versiones_cv"
    id             = Column(Integer, primary_key=True, index=True)
    cv_generado_id = Column(Integer, ForeignKey("cv_generado.id", ondelete="CASCADE"), nullable=False, index=True)
    numero         = Column(Integer, nullable=False, comment="1, 2, 3... dentro de cada CV.")
    resumen        = Column(Text, nullable=True, comment="Qué cambió respecto de la versión anterior, en texto para mostrar.")
    snapshot       = Column(Text, nullable=False, comment="JSON con el estado completo del CV aplicado.")
    creado_en      = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    cv_generado = relationship("CVGenerado", back_populates="versiones_cv")
