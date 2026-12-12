"""
Ronda 47 (2026-08-23) — Plantillas y fuentes del CV automático pasan de ser
un registro fijo en código (`PLANTILLAS_CV`/`FUENTES_CV`, en
app/services/cv_render.py hasta esta ronda) a vivir en la base de datos,
administrables desde un panel propio (ver app/routers/admin.py) sin
depender de una sesión de Cowork para sumar una plantilla o una fuente
nueva. Ver claude/diseno-cv-biblioteca-admin.md (Project de Cowork) para
el diseño técnico completo, incluida la discusión de riesgos de seguridad
de guardar HTML/CSS completo como texto editable.

Dos tablas nuevas, no tocan ninguna tabla existente salvo `cv_generado`
(que en esta misma ronda también gana soporte de múltiples CVs por
alumno, ver esa tabla más abajo en app/models/cv_generado.py) — requiere
migrar_ronda47.py, no alcanza con init_db.py (hay que sembrar las 3
plantillas y 10 fuentes que hoy están hardcodeadas, y esa siembra es
lógica de migración, no algo que create_all() pueda hacer solo).
"""
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text
from app.database import Base


class PlantillaCV(Base):
    """Una fila por plantilla de CV disponible. `html` es el documento HTML/
    CSS completo con placeholders @@TOKEN@@ (mismo motor de reemplazo de
    tokens que ya usaba cv_render.py, no Jinja2 — ver ese módulo) — se
    sanitiza (se le sacan <script>, atributos on-evento, URLs javascript:,
    <iframe>/<object>/<embed>) y se valida con un render de prueba en
    Playwright ANTES de guardarse (ver app/services/cv_biblioteca.py,
    sanitizar_html_plantilla/validar_render_plantilla) — si el render de
    prueba falla, el guardado se rechaza (400) en vez de dejar disponible
    una plantilla rota para elegir."""
    __tablename__ = "plantillas_cv"
    id               = Column(Integer, primary_key=True, index=True)
    # Clave estable (la que usa CVGenerado.plantilla) — no se puede editar
    # una vez creada (ver cv_biblioteca.py), para no romper los CVs que ya
    # la eligieron.
    clave            = Column(String(50), nullable=False, unique=True, index=True)
    nombre           = Column(String(100), nullable=False)
    descripcion      = Column(String(300), nullable=False, default="")
    html             = Column(Text, nullable=False)
    color_default    = Column(String(7), nullable=False)
    fuente_default   = Column(String(50), nullable=False)
    # None = sin bloque de fondo oscuro personalizable (ej. "minimalista").
    fondo_default    = Column(String(7), nullable=True)
    columnas         = Column(Boolean, nullable=False, default=True)
    # "izquierda" | "derecha" | None — ver cv_render._armar_columnas.
    columna_oscura   = Column(String(20), nullable=True)
    # Una plantilla desactivada no aparece en el selector de nuevas
    # elecciones (GET /cv-generado/plantillas), pero los CVs que ya la
    # tenían elegida se siguen renderizando con ella sin romperse — mismo
    # criterio de "no perder datos existentes" que el resto del proyecto.
    activa           = Column(Boolean, nullable=False, default=True)
    orden            = Column(Integer, nullable=False, default=0)
    creado_en        = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    actualizado_en   = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class FuenteCV(Base):
    """Una fila por fuente curada disponible para el selector de
    tipografía. A diferencia de PlantillaCV, acá no hay HTML/CSS ejecutable
    — es solo metadata (nombre + stack CSS + parámetro de Google Fonts),
    así que no necesita sanitización ni render de prueba."""
    __tablename__ = "fuentes_cv"
    id             = Column(Integer, primary_key=True, index=True)
    clave          = Column(String(50), nullable=False, unique=True, index=True)
    nombre         = Column(String(100), nullable=False)
    css_stack      = Column(String(200), nullable=False)
    google_fonts   = Column(String(200), nullable=False)
    # Ronda 69 (migrar_ronda69.py): las tipografías pasan a ser combinaciones
    # "letra de títulos + letra de texto". `css_stack` es la del texto y esta
    # la de los títulos (None = la misma para todo). `google_fonts` trae las
    # dos familias ("Lora:wght@500;700&family=Inter:wght@400;600;700").
    css_stack_titulos = Column(String(200), nullable=True)
    activa         = Column(Boolean, nullable=False, default=True)
    orden          = Column(Integer, nullable=False, default=0)
    creado_en      = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
