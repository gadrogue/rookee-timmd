"""
Ronda 47 (2026-08-23) — schemas del panel de administración de plantillas/
fuentes del CV automático (ver app/routers/admin.py). Separado de
app/schemas/alumnos.py a propósito: estos schemas incluyen el HTML/CSS
completo de la plantilla (PlantillaCVAdminOutput), que nunca se le expone
al alumno (ver PlantillaCVOutput en alumnos.py, la versión pública sin el
HTML)."""
import re
from pydantic import BaseModel, field_validator

_PATRON_COLOR_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_PATRON_CLAVE = re.compile(r"^[a-z0-9_]{2,50}$")


def _val_clave(v: str) -> str:
    v = (v or "").strip().lower()
    if not _PATRON_CLAVE.match(v):
        raise ValueError("La clave tiene que tener entre 2 y 50 caracteres: minúsculas, números y guion bajo, sin espacios (ej. 'moderna_2026').")
    return v


def _val_color(v):
    if v is None:
        return v
    v = v.strip()
    if not _PATRON_COLOR_HEX.match(v):
        raise ValueError("El color tiene que ser un hex de 6 dígitos (ej. #2f6f5e).")
    return v


class PlantillaCVAdminOutput(BaseModel):
    clave: str
    nombre: str
    descripcion: str
    html: str
    color_default: str
    fuente_default: str
    fondo_default: str | None
    columnas: bool
    columna_oscura: str | None
    activa: bool
    orden: int


class CrearPlantillaCVInput(BaseModel):
    clave: str
    nombre: str
    descripcion: str = ""
    html: str
    color_default: str
    fuente_default: str
    fondo_default: str | None = None
    columnas: bool = True
    columna_oscura: str | None = None

    @field_validator("clave")
    @classmethod
    def v_clave(cls, v):
        return _val_clave(v)

    @field_validator("nombre")
    @classmethod
    def v_nombre(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("El nombre no puede estar vacío.")
        return v

    @field_validator("html")
    @classmethod
    def v_html(cls, v):
        if not v or not v.strip():
            raise ValueError("El HTML de la plantilla no puede estar vacío.")
        return v

    @field_validator("color_default", "fondo_default")
    @classmethod
    def v_color(cls, v):
        return _val_color(v)

    @field_validator("columna_oscura")
    @classmethod
    def v_columna_oscura(cls, v):
        if v is not None and v not in ("izquierda", "derecha"):
            raise ValueError("columna_oscura tiene que ser 'izquierda', 'derecha' o null.")
        return v


class ActualizarPlantillaCVInput(BaseModel):
    # Todos opcionales — se actualiza solo lo que venga. `clave` no está acá
    # a propósito: es inmutable (ver cv_biblioteca.actualizar_plantilla).
    nombre: str | None = None
    descripcion: str | None = None
    html: str | None = None
    color_default: str | None = None
    fuente_default: str | None = None
    fondo_default: str | None = None
    columnas: bool | None = None
    columna_oscura: str | None = None
    activa: bool | None = None

    @field_validator("color_default", "fondo_default")
    @classmethod
    def v_color(cls, v):
        return _val_color(v)

    @field_validator("columna_oscura")
    @classmethod
    def v_columna_oscura(cls, v):
        if v is not None and v not in ("izquierda", "derecha"):
            raise ValueError("columna_oscura tiene que ser 'izquierda', 'derecha' o null.")
        return v


class FuenteCVAdminOutput(BaseModel):
    clave: str
    nombre: str
    css_stack: str
    google_fonts: str
    activa: bool
    orden: int


class CrearFuenteCVInput(BaseModel):
    clave: str
    nombre: str
    css_stack: str
    google_fonts: str

    @field_validator("clave")
    @classmethod
    def v_clave(cls, v):
        return _val_clave(v)

    @field_validator("nombre", "css_stack", "google_fonts")
    @classmethod
    def v_no_vacio(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Este campo no puede estar vacío.")
        return v


class ActualizarFuenteCVInput(BaseModel):
    nombre: str | None = None
    css_stack: str | None = None
    google_fonts: str | None = None
    activa: bool | None = None


# --- Verificación de estudiante (2026-09-14) --------------------------------
# Revisión manual de constancias de alumno regular (ver ArchivoConstancia en
# app/models/alumnos.py) — listado mínimo para /admin/panel, sin CRUD (solo
# hay una acción: aprobar).

class ConstanciaPendienteOutput(BaseModel):
    constancia_id: int
    alumno_id: int
    alumno_nombre: str
    alumno_email: str
    nombre_original: str
    fecha_subida: str
    # Ronda 65: graduados y pre-revisión con IA.
    situacion: str = "estudiante"
    universidad: str | None = None
    carrera: str | None = None
    tipo_documento: str = "constancia_alumno_regular"
    revision_ia_estado: str | None = None
    revision_ia_detalle: str | None = None


# --- Verificación de empresa (2026-09-15) -----------------------------------
# Listado mínimo para /admin/panel de empresas con verificación automática
# PENDIENTE_REVISION o RECHAZADO (ver app/services/verificacion_empresa.py),
# con las 3 señales por separado para que el admin vea el detalle de qué
# falló antes de decidir si aprueba igual.

class EmpresaPendienteVerificacionOutput(BaseModel):
    empresa_id: int
    razon_social: str
    email: str
    cuit: str
    sitio_web: str | None
    estado_verificacion_empresa: str
    verificacion_cuit_valido: bool | None
    verificacion_cuit_razon_social_afip: str | None
    verificacion_cuit_razon_social_coincide: bool | None
    verificacion_dominio_email_coincide: bool | None
    verificacion_motivo: str | None
    verificacion_fecha: str | None
    # Ronda 103: email del dominio confirmado y la constancia de AFIP que subió.
    email_dominio: str | None = None
    documento_id: int | None = None
    documento_nombre: str | None = None
    documento_fecha: str | None = None
    rechazo_admin: bool = False
