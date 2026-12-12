from datetime import date
from typing import Literal
from pydantic import BaseModel, EmailStr, field_validator, model_validator
from app.models.enums import FranjaHoraria, Genero, Modalidad
from app.schemas.alumnos import (
    CamposSugeridosCV, ExperienciaLaboralInput, EducacionInput, IdiomaInput, HabilidadInput,
    OtraExperienciaInput, HobbyInput,
)
from app.schemas.empresas import RedSocialInput, SedeInput, validar_sedes
from app.services.situacion import validar_situacion

class AceptacionLegalInput(BaseModel):
    """Las dos casillas de todo registro (2026-11-05): van separadas porque el
    consentimiento de datos tiene que ser expreso y destacado (Ley 25.326, art. 5).
    La constancia la guarda `cuenta.registrar_aceptaciones`."""
    acepta_terminos: bool = False
    acepta_datos: bool = False

    @model_validator(mode="after")
    def val_aceptaciones(self):
        if not self.acepta_terminos:
            raise ValueError("Tenés que aceptar los Términos y Condiciones.")
        if not self.acepta_datos:
            raise ValueError("Tenés que prestar tu consentimiento sobre tus datos personales.")
        return self


class RegistroAlumnoInput(AceptacionLegalInput):
    # Aceptó que la IA leyera su CV antes de crear la cuenta (se guarda la constancia).
    acepta_analisis_cv: bool = False
    email: EmailStr
    email_confirmacion: EmailStr | None = None  # opcional desde 2026-11-11
    password: str
    # Faltaba, a pesar de que email y teléfono ya se piden dos veces —
    # pedido de Gonzalo del 2026-08-12.
    password_confirmacion: str | None = None
    nombre: str; apellido: str
    # Obligatoria desde 2026-09-19 (pedido de Gonzalo): de acá se calcula la
    # edad que ve la empresa (ver _calcular_edad en app/routers/empresas.py).
    fecha_nacimiento: date
    # Opcional y solo para estadísticas (2026-11-05); no lo ven empresas ni facultades.
    genero: Genero | None = None
    universidad: str; carrera: str
    # Estudiante o graduado/a (Ronda 65, ver app/services/situacion.py). Un
    # graduado no carga % de materias ni año de carrera (se guardan 100 /
    # None) y fecha_egreso_estimada es su fecha real de egreso (mes y año, día 1;
    # opcional desde 2026-11-27).
    situacion: Literal["estudiante", "graduado"] = "estudiante"
    # Tipos de puesto que busca (Ronda 66); [] = todos los que le corresponden.
    tipos_puesto_preferidos: list[Literal["pasantia", "part_time", "full_time"]] = []
    porcentaje_materias_aprobadas: float = 0.0
    franjas_disponibles: list[FranjaHoraria]
    modalidades_disponibles: list[Modalidad]
    # El teléfono se sacó del registro el 2026-09-28 (pedido de Gonzalo).
    provincia: str | None = None
    localidad: str | None = None
    # Faltaba en el registro (solo estaba en ActualizarAlumnoInput / "Editar
    # perfil") — pedido de Gonzalo del 2026-08-12, junto con el campo
    # nuevo select+"Otra" en Registro.js (ver data/nacionalidades.js).
    nacionalidad: str | None = None
    promedio: float | None = None
    # Campos opcionales agregados para que el autocompletado por CV (ver
    # POST /auth/analizar-cv) tenga dónde caer ya desde el registro inicial,
    # en vez de quedar disponibles solo desde "Editar perfil" — mismos
    # nombres/tipos y mismas validaciones que ActualizarAlumnoInput
    # (app/schemas/alumnos.py), para que el frontend pueda mandar tal cual
    # lo que sugiere CamposSugeridosCV.
    anio_carrera: int | None = None
    # Año en que empezó la carrera ("fecha de inicio" en la UI — Alumno.año_ingreso
    # ya existía en el modelo pero no estaba wireado a ningún lado editable
    # todavía, ver app/models/alumnos.py; pedido de Gonzalo, 2026-09-14,
    # sección "Educación" del registro rediseñado).
    año_ingreso: int | None = None
    fecha_egreso_estimada: date | None = None
    idiomas: str | None = None
    habilidades: str | None = None
    # Deprecado: reemplazado por experiencias_laborales (entradas
    # estructuradas) más abajo — se deja el campo en el schema por si algún
    # caller viejo lo sigue mandando, mismo criterio "sin migrar" que el
    # resto de los campos deprecados del proyecto (ver Alumno.experiencia_laboral).
    experiencia_laboral: str | None = None
    # Deprecado (2026-09-18): reemplazado por otras_experiencias_lista más
    # abajo, mismo criterio que experiencia_laboral de arriba — "Otras
    # experiencias" pasa a tarjetas repetibles también en el registro
    # (pedido de Gonzalo: "dale la posibilidad de agregar experiencias al
    # igual que en experiencia laboral").
    otras_experiencias: str | None = None
    presentacion_personal: str | None = None
    linkedin_url: str | None = None
    portfolio_url: str | None = None
    # Entradas estructuradas de "Experiencia laboral"/"Educación"
    # (2026-08-19, extensión al registro de las tarjetas repetibles que ya
    # existían en "Editar perfil" desde el 2026-08-18 — ver
    # claude/diseno-cv-automatico.md, sección de entradas estructuradas).
    # A diferencia de ActualizarAlumnoInput (donde `None` = "no tocar"), acá
    # el default es `[]` porque el registro siempre manda el estado
    # completo del formulario, no un patch parcial — no hay nada previo que
    # "no tocar".
    experiencias_laborales: list[ExperienciaLaboralInput] = []
    educaciones: list[EducacionInput] = []
    # "Otras experiencias"/"Hobbies" (2026-09-18, mismo criterio que
    # experiencias_laborales/educaciones de arriba).
    otras_experiencias_lista: list[OtraExperienciaInput] = []
    hobbies_lista: list[HobbyInput] = []
    # Idem para "Idiomas"/"Habilidades" (2026-08-19, mismo pedido de
    # extensión al registro que experiencias_laborales/educaciones —
    # confirmado con Gonzalo: los tres cambios de esta ronda van tanto a
    # "Editar perfil" como a Registro). Los viejos campos de texto libre
    # idiomas/habilidades de más arriba quedan deprecados, mismo criterio.
    idiomas_lista: list[IdiomaInput] = []
    habilidades_lista: list[HabilidadInput] = []

    @model_validator(mode="after")
    def val_email_confirmacion(self):
        if self.email_confirmacion is not None and self.email.lower() != self.email_confirmacion.lower():
            raise ValueError("Los dos emails ingresados no coinciden.")
        return self

    @model_validator(mode="after")
    def val_password_confirmacion(self):
        if self.password_confirmacion is not None and self.password != self.password_confirmacion:
            raise ValueError("Las dos contraseñas ingresadas no coinciden.")
        return self

    @model_validator(mode="after")
    def val_situacion(self):
        error = validar_situacion(self.situacion, self.fecha_egreso_estimada)
        if error: raise ValueError(error)
        return self

    @field_validator("franjas_disponibles")
    @classmethod
    def val_franjas(cls, v):
        if not v: raise ValueError("Elegí al menos una franja horaria en la que estés disponible.")
        return v

    @field_validator("modalidades_disponibles")
    @classmethod
    def val_modalidades(cls, v):
        if not v: raise ValueError("Elegí al menos una modalidad de trabajo disponible.")
        return v

    @field_validator("fecha_nacimiento")
    @classmethod
    def val_fecha_nacimiento(cls, v):
        if v > date.today() or v.year < 1900:
            raise ValueError("Ingresá una fecha de nacimiento válida.")
        from app.services.situacion import validar_mayor_de_edad
        return validar_mayor_de_edad(v)

    @field_validator("porcentaje_materias_aprobadas")
    @classmethod
    def val_porc(cls, v):
        if not (0.0 <= v <= 100.0): raise ValueError("El porcentaje debe estar entre 0 y 100.")
        return v

    @field_validator("promedio")
    @classmethod
    def val_prom(cls, v):
        if v is not None and not (0.0 <= v <= 10.0): raise ValueError("El promedio debe estar entre 0 y 10.")
        return v

    @field_validator("anio_carrera")
    @classmethod
    def val_anio_carrera(cls, v):
        if v is not None and not (1 <= v <= 10):
            raise ValueError("El año de carrera debe ser un número entre 1 y 10.")
        return v

    @field_validator("linkedin_url")
    @classmethod
    def val_linkedin(cls, v):
        # Mismo criterio que ActualizarAlumnoInput.val_linkedin (app/schemas/alumnos.py).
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
        if v is None or v == "": return None
        v = v.strip()
        if not v.startswith("http"):
            v = f"https://{v}"
        return v

    @field_validator("password")
    @classmethod
    def val_pass(cls, v):
        from app.security import validar_fortaleza_password
        ok, msg = validar_fortaleza_password(v)
        if not ok: raise ValueError(msg)
        return v

# Rol de quien crea la cuenta de empresa (Ronda 84). Espejo en el front:
# ROLES_CONTACTO de RegistroEmpresa.js.
ROLES_CONTACTO = ("rrhh", "dueno", "lider", "otro")


class RegistroEmpresaInput(AceptacionLegalInput):
    email: EmailStr
    email_confirmacion: EmailStr | None = None  # opcional desde 2026-11-11
    password: str
    # Agregado el 2026-08-12 (ronda 26), por paridad con el registro de
    # alumno — mismo mecanismo que val_email_confirmacion.
    password_confirmacion: str | None = None
    razon_social: str
    nombre_comercial: str | None = None; cuit: str; industria: str | None = None
    # Quién crea la cuenta y su declaración de representación (Ronda 84,
    # 2026-11-12). El front exige nombre y apellido; acá son opcionales para
    # no romper los scripts de seed que registran por API.
    contacto_nombre: str | None = None
    contacto_apellido: str | None = None
    contacto_rol: str | None = None
    acepta_representacion: bool = False
    # Paridad con el perfil de empresa (2026-09-18, pedido de Gonzalo: "todo
    # este formato... quiero que lo apliques al formulario de registro de la
    # empresa") — mismos campos opcionales que EditarEmpresaInput
    # (app/schemas/empresas.py), completables ya desde el alta en vez de
    # solo después desde "Editar perfil". `telefono` no tiene verificación
    # por código (igual que en el perfil).
    telefono: str | None = None
    descripcion: str | None = None
    sitio_web: str | None = None
    anio_fundacion: int | None = None
    cantidad_empleados: str | None = None
    tipo_empresa: str | None = None
    redes_sociales: list[RedSocialInput] = []
    # Sedes (Ronda 82): al menos una, con dirección. La principal se copia a
    # localidad/provincia (que ya no hace falta mandar aparte).
    sedes: list[SedeInput]

    @field_validator("sedes")
    @classmethod
    def val_sedes(cls, v):
        return validar_sedes(v)

    @model_validator(mode="after")
    def val_email_confirmacion(self):
        if self.email_confirmacion is not None and self.email.lower() != self.email_confirmacion.lower():
            raise ValueError("Los dos emails ingresados no coinciden.")
        return self

    @model_validator(mode="after")
    def val_password_confirmacion(self):
        if self.password_confirmacion is not None and self.password != self.password_confirmacion:
            raise ValueError("Las dos contraseñas ingresadas no coinciden.")
        return self

    @field_validator("contacto_nombre", "contacto_apellido")
    @classmethod
    def val_contacto(cls, v):
        v = " ".join((v or "").split())
        if len(v) > 100:
            raise ValueError("El nombre es demasiado largo (máximo 100 caracteres).")
        return v or None

    @field_validator("contacto_rol")
    @classmethod
    def val_contacto_rol(cls, v):
        if not v:
            return None
        if v not in ROLES_CONTACTO:
            raise ValueError("Rol en la empresa inválido.")
        return v

    @field_validator("industria")
    @classmethod
    def val_industria(cls, v):
        v = " ".join((v or "").split())
        if not v:
            raise ValueError("Elegí el rubro de la empresa.")
        if len(v) > 100:
            raise ValueError("El rubro es demasiado largo (máximo 100 caracteres).")
        return v

    @model_validator(mode="after")
    def val_representacion(self):
        if not self.acepta_representacion:
            raise ValueError("Tenés que declarar que representás a la empresa.")
        return self

    @field_validator("cuit")
    @classmethod
    def val_cuit(cls, v):
        c = v.replace("-","").replace(" ","")
        if not c.isdigit() or len(c) != 11: raise ValueError("El CUIT debe tener 11 dígitos.")
        return c

    @field_validator("password")
    @classmethod
    def val_pass(cls, v):
        from app.security import validar_fortaleza_password
        ok, msg = validar_fortaleza_password(v)
        if not ok: raise ValueError(msg)
        return v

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

class DatosFacultadInput(BaseModel):
    """Datos de la institución y de contacto (2026-09-28).
    Compartido entre el registro y "Mi cuenta" (PUT /facultades/mi-cuenta)."""
    nombre: str
    universidad: str
    todas_las_carreras: bool = False
    carreras: list[str] = []
    sigla: str | None = None
    sitio_web: str | None = None
    # Ubicación: opcional desde la Ronda 101 (no la usaba nadie).
    provincia: str | None = None
    localidad: str | None = None
    direccion: str | None = None
    telefono: str
    cuit: str

    @field_validator("cuit")
    @classmethod
    def val_cuit_facultad(cls, v):
        c = (v or "").replace("-", "").replace(" ", "").replace(".", "")
        if not c.isdigit() or len(c) != 11:
            raise ValueError("El CUIT debe tener 11 dígitos.")
        # Dígito verificador (algoritmo de AFIP, módulo 11).
        suma = sum(int(d) * p for d, p in zip(c[:10], (5, 4, 3, 2, 7, 6, 5, 4, 3, 2)))
        dv = 11 - suma % 11
        dv = 0 if dv == 11 else dv
        if dv == 10 or dv != int(c[10]):
            raise ValueError("El CUIT ingresado no es válido (revisá los dígitos).")
        return c

    @field_validator("nombre", "universidad", "telefono")
    @classmethod
    def val_obligatorio(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Completá todos los campos obligatorios.")
        return v

    @field_validator("sigla", "sitio_web", "direccion", "provincia", "localidad")
    @classmethod
    def val_opcional(cls, v):
        v = (v or "").strip()
        return v or None


class RegistroFacultadInput(DatosFacultadInput, AceptacionLegalInput):
    """Alta de una facultad/bolsa de trabajo (2026-09-25). La cuenta queda
    pendiente de aprobación por un administrador."""
    email: EmailStr
    email_confirmacion: EmailStr | None = None  # opcional desde 2026-11-11
    password: str
    password_confirmacion: str | None = None
    telefono_confirmacion: str | None = None
    # Declaración de que quien se registra representa a la institución.
    acepta_representacion: bool = False

    @model_validator(mode="after")
    def val_confirmaciones(self):
        if self.email_confirmacion is not None and self.email.lower() != self.email_confirmacion.lower():
            raise ValueError("Los dos emails ingresados no coinciden.")
        if self.password_confirmacion is not None and self.password != self.password_confirmacion:
            raise ValueError("Las dos contraseñas ingresadas no coinciden.")
        if not self.todas_las_carreras and not self.carreras:
            raise ValueError("Elegí al menos una carrera, o indicá que la bolsa cubre todas las carreras.")
        if self.telefono_confirmacion is not None and self.telefono.strip() != self.telefono_confirmacion.strip():
            raise ValueError("Los dos teléfonos ingresados no coinciden.")
        if not self.acepta_representacion:
            raise ValueError("Tenés que declarar que representás a la institución.")
        return self

    @field_validator("password")
    @classmethod
    def val_pass(cls, v):
        from app.security import validar_fortaleza_password
        ok, msg = validar_fortaleza_password(v)
        if not ok: raise ValueError(msg)
        return v

class LoginInput(BaseModel):
    email: EmailStr; password: str
    mfa_confianza: str | None = None  # token de dispositivo de confianza (ver auth_jwt.crear_token_confianza)

class TokenResponse(BaseModel):
    access_token: str; token_type: str = "bearer"
    user_type: str; user_id: int; nombre: str

# --- MFA obligatorio (2026-09-25) --------------------------------------
class MfaPendienteOutput(BaseModel):
    """Respuesta de login/registro/Google: NO trae sesión. `modo` dice si hay
    que enrolar el segundo factor (primera vez) o solo verificarlo."""
    mfa_requerido: bool = True
    modo: str | None = None  # 'enrolar' | 'verificar'
    mfa_token: str | None = None
    user_type: str
    nombre: str
    # Si el dispositivo es de confianza (MFA superado hace menos de 1 h de
    # inactividad) no se pide el código: se devuelve la sesión directo.
    access_token: str | None = None
    user_id: int | None = None
    token_confianza: str | None = None
    # Solo en el registro del estudiante: True si la cuenta nació con el
    # email ya verificado (VERIFICAR_EMAIL_AUTOMATICO, entorno de prueba) y
    # el frontend puede saltear la pantalla del código.
    email_verificado: bool | None = None
    # Rookee que todavía no confirmó su email (2026-12-02): no hay sesión.
    # Se le mandó un código a `email` y el frontend muestra la pantalla para
    # escribirlo (POST /auth/email/confirmar con `confirmar_token`).
    confirmar_email: bool = False
    confirmar_token: str | None = None
    email: str | None = None

class EmailEstadoInput(BaseModel):
    email: EmailStr

class EmailEstadoOutput(BaseModel):
    # 'libre' | 'registrado' | 'sin_confirmar' (un rookee que no confirmó el código)
    estado: str

class ConfirmarEmailInput(BaseModel):
    confirmar_token: str
    codigo: str
    # Solo con "Continuar ese registro": la contraseña que eligió en el alta.
    password: str | None = None
    mfa_confianza: str | None = None

class ConfirmarTokenInput(BaseModel):
    confirmar_token: str

class MfaTokenInput(BaseModel):
    mfa_token: str

class MfaCodigoInput(BaseModel):
    mfa_token: str
    codigo: str

class MfaEnrolarOutput(BaseModel):
    secreto: str
    otpauth_uri: str
    qr_svg: str

class MfaExitoOutput(TokenResponse):
    token_confianza: str | None = None
    # Solo al confirmar el enrolamiento: se muestran una única vez.
    recovery_codes: list[str] | None = None

class GoogleLoginInput(BaseModel):
    # El "credential" es el ID token JWT que devuelve el botón de Google
    # Identity Services en el frontend — se valida server-side en
    # app/services/google_auth.py, nunca se confía en nada que mande el
    # cliente sin validar.
    credential: str
    mfa_confianza: str | None = None

class GoogleAuthOutput(BaseModel):
    # POST /auth/google/alumno (2026-09-14, pedido de Gonzalo) — dos formas
    # posibles de respuesta, distinguidas por `requiere_registro`:
    #   - False: ya existía la cuenta (por google_sub o por email) → `token`
    #     viene completo, mismo shape que un login común, el frontend puede
    #     loguear directo.
    #   - True: es la primera vez que ese email/cuenta de Google aparece —
    #     NO se crea ningún Alumno todavía (ver claude/roadmap-pendientes.md,
    #     confirmado con Gonzalo el 2026-09-14: no queremos cuentas
    #     "fantasma" con el perfil vacío). `token` viene None; en cambio se
    #     devuelven los pocos campos que Google sí puede dar
    #     (nombre/apellido/email) para que el frontend prellene el
    #     formulario normal de registro (mismo patrón que
    #     POST /auth/analizar-cv) — el alumno completa universidad/carrera/etc.
    #     y una contraseña, y la cuenta se crea recién ahí vía el registro
    #     de siempre. La próxima vez que use "Iniciar sesión con Google" con
    #     ese mismo email, el alumno ya existe y el google_sub se vincula
    #     solo (rama `requiere_registro=False` de arriba).
    requiere_registro: bool
    token: TokenResponse | None = None  # siempre None desde el MFA obligatorio
    mfa: MfaPendienteOutput | None = None
    nombre: str | None = None
    apellido: str | None = None
    email: str | None = None
    # Ronda 65: el email de Google no es académico → solo puede registrarse
    # como graduado/a (Registro.js fija la situación).
    solo_graduado: bool = False

# --- Acceso único (2026-11-11) ------------------------------------------
# Un solo login para rookee, empresa y facultad: el backend busca el email en
# las tres tablas. Si coincide en más de una, primero devuelve `cuentas` y el
# frontend vuelve a pedir con `tipo`.
TIPOS_CUENTA = ("alumno", "empresa", "facultad")

class LoginUnicoInput(BaseModel):
    email: EmailStr; password: str
    tipo: str | None = None
    # token de dispositivo de confianza de cada rol que tenga este navegador
    mfa_confianza: dict[str, str] | None = None

class GoogleUnicoInput(BaseModel):
    credential: str
    tipo: str | None = None
    mfa_confianza: dict[str, str] | None = None

class CuentaOpcion(BaseModel):
    tipo: str
    nombre: str
    detalle: str | None = None

class AccesoOutput(BaseModel):
    """Una de tres: `mfa` (entra), `cuentas` (hay que elegir con cuál) o
    `requiere_registro` (Google sin cuenta: datos para prellenar el alta)."""
    mfa: MfaPendienteOutput | None = None
    cuentas: list[CuentaOpcion] | None = None
    requiere_registro: bool = False
    nombre: str | None = None
    apellido: str | None = None
    email: str | None = None

class AnalisisCVOutput(BaseModel):
    # Mismo shape que SubidaCVOutput (app/schemas/alumnos.py) menos
    # archivo_cv_id/nombre_original — acá no se persiste ningún ArchivoCV
    # porque todavía no existe ningún Alumno al que asociarlo (ver
    # POST /auth/analizar-cv en app/routers/auth.py). Se usa para prellenar
    # el formulario de registro, con la misma revisión manual del alumno
    # antes de confirmar (claude/diseno-cv-automatico.md §1.5).
    procesado: bool
    error: str | None
    campos_sugeridos: CamposSugeridosCV
