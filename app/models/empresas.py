from datetime import datetime, timezone
from sqlalchemy import JSON, Column, Integer, String, Float, Boolean, DateTime, Enum as SAEnum, ForeignKey, Text, CheckConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB
from app.database import Base

# JSONB en Postgres: a diferencia de JSON se puede comparar, y hay consultas
# con SELECT DISTINCT sobre esta tabla (con JSON fallan).
JSON_COMPARABLE = JSON().with_variant(JSONB(), "postgresql")
from app.models.enums import EstadoEmpresa, EstadoOferta, ModalidadOferta, FranjaHorariaOferta, TipoFechaEgreso, CartaPresentacionModo, ExperienciaLaboralDeseadaModo, EstadoVerificacionEmpresa

class Empresa(Base):
    __tablename__ = "empresas"
    id            = Column(Integer, primary_key=True, index=True)
    email         = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    razon_social     = Column(String(200), nullable=False)
    nombre_comercial = Column(String(200), nullable=True)
    cuit             = Column(String(15),  nullable=False, unique=True)
    industria        = Column(String(100), nullable=True)
    # Teléfono de contacto (2026-09-18, pedido de Gonzalo: "agregar un
    # número de teléfono a los datos de la cuenta") — a diferencia de
    # sin verificación por código: es un dato
    # informativo simple, editable desde "Editar perfil".
    telefono         = Column(String(20), nullable=True)
    # Quién creó la cuenta (Ronda 84, 2026-11-12): nombre, apellido y rol en
    # la empresa ('rrhh' | 'dueno' | 'lider' | 'otro', ver ROLES_CONTACTO en
    # app/schemas/auth.py). Opcionales en la base: las empresas de antes no los
    # tienen.
    contacto_nombre   = Column(String(100), nullable=True)
    contacto_apellido = Column(String(100), nullable=True)
    contacto_rol      = Column(String(20),  nullable=True)
    # Google Sign-In (2026-09-16, pedido de Gonzalo — paridad con
    # Alumno.google_sub en app/models/alumnos.py). Si una empresa ya tenía
    # cuenta con password y loguea con Google usando el mismo email, se
    # vincula acá en vez de crear una cuenta duplicada (ver
    # POST /auth/google/empresa en app/routers/auth.py).
    google_sub       = Column(String(255), nullable=True, unique=True, index=True)
    descripcion      = Column(Text,        nullable=True)
    sitio_web        = Column(String(300), nullable=True)
    # Logo como upload real (auditoría 2026-08-27, pedido de Gonzalo: "que
    # la empresa pueda cargar su logo") — ver `logo_activo`/`logo_url` más
    # abajo, calcada de Alumno.foto_activa/foto_url. `logo_url_legado` es la
    # columna vieja (un link de texto pegado a mano, nunca se llegó a
    # exponer en ningún formulario) — se deja sin migrar, mismo criterio que
    # `foto_perfil_url` en Alumno: no se dropea ni se lee/escribe más desde
    # acá, solo se renombra el atributo Python para liberar el nombre
    # `logo_url` (la columna real en Postgres sigue llamándose igual).
    logo_url_legado  = Column("logo_url", String(500), nullable=True)
    # Perfil de empresa más completo (2026-08-14, pedido de Gonzalo: "el
    # perfil de la empresa tiene muy pocos campos"). Todos opcionales,
    # ninguno es un dato de contacto directo (el contacto sigue yendo solo
    # por chat). String/Integer/Text a propósito, sin Enum nuevo.
    localidad          = Column(String(100), nullable=True)
    provincia          = Column(String(100), nullable=True)
    anio_fundacion     = Column(Integer,     nullable=True)
    cantidad_empleados = Column(String(50),  nullable=True)  # ej. "1-10", "11-50", "51-200", "201-500", "501-1000", "Más de 1000"
    tipo_empresa       = Column(String(50),  nullable=True)  # ej. "Startup", "PyME", "Multinacional", "Organización sin fines de lucro", "Organismo público", "Otro"
    # `linkedin_url` reemplazado por RedSocialEmpresa (2026-09-18, pedido de
    # Gonzalo: "que las empresas pongan todas sus redes sociales", no solo
    # LinkedIn) — la columna se deja sin migrar/dropear (mismo criterio que
    # `beneficios` más abajo), el modelo ya no la lee ni la escribe.
    linkedin_url       = Column(String(300), nullable=True)
    # `beneficios` vivía acá hasta la Ronda 34 (2026-08-15, pedido de
    # Gonzalo: "mover los beneficios... del perfil de la empresa a la
    # oferta de trabajo"). Se movió a OfertaPasantia.beneficios más abajo —
    # los beneficios pueden variar de una búsqueda a otra, no son fijos por
    # empresa. La columna `beneficios` puede seguir existiendo en la tabla
    # `empresas` de una base ya migrada (no se dropea acá, ver
    # migrar_ronda34.py), pero el modelo ya no la lee ni la escribe.
    estado     = Column(SAEnum(EstadoEmpresa), nullable=False, default=EstadoEmpresa.PENDIENTE_VERIFICACION)
    verificada = Column(Boolean, nullable=False, default=False)
    # Verificación automática de cuenta (2026-09-15, pedido de Gonzalo — ver
    # app/services/verificacion_empresa.py). Cada señal se guarda por
    # separado (además del estado combinado) para que un futuro panel de
    # revisión manual pueda ver el detalle de qué pasó cada chequeo, no solo
    # el veredicto final. `verificacion_cuit_valido`/`verificacion_dominio_email_coincide`
    # quedan en None hasta que se corre la primera verificación (distinto de
    # False, que significa "se corrió y no coincidió").
    estado_verificacion_empresa = Column(SAEnum(EstadoVerificacionEmpresa), nullable=False, default=EstadoVerificacionEmpresa.SIN_VERIFICAR)
    verificacion_cuit_valido               = Column(Boolean, nullable=True)
    verificacion_cuit_razon_social_afip    = Column(String(300), nullable=True)
    verificacion_cuit_razon_social_coincide = Column(Boolean, nullable=True)
    verificacion_dominio_email_coincide    = Column(Boolean, nullable=True)
    verificacion_motivo = Column(Text, nullable=True)
    verificacion_fecha  = Column(DateTime(timezone=True), nullable=True)
    # Ronda 103 (2026-12-02, migrar_ronda103.py): la señal del dominio solo
    # cuenta con un email del dominio del sitio web confirmado con un código
    # (antes alcanzaba con el email del registro, que nadie confirmaba).
    # `_pendiente`/`_codigo`/`_expira` = el que está esperando el código.
    verificacion_email_dominio   = Column(String(255), nullable=True)
    verificacion_email_pendiente = Column(String(255), nullable=True)
    verificacion_email_codigo    = Column(String(10), nullable=True)
    verificacion_email_expira    = Column(DateTime(timezone=True), nullable=True)
    # El admin la rechazó a mano: ningún recálculo automático lo pisa. Se
    # levanta cuando la empresa confirma un email o sube un documento nuevo.
    verificacion_rechazo_admin   = Column(Boolean, nullable=False, default=False, server_default='false')
    # Suspensión por un administrador (2026-09-25, panel admin), igual que Alumno.suspendido.
    suspendido           = Column(Boolean, nullable=False, default=False, server_default='false')
    # Papelera (2026-11-05, migrar_ronda72.py): con fecha = dada de baja por el usuario, ver app/services/cuenta.py.
    eliminada_en = Column(DateTime(timezone=True), nullable=True)
    ofertas_pausadas_papelera = Column(Text, nullable=True)
    # Plan (2026-10-28, ver app/services/planes.py): "tradicional" (gratis:
    # sin matcheabilidad, sin lista de candidatos compatibles ni contacto
    # directo; solo ve a quien marcó "Me interesa") o "premium" (todo).
    # Todavía no hay cobro: se cambia a mano en la base, igual que
    # `verificada`. Las cuentas nuevas arrancan en tradicional; las que ya
    # existían quedaron en premium (`migrar_ronda63.py`).
    plan                 = Column(String(20), nullable=False, default="tradicional", server_default="tradicional")
    # Cómo la ven los rookees (Ronda 86, 2026-11-15, `migrar_ronda86.py`):
    # textos opcionales para todos los planes; el color, la portada y las
    # fotos (ImagenEmpresa) son premium y solo se muestran si la empresa es
    # premium (ver `color_publico`, `portada_url`, `fotos_urls`). Ver
    # app/services/perfil_publico.py.
    frase               = Column(String(120), nullable=True)
    como_es_trabajar    = Column(Text, nullable=True)
    aprende_primer_mes  = Column(Text, nullable=True)
    aprende_tres_meses  = Column(Text, nullable=True)
    aprende_al_terminar = Column(Text, nullable=True)
    testimonio_texto    = Column(Text, nullable=True)
    testimonio_autor    = Column(String(150), nullable=True)
    color_perfil        = Column(String(7), nullable=True)
    fecha_registro       = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    ultima_actualizacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    ofertas = relationship("OfertaPasantia", back_populates="empresa", cascade="all, delete-orphan")
    # Carpetas de propósito general (2026-08-14, ver app/models/carpetas.py) —
    # no confundir con OfertaPasantia.shortlist, que está atada a una oferta.
    carpetas = relationship("CarpetaEmpresa", back_populates="empresa", cascade="all, delete-orphan")
    # Logo subido como archivo real (ver ArchivoLogo más abajo) — mismo
    # patrón que Alumno.fotos.
    logos = relationship("ArchivoLogo", back_populates="empresa", cascade="all, delete-orphan")
    # Redes sociales (2026-09-18, reemplaza a linkedin_url de arriba) — mismo
    # patrón "borrar todo y volver a crear" que las entradas estructuradas del
    # alumno (IdiomaAlumno/HabilidadAlumno en app/models/alumnos.py).
    redes_sociales = relationship(
        "RedSocialEmpresa", back_populates="empresa", cascade="all, delete-orphan",
        order_by="RedSocialEmpresa.orden",
    )
    # Sedes (Ronda 82, 2026-11-10): una o más direcciones, con una principal.
    # La principal se copia a `localidad`/`provincia` de arriba, que el resto
    # de la plataforma sigue mostrando. Ver SedeEmpresa más abajo.
    sedes = relationship(
        "SedeEmpresa", back_populates="empresa", cascade="all, delete-orphan",
        order_by="SedeEmpresa.orden",
    )

    # Portada y fotos del perfil (Ronda 86), ver ImagenEmpresa más abajo.
    imagenes = relationship(
        "ImagenEmpresa", back_populates="empresa", cascade="all, delete-orphan",
        order_by="ImagenEmpresa.orden",
    )

    # Constancia de inscripción de AFIP, para la empresa sin dominio propio
    # (Ronda 103). La revisa el admin.
    documentos_verificacion = relationship(
        "DocumentoVerificacionEmpresa", back_populates="empresa", cascade="all, delete-orphan",
        order_by="DocumentoVerificacionEmpresa.fecha_subida",
    )

    @property
    def documento_verificacion(self):
        """El último documento de verificación que subió, o None."""
        return self.documentos_verificacion[-1] if self.documentos_verificacion else None

    # Facultades que no le permiten el plan premium con sus estudiantes
    # (2026-10-28, ver FacultadEmpresaRestringida en app/models/facultades.py).
    restricciones_facultad = relationship("FacultadEmpresaRestringida", back_populates="empresa", cascade="all, delete-orphan")

    # Búsqueda paga (Ronda 87, ver app/services/planes.py y app/models/creditos.py).
    # `plan == "premium"` pasó a ser el premium que pone a mano la administración
    # (cuentas de demo o de cortesía); el resto es premium mientras tenga una
    # búsqueda paga vigente. `ultima_gratis_en`: la gratis es una cada 6 meses.
    ultima_gratis_en = Column(DateTime(timezone=True), nullable=True)
    lotes_creditos = relationship("LoteCreditos", back_populates="empresa", cascade="all, delete-orphan")
    pedidos_plan = relationship("PedidoPlan", back_populates="empresa", cascade="all, delete-orphan")

    # Las personas que entran a la cuenta (Ronda 97, ver UsuarioEmpresa). El
    # `email`/`password_hash`/`google_sub` de acá arriba ya no sirven para
    # entrar: `email` queda como el email de la cuenta (el de quien la creó),
    # que se usa para la verificación por dominio y las listas del .env.
    usuarios = relationship("UsuarioEmpresa", back_populates="empresa", cascade="all, delete-orphan",
                            order_by="UsuarioEmpresa.id")

    @property
    def plan_vigente(self) -> str:
        from app.services import planes
        return planes.PLAN_PREMIUM if planes.cuenta_premium(self) else planes.PLAN_TRADICIONAL

    @property
    def estado_plan(self) -> dict:
        from app.services import planes
        return planes.estado_plan(self)

    @property
    def facultades_que_restringen(self) -> list[str]:
        """Nombres de las facultades (aprobadas) que restringieron a esta
        empresa: con sus estudiantes funciona como plan tradicional. Se
        muestra como aviso en el panel de la empresa."""
        return sorted(
            r.facultad.nombre for r in self.restricciones_facultad
            if r.facultad.aprobada and not r.facultad.suspendido and not r.facultad.eliminada_en
        )

    @property
    def personaliza_perfil(self) -> bool:
        """Color, portada y fotos del perfil son del plan premium: si la
        empresa vuelve a tradicional se conservan pero no se muestran."""
        return self.plan_vigente == "premium"

    @property
    def color_publico(self):
        return self.color_perfil if self.personaliza_perfil else None

    @property
    def portada_url(self):
        if not self.personaliza_perfil:
            return None
        for i in self.imagenes:
            if i.tipo == "portada":
                return f"/empresas/{self.id}/imagenes/{i.id}"
        return None

    @property
    def fotos_urls(self) -> list[str]:
        if not self.personaliza_perfil:
            return []
        return [f"/empresas/{self.id}/imagenes/{i.id}" for i in self.imagenes if i.tipo == "foto"]

    @property
    def imagenes_perfil(self) -> list[dict]:
        """Para la propia empresa (con ids para borrar), aunque no sea premium."""
        return [
            {"id": i.id, "tipo": i.tipo, "url": f"/empresas/{self.id}/imagenes/{i.id}"}
            for i in self.imagenes
        ]

    @property
    def logo_activo(self):
        """El ArchivoLogo marcado es_activo=True, si existe (a lo sumo uno
        por empresa) — mismo patrón que Alumno.foto_activa."""
        for logo in self.logos:
            if logo.es_activo:
                return logo
        return None

    @property
    def logo_url(self):
        """URL relativa para servir el logo activo (ver `logo_activo`
        arriba) vía `GET /empresas/{id}/logo` — se usa como avatar de la
        empresa en toda la plataforma: tarjeta/detalle de oferta y "Explorar
        empresas" del lado del alumno, perfil público de la empresa, y al
        lado de su nombre en el chat (ver ConversacionResumen.otra_parte_foto
        en app/schemas/chat.py y armar_resumen_conversacion en
        app/services/chat.py). Sin autenticación, mismo nivel de exposición
        que `Alumno.foto_url`. `None` si la empresa no subió ningún logo."""
        return f"/empresas/{self.id}/logo" if self.logo_activo else None

class OfertaPasantia(Base):
    __tablename__ = "ofertas_pasantia"
    id         = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    titulo      = Column(String(200), nullable=False)
    descripcion = Column(Text,        nullable=False)
    area        = Column(String(100), nullable=True)
    porcentaje_minimo_materias = Column(Integer, nullable=True)
    promedio_minimo            = Column(Float, nullable=True)
    franja_horaria_trabajo     = Column(SAEnum(FranjaHorariaOferta), nullable=False)
    modalidad                  = Column(SAEnum(ModalidadOferta),     nullable=False)
    # Solo con modalidad híbrida (Ronda 65): "4x1" = 4 días presencial y 1
    # remoto. Opcional; ver app/services/tipo_puesto.py.
    esquema_hibrido            = Column(String(5), nullable=True)
    localidad_trabajo = Column(String(100), nullable=False)
    provincia_trabajo = Column(String(100), nullable=False, index=True)
    # Tipo de puesto y a quién va dirigida (Ronda 64, 2026-11-03, pedido de
    # Gonzalo: la plataforma deja de ser solo de pasantías). Una pasantía
    # sigue con las reglas de la Ley 26.427 (20 hs, de 2 a 12 meses, solo
    # estudiantes); part-time y full-time tienen horas/duración libres
    # dentro de un rango. Reglas en app/services/tipo_puesto.py.
    tipo_puesto = Column(String(20), nullable=False, default="pasantia", server_default="pasantia")
    dirigida_a  = Column(String(20), nullable=False, default="estudiantes", server_default="estudiantes")
    # Pasantía: horas_semanales (20). Part-time/full-time: horas_diarias
    # (Ronda 65, pedido de Gonzalo: esos puestos se publican por día).
    horas_semanales      = Column(Integer, nullable=True, default=20)
    horas_diarias        = Column(Integer, nullable=True)
    # Remuneración (2026-11-05, Ronda 71): un monto fijo (solo
    # remuneracion_mensual), un rango (remuneracion_mensual = mínimo,
    # remuneracion_maxima = máximo) o sin informar (las dos en NULL). Reglas en
    # tipo_puesto.validar_remuneracion; columna nueva en migrar_ronda71.py.
    remuneracion_mensual = Column(Float,   nullable=True)
    remuneracion_maxima  = Column(Float,   nullable=True)
    vacantes_disponibles = Column(Integer, nullable=True, default=1)
    fecha_inicio_estimada = Column(DateTime(timezone=True), nullable=True)
    duracion_meses        = Column(Integer, nullable=True)
    habilidades_deseadas   = Column(Text, nullable=True)
    # Beneficios para pasantes de ESTA búsqueda puntual (2026-08-15, ver
    # comentario en Empresa más arriba — antes vivía en el perfil de la
    # empresa, ahora es un campo más de la oferta porque puede variar de
    # una búsqueda a otra).
    beneficios              = Column(Text, nullable=True)
    # Prompt libre de la empresa describiendo el perfil de alumno que busca
    # para ESTA oferta (2026-08-15, pedido de Gonzalo). La IA lo cruza con
    # el perfil completo del alumno como un tercer criterio de afinidad de
    # texto, además de habilidades/experiencia — ver
    # app/services/matcheabilidad.py (_SYSTEM_PROMPT, _entradas_texto) y
    # peso_perfil_buscado más abajo. Alimenta el prompt de IA igual que
    # habilidades_deseadas, por eso también dispara recálculo al editarse
    # (ver _CAMPOS_OFERTA_QUE_DISPARAN_RECALCULO en app/routers/empresas.py).
    prompt_perfil_buscado   = Column(Text, nullable=True)
    anio_carrera_minimo    = Column(Integer, nullable=True)
    fecha_egreso_tipo        = Column(SAEnum(TipoFechaEgreso), nullable=True)
    fecha_egreso_referencia  = Column(DateTime(timezone=True), nullable=True)

    # Filtros "duros": la empresa marca cuáles de estos campos opcionales son
    # excluyentes. Si un campo está marcado como filtro duro (True) y tiene un
    # valor cargado, el alumno que no lo cumple queda directamente afuera de la
    # lista de candidatos de esta oferta (no se le muestra a la empresa). Si no
    # está marcado, el campo es solo informativo/orientativo (no excluye a nadie
    # todavía — más adelante alimenta el cálculo de matcheabilidad con IA). La
    # carrera aceptada (OfertaCarrera) no tiene flag: siempre es un requisito
    # excluyente, porque la oferta se publica específicamente para esas carreras.
    filtro_duro_porcentaje_minimo    = Column(Boolean, nullable=False, default=False)
    filtro_duro_promedio_minimo      = Column(Boolean, nullable=False, default=False)
    filtro_duro_anio_carrera_minimo  = Column(Boolean, nullable=False, default=False)
    filtro_duro_franja_horaria       = Column(Boolean, nullable=False, default=False)
    filtro_duro_modalidad            = Column(Boolean, nullable=False, default=False)
    filtro_duro_fecha_egreso         = Column(Boolean, nullable=False, default=False)
    # Deprecada (2026-09-17, pedido de Gonzalo): "fecha_inicio_estimada" pasa
    # a ser puramente orientativa para el alumno, ya no filtra candidatos.
    # Columna dejada en la base sin uso para no romper filas viejas ni forzar
    # una migración destructiva — no se lee ni se escribe desde código nuevo.
    filtro_duro_disponible_desde     = Column(Boolean, nullable=False, default=False)

    # Pesos del score de matcheabilidad IA para ESTA oferta en particular
    # (ver diseno-matcheabilidad-ia.md en el proyecto y
    # app/services/matcheabilidad.py). No hace falta que sumen 100: se toman
    # como "importancia relativa" y se normalizan al combinar los subscores,
    # así la empresa puede pensarlo como sliders sueltos sin tener que hacer
    # la cuenta. Default 25/20/20/20/15 (Ronda 52, 2026-09-15, pedido de
    # Gonzalo: separar "Perfil + Experiencia laboral" en dos sliders propios
    # y sumar "Habilidades blandas" como quinto criterio — antes eran 4
    # sliders con default 25/30/20/25, ver Ronda 35 más abajo). Una oferta ya
    # publicada ANTES de la Ronda 52 no tiene este quinto peso seteado a mano
    # por la empresa — queda con el default de la migración
    # (migrar_ronda52.py) hasta que la reedite, momento en el que "Guardar
    # cambios" la va a obligar a volver a sumar 100 entre los 5 sliders. La
    # columna vieja `peso_disponibilidad` puede seguir existiendo en una base
    # ya migrada (no se dropea, mismo criterio que `empresas.beneficios` —
    # ver Empresa más arriba) pero el modelo ya no la lee ni la escribe.
    peso_habilidades    = Column(Integer, nullable=False, default=25, comment="Afinidad entre habilidades_deseadas y las habilidades TÉCNICAS/duras del alumno (IA).")
    # Ronda 52: ahora también incorpora la preferencia de
    # "experiencia_laboral_deseada_modo/_detalle" de más abajo (antes sumaba
    # al criterio de IA "perfil_buscado" — se movió acá porque es,
    # literalmente, sobre experiencia laboral, no sobre el perfil general).
    peso_experiencia    = Column(Integer, nullable=False, default=20, comment="Afinidad entre título/descripción/área (+ experiencia_laboral_deseada) y la experiencia laboral del alumno (IA).")
    peso_academico      = Column(Integer, nullable=False, default=20, comment="Qué tan por encima de promedio_minimo/porcentaje_minimo_materias está el alumno (regla, sin IA).")
    # Ronda 52 (2026-09-15): habilidades BLANDAS del alumno (comunicación,
    # trabajo en equipo, liderazgo, proactividad, etc.), a partir de su
    # presentación personal/intereses/otras experiencias — antes mezcladas,
    # sin criterio propio, dentro de "experiencia" (ver
    # app/services/matcheabilidad.py, _SYSTEM_PROMPT).
    peso_habilidades_blandas = Column(Integer, nullable=False, default=15, comment="Afinidad de habilidades BLANDAS del alumno con el puesto (IA).")
    # Afinidad entre prompt_perfil_buscado (arriba) y el perfil GENERAL del
    # alumno (carrera, educación, proyectos destacados, trayectoria) — Ronda
    # 34, 2026-08-15, pedido de Gonzalo; acotado a esto solo desde la Ronda
    # 52 (antes también sumaba la preferencia de experiencia laboral previa,
    # ver peso_experiencia arriba). Si la empresa no cargó el prompt, este
    # subscore queda en None y se renormaliza como cualquier otro criterio
    # sin dato (ver _combinar_subscores en app/services/matcheabilidad.py).
    peso_perfil_buscado = Column(Integer, nullable=False, default=20, comment="Afinidad entre prompt_perfil_buscado y el perfil general del alumno (IA).")

    # Experiencia laboral previa deseada (auditoría 2026-08-27, pedido de
    # Gonzalo) — se suma al criterio de IA "experiencia" de arriba (ver
    # app/services/matcheabilidad.py; hasta la Ronda 52 se sumaba a
    # "perfil_buscado", que en el frontend se presentaba como "Perfil +
    # Experiencia laboral" — ver peso_experiencia/peso_perfil_buscado más
    # arriba). INDIFERENTE (default) no afecta el score; SI/NO sí, y con SI
    # se puede describir en texto libre qué tipo de experiencia se busca
    # (experiencia_laboral_deseada_detalle, queda en None si el modo no es
    # SI).
    experiencia_laboral_deseada_modo = Column(
        SAEnum(ExperienciaLaboralDeseadaModo), nullable=False, default=ExperienciaLaboralDeseadaModo.INDIFERENTE,
    )
    experiencia_laboral_deseada_detalle = Column(Text, nullable=True)

    # Carta de presentación (2026-08-13, pedido de Gonzalo — ver
    # claude/diseno-filtros-alumno.md): la empresa elige, por oferta, si el
    # alumno puede/debe adjuntar una carta al marcar interés. El texto en sí
    # no se guarda acá — queda en InteraccionMatch.carta_presentacion (una
    # por alumno/oferta), ver app/models/interacciones.py.
    carta_presentacion_modo = Column(SAEnum(CartaPresentacionModo), nullable=False, default=CartaPresentacionModo.NO_INCLUIDA)
    # Preguntas propias al aplicar (Ronda 94): hasta 3, lista de
    # {id, texto, tipo: "si_no"|"texto", esperada: "si"|"no"|None}. NULL o []
    # = sin preguntas. Ver app/services/preguntas.py.
    preguntas_aplicar = Column(JSON_COMPARABLE, nullable=True)

    estado = Column(SAEnum(EstadoOferta), nullable=False, default=EstadoOferta.ACTIVA, index=True)
    total_vistas      = Column(Integer, nullable=False, default=0)
    total_interesados = Column(Integer, nullable=False, default=0)
    total_descartados = Column(Integer, nullable=False, default=0)
    fecha_publicacion    = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    fecha_cierre         = Column(DateTime(timezone=True), nullable=True)
    ultima_actualizacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # Cuándo la empresa cambió `estado` por última vez (2026-08-13, pedido de
    # Gonzalo: tanto la empresa como el alumno tienen que poder ver esta
    # fecha — ver claude/diseno-filtros-alumno.md). Distinto de
    # `ultima_actualizacion` (que se toca en cualquier edición de la oferta,
    # no solo en cambios de estado) y de `fecha_cierre` (que solo trackea
    # transiciones ACTIVA->no-ACTIVA para el barrido de 30 días, ver arriba).
    # Se setea en cambiar_estado_oferta, en app/routers/empresas.py, solo
    # cuando el estado realmente cambia. `None` = nunca cambió de estado
    # desde que se publicó.
    fecha_ultimo_cambio_estado = Column(DateTime(timezone=True), nullable=True)
    # Anti-ghosting (Ronda 74, migrar_ronda74.py, ver app/services/postulaciones.py).
    # mostrar_avance: el rookee ve "Vista"/"En evaluación"; desde el 2026-11-20 las
    # búsquedas nuevas lo traen prendido y la empresa lo apaga si quiere (decisión
    # de Gonzalo; antes arrancaba apagado y nadie lo prendía). El default de la
    # columna en Postgres sigue en false: el ORM siempre manda el valor. ultima_actividad_empresa:
    # de ahí sale "¿sigue vigente?". contratacion_tipo: lo que respondió al marcarla
    # cubierta (rookee | externo | no_informa; a quién, en `contrataciones`).
    mostrar_avance = Column(Boolean, nullable=False, default=True, server_default='false')
    ultima_actividad_empresa = Column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc))
    pausada_por_vencimiento = Column(Boolean, nullable=False, default=False, server_default='false')
    # Quién del equipo está a cargo (Ronda 99, 2026-11-24): id de UsuarioEmpresa
    # sin FK. Le llegan los recordatorios de esta búsqueda ("sin revisar", "sin
    # movimiento", "¿sigue vigente?"); NULL o alguien que ya no está = a todos.
    # En un programa vale lo mismo para el programa y sus perfiles.
    responsable_id = Column(Integer, nullable=True, index=True)
    contratacion_tipo = Column(String(20), nullable=True)
    # Búsqueda paga (Ronda 87, ver app/services/planes.py): "gratis" | "paga" |
    # "pendiente" (paga pedida, esperando que la active la administración; no la
    # ven los rookees). NULL = búsqueda de antes de la Ronda 87: sigue el plan de
    # la empresa y no vence. `vence_el`: 60 días desde que se publicó o activó
    # (más las renovaciones); al vencer se pausa y a los 7 días se cierra.
    plan_busqueda = Column(String(12), nullable=True)
    vence_el = Column(DateTime(timezone=True), nullable=True)
    # Publicada con la primera búsqueda paga de regalo (Ronda 100).
    de_regalo = Column(Boolean, nullable=False, default=False, server_default="false")
    # Programa de pasantías (Ronda 89, ver app/services/programa.py): el
    # programa es una búsqueda (`es_programa`) que ven los rookees, con varios
    # perfiles adentro. Cada perfil es otra OfertaPasantia (`programa_id` =
    # el programa, `nombre_perfil`) con sus propios requisitos, que la empresa
    # revisa como una búsqueda más y que el rookee nunca ve suelta.
    es_programa = Column(Boolean, nullable=False, default=False, server_default='false')
    programa_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=True, index=True)
    nombre_perfil = Column(String(120), nullable=True)
    # Qué va a hacer quien entre en este perfil (Ronda 91, 2026-11-19): la
    # descripción es del programa; esto es lo propio de cada perfil.
    tareas_perfil = Column(Text, nullable=True)
    __table_args__ = (
        CheckConstraint(
            "porcentaje_minimo_materias IS NULL OR (porcentaje_minimo_materias >= 0 AND porcentaje_minimo_materias < 100 AND porcentaje_minimo_materias % 5 = 0)",
            name="ck_oferta_porcentaje_valido",
        ),
        CheckConstraint("promedio_minimo IS NULL OR (promedio_minimo >= 0.0 AND promedio_minimo <= 10.0)", name="ck_oferta_promedio_minimo_valido"),
        CheckConstraint("tipo_puesto IN ('pasantia', 'part_time', 'full_time')", name="ck_oferta_tipo_puesto_valido"),
        CheckConstraint("dirigida_a IN ('estudiantes', 'graduados', 'ambos')", name="ck_oferta_dirigida_a_valida"),
        # Las reglas finas por tipo de puesto (pasantía = 20 hs, etc.) viven
        # en app/services/tipo_puesto.py; acá solo los límites generales.
        CheckConstraint("horas_semanales IS NULL OR (horas_semanales >= 1 AND horas_semanales <= 48)", name="ck_oferta_horas_validas"),
        CheckConstraint("horas_diarias IS NULL OR (horas_diarias >= 1 AND horas_diarias <= 12)", name="ck_oferta_horas_diarias_validas"),
        CheckConstraint("esquema_hibrido IS NULL OR esquema_hibrido IN ('4x1', '3x2', '2x3', '1x4')", name="ck_oferta_esquema_hibrido_valido"),
        CheckConstraint("vacantes_disponibles IS NULL OR vacantes_disponibles >= 0", name="ck_oferta_vacantes_positivas"),
        CheckConstraint("duracion_meses IS NULL OR (duracion_meses >= 1 AND duracion_meses <= 60)", name="ck_oferta_duracion_valida"),
        CheckConstraint("total_vistas >= 0 AND total_interesados >= 0 AND total_descartados >= 0", name="ck_oferta_metricas_positivas"),
        CheckConstraint(
            "peso_habilidades >= 0 AND peso_experiencia >= 0 AND peso_academico >= 0 AND peso_perfil_buscado >= 0 AND peso_habilidades_blandas >= 0",
            name="ck_oferta_pesos_matcheabilidad_positivos",
        ),
    )
    empresa       = relationship("Empresa",          back_populates="ofertas")
    carreras      = relationship("OfertaCarrera",    back_populates="oferta", cascade="all, delete-orphan")
    universidades = relationship("OfertaUniversidad", back_populates="oferta", cascade="all, delete-orphan")
    interacciones = relationship("InteraccionMatch", back_populates="oferta", cascade="all, delete-orphan")
    # Shortlist de candidatos de esta oferta puntual (2026-08-14, ver
    # app/models/carpetas.py) — distinta de Empresa.carpetas.
    shortlist     = relationship("ShortlistOferta",   back_populates="oferta", cascade="all, delete-orphan")
    # Candidatos descartados por la empresa para esta oferta puntual (Ronda
    # 54, 2026-09-17, ver DescarteCandidato en app/models/carpetas.py).
    descartes     = relationship("DescarteCandidato", back_populates="oferta", cascade="all, delete-orphan")
    perfiles      = relationship(
        "OfertaPasantia", foreign_keys=[programa_id], back_populates="programa",
        cascade="all, delete-orphan", order_by="OfertaPasantia.id",
    )
    programa      = relationship("OfertaPasantia", foreign_keys=[programa_id], back_populates="perfiles", remote_side=[id])

class OfertaCarrera(Base):
    __tablename__ = "ofertas_carreras"
    id        = Column(Integer, primary_key=True, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    carrera   = Column(String(200), nullable=False, index=True)
    oferta    = relationship("OfertaPasantia", back_populates="carreras")

class OfertaUniversidad(Base):
    """Universidades aceptadas por una oferta puntual. Lista vacía = sin
    restricción (acepta alumnos de cualquier universidad). Filtro duro sin
    excepción manual, igual que carrera (no participa de ExcepcionFiltroDuro)."""
    __tablename__ = "ofertas_universidades"
    id          = Column(Integer, primary_key=True, index=True)
    oferta_id   = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    universidad = Column(String(200), nullable=False, index=True)
    oferta      = relationship("OfertaPasantia", back_populates="universidades")

class ArchivoLogo(Base):
    """Logo de la empresa como upload real (auditoría 2026-08-27, pedido de
    Gonzalo) — calcada de ArchivoFoto (app/models/alumnos.py): mismo patrón
    de storage en disco local (uploads_logos/, gitignored) y mismo concepto
    de "activo" (a lo sumo uno a la vez, el anterior queda es_activo=False
    al subir uno nuevo en vez de borrarse). Solo se aceptan imágenes
    (jpg/png), no PDF ni SVG."""
    __tablename__ = "archivos_logo"
    id                = Column(Integer, primary_key=True, index=True)
    empresa_id        = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    es_activo         = Column(Boolean, nullable=False, default=True)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    empresa = relationship("Empresa", back_populates="logos")

class RedSocialEmpresa(Base):
    """Una red social del perfil de empresa (2026-09-18, pedido de Gonzalo:
    "que las empresas pongan todas sus redes sociales", no solo LinkedIn —
    reemplaza a Empresa.linkedin_url, ver comentario ahí). Mismo patrón que
    IdiomaAlumno/HabilidadAlumno (app/models/alumnos.py): una fila por
    entrada, `orden` lo controla la empresa a mano vía "+ Agregar red"."""
    __tablename__ = "redes_sociales_empresa"
    id         = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    orden      = Column(Integer, nullable=False, default=0)
    # Para las plataformas conocidas (ver RED_SOCIAL_OPCIONES en
    # PanelEmpresa.js) se guarda la clave fija en minúscula ('instagram',
    # 'linkedin', etc.), no el nombre de fantasía — así el frontend puede
    # mapear el logo correcto sin importar mayúsculas/typos. "Otra" guarda
    # el nombre libre que haya puesto la empresa.
    plataforma = Column(String(50),  nullable=False, comment="Clave conocida ('instagram', 'linkedin', ...) o nombre libre si es 'otra'.")
    # Nombre de usuario/handle en esa red (2026-09-18, pedido de Gonzalo:
    # "faltaría agregar un campo donde la empresa completa su nombre de
    # usuario") — sólo tiene sentido para las plataformas conocidas, que
    # arman la URL final como base_url + usuario (ver PanelEmpresa.js). Para
    # "otra" queda en None: ahí la empresa carga la URL completa a mano.
    usuario    = Column(String(100), nullable=True)
    url        = Column(String(300), nullable=False)
    empresa = relationship("Empresa", back_populates="redes_sociales")


class SedeEmpresa(Base):
    """Una sede de la empresa (Ronda 82, 2026-11-10): dónde está, para el mapa
    de "Explorar empresas" del rookee. Se guarda con el patrón "borrar todo y
    volver a crear" de las redes sociales (ver app/services/sedes.py, que
    además conserva las coordenadas de las sedes que no cambiaron).

    Las coordenadas salen de Georef (app/services/geo.py) en segundo plano;
    `precision` dice de dónde: 'direccion' (la calle y altura), 'localidad'
    (el centro de la localidad) o 'provincia'. NULL = todavía sin ubicar."""
    __tablename__ = "sedes_empresa"
    id         = Column(Integer, primary_key=True, index=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    orden      = Column(Integer, nullable=False, default=0)
    principal  = Column(Boolean, nullable=False, default=False)
    # NULL solo en las sedes armadas por migrar_ronda82.py con la localidad
    # vieja: la empresa la completa la próxima vez que edita el perfil.
    direccion  = Column(String(200), nullable=True)
    localidad  = Column(String(100), nullable=False)
    provincia  = Column(String(100), nullable=False)
    latitud    = Column(Float, nullable=True)
    longitud   = Column(Float, nullable=True)
    precision  = Column(String(20), nullable=True)
    empresa = relationship("Empresa", back_populates="sedes")


class ImagenEmpresa(Base):
    """Portada (a lo sumo una) y fotos (hasta 6) del perfil que ven los
    rookees (Ronda 86, 2026-11-15). Premium. Mismo guardado en disco que
    ArchivoLogo, pero al reemplazar o borrar se borra el archivo."""
    __tablename__ = "imagenes_empresa"
    id                = Column(Integer, primary_key=True, index=True)
    empresa_id        = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    tipo              = Column(String(10), nullable=False)  # 'portada' | 'foto'
    orden             = Column(Integer, nullable=False, default=0)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    empresa = relationship("Empresa", back_populates="imagenes")


class DocumentoVerificacionEmpresa(Base):
    """Constancia de inscripción de AFIP que sube una empresa sin dominio
    propio para verificarse (Ronda 103, 2026-12-02). La revisa el admin.
    Al borrar la cuenta se borra el archivo (eliminar_cuenta)."""
    __tablename__ = "documentos_verificacion_empresa"
    id                = Column(Integer, primary_key=True, index=True)
    empresa_id        = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    empresa = relationship("Empresa", back_populates="documentos_verificacion")


ROLES_EQUIPO = ("administrador", "miembro")


class UsuarioEmpresa(Base):
    """Una persona que entra a la cuenta de una empresa (Ronda 97, 2026-11-22).
    La empresa es una sola cuenta (búsquedas, plan, perfil, chat); cada persona
    tiene su email, contraseña y MFA. El administrador además invita y saca
    gente, edita el perfil y pide búsquedas pagas.

    La sesión de empresa sigue llevando `sub` = empresa.id y suma `uid` = este
    id (ver app/auth_jwt.py), así los endpoints de empresa no cambian. El MFA
    se guarda con tipo 'empresa' y user_id = este id: migrar_ronda97.py creó
    al primer administrador de cada empresa con el MISMO id que la empresa, así
    los MFA ya configurados siguen valiendo.

    Invitado y sin entrar todavía = `password_hash` NULL y `aceptado_en` NULL.
    `invitado_en` va en el link de la invitación: reenviarla invalida el anterior."""
    __tablename__ = "usuarios_empresa"
    id            = Column(Integer, primary_key=True, index=True)
    empresa_id    = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    email         = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=True)
    google_sub    = Column(String(255), unique=True, nullable=True, index=True)
    nombre        = Column(String(100), nullable=True)
    apellido      = Column(String(100), nullable=True)
    # Qué hace en la empresa (ROLES_CONTACTO de app/schemas/auth.py), solo para mostrar.
    puesto        = Column(String(20), nullable=True)
    rol           = Column(String(15), nullable=False, default="miembro")  # ROLES_EQUIPO
    invitado_por_id = Column(Integer, ForeignKey("usuarios_empresa.id", ondelete="SET NULL"), nullable=True)
    invitado_en   = Column(DateTime(timezone=True), nullable=True)
    aceptado_en   = Column(DateTime(timezone=True), nullable=True)
    ultimo_ingreso = Column(DateTime(timezone=True), nullable=True)
    creado_en     = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    empresa = relationship("Empresa", back_populates="usuarios")

    @property
    def cuenta_id(self) -> int:
        return self.empresa_id

    @property
    def cuenta(self):
        return self.empresa

    @property
    def es_admin(self) -> bool:
        return self.rol == "administrador"

    @property
    def pendiente(self) -> bool:
        return self.aceptado_en is None

    @property
    def nombre_completo(self) -> str:
        return " ".join(p for p in (self.nombre, self.apellido) if p) or self.email
