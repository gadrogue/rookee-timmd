import re
from datetime import datetime, date
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from app.models.enums import (
    FranjaHoraria, Modalidad, EstadoBusqueda, EstadoCertificado, EstadoInteraccion, Genero,
    JerarquiaExperiencia, NivelEstudio, EstadoEstudio, NivelIdioma, EstadoVerificacionEstudiante,
)

_LARGO_MAXIMO_DESCRIPCION_ENTRADA = 1000


def _validar_mes(v):
    if v is not None and not (1 <= v <= 12):
        raise ValueError("El mes debe ser un número entre 1 y 12.")
    return v


def _validar_anio_entrada(v):
    if v is not None and not (1950 <= v <= 2100):
        raise ValueError("El año no es válido.")
    return v


def _validar_descripcion_entrada(v):
    if v is not None and len(v) > _LARGO_MAXIMO_DESCRIPCION_ENTRADA:
        raise ValueError(f"La descripción no puede superar los {_LARGO_MAXIMO_DESCRIPCION_ENTRADA} caracteres.")
    return v.strip() if v is not None else v


def _validar_no_vacio_entrada(v, nombre_campo):
    if not v or not v.strip():
        raise ValueError(f"{nombre_campo} es obligatorio.")
    return v.strip()


# --- Entradas estructuradas de "Experiencia laboral"/"Educación"/"Otras
# experiencias" (2026-08-18, pedido de Gonzalo — ver
# claude/diseno-cv-automatico.md, sección de entradas estructuradas). Cada
# una tiene un Input (lo que manda el frontend al guardar el perfil, dentro
# de ActualizarAlumnoInput más abajo) y un Output (lo que devuelve
# GET/PUT /alumnos/mi-perfil, con `id` incluido) — mismo patrón que
# ArchivoCVResumen/ArchivoCertificadoResumen. El orden de la lista que
# manda el frontend ES el orden final (el alumno lo controla a mano,
# arrastrando o con los botones ↑/↓) — ver actualizar_mi_perfil en
# app/routers/alumnos.py, que reasigna `orden` según la posición en la lista.

class ExperienciaLaboralInput(BaseModel):
    puesto: str
    jerarquia: JerarquiaExperiencia | None = None
    empresa: str
    pais: str | None = None
    industria: str | None = None
    area: str | None = None
    subarea: str | None = None
    mes_inicio: int | None = None
    anio_inicio: int | None = None
    actualmente: bool = False
    mes_fin: int | None = None
    anio_fin: int | None = None
    descripcion: str | None = None

    @field_validator("puesto")
    @classmethod
    def val_puesto(cls, v):
        return _validar_no_vacio_entrada(v, "El puesto")

    @field_validator("empresa")
    @classmethod
    def val_empresa(cls, v):
        return _validar_no_vacio_entrada(v, "La empresa")

    @field_validator("mes_inicio", "mes_fin")
    @classmethod
    def val_meses(cls, v):
        return _validar_mes(v)

    @field_validator("anio_inicio", "anio_fin")
    @classmethod
    def val_anios(cls, v):
        return _validar_anio_entrada(v)

    @field_validator("descripcion")
    @classmethod
    def val_descripcion(cls, v):
        return _validar_descripcion_entrada(v)

    @model_validator(mode="after")
    def val_actualmente_limpia_fin(self):
        # "Actualmente trabajo aquí" en True hace que la fecha de fin no
        # tenga sentido — se limpia acá para que nunca quede un estado
        # inconsistente en la base, sin importar lo que haya mandado el
        # frontend (que ya oculta esos campos cuando el checkbox está
        # tildado, pero esto es la garantía del lado del servidor).
        if self.actualmente:
            self.mes_fin = None
            self.anio_fin = None
        return self


class ExperienciaLaboralOutput(ExperienciaLaboralInput):
    id: int
    model_config = {"from_attributes": True}


class EducacionInput(BaseModel):
    titulo: str
    pais: str | None = None
    institucion: str | None = None
    area_estudio: str | None = None
    nivel_estudio: NivelEstudio | None = None
    estado_estudio: EstadoEstudio | None = None
    mes_inicio: int | None = None
    anio_inicio: int | None = None
    actualmente: bool = False
    mes_fin: int | None = None
    anio_fin: int | None = None
    descripcion: str | None = None

    @field_validator("titulo")
    @classmethod
    def val_titulo(cls, v):
        return _validar_no_vacio_entrada(v, "El título")

    @field_validator("mes_inicio", "mes_fin")
    @classmethod
    def val_meses(cls, v):
        return _validar_mes(v)

    @field_validator("anio_inicio", "anio_fin")
    @classmethod
    def val_anios(cls, v):
        return _validar_anio_entrada(v)

    @field_validator("descripcion")
    @classmethod
    def val_descripcion(cls, v):
        return _validar_descripcion_entrada(v)

    @model_validator(mode="after")
    def val_actualmente_limpia_fin(self):
        if self.actualmente:
            self.mes_fin = None
            self.anio_fin = None
        return self


class EducacionOutput(EducacionInput):
    id: int
    model_config = {"from_attributes": True}


class OtraExperienciaInput(BaseModel):
    # La más simple de las tres a pedido explícito de Gonzalo (2026-08-18):
    # sin jerarquía/país/industria/área, solo título + fechas + descripción.
    titulo: str
    mes_inicio: int | None = None
    anio_inicio: int | None = None
    # "actualmente" (2026-09-18, pedido de Gonzalo: "una cajita que diga
    # 'actual'... desaparece la fecha de fin") — mismo campo/comportamiento
    # que ExperienciaLaboralInput/EducacionInput.
    actualmente: bool = False
    mes_fin: int | None = None
    anio_fin: int | None = None
    descripcion: str | None = None

    @field_validator("titulo")
    @classmethod
    def val_titulo(cls, v):
        return _validar_no_vacio_entrada(v, "El título")

    @field_validator("mes_inicio", "mes_fin")
    @classmethod
    def val_meses(cls, v):
        return _validar_mes(v)

    @field_validator("anio_inicio", "anio_fin")
    @classmethod
    def val_anios(cls, v):
        return _validar_anio_entrada(v)

    @field_validator("descripcion")
    @classmethod
    def val_descripcion(cls, v):
        return _validar_descripcion_entrada(v)

    @model_validator(mode="after")
    def val_actualmente_limpia_fin(self):
        if self.actualmente:
            self.mes_fin = None
            self.anio_fin = None
        return self


class OtraExperienciaOutput(OtraExperienciaInput):
    id: int
    model_config = {"from_attributes": True}


class HobbyInput(BaseModel):
    # La más simple de todas (2026-09-18, pedido de Gonzalo): solo título y
    # descripción, sin fechas ni ningún otro campo.
    titulo: str
    descripcion: str | None = None

    @field_validator("titulo")
    @classmethod
    def val_titulo(cls, v):
        return _validar_no_vacio_entrada(v, "El título")

    @field_validator("descripcion")
    @classmethod
    def val_descripcion(cls, v):
        return _validar_descripcion_entrada(v)


class HobbyOutput(HobbyInput):
    id: int
    model_config = {"from_attributes": True}

# --- Entradas estructuradas de "Idiomas"/"Habilidades" (2026-08-19, pedido
# de Gonzalo — ver claude/diseno-cv-automatico.md, sección de entradas
# estructuradas). Mismo patrón Input/Output que ExperienciaLaboralInput/etc.
# de más arriba, pero son las dos entradas más simples del perfil: Idioma
# solo tiene el nombre + un nivel general de fluidez (oral y escrito juntos,
# confirmado con Gonzalo), y Habilidad es un único campo de texto — ninguna
# de las dos tiene fechas ni descripción.

class IdiomaInput(BaseModel):
    idioma: str
    nivel: NivelIdioma | None = None

    @field_validator("idioma")
    @classmethod
    def val_idioma(cls, v):
        return _validar_no_vacio_entrada(v, "El idioma")


class IdiomaOutput(IdiomaInput):
    id: int
    model_config = {"from_attributes": True}


class HabilidadInput(BaseModel):
    habilidad: str

    @field_validator("habilidad")
    @classmethod
    def val_habilidad(cls, v):
        return _validar_no_vacio_entrada(v, "La habilidad")


class HabilidadOutput(HabilidadInput):
    id: int
    model_config = {"from_attributes": True}


class ArchivoCVResumen(BaseModel):
    # Resumen liviano del CV activo del alumno (ver Alumno.cv_activo en
    # app/models/alumnos.py) — agregado en la ronda 23 para que el panel
    # pueda mostrar "CV cargado: <nombre>.pdf" y ofrecer descargarlo de
    # nuevo (GET /alumnos/cv/{id}/descargar), sin exponer ruta_archivo ni
    # el resto de los campos internos de ArchivoCV.
    id: int
    nombre_original: str
    fecha_subida: datetime
    model_config = {"from_attributes": True}

class ArchivoCertificadoResumen(BaseModel):
    # Resumen liviano de un certificado subido por el alumno (ver
    # ArchivoCertificado en app/models/alumnos.py, pedido de Gonzalo del
    # 2026-08-13) — a diferencia de ArchivoCVResumen, acá puede haber varios
    # a la vez, no exponemos ruta_archivo ni el resto de los campos internos.
    id: int
    titulo: str | None
    tipo: str | None = None
    nombre_original: str
    fecha_subida: datetime
    model_config = {"from_attributes": True}

class ArchivoConstanciaResumen(BaseModel):
    # Resumen liviano de una constancia de alumno regular subida (ver
    # ArchivoConstancia en app/models/alumnos.py, pedido de Gonzalo del
    # 2026-09-14) — mismo shape que ArchivoCertificadoResumen, sin exponer
    # ruta_archivo.
    id: int
    nombre_original: str
    fecha_subida: datetime
    # Ronda 65: qué documento es y el resultado de la pre-revisión con IA
    # (ver ArchivoConstancia en app/models/alumnos.py).
    tipo_documento: str = "constancia_alumno_regular"
    revision_ia_estado: str | None = None
    revision_ia_detalle: str | None = None
    # Hasta cuándo vale (2026-12-02); None = no vence.
    vence_el: date | None = None
    model_config = {"from_attributes": True}

class AlumnoPerfilOutput(BaseModel):
    id: int; email: EmailStr; email_verificado: bool; nombre: str; apellido: str
    fecha_nacimiento: date | None; nacionalidad: str | None; genero: Genero | None
    universidad: str; carrera: str; año_ingreso: int | None; anio_carrera: int | None
    # 'estudiante' | 'graduado' (Ronda 65); para un graduado,
    # fecha_egreso_estimada es la fecha real de egreso.
    situacion: str = "estudiante"
    # Ronda 66: tipos de puesto que busca ([] = todos).
    tipos_puesto_preferidos: list[str] = []
    fecha_egreso_estimada: date | None; disponible_desde: date | None
    porcentaje_materias_aprobadas: float; promedio: float | None
    franjas_disponibles: list[FranjaHoraria]; modalidades_disponibles: list[Modalidad]
    localidad: str | None; provincia: str | None; estado_busqueda: EstadoBusqueda
    interes_auto_activo: bool = False
    interes_auto_sueldo_minimo: int | None = None
    interes_auto_matcheabilidad_minima: int | None = None
    interes_auto_filtros: dict | None = None
    idiomas: str | None; habilidades: str | None; intereses: str | None
    presentacion_personal: str | None; foto_perfil_url: str | None; linkedin_url: str | None
    portfolio_url: str | None
    pretension_salarial: float | None; experiencia_laboral: str | None; otras_experiencias: str | None
    referencias: str | None; trabaja_actualmente: bool | None
    # Educación complementaria + proyectos destacados (2026-08-14, pedido de
    # Gonzalo — ver Alumno.educacion/proyectos_destacados en app/models/alumnos.py).
    educacion: str | None; proyectos_destacados: str | None
    # Entradas estructuradas (2026-08-18) — reemplazan a experiencia_laboral/
    # otras_experiencias/educacion de más arriba para la carga/edición nueva;
    # esos tres campos de texto libre quedan sin migrar, ver el comentario
    # largo en Alumno.experiencias_laborales (app/models/alumnos.py).
    experiencias_laborales: list[ExperienciaLaboralOutput] = []
    educaciones: list[EducacionOutput] = []
    otras_experiencias_lista: list[OtraExperienciaOutput] = []
    # "Hobbies" (2026-09-18) — sección nueva, sin campo de texto libre
    # previo al que reemplazar.
    hobbies_lista: list[HobbyOutput] = []
    # Entradas estructuradas de "Idiomas"/"Habilidades" (2026-08-19) — mismo
    # criterio que las tres de arriba: reemplazan a idiomas/habilidades
    # (los campos de texto libre más arriba en esta clase, que quedan sin
    # migrar) para la carga/edición nueva.
    idiomas_lista: list[IdiomaOutput] = []
    habilidades_lista: list[HabilidadOutput] = []
    estado_certificado: EstadoCertificado; perfil_completo: bool; fecha_registro: datetime
    respondio_alguna_busqueda: bool = False
    cv_activo: ArchivoCVResumen | None
    certificados: list[ArchivoCertificadoResumen] = []
    # Foto activa para el CV generado (Fase B1, ver Alumno.foto_activa en
    # app/models/alumnos.py) — ArchivoFotoResumen se define más abajo en
    # este archivo; declarado como forward ref de string porque Python lee
    # este archivo de arriba a abajo y la clase todavía no existe en este
    # punto (se resuelve con model_rebuild() al final del archivo).
    foto_activa: "ArchivoFotoResumen | None" = None
    # URL relativa para mostrar la foto como avatar en toda la plataforma
    # (ver Alumno.foto_url en app/models/alumnos.py) — computada a partir de
    # foto_activa, None si no hay ninguna foto subida. `foto_perfil_url`
    # (arriba) queda como estaba, deprecado sin migrar.
    foto_url: str | None = None
    # Verificación de estudiante (2026-09-14, pedido de Gonzalo — ver
    # EstadoVerificacionEstudiante en app/models/enums.py). No bloquea nada,
    # es solo un badge informativo en el perfil.
    estado_verificacion_estudiante: EstadoVerificacionEstudiante
    constancia_activa: "ArchivoConstanciaResumen | None" = None
    # Sin verificar porque venció su documento (2026-12-02).
    certificado_vencido: bool = False
    # Hasta cuándo vale la verificación, con documento o a mano (Ronda 104).
    verificacion_vence_el: date | None = None
    model_config = {"from_attributes": True}

class EstadoBusquedaInput(BaseModel):
    estado: EstadoBusqueda


class DejarTipoPuestoInput(BaseModel):
    """Dejar de ver un tipo de puesto (2026-11-23): lo ofrece el cartel de
    "No me interesa" cuando el motivo es el tipo de puesto."""
    tipo: str

    @field_validator("tipo")
    @classmethod
    def val_tipo(cls, v):
        from app.services.tipo_puesto import TIPOS_PUESTO
        if v not in TIPOS_PUESTO:
            raise ValueError("Tipo de puesto inválido.")
        return v


class InteresAutomaticoFiltros(BaseModel):
    tipos_puesto: list[str] = []
    modalidades: list[str] = []
    franjas: list[str] = []
    areas: list[str] = []
    provincias: list[str] = []
    industrias: list[str] = []
    tipos_empresa: list[str] = []
    tamanos_empresa: list[str] = []
    duracion_minima: int | None = Field(default=None, ge=1, le=60)
    duracion_maxima: int | None = Field(default=None, ge=1, le=60)

    @model_validator(mode="after")
    def _rango_duracion(self):
        if self.duracion_minima is not None and self.duracion_maxima is not None and self.duracion_minima > self.duracion_maxima:
            raise ValueError("La duración mínima no puede ser mayor que la máxima.")
        return self


class InteresAutomaticoInput(BaseModel):
    activo: bool
    sueldo_minimo: int | None = Field(default=None, ge=0)
    matcheabilidad_minima: int | None = Field(default=None, ge=0, le=100)
    filtros: InteresAutomaticoFiltros = InteresAutomaticoFiltros()


class SeguisBuscandoInput(BaseModel):
    token: str
    buscando: bool


class ActualizarAlumnoInput(BaseModel):
    # DNI y teléfono se sacaron del perfil el 2026-09-28 y de la base en
    # migrar_ronda73.py (pedido de Gonzalo: información innecesaria).
    fecha_nacimiento: date | None = None

    @field_validator("fecha_nacimiento")
    @classmethod
    def val_mayor_de_edad(cls, v):
        if v is None:
            return v
        from app.services.situacion import validar_mayor_de_edad
        return validar_mayor_de_edad(v)

    nacionalidad: str | None = None
    genero: Genero | None = None
    universidad: str | None = None
    carrera: str | None = None
    # Ronda 65 — se valida junto con fecha_egreso_estimada en
    # actualizar_mi_perfil, sobre el estado final del perfil.
    situacion: Literal["estudiante", "graduado"] | None = None
    # Ronda 66 — None = no tocar; la lista no puede quedar vacía.
    tipos_puesto_preferidos: list[Literal["pasantia", "part_time", "full_time"]] | None = None
    anio_carrera: int | None = None
    fecha_egreso_estimada: date | None = None
    disponible_desde: date | None = None
    porcentaje_materias_aprobadas: float | None = None
    promedio: float | None = None
    franjas_disponibles: list[FranjaHoraria] | None = None
    modalidades_disponibles: list[Modalidad] | None = None
    localidad: str | None = None
    provincia: str | None = None
    idiomas: str | None = None
    habilidades: str | None = None
    intereses: str | None = None
    presentacion_personal: str | None = None
    foto_perfil_url: str | None = None
    linkedin_url: str | None = None
    portfolio_url: str | None = None
    pretension_salarial: float | None = None
    experiencia_laboral: str | None = None
    otras_experiencias: str | None = None
    referencias: str | None = None
    trabaja_actualmente: bool | None = None
    educacion: str | None = None
    proyectos_destacados: str | None = None
    # Entradas estructuradas (2026-08-18) — `None` = "no tocar lo que ya
    # había" (mismo criterio que franjas_disponibles/modalidades_disponibles
    # más arriba), lista vacía = "borrar todas las entradas". El orden de la
    # lista es el orden final que el alumno definió a mano en el frontend.
    experiencias_laborales: list[ExperienciaLaboralInput] | None = None
    educaciones: list[EducacionInput] | None = None
    otras_experiencias_lista: list[OtraExperienciaInput] | None = None
    # "Hobbies" (2026-09-18) — mismo criterio "None = no tocar, [] = borrar
    # todas" que el resto de las listas estructuradas.
    hobbies_lista: list[HobbyInput] | None = None
    # Entradas estructuradas de "Idiomas"/"Habilidades" (2026-08-19) — mismo
    # criterio "None = no tocar, [] = borrar todas" que las tres de arriba.
    idiomas_lista: list[IdiomaInput] | None = None
    habilidades_lista: list[HabilidadInput] | None = None

    @field_validator("universidad", "carrera")
    @classmethod
    def val_no_vacio(cls, v):
        # universidad/carrera ahora se cargan vía <select> en el frontend
        # (ver claude/roadmap-pendientes.md, pedido de Gonzalo del
        # 2026-08-11), pero acá igual protegemos contra un string vacío o
        # solo espacios llegando por afuera del select (ej. la opción
        # "Otra" sin completar el texto libre).
        if v is not None and not v.strip():
            raise ValueError("Este campo no puede quedar vacío.")
        return v.strip() if v is not None else v

    @field_validator("pretension_salarial")
    @classmethod
    def val_pretension_salarial(cls, v):
        if v is not None and v < 0:
            raise ValueError("La pretensión salarial no puede ser negativa.")
        return v

    @field_validator("anio_carrera")
    @classmethod
    def val_anio_carrera(cls, v):
        if v is not None and not (1 <= v <= 10):
            raise ValueError("El año de carrera debe ser un número entre 1 y 10.")
        return v

    @field_validator("tipos_puesto_preferidos")
    @classmethod
    def val_tipos_puesto(cls, v):
        if v is not None and not v:
            raise ValueError("Elegí al menos un tipo de puesto que te interese.")
        return v

    @field_validator("franjas_disponibles")
    @classmethod
    def val_franjas(cls, v):
        if v is not None and not v:
            raise ValueError("Elegí al menos una franja horaria en la que estés disponible.")
        return v

    @field_validator("modalidades_disponibles")
    @classmethod
    def val_modalidades(cls, v):
        if v is not None and not v:
            raise ValueError("Elegí al menos una modalidad de trabajo disponible.")
        return v

    @field_validator("linkedin_url")
    @classmethod
    def val_linkedin(cls, v):
        if v is None or v == "": return None
        v = v.strip()
        if "linkedin.com" not in v.lower():
            raise ValueError("Ingresá un link válido de LinkedIn.")
        if not v.startswith("http"):
            v = f"https://{v}"
        return v

    @field_validator("portfolio_url")
    @classmethod
    def val_portfolio(cls, v):
        # A diferencia de linkedin_url, acá no se restringe a un dominio
        # puntual: puede ser un portfolio personal, GitHub, GitLab, Behance,
        # etc. Solo se normaliza el esquema, igual que con LinkedIn.
        if v is None or v == "": return None
        v = v.strip()
        if not v.startswith("http"):
            v = f"https://{v}"
        return v

class ConfirmarCodigoInput(BaseModel):
    codigo: str

class DescartarOfertaInput(BaseModel):
    motivo_descarte: str | None = None
    comentario: str | None = None

class DescarteMasivoInput(BaseModel):
    """Body de POST /alumnos/ofertas/descarte-masivo — descartar varias
    ofertas de una con el mismo motivo/comentario (ver
    claude/diseno-filtros-alumno.md §2). `motivo_descarte` sigue siendo el
    mismo formato de siempre (categorías separadas por coma, armadas por el
    frontend — ver MOTIVOS_DESCARTE en PanelAlumno.js), ahora también
    pre-cargado automáticamente a partir de los filtros de característica
    activos al momento de seleccionar el lote."""
    oferta_ids: list[int]
    motivo_descarte: str | None = None
    comentario: str | None = None

    @field_validator("oferta_ids")
    @classmethod
    def val_oferta_ids(cls, v):
        if not v:
            raise ValueError("Debe especificar al menos una oferta.")
        return v

class EditarMotivoDescarteInput(BaseModel):
    """Body de PUT /alumnos/ofertas/{oferta_id}/motivo-descarte — editar el
    motivo de una oferta ya descartada, sin re-disparar el flujo de
    descarte."""
    motivo_descarte: str | None = None
    comentario: str | None = None

class EditarCartaPresentacionInput(BaseModel):
    """Body de PUT /alumnos/ofertas/{oferta_id}/carta-presentacion — cargar
    o editar la carta de presentación de una oferta en la que el alumno YA
    está interesado, sin pasar de nuevo por POST .../interes (2026-08-13,
    pedido de Gonzalo: hacía falta un lugar para completarla si el alumno ya
    había marcado "Me interesa" sin cargarla — ver
    claude/diseno-filtros-alumno.md). Igual que en marcar_interes, si la
    oferta la pide como obligatoria, el router rechaza dejarla vacía."""
    carta_presentacion: str | None = None

class ArchivarMasivoInput(BaseModel):
    """Body de POST /alumnos/ofertas/archivar-masivo — mover a mano una o
    varias interacciones (interesado/descartado) a "Históricas" (ver
    claude/diseno-filtros-alumno.md, actualización 2026-08-13: el alumno
    puede archivar cuando quiera, sin esperar los 30 días del barrido
    automático). Solo tiene sentido para ofertas que ya no están ACTIVA —
    ver validación en el router."""
    oferta_ids: list[int]

    @field_validator("oferta_ids")
    @classmethod
    def val_oferta_ids(cls, v):
        if not v:
            raise ValueError("Debe especificar al menos una oferta.")
        return v

class RestaurarMasivoInput(BaseModel):
    """Body de POST /alumnos/ofertas/restaurar-masivo — sacar a mano una o
    varias interacciones de "Históricas" y devolverlas a "Mis intereses" o
    "No me interesa" (según su estado). Queda protegida para siempre del
    barrido automático de los 30 días (restaurada_manualmente=True), salvo
    que la oferta vuelva a activarse y se cierre de nuevo más adelante."""
    oferta_ids: list[int]

    @field_validator("oferta_ids")
    @classmethod
    def val_oferta_ids(cls, v):
        if not v:
            raise ValueError("Debe especificar al menos una oferta.")
        return v

class MarcarInteresInput(BaseModel):
    # Solo tiene sentido cuando el alumno viene de haber descartado la
    # oferta ("me interesa después de todo") — es opcional y se ignora si
    # no venía de un descarte. Ver marcar_interes en routers/alumnos.py.
    comentario_reconsideracion: str | None = None
    # Carta de presentación (2026-08-13, pedido de Gonzalo — ver
    # claude/diseno-filtros-alumno.md). Solo se le pide al alumno si la
    # oferta configuró carta_presentacion_modo != no_incluida; si es
    # obligatoria, marcar_interes rechaza la request cuando viene vacía.
    carta_presentacion: str | None = None
    # "¿Cómo conociste a la empresa?" (2026-09-13, pedido de Gonzalo) — se
    # pregunta tanto en un "Me interesa" nuevo como al reconsiderar un
    # descarte ("Me interesa después de todo"). Uno de los value de
    # COMO_CONOCIO_OPCIONES en PanelAlumno.js; se ignora si no vino.
    como_conocio_empresa: str | None = None
    # "¿Por qué te interesa?" (2026-09-18, pedido de Gonzalo) — categorías
    # separadas por coma, mismo formato que motivo_descarte (ver
    # MOTIVOS_INTERES en PanelAlumno.js); se ignora si no vino.
    motivo_interes: str | None = None
    # Preguntas de la empresa (Ronda 94): {pregunta_id: "si"|"no"|texto}.
    respuestas_preguntas: dict[str, str] | None = None

class NotificacionOutput(BaseModel):
    id: int; tipo: str; titulo: str; mensaje: str
    leida: bool; fecha_creacion: datetime; oferta_id: int | None
    model_config = {"from_attributes": True}

class PreferenciasNotificacionOutput(BaseModel):
    email_mensajes_nuevos: bool
    email_cambios_oferta: bool
    email_oferta_pausada: bool
    email_ofertas_nuevas: bool
    email_preseleccion: bool
    email_verificacion_estudiante: bool

class ActualizarPreferenciasNotificacionInput(BaseModel):
    # Todo opcional: solo se cambia lo que viene.
    email_mensajes_nuevos: bool | None = None
    email_cambios_oferta: bool | None = None
    email_oferta_pausada: bool | None = None
    email_ofertas_nuevas: bool | None = None
    email_preseleccion: bool | None = None
    email_verificacion_estudiante: bool | None = None

class CamposSugeridosCV(BaseModel):
    # Mismos campos que arma app/services/cv_parser.py (CAMPOS_PERSONALES +
    # CAMPOS_DUROS + CAMPOS_TEXTO_LIBRE) — todo opcional porque la IA puede
    # no inferir ninguno. Nunca se guarda directo en el Alumno: el frontend
    # lo usa solo para prellenar un formulario (ver
    # claude/diseno-cv-automatico.md §1.5).
    #
    # nombre/apellido/email/provincia/localidad se agregaron en la
    # ronda 23 pensando en POST /auth/analizar-cv (registro, sin cuenta
    # todavía) — "email" queda como `str` liviano (no EmailStr) a propósito:
    # no queremos que este endpoint reviente si la IA devuelve algo
    # borderline, la validación estricta pasa recién al mandar el
    # formulario de registro. En "Editar perfil" (PanelAlumno.js) estos 5
    # campos se descartan a propósito antes de prellenar nada — ver la nota
    # de CAMPOS_PERSONALES en cv_parser.py.
    nombre: str | None = None
    apellido: str | None = None
    email: str | None = None
    provincia: str | None = None
    localidad: str | None = None
    universidad: str | None = None
    carrera: str | None = None
    anio_carrera: int | None = None
    promedio: float | None = None
    porcentaje_materias_aprobadas: float | None = None
    fecha_egreso_estimada: date | None = None
    presentacion_personal: str | None = None
    linkedin_url: str | None = None
    portfolio_url: str | None = None
    proyectos_destacados: str | None = None
    # Entradas estructuradas (2026-08-18, ver claude/diseno-cv-automatico.md,
    # sección de entradas estructuradas y su seguimiento "autocompletar
    # correctamente desde un PDF subido") — reemplazan a los viejos campos
    # de texto libre experiencia_laboral/otras_experiencias/educacion de
    # CamposSugeridosCV. Reusan directo los Input de guardado (en vez de un
    # schema "Sugerida" aparte) porque app/services/cv_parser.py ya limpia/
    # valida cada entrada en Python antes de construir este objeto — lo que
    # llega acá es exactamente lo que el formulario de "Editar perfil"
    # necesita para prellenar sus tarjetas repetibles.
    experiencias_laborales: list[ExperienciaLaboralInput] = []
    educaciones: list[EducacionInput] = []
    otras_experiencias_lista: list[OtraExperienciaInput] = []
    # Idem para "Idiomas"/"Habilidades" (2026-08-19) — reemplazan a los
    # viejos campos de texto libre `habilidades`/`idiomas` que tenía esta
    # clase hasta acá (mismo criterio: al migrar una sección a entradas
    # estructuradas, la sugerencia de CV se reemplaza, no se mantiene la
    # versión de texto libre en paralelo).
    idiomas_lista: list[IdiomaInput] = []
    habilidades_lista: list[HabilidadInput] = []

class SubidaCVOutput(BaseModel):
    archivo_cv_id: int
    nombre_original: str
    procesado: bool
    error: str | None
    campos_sugeridos: CamposSugeridosCV

class SubidaCertificadoOutput(BaseModel):
    certificado: ArchivoCertificadoResumen

class SubidaConstanciaOutput(BaseModel):
    constancia: ArchivoConstanciaResumen

# --- CV generado — Fase B1 (ver claude/diseno-cv-automatico.md §2.3) --------

class ArchivoFotoResumen(BaseModel):
    # Mismo criterio que ArchivoCVResumen: no expone ruta_archivo ni el
    # resto de los campos internos de ArchivoFoto.
    id: int
    nombre_original: str
    fecha_subida: datetime
    model_config = {"from_attributes": True}

class SubidaFotoOutput(BaseModel):
    foto: ArchivoFotoResumen

class PlantillaCVOutput(BaseModel):
    # Ronda 47: una fila de la tabla `plantillas_cv` (antes, una entrada de
    # PLANTILLAS_CV en app/services/cv_render.py) — plantillas nuevas se
    # agregan desde el panel de admin (ver app/routers/admin.py), no en
    # código; este schema solo describe la forma pública (sin el HTML/CSS
    # completo, que no hace falta del lado del alumno).
    id: str
    nombre: str
    descripcion: str
    # color_default/fuente_default: el frontend los necesita para
    # inicializar el color picker y el selector de fuente antes de que el
    # alumno haya personalizado nada, y para el botón "Restablecer al
    # default de la plantilla".
    color_default: str
    fuente_default: str
    # fondo_default: `None` a propósito para plantillas sin bloque de fondo
    # oscuro — el frontend oculta el selector de color de fondo cuando ve
    # `None` acá, en vez de mostrar un control que no hace nada.
    fondo_default: str | None
    # Ronda 69: False = plantilla de una sola columna (el orden de las
    # secciones se arma en una lista única, sin izquierda/derecha).
    columnas: bool = True

# --- "Mi CV" — rediseño de la Ronda 68 (2026-11-04) --------------------------
# Lo guardado es la versión APLICADA; el frontend arma un borrador, lo
# previsualiza (POST /cv-generado/vista-previa, no guarda nada) y lo aplica
# (POST /cv-generado/aplicar), que suma una versión al historial del CV
# completo. Ver la nota grande de la Ronda 68 en app/services/cv_generador.py.

# Claves válidas de los bloques del CV — mismas que CLAVES_BLOQUES_CV en
# cv_render.py. Se valida acá para dar un 422 claro ante un typo del
# frontend, en vez de que la clave se pierda en silencio.
_CLAVES_BLOQUE_CV = {
    "presentacion_personal", "educacion_estructurada", "habilidades", "idiomas",
    "experiencia_laboral", "otras_experiencias", "proyectos_destacados", "educacion",
    "intereses",
}

class BloqueOrdenInput(BaseModel):
    clave: str
    # Solo tiene efecto en las plantillas de dos columnas — en las de una
    # columna se ignora (ver cv_render.py).
    columna: str

    @field_validator("clave")
    @classmethod
    def val_clave(cls, v):
        if v not in _CLAVES_BLOQUE_CV:
            raise ValueError(f"Bloque desconocido: '{v}'. Disponibles: {', '.join(sorted(_CLAVES_BLOQUE_CV))}.")
        return v

    @field_validator("columna")
    @classmethod
    def val_columna(cls, v):
        if v not in ("izquierda", "derecha"):
            raise ValueError("La columna tiene que ser 'izquierda' o 'derecha'.")
        return v

class BloqueOrdenOutput(BaseModel):
    clave: str
    columna: str

# Ronda 69: TODAS las secciones (SECCIONES_CV en cv_generador.py) pueden
# llevar el texto del perfil, el de la IA o uno editado por el rookee.
_CLAVES_SECCION_CV = set(_CLAVES_BLOQUE_CV)
_MODOS_SECCION_CV = {"original", "ia", "retocado"}
_MAX_TEXTO_SECCION = 10000

_PATRON_COLOR_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

class SeccionBorradorCV(BaseModel):
    # 'original' = el texto del perfil (en vivo, `texto` se ignora); 'ia' /
    # 'retocado' = `texto` tal cual.
    modo: str = "original"
    texto: str | None = None

    @field_validator("modo")
    @classmethod
    def val_modo(cls, v):
        if v not in _MODOS_SECCION_CV:
            raise ValueError("El modo de la sección tiene que ser 'original', 'ia' o 'retocado'.")
        return v

    @field_validator("texto")
    @classmethod
    def val_texto(cls, v):
        if v is not None and len(v) > _MAX_TEXTO_SECCION:
            raise ValueError(f"El texto de una sección no puede tener más de {_MAX_TEXTO_SECCION} caracteres.")
        return v

class BorradorCV(BaseModel):
    """El estado completo de un CV: lo que manda el frontend para previsualizar
    o aplicar, y lo que devuelve el historial de versiones."""
    plantilla: str
    # `None` en cualquiera de los tres = "usar el default de la plantilla".
    color_acento: str | None = None
    fuente_id: str | None = None
    color_fondo: str | None = None
    # None = orden default (ORDEN_SECCIONES_DEFAULT en cv_render.py).
    orden_secciones: list[BloqueOrdenInput] | None = None
    secciones_ocultas: list[str] = []
    secciones: dict[str, SeccionBorradorCV] = {}

    @field_validator("plantilla")
    @classmethod
    def val_plantilla(cls, v):
        if not v or not v.strip():
            raise ValueError("Elegí una plantilla.")
        return v.strip()

    @field_validator("color_acento", "color_fondo")
    @classmethod
    def val_color(cls, v):
        if v is None:
            return v
        v = v.strip()
        if not _PATRON_COLOR_HEX.match(v):
            raise ValueError("El color tiene que ser un hex de 6 dígitos (ej. #2f6f5e).")
        return v

    @field_validator("fuente_id")
    @classmethod
    def val_fuente_id(cls, v):
        # La existencia real de la fuente la valida cv_generador contra la
        # tabla `fuentes_cv` (un validator de Pydantic no tiene sesión).
        if v is not None and not v.strip():
            raise ValueError("fuente_id no puede ser una cadena vacía (usá null para 'default de la plantilla').")
        return v

    @field_validator("secciones_ocultas")
    @classmethod
    def val_ocultas(cls, v):
        invalidas = set(v) - _CLAVES_BLOQUE_CV
        if invalidas:
            raise ValueError(f"Bloque(s) desconocido(s): {', '.join(sorted(invalidas))}.")
        return v

    @field_validator("secciones")
    @classmethod
    def val_secciones(cls, v):
        invalidas = set(v) - _CLAVES_SECCION_CV
        if invalidas:
            raise ValueError(f"Sección(es) desconocida(s): {', '.join(sorted(invalidas))}.")
        return v

class SeccionCVGeneradoOutput(BaseModel):
    clave_seccion: str
    modo: str
    # Texto guardado de lo aplicado (None en modo 'original').
    texto: str | None
    # El texto del perfil hoy, para mostrar "Mi texto" sin pedir nada más.
    texto_original: str

class CVGeneradoOutput(BaseModel):
    id: int
    # Ronda 47: etiqueta que el alumno le pone a este CV puntual.
    nombre: str
    plantilla: str
    color_acento: str | None
    fuente_id: str | None
    color_fondo: str | None
    # SIEMPRE la lista completa y normalizada de los bloques (nunca parcial
    # ni None), así el frontend no tiene que conocer el default.
    orden_secciones: list[BloqueOrdenOutput]
    secciones_ocultas: list[str]
    secciones: list[SeccionCVGeneradoOutput]
    # Número y fecha de la versión aplicada hoy (la más nueva del historial).
    version_actual: int | None
    version_fecha: datetime | None
    tiene_pdf: bool
    pdf_generado_en: datetime | None

class VersionCVOutput(BaseModel):
    id: int
    numero: int
    resumen: str | None
    creado_en: datetime
    # El estado completo de esa versión, con la forma de BorradorCV.
    borrador: dict

class AplicarCVOutput(BaseModel):
    cv_generado: CVGeneradoOutput
    version: VersionCVOutput

class TextoIACVOutput(BaseModel):
    texto: str
    # Si la IA no está configurada o falló, o la sección del perfil está
    # vacía — el frontend lo muestra y no cambia nada.
    advertencia: str | None

class PropuestaRetoqueInput(BaseModel):
    # El texto que el alumno ve hoy en esa sección (suyo, de la IA o ya
    # retocado) + una indicación libre ("hacela más corta").
    texto_actual: str
    instruccion: str

    @field_validator("texto_actual")
    @classmethod
    def val_texto_actual(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Esta sección todavía no tiene texto para retocar.")
        if len(v) > _MAX_TEXTO_SECCION:
            raise ValueError(f"El texto no puede tener más de {_MAX_TEXTO_SECCION} caracteres.")
        return v

    @field_validator("instruccion")
    @classmethod
    def val_instruccion(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Escribí qué querés cambiar de la sección.")
        if len(v) > 500:
            raise ValueError("El pedido es demasiado largo (máximo 500 caracteres).")
        return v

# --- Ronda 47 — múltiples CVs por alumno --------------------------------

class CVResumenOutput(BaseModel):
    """Fila liviana para el selector de "Mi CV" (GET /cv-generado/lista) —
    sin el texto de cada sección, que el frontend no necesita hasta que el
    alumno efectivamente abre ESE CV."""
    id: int
    nombre: str
    plantilla: str
    actualizado_en: datetime

class CrearCVInput(BaseModel):
    # Nombre opcional — si no se manda, cv_generador.py usa "Mi CV" default
    # (mismo criterio que la primera autoprovisión).
    nombre: str | None = None

class RenombrarCVInput(BaseModel):
    nombre: str

    @field_validator("nombre")
    @classmethod
    def val_nombre(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("El nombre no puede estar vacío.")
        if len(v) > 100:
            raise ValueError("El nombre no puede tener más de 100 caracteres.")
        return v

class FuenteCVOutput(BaseModel):
    # Ronda 47: una fila de la tabla `fuentes_cv`.
    id: str
    nombre: str
    # css_stack: para setear --font-stack en vivo en el <iframe> de la vista
    # previa; google_fonts (Ronda 68): para que el selector muestre cada
    # nombre escrito en su propia letra.
    css_stack: str
    google_fonts: str
    # Ronda 69: letra de los títulos (None = la misma que el texto).
    css_stack_titulos: str | None = None

# --- Descarga: GET /alumnos/cv-generado/descargar devuelve el PDF directo
# (Response con media_type="application/pdf"), sin schema propio.

# AlumnoPerfilOutput.foto_activa referencia ArchivoFotoResumen como forward
# ref (string) porque se declara antes en el archivo — hay que resolverla
# acá, después de que ambas clases ya existen.
AlumnoPerfilOutput.model_rebuild()
