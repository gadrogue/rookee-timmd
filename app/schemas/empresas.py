from datetime import date, datetime
from typing import Literal
from pydantic import AliasChoices, BaseModel, EmailStr, Field, field_validator, model_validator
from app.models.enums import EstadoOferta, ModalidadOferta, FranjaHorariaOferta, EstadoInteraccion, TipoFechaEgreso, CartaPresentacionModo, ExperienciaLaboralDeseadaModo, EstadoVerificacionEmpresa
from app.models.matcheabilidad import CRITERIOS_EXCEPCIONABLES
from app.services import preguntas as preguntas_service
from app.services import tipo_puesto

class DocumentoVerificacionOutput(BaseModel):
    id: int
    nombre_original: str
    fecha_subida: datetime
    model_config = {"from_attributes": True}


class EmailDominioInput(BaseModel):
    email: EmailStr


class CodigoDominioInput(BaseModel):
    codigo: str


class RedSocialInput(BaseModel):
    plataforma: str
    # Nombre de usuario/handle (2026-09-18) — solo aplica a las plataformas
    # conocidas, que arman la URL final en el frontend (base_url + usuario);
    # "otra" no lo usa (queda en None, la empresa carga la URL completa).
    usuario: str | None = None
    url: str

    @field_validator("plataforma")
    @classmethod
    def val_plataforma(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("La plataforma no puede estar vacía.")
        if len(v) > 50:
            raise ValueError("El nombre de la plataforma es demasiado largo (máximo 50 caracteres).")
        return v

    @field_validator("usuario")
    @classmethod
    def val_usuario(cls, v):
        if v is None:
            return v
        v = v.strip()
        if not v:
            return None
        if len(v) > 100:
            raise ValueError("El nombre de usuario es demasiado largo (máximo 100 caracteres).")
        return v

    @field_validator("url")
    @classmethod
    def val_url(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("La URL no puede estar vacía.")
        if len(v) > 300:
            raise ValueError("La URL es demasiado larga (máximo 300 caracteres).")
        if not v.startswith(("http://", "https://")):
            v = "https://" + v
        return v

class RedSocialOutput(RedSocialInput):
    id: int
    model_config = {"from_attributes": True}

class SedeInput(BaseModel):
    """Una sede de la empresa (Ronda 82, ver SedeEmpresa en app/models/empresas.py).
    La dirección es opcional desde la Ronda 84: sin ella la sede se ubica en el
    centro de la localidad, y el perfil avisa que falta."""
    direccion: str | None = None
    localidad: str
    provincia: str
    principal: bool = False

    @field_validator("direccion", "localidad")
    @classmethod
    def val_texto(cls, v, info):
        v = " ".join((v or "").split())
        nombre = "La dirección" if info.field_name == "direccion" else "La localidad"
        if not v:
            if info.field_name == "direccion":
                return None
            raise ValueError(f"{nombre} de cada sede es obligatoria.")
        maximo = 200 if info.field_name == "direccion" else 100
        if len(v) > maximo:
            raise ValueError(f"{nombre} es demasiado larga (máximo {maximo} caracteres).")
        return v

    @field_validator("provincia")
    @classmethod
    def val_provincia(cls, v):
        from app.services.geo import provincia_valida
        p = provincia_valida(v)
        if not p:
            raise ValueError("Elegí la provincia de cada sede de la lista.")
        return p


class SedeOutput(BaseModel):
    id: int
    direccion: str | None
    localidad: str
    provincia: str
    principal: bool
    latitud: float | None
    longitud: float | None
    precision: str | None
    model_config = {"from_attributes": True}


MAXIMO_SEDES = 50


def validar_sedes(sedes: list[SedeInput] | None) -> list[SedeInput] | None:
    """Al menos una, como mucho MAXIMO_SEDES, y una sola principal (si no
    marcaron ninguna, la primera)."""
    if sedes is None:
        return None
    if not sedes:
        raise ValueError("Cargá al menos una sede.")
    if len(sedes) > MAXIMO_SEDES:
        raise ValueError(f"Podés cargar hasta {MAXIMO_SEDES} sedes.")
    principales = [s for s in sedes if s.principal]
    if len(principales) > 1:
        raise ValueError("Solo una sede puede ser la principal.")
    if not principales:
        sedes[0].principal = True
    return sedes

class UsuarioActualOutput(BaseModel):
    """Quién de la empresa está usando la cuenta (Ronda 97)."""
    id: int; email: str
    nombre: str | None = None; apellido: str | None = None; puesto: str | None = None
    rol: str
    model_config = {"from_attributes": True}


class EmpresaPerfilOutput(BaseModel):
    # Solo viene en los endpoints de la propia empresa (get_empresa_actual lo pone).
    usuario_actual: UsuarioActualOutput | None = None
    id: int; email: EmailStr; razon_social: str; nombre_comercial: str | None
    cuit: str; industria: str | None; descripcion: str | None
    telefono: str | None
    contacto_nombre: str | None = None
    contacto_apellido: str | None = None
    contacto_rol: str | None = None
    sitio_web: str | None; verificada: bool; fecha_registro: datetime
    # Verificación automática de cuenta (2026-09-15, ver
    # app/services/verificacion_empresa.py) — las señales separadas se
    # exponen acá para que el perfil pueda mostrar el detalle de qué falló,
    # no solo el estado combinado.
    estado_verificacion_empresa: EstadoVerificacionEmpresa
    verificacion_cuit_valido: bool | None
    verificacion_cuit_razon_social_afip: str | None
    verificacion_cuit_razon_social_coincide: bool | None
    verificacion_dominio_email_coincide: bool | None
    verificacion_motivo: str | None
    verificacion_fecha: datetime | None
    # Ronda 103: email del dominio confirmado (o esperando el código), rechazo
    # a mano del admin y el último documento de verificación que subió.
    verificacion_email_dominio: str | None = None
    verificacion_email_pendiente: str | None = None
    verificacion_rechazo_admin: bool = False
    documento_verificacion: DocumentoVerificacionOutput | None = None
    # Perfil de empresa más completo (2026-08-14, ver Empresa en
    # app/models/empresas.py) — ninguno es un dato de contacto directo.
    localidad: str | None
    provincia: str | None
    anio_fundacion: int | None
    cantidad_empleados: str | None
    tipo_empresa: str | None
    # Redes sociales (2026-09-18, reemplaza a linkedin_url — ver
    # RedSocialEmpresa en app/models/empresas.py).
    redes_sociales: list[RedSocialOutput] = []
    # Sedes (Ronda 82). La principal también está en localidad/provincia.
    sedes: list[SedeOutput] = []
    # Logo como upload real (auditoría 2026-08-27, ver Empresa.logo_activo/
    # logo_url en app/models/empresas.py) — mismo criterio que
    # AlumnoPerfilOutput.foto_activa/foto_url: `logo_activo` referencia
    # ArchivoLogoResumen como forward ref (string) porque se define más
    # abajo en este archivo, se resuelve con model_rebuild() al final.
    logo_activo: "ArchivoLogoResumen | None" = None
    logo_url: str | None = None
    # Plan (2026-10-28, ver app/services/planes.py) y facultades que no le
    # permiten el premium con sus estudiantes (aviso en el panel).
    # Ronda 87: el plan que vale hoy (premium manual o búsqueda paga vigente),
    # y el detalle para elegir cómo publicar y los carteles de vencimiento.
    plan: str = Field("tradicional", validation_alias=AliasChoices("plan_vigente", "plan"))
    estado_plan: dict | None = None
    facultades_que_restringen: list[str] = []
    # Cómo la ven los rookees (Ronda 86). `color_perfil` e `imagenes_perfil`
    # vienen aunque el plan no sea premium (se conservan si baja de plan).
    frase: str | None = None
    como_es_trabajar: str | None = None
    aprende_primer_mes: str | None = None
    aprende_tres_meses: str | None = None
    aprende_al_terminar: str | None = None
    testimonio_texto: str | None = None
    testimonio_autor: str | None = None
    color_perfil: str | None = None
    imagenes_perfil: list[dict] = []
    model_config = {"from_attributes": True}

# Paleta cerrada del color del perfil (Ronda 86): todos se leen con letra
# blanca. Espejo en frontend/src/perfilPublicoEmpresa.js.
COLORES_PERFIL = ("#2F6BA0", "#0F766E", "#3F7D3A", "#9F1239", "#6D28D9", "#B45309", "#3730A3", "#374151")

# Largo máximo de cada texto del perfil para rookees.
LARGOS_PERFIL_PUBLICO = {
    "frase": 120, "como_es_trabajar": 600, "aprende_primer_mes": 250,
    "aprende_tres_meses": 250, "aprende_al_terminar": 250,
    "testimonio_texto": 300, "testimonio_autor": 150,
}

class PerfilPublicoInput(BaseModel):
    """PUT /empresas/perfil-publico: reemplaza todo (vacío = borrar).
    Todos opcionales; `color_perfil` solo con plan premium."""
    frase: str | None = None
    como_es_trabajar: str | None = None
    aprende_primer_mes: str | None = None
    aprende_tres_meses: str | None = None
    aprende_al_terminar: str | None = None
    testimonio_texto: str | None = None
    testimonio_autor: str | None = None
    color_perfil: str | None = None

    @field_validator(*LARGOS_PERFIL_PUBLICO.keys())
    @classmethod
    def val_texto(cls, v, info):
        if v is None:
            return None
        v = v.strip()
        if info.field_name in ("frase", "testimonio_autor"):
            v = " ".join(v.split())
        if len(v) > LARGOS_PERFIL_PUBLICO[info.field_name]:
            raise ValueError(f"El texto es demasiado largo (máximo {LARGOS_PERFIL_PUBLICO[info.field_name]} caracteres).")
        return v or None

    @field_validator("color_perfil")
    @classmethod
    def val_color(cls, v):
        if not v:
            return None
        v = v.upper()
        if v not in COLORES_PERFIL:
            raise ValueError("Elegí uno de los colores de la paleta.")
        return v

class EditarEmpresaInput(BaseModel):
    nombre_comercial: str | None = None
    industria: str | None = None
    descripcion: str | None = None
    # Email editable (2026-09-18, pedido de Gonzalo) — a diferencia del
    # alumno (Alumno.email no es editable desde el perfil), la empresa no
    # tiene un flujo de verificación de email atado, así que no hay
    # re-verificación que disparar más allá de la señal de dominio de
    # verificacion_empresa (ver actualizar_mi_perfil en
    # app/routers/empresas.py, que valida unicidad a mano antes de
    # guardar). EmailStr en vez de str para validar formato acá mismo.
    email: EmailStr | None = None
    telefono: str | None = None
    sitio_web: str | None = None
    # Quién maneja la cuenta (Ronda 84).
    contacto_nombre: str | None = None
    contacto_apellido: str | None = None
    contacto_rol: str | None = None
    # Perfil de empresa más completo (2026-08-14, pedido de Gonzalo).
    localidad: str | None = None
    provincia: str | None = None
    anio_fundacion: int | None = None
    cantidad_empleados: str | None = None
    tipo_empresa: str | None = None
    # Redes sociales (2026-09-18) — None = no tocar, [] = borrar todas, mismo
    # criterio que idiomas_lista/habilidades_lista del alumno.
    redes_sociales: list[RedSocialInput] | None = None
    # Sedes (Ronda 82) — None = no tocar; si viene, reemplaza a todas y la
    # principal pasa a localidad/provincia (ver app/services/sedes.py).
    sedes: list[SedeInput] | None = None

    @field_validator("contacto_nombre", "contacto_apellido")
    @classmethod
    def val_contacto(cls, v):
        if v is None:
            return None
        v = " ".join(v.split())
        if len(v) > 100:
            raise ValueError("El nombre es demasiado largo (máximo 100 caracteres).")
        return v or None

    @field_validator("contacto_rol")
    @classmethod
    def val_contacto_rol(cls, v):
        from app.schemas.auth import ROLES_CONTACTO
        if v and v not in ROLES_CONTACTO:
            raise ValueError("Rol en la empresa inválido.")
        return v or None

    @field_validator("sedes")
    @classmethod
    def val_sedes(cls, v):
        return validar_sedes(v)

    @field_validator("telefono")
    @classmethod
    def val_telefono(cls, v):
        if v is None:
            return v
        v = v.strip()
        if not v:
            return None
        if len(v) > 20:
            raise ValueError("El teléfono es demasiado largo (máximo 20 caracteres).")
        return v

    @field_validator("anio_fundacion")
    @classmethod
    def val_anio_fundacion(cls, v):
        if v is not None and not (1800 <= v <= date.today().year):
            raise ValueError(f"El año de fundación debe estar entre 1800 y {date.today().year}.")
        return v

class CierreCubiertaInput(BaseModel):
    """Al marcar una búsqueda como cubierta (Ronda 74). tipo: rookee | externo | no_informa."""
    tipo: str
    alumno_ids: list[int] = []


class RenovarBusquedaInput(BaseModel):
    """Ronda 87: 60 días con un crédito (o pedido si no tiene) o 30 días (siempre pedido)."""
    dias: Literal[30, 60]
    modo: Literal["credito", "pedido"] = "credito"


class PedirCreditosInput(BaseModel):
    cantidad: Literal[1, 3, 6, 10]


class MostrarAvanceInput(BaseModel):
    mostrar: bool


class TokenVigenciaInput(BaseModel):
    token: str


class PublicarOfertaInput(BaseModel):
    titulo: str; descripcion: str; area: str | None = None
    carreras_aceptadas: list[str]
    # Cómo se publica (Ronda 87, ver app/services/planes.py): "gratis" (una
    # cada 6 meses, hasta 5 carreras), "credito" (usa un crédito: paga ya) o
    # "pedido" (paga, queda esperando que la active la administración). Con
    # premium manual se ignora: siempre es paga.
    modo_publicacion: Literal["gratis", "credito", "pedido"] | None = None
    # Universidades aceptadas por esta oferta puntual, filtro duro sin
    # excepción (mismo criterio que carreras_aceptadas). Lista vacía (default)
    # = sin restricción, la oferta le aparece a alumnos de cualquier
    # universidad ("cualquiera"/"todas" — ver claude/roadmap-pendientes.md,
    # pedido de Gonzalo del 2026-08-11). A diferencia de carreras_aceptadas,
    # acá no hay validador de "al menos una": vacío es un valor válido.
    universidades_aceptadas: list[str] = []
    porcentaje_minimo_materias: int | None = None
    promedio_minimo: float | None = None
    franja_horaria_trabajo: FranjaHorariaOferta
    modalidad: ModalidadOferta
    localidad_trabajo: str; provincia_trabajo: str
    # Tipo de puesto y a quién va dirigida (Ronda 64) — las reglas de horas/
    # duración según el tipo están en app/services/tipo_puesto.py.
    tipo_puesto: Literal["pasantia", "part_time", "full_time"] = "pasantia"
    dirigida_a: Literal["estudiantes", "graduados", "ambos"] = "estudiantes"
    # Pasantía: horas_semanales; part-time/full-time: horas_diarias.
    horas_semanales: int | None = 20
    horas_diarias: int | None = None
    esquema_hibrido: Literal["4x1", "3x2", "2x3", "1x4"] | None = None
    remuneracion_mensual: float | None = None
    # Rango de remuneración (Ronda 71): con remuneracion_maxima, remuneracion_mensual
    # es el mínimo. Sin ninguna de las dos, la oferta no informa remuneración.
    remuneracion_maxima: float | None = None
    duracion_meses: int | None = None
    fecha_inicio_estimada: datetime | None = None
    habilidades_deseadas: str | None = None
    # Beneficios para pasantes de ESTA búsqueda (2026-08-15, ver Ronda 34 —
    # antes vivía en el perfil de la empresa, ver Empresa en
    # app/models/empresas.py).
    beneficios: str | None = None
    # Prompt libre describiendo el perfil de alumno buscado (2026-08-15,
    # Ronda 34) — la IA lo cruza con el perfil completo del alumno como un
    # tercer criterio de afinidad, ver app/services/matcheabilidad.py.
    prompt_perfil_buscado: str | None = None
    anio_carrera_minimo: int | None = None
    fecha_egreso_tipo: TipoFechaEgreso | None = None
    fecha_egreso_referencia: datetime | None = None
    filtro_duro_porcentaje_minimo: bool = False
    filtro_duro_promedio_minimo: bool = False
    filtro_duro_anio_carrera_minimo: bool = False
    filtro_duro_franja_horaria: bool = False
    filtro_duro_modalidad: bool = False
    filtro_duro_fecha_egreso: bool = False
    # Pesos de la matcheabilidad IA para esta oferta puntual (ver
    # claude/diseno-matcheabilidad-ia.md §1 y app/services/matcheabilidad.py).
    # No hace falta que sumen 100 — se toman como importancia relativa y se
    # normalizan al combinar (ver _combinar_subscores). Valores default
    # confirmados con Gonzalo en el diseño (reacomodados en la Ronda 35 al
    # sacarse peso_disponibilidad de la fórmula, y de nuevo en la Ronda 52 al
    # separar "perfil"/"experiencia laboral" en dos criterios propios y sumar
    # "habilidades blandas" como quinto criterio — ver
    # OfertaPasantia.peso_habilidades_blandas en app/models/empresas.py).
    peso_habilidades: int = 25
    peso_experiencia: int = 20
    peso_academico: int = 20
    peso_perfil_buscado: int = 20
    peso_habilidades_blandas: int = 15
    # Experiencia laboral previa deseada (auditoría 2026-08-27, pedido de
    # Gonzalo) — ver OfertaPasantia.experiencia_laboral_deseada_modo en
    # app/models/empresas.py y app/services/matcheabilidad.py.
    experiencia_laboral_deseada_modo: ExperienciaLaboralDeseadaModo = ExperienciaLaboralDeseadaModo.INDIFERENTE
    experiencia_laboral_deseada_detalle: str | None = None
    # Carta de presentación (ver claude/diseno-filtros-alumno.md, pedido de
    # Gonzalo del 2026-08-13): NO_INCLUIDA (default) no le muestra el campo
    # al alumno, OPTATIVA se lo muestra pero puede dejarlo vacío, OBLIGATORIA
    # bloquea "me interesa" sin texto — ver marcar_interes en
    # app/routers/alumnos.py.
    carta_presentacion_modo: CartaPresentacionModo = CartaPresentacionModo.NO_INCLUIDA
    # Preguntas propias al aplicar (Ronda 94, app/services/preguntas.py).
    preguntas_aplicar: list[dict] | None = None

    @field_validator("preguntas_aplicar", mode="before")
    @classmethod
    def val_preguntas(cls, v):
        return preguntas_service.normalizar(v)

    @field_validator("carreras_aceptadas")
    @classmethod
    def val_carreras(cls, v):
        if not v: raise ValueError("Debe especificar al menos una carrera.")
        return v

    @field_validator("porcentaje_minimo_materias")
    @classmethod
    def val_porc(cls, v):
        if v is not None and not (0 <= v < 100 and v % 5 == 0):
            raise ValueError("El porcentaje mínimo debe ser un entero múltiplo de 5, entre 0 y 95.")
        return v

    @model_validator(mode="after")
    def val_tipo_puesto(self):
        error = tipo_puesto.normalizar_y_validar(self)
        if error: raise ValueError(error)
        return self

    @field_validator("anio_carrera_minimo")
    @classmethod
    def val_anio_carrera(cls, v):
        if v is not None and not (1 <= v <= 10):
            raise ValueError("El año de carrera debe ser un número entre 1 y 10.")
        return v

    @field_validator("promedio_minimo")
    @classmethod
    def val_promedio_minimo(cls, v):
        if v is not None and not (0.0 <= v <= 10.0):
            raise ValueError("El promedio mínimo debe estar entre 0 y 10.")
        return v

    @field_validator("peso_habilidades", "peso_experiencia", "peso_academico", "peso_perfil_buscado", "peso_habilidades_blandas")
    @classmethod
    def val_pesos(cls, v):
        if v is not None and v < 0:
            raise ValueError("Los pesos de matcheabilidad no pueden ser negativos.")
        return v

    @field_validator("beneficios", "prompt_perfil_buscado", "experiencia_laboral_deseada_detalle")
    @classmethod
    def val_texto_libre_oferta(cls, v):
        if v is None:
            return v
        v = v.strip()
        return v or None

    @model_validator(mode="after")
    def val_fecha_egreso_par(self):
        if (self.fecha_egreso_tipo is None) != (self.fecha_egreso_referencia is None):
            raise ValueError("Para filtrar por fecha de egreso completá tanto el tipo (anterior/posterior) como la fecha.")
        return self

class ExcepcionFiltroDuroInput(BaseModel):
    """Body de POST /empresas/ofertas/{oferta_id}/candidatos/{alumno_id}/excepcion —
    "rescatar" a un candidato puntual de un filtro duro puntual (ver
    claude/diseno-matcheabilidad-ia.md §2)."""
    criterio: str
    motivo: str | None = None

    @field_validator("criterio")
    @classmethod
    def val_criterio(cls, v):
        if v not in CRITERIOS_EXCEPCIONABLES:
            raise ValueError(f"Criterio inválido. Válidos: {', '.join(CRITERIOS_EXCEPCIONABLES)}.")
        return v

class ExcepcionMasivaInput(BaseModel):
    """Body de POST /empresas/ofertas/{oferta_id}/candidatos/excepcion-masiva —
    rescatar a varios candidatos de una (ver claude/diseno-matcheabilidad-ia.md
    §2.1). Si `criterios` es None, para cada alumno se exceptúa todo lo que
    esté incumpliendo HOY (recalculado en el momento); si se especifica, se
    exceptúan esos criterios puntuales para todos los alumnos de la lista (sin
    error para el que no estuviera fallando alguno de ellos)."""
    alumno_ids: list[int]
    criterios: list[str] | None = None
    motivo: str | None = None

    @field_validator("alumno_ids")
    @classmethod
    def val_alumno_ids(cls, v):
        if not v:
            raise ValueError("Debe especificar al menos un rookee.")
        return v

    @field_validator("criterios")
    @classmethod
    def val_criterios(cls, v):
        if v is not None:
            if not v:
                raise ValueError("Si se especifica `criterios`, debe tener al menos uno (o mandar null para exceptuar todo lo que cada rookee esté incumpliendo).")
            invalidos = [c for c in v if c not in CRITERIOS_EXCEPCIONABLES]
            if invalidos:
                raise ValueError(f"Criterios inválidos: {', '.join(invalidos)}. Válidos: {', '.join(CRITERIOS_EXCEPCIONABLES)}.")
        return v

class PerfilProgramaInput(BaseModel):
    """Un perfil de un programa de pasantías (Ronda 89, ver
    app/services/programa.py). El frontend manda los requisitos ya resueltos:
    los que son "para todos" van repetidos en cada perfil. Lo que no se manda
    sale de lo común (al publicar) o del primer perfil (al sumar uno)."""
    nombre: str = Field(min_length=1, max_length=80)
    cupo: int | None = Field(None, ge=1, le=50)
    # Ronda 91: el área y qué va a hacer son de cada perfil.
    area: str | None = Field(None, max_length=100)
    tareas_perfil: str | None = None
    prompt_perfil_buscado: str | None = None
    carreras_aceptadas: list[str]
    universidades_aceptadas: list[str] = []
    porcentaje_minimo_materias: int | None = None
    filtro_duro_porcentaje_minimo: bool = False
    promedio_minimo: float | None = None
    filtro_duro_promedio_minimo: bool = False
    anio_carrera_minimo: int | None = None
    filtro_duro_anio_carrera_minimo: bool = False
    habilidades_deseadas: str | None = None
    experiencia_laboral_deseada_modo: ExperienciaLaboralDeseadaModo | None = None
    experiencia_laboral_deseada_detalle: str | None = None


class PublicarProgramaInput(BaseModel):
    """`oferta`: lo común (título, descripción, condiciones); sus requisitos se
    ignoran, valen los de cada perfil."""
    oferta: PublicarOfertaInput
    # Desde la Ronda 91 alcanza con un perfil (un programa rotativo).
    perfiles: list[PerfilProgramaInput] = Field(min_length=1, max_length=15)


class EditarOfertaInput(BaseModel):
    titulo: str | None = None
    # Programa de pasantías (Ronda 89): el nombre de un perfil.
    nombre_perfil: str | None = Field(None, min_length=1, max_length=80)
    tareas_perfil: str | None = None
    descripcion: str | None = None
    area: str | None = None
    carreras_aceptadas: list[str] | None = None
    # None = no tocar; [] = valor explícito, borra la restricción existente
    # (queda "cualquiera"). Por eso, a diferencia de carreras_aceptadas, acá
    # no hay validador que rechace la lista vacía.
    universidades_aceptadas: list[str] | None = None
    porcentaje_minimo_materias: int | None = None
    promedio_minimo: float | None = None
    franja_horaria_trabajo: FranjaHorariaOferta | None = None
    modalidad: ModalidadOferta | None = None
    localidad_trabajo: str | None = None; provincia_trabajo: str | None = None
    # Ver PublicarOfertaInput. La combinación tipo/horas/duración se valida
    # en editar_oferta sobre el estado final de la oferta.
    tipo_puesto: Literal["pasantia", "part_time", "full_time"] | None = None
    dirigida_a: Literal["estudiantes", "graduados", "ambos"] | None = None
    horas_semanales: int | None = None; remuneracion_mensual: float | None = None
    remuneracion_maxima: float | None = None
    horas_diarias: int | None = None
    esquema_hibrido: Literal["4x1", "3x2", "2x3", "1x4"] | None = None
    duracion_meses: int | None = None
    fecha_inicio_estimada: datetime | None = None
    habilidades_deseadas: str | None = None
    beneficios: str | None = None
    prompt_perfil_buscado: str | None = None
    anio_carrera_minimo: int | None = None
    fecha_egreso_tipo: TipoFechaEgreso | None = None
    fecha_egreso_referencia: datetime | None = None
    filtro_duro_porcentaje_minimo: bool | None = None
    filtro_duro_promedio_minimo: bool | None = None
    filtro_duro_anio_carrera_minimo: bool | None = None
    filtro_duro_franja_horaria: bool | None = None
    filtro_duro_modalidad: bool | None = None
    filtro_duro_fecha_egreso: bool | None = None
    peso_habilidades: int | None = None
    peso_experiencia: int | None = None
    peso_academico: int | None = None
    peso_perfil_buscado: int | None = None
    peso_habilidades_blandas: int | None = None
    experiencia_laboral_deseada_modo: ExperienciaLaboralDeseadaModo | None = None
    experiencia_laboral_deseada_detalle: str | None = None
    carta_presentacion_modo: CartaPresentacionModo | None = None
    # [] o null = sacar todas las preguntas.
    preguntas_aplicar: list[dict] | None = None

    @field_validator("preguntas_aplicar", mode="before")
    @classmethod
    def val_preguntas(cls, v):
        return preguntas_service.normalizar(v)

    @field_validator("carreras_aceptadas")
    @classmethod
    def val_carreras(cls, v):
        if v is not None and not v: raise ValueError("Debe especificar al menos una carrera.")
        return v

    @field_validator("porcentaje_minimo_materias")
    @classmethod
    def val_porc(cls, v):
        if v is not None and not (0 <= v < 100 and v % 5 == 0):
            raise ValueError("El porcentaje mínimo debe ser un entero múltiplo de 5, entre 0 y 95.")
        return v

    @field_validator("anio_carrera_minimo")
    @classmethod
    def val_anio_carrera(cls, v):
        if v is not None and not (1 <= v <= 10):
            raise ValueError("El año de carrera debe ser un número entre 1 y 10.")
        return v

    @field_validator("promedio_minimo")
    @classmethod
    def val_promedio_minimo(cls, v):
        if v is not None and not (0.0 <= v <= 10.0):
            raise ValueError("El promedio mínimo debe estar entre 0 y 10.")
        return v

    @field_validator("peso_habilidades", "peso_experiencia", "peso_academico", "peso_perfil_buscado", "peso_habilidades_blandas")
    @classmethod
    def val_pesos(cls, v):
        if v is not None and v < 0:
            raise ValueError("Los pesos de matcheabilidad no pueden ser negativos.")
        return v

    @field_validator("beneficios", "prompt_perfil_buscado", "experiencia_laboral_deseada_detalle")
    @classmethod
    def val_texto_libre_oferta(cls, v):
        if v is None:
            return v
        v = v.strip()
        return v or None

    @model_validator(mode="after")
    def val_fecha_egreso_par(self):
        if (self.fecha_egreso_tipo is None) != (self.fecha_egreso_referencia is None):
            raise ValueError("Para filtrar por fecha de egreso completá tanto el tipo (anterior/posterior) como la fecha.")
        return self


# --- Logo de la empresa (auditoría 2026-08-27, pedido de Gonzalo) ---------
# Calcado de ArchivoFotoResumen/SubidaFotoOutput en app/schemas/alumnos.py.

class ArchivoLogoResumen(BaseModel):
    # No expone ruta_archivo ni el resto de los campos internos de
    # ArchivoLogo (mismo criterio que ArchivoFotoResumen).
    id: int
    nombre_original: str
    fecha_subida: datetime
    model_config = {"from_attributes": True}

class SubidaLogoOutput(BaseModel):
    logo: ArchivoLogoResumen

# EmpresaPerfilOutput.logo_activo referencia ArchivoLogoResumen como forward
# ref (string) porque se declara antes en el archivo — hay que resolverla
# acá, después de que ambas clases ya existen.
EmpresaPerfilOutput.model_rebuild()

class PreferenciasNotificacionEmpresaOutput(BaseModel):
    email_mensajes_nuevos: bool
    email_interes_nuevo: bool
    email_descarte_estudiante: bool
    email_verificacion_cuenta: bool
    email_moderacion_ofertas: bool

class ActualizarPreferenciasNotificacionEmpresaInput(BaseModel):
    # Todo opcional: solo se cambia lo que viene.
    email_mensajes_nuevos: bool | None = None
    email_interes_nuevo: bool | None = None
    email_descarte_estudiante: bool | None = None
    email_verificacion_cuenta: bool | None = None
    email_moderacion_ofertas: bool | None = None


# --- Notas privadas de la empresa sobre un rookee (2026-11-05) ---------------
class ResponsableInput(BaseModel):
    usuario_id: int


class EditarNotaInput(BaseModel):
    texto: str
    tipo: Literal["favor", "contra", "neutro"] = "neutro"
    # Personas del equipo mencionadas con @ (Ronda 99). Solo quedan las que
    # siguen escritas en el texto como "@Nombre Apellido".
    menciones: list[int] = Field(default_factory=list, max_length=20)

    @field_validator("texto")
    @classmethod
    def val_texto(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Escribí algo en la nota.")
        if len(v) > 2000:
            raise ValueError("La nota puede tener hasta 2000 caracteres.")
        return v


class CrearNotaInput(EditarNotaInput):
    # "general" no comenta un texto; el resto coincide con los
    # data-nota-seccion de la página del rookee.
    seccion: Literal["general", "postulacion", "datos", "educacion", "perfil"]
    cita: str | None = None
    prefijo: str | None = None
    sufijo: str | None = None

    @model_validator(mode="after")
    def val_anclaje(self):
        if self.seccion == "general":
            self.cita = self.prefijo = self.sufijo = None
            return self
        if not self.cita or not self.cita.strip():
            raise ValueError("Falta el texto que comenta la nota.")
        if len(self.cita) > 1500:
            raise ValueError("El texto seleccionado es demasiado largo.")
        self.prefijo = (self.prefijo or "")[-64:] or None
        self.sufijo = (self.sufijo or "")[:64] or None
        return self


class BorradorCompatiblesInput(BaseModel):
    """Lo mínimo de una búsqueda en armado para contar rookees compatibles
    (POST /empresas/ofertas/compatibles). Nada se guarda."""
    carreras_aceptadas: list[str] = []
    universidades_aceptadas: list[str] = []
    provincia_trabajo: str | None = None
    modalidad: ModalidadOferta = ModalidadOferta.PRESENCIAL
    franja_horaria_trabajo: FranjaHorariaOferta = FranjaHorariaOferta.FLEXIBLE
    tipo_puesto: str = "pasantia"
    dirigida_a: str = "estudiantes"
    porcentaje_minimo_materias: float | None = None
    promedio_minimo: float | None = None
    anio_carrera_minimo: int | None = None
    fecha_egreso_tipo: TipoFechaEgreso | None = None
    fecha_egreso_referencia: date | None = None
    filtro_duro_porcentaje_minimo: bool = False
    filtro_duro_promedio_minimo: bool = False
    filtro_duro_anio_carrera_minimo: bool = False
    filtro_duro_franja_horaria: bool = False
    filtro_duro_modalidad: bool = False
    filtro_duro_fecha_egreso: bool = False
