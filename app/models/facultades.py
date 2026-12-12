"""Cuentas de facultad (2026-09-25): panel para que cada facultad/bolsa de
trabajo vea a sus estudiantes y verifique quién es alumno regular.

Una cuenta = una bolsa: en la UBA hay una por facultad (FIUBA, Económicas...),
en la UCA una sola para toda la universidad (`todas_las_carreras`). Los
estudiantes de una facultad se definen por texto exacto — `Alumno.universidad`
igual a `Facultad.universidad` y `Alumno.carrera` dentro de sus carreras —,
igual que el resto del matching. Tablas nuevas: alcanza con `python init_db.py`."""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base


class Facultad(Base):
    __tablename__ = "facultades"
    id            = Column(Integer, primary_key=True, index=True)
    email         = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    nombre        = Column(String(200), nullable=False)   # ej. "Facultad de Ingeniería (FIUBA)"
    universidad   = Column(String(200), nullable=False)   # mismo texto que Alumno.universidad
    todas_las_carreras = Column(Boolean, nullable=False, default=False)
    # Datos institucionales y de contacto (2026-09-28, `migrar_ronda60.py`).
    # Nullable: las cuentas creadas antes no los tienen; el registro nuevo
    # exige los obligatorios (DatosFacultadInput en app/schemas/auth.py).
    sigla         = Column(String(30), nullable=True)
    sitio_web     = Column(String(300), nullable=True)
    provincia     = Column(String(100), nullable=True)
    localidad     = Column(String(150), nullable=True)
    direccion     = Column(String(300), nullable=True)
    telefono      = Column(String(50), nullable=True)
    # CUIT de la universidad (2026-09-28). Las facultades no son personas
    # jurídicas propias: usan el CUIT de su universidad (nacional = persona
    # jurídica pública; privada = asociación civil/fundación). Se consulta en
    # AFIP igual que el de las empresas (verificar_cuit_facultad_bg en
    # app/services/verificacion_empresa.py); es solo una señal para el admin,
    # no aprueba la cuenta sola.
    cuit          = Column(String(11), nullable=True)
    cuit_afip_valido       = Column(Boolean, nullable=True)   # None = no se pudo consultar
    cuit_razon_social_afip = Column(String(300), nullable=True)
    cuit_motivo            = Column(String(500), nullable=True)
    # Google Sign-In (2026-09-28), mismo criterio que Empresa.google_sub.
    google_sub    = Column(String(255), nullable=True, unique=True, index=True)
    # Una cuenta nueva NO ve datos de estudiantes hasta que un administrador la
    # aprueba (evita que cualquiera se registre como "FIUBA"). Cambiar la
    # universidad/carreras que cubre la vuelve a dejar pendiente.
    aprobada      = Column(Boolean, nullable=False, default=False)
    suspendido    = Column(Boolean, nullable=False, default=False)
    # Papelera (2026-11-05, migrar_ronda72.py): con fecha = dada de baja por el usuario, ver app/services/cuenta.py.
    eliminada_en = Column(DateTime(timezone=True), nullable=True)
    # Mediación (2026-10-28, `migrar_ronda63.py`, ver app/services/planes.py):
    # si está activada, cuando un estudiante suyo marca "Me interesa" en una
    # oferta de una empresa que con él funciona en plan tradicional, la
    # facultad lo revisa antes de que la empresa pueda ver su perfil.
    mediacion_activada = Column(Boolean, nullable=False, default=False, server_default="false")
    fecha_registro = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    carreras      = relationship("FacultadCarrera", back_populates="facultad", cascade="all, delete-orphan")
    logos         = relationship("ArchivoLogoFacultad", back_populates="facultad", cascade="all, delete-orphan")
    # Las personas que entran a la cuenta (Ronda 101, ver UsuarioFacultad). El
    # email, la contraseña y Google de acá arriba ya no sirven para entrar:
    # `email` queda como "email de la bolsa".
    usuarios      = relationship("UsuarioFacultad", back_populates="facultad", cascade="all, delete-orphan",
                                 order_by="UsuarioFacultad.id")

    @property
    def logo_activo(self):
        for logo in self.logos:
            if logo.es_activo:
                return logo
        return None

    @property
    def logo_url(self):
        """URL relativa del logo activo (GET /facultades/{id}/logo, sin auth,
        igual que Empresa.logo_url). None si no subió ninguno."""
        return f"/facultades/{self.id}/logo" if self.logo_activo else None

    @property
    def nombres_carreras(self) -> list[str]:
        return sorted(c.carrera for c in self.carreras)


class ArchivoLogoFacultad(Base):
    """Logo de la facultad (2026-09-28), calcado de ArchivoLogo de empresas:
    jpg/png en disco (uploads_logos/, compartido con las empresas — nombres
    uuid, no chocan), a lo sumo uno activo. Tabla nueva: `python init_db.py`."""
    __tablename__ = "archivos_logo_facultad"
    id                = Column(Integer, primary_key=True, index=True)
    facultad_id       = Column(Integer, ForeignKey("facultades.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    es_activo         = Column(Boolean, nullable=False, default=True)
    fecha_subida      = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    facultad          = relationship("Facultad", back_populates="logos")


class FacultadEmpresaRestringida(Base):
    """Empresa a la que una facultad no le permite el plan premium con sus
    estudiantes (2026-10-28): con ellos la empresa funciona como plan
    tradicional aunque tenga premium. Tabla nueva: la crea `migrar_ronda63.py`
    (o `python init_db.py`)."""
    __tablename__ = "facultad_empresas_restringidas"
    id          = Column(Integer, primary_key=True)
    facultad_id = Column(Integer, ForeignKey("facultades.id", ondelete="CASCADE"), nullable=False, index=True)
    empresa_id  = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    fecha       = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (UniqueConstraint("facultad_id", "empresa_id", name="uq_facultad_empresa_restringida"),)
    facultad    = relationship("Facultad")
    empresa     = relationship("Empresa", back_populates="restricciones_facultad")


class FacultadCarrera(Base):
    __tablename__ = "facultad_carreras"
    id          = Column(Integer, primary_key=True)
    facultad_id = Column(Integer, ForeignKey("facultades.id", ondelete="CASCADE"), nullable=False, index=True)
    carrera     = Column(String(200), nullable=False)
    facultad    = relationship("Facultad", back_populates="carreras")


ROLES_EQUIPO_FACULTAD = ("administrador", "miembro")


class UsuarioFacultad(Base):
    """Una persona que entra a la cuenta de una facultad (Ronda 101, 2026-12-02),
    calcado de UsuarioEmpresa (Ronda 97). La facultad sigue siendo una sola
    cuenta; cada persona tiene su email, contraseña y MFA. El administrador
    además invita y saca gente, edita el perfil, prende o apaga la revisión de
    postulaciones y limita el acceso de empresas.

    La sesión lleva `sub` = facultad.id y `uid` = este id (app/auth_jwt.py). El
    MFA va con tipo 'facultad' y user_id = este id: migrar_ronda101.py creó al
    primer administrador de cada facultad con el MISMO id que la facultad, así
    los MFA ya configurados siguen valiendo."""
    __tablename__ = "usuarios_facultad"
    id            = Column(Integer, primary_key=True, index=True)
    facultad_id   = Column(Integer, ForeignKey("facultades.id", ondelete="CASCADE"), nullable=False, index=True)
    email         = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=True)
    google_sub    = Column(String(255), unique=True, nullable=True, index=True)
    nombre        = Column(String(100), nullable=True)
    apellido      = Column(String(100), nullable=True)
    puesto        = Column(String(100), nullable=True)  # texto libre, solo para mostrar
    rol           = Column(String(15), nullable=False, default="miembro")  # ROLES_EQUIPO_FACULTAD
    invitado_por_id = Column(Integer, ForeignKey("usuarios_facultad.id", ondelete="SET NULL"), nullable=True)
    invitado_en   = Column(DateTime(timezone=True), nullable=True)
    aceptado_en   = Column(DateTime(timezone=True), nullable=True)
    ultimo_ingreso = Column(DateTime(timezone=True), nullable=True)
    creado_en     = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    facultad = relationship("Facultad", back_populates="usuarios")

    @property
    def cuenta_id(self) -> int:
        return self.facultad_id

    @property
    def cuenta(self):
        return self.facultad

    @property
    def es_admin(self) -> bool:
        return self.rol == "administrador"

    @property
    def pendiente(self) -> bool:
        return self.aceptado_en is None

    @property
    def nombre_completo(self) -> str:
        return " ".join(p for p in (self.nombre, self.apellido) if p) or self.email


CAMPOS_DATOS_FACULTAD = (
    "nombre", "universidad", "sigla", "sitio_web", "provincia", "localidad", "direccion", "telefono", "cuit",
)

CAMPOS_UBICACION = ("provincia", "localidad", "direccion")


def aplicar_datos_facultad(f: Facultad, datos) -> bool:
    """Vuelca un DatosFacultadInput sobre la cuenta. Devuelve True si cambió
    el alcance (universidad/carreras), lo que la deja pendiente de
    aprobación otra vez (lo decide quien llama)."""
    nuevas = [] if datos.todas_las_carreras else sorted(set(datos.carreras))
    cambio_alcance = (
        datos.universidad != f.universidad
        or bool(datos.todas_las_carreras) != bool(f.todas_las_carreras)
        or nuevas != f.nombres_carreras
    )
    enviados = getattr(datos, "model_fields_set", set(CAMPOS_DATOS_FACULTAD))
    for campo in CAMPOS_DATOS_FACULTAD:
        # Provincia, localidad y dirección salieron del perfil (Ronda 101): si
        # no vienen, se conserva lo que había.
        if campo in CAMPOS_UBICACION and campo not in enviados:
            continue
        setattr(f, campo, getattr(datos, campo))
    f.todas_las_carreras = datos.todas_las_carreras
    if cambio_alcance:
        f.carreras.clear()
        for c in nuevas:
            f.carreras.append(FacultadCarrera(carrera=c))
    return cambio_alcance
