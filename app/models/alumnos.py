from datetime import datetime, timedelta, timezone
from sqlalchemy import JSON, Column, Integer, String, Float, Boolean, DateTime, Date, Enum as SAEnum, ForeignKey, Text, CheckConstraint
from sqlalchemy.orm import relationship
from app.database import Base
from app.models.enums import (
    EstadoBusqueda, FranjaHoraria, Modalidad, EstadoCertificado, Genero,
    JerarquiaExperiencia, NivelEstudio, EstadoEstudio, NivelIdioma,
    EstadoVerificacionEstudiante,
)

class Alumno(Base):
    __tablename__ = "alumnos"
    id            = Column(Integer, primary_key=True, index=True)
    email         = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    nombre        = Column(String(100), nullable=False)
    apellido      = Column(String(100), nullable=False)
    fecha_nacimiento = Column(Date, nullable=True)
    nacionalidad  = Column(String(100), nullable=True)
    genero        = Column(SAEnum(Genero), nullable=True)
    universidad   = Column(String(200), nullable=False)
    carrera       = Column(String(200), nullable=False, index=True)
    # 'estudiante' | 'graduado' (Ronda 65). Para un graduado,
    # fecha_egreso_estimada es la fecha REAL de egreso. Ver
    # app/services/situacion.py.
    situacion     = Column(String(20), nullable=False, default="estudiante", server_default="estudiante", index=True)
    # Tipos de puesto que busca (Ronda 66), separados por coma
    # ("pasantia,part_time"). NULL = todos los que le corresponden. Se usa
    # vía la propiedad `tipos_puesto_preferidos`; filtro duro de los dos
    # lados, ver app/services/tipo_puesto.py.
    tipos_puesto_buscados = Column(String(60), nullable=True)
    año_ingreso   = Column(Integer, nullable=True)
    anio_carrera  = Column(Integer, nullable=True)
    porcentaje_materias_aprobadas = Column(Float, nullable=False, default=0.0)
    promedio      = Column(Float, nullable=True, comment="Promedio académico opcional. Visible para la empresa.")
    localidad     = Column(String(100), nullable=True)
    provincia     = Column(String(100), nullable=True, index=True)
    fecha_egreso_estimada = Column(Date, nullable=True)
    disponible_desde = Column(Date, nullable=True, comment="Desde cuándo el alumno puede empezar a trabajar. Contraparte de OfertaPasantia.fecha_inicio_estimada, ayuda al matching.")
    idiomas       = Column(Text, nullable=True, comment="Idiomas y nivel, texto libre. Sin verificación todavía.")
    habilidades   = Column(Text, nullable=True, comment="Habilidades cargadas por el alumno. Sin verificación todavía.")
    intereses     = Column(Text, nullable=True, comment="Intereses personales/profesionales del alumno, texto libre.")
    presentacion_personal = Column(Text, nullable=True, comment="Presentación personal tipo sección 'Acerca de' de un CV.")
    foto_perfil_url = Column(String(500), nullable=True, comment="URL de la foto de perfil. Por ahora se carga como link, no hay subida de archivo todavía.")
    linkedin_url  = Column(String(300), nullable=True)
    portfolio_url = Column(String(300), nullable=True, comment="Link a portfolio personal o GitHub, sobre todo relevante para carreras técnicas.")
    pretension_salarial = Column(Float, nullable=True)
    experiencia_laboral = Column(Text, nullable=True)
    otras_experiencias  = Column(Text, nullable=True, comment="Viajes, voluntariados, y otras experiencias no laborales.")
    referencias   = Column(Text, nullable=True, comment="Referencias laborales o académicas, opcional, texto libre. Sin verificación todavía.")
    # Educación (2026-08-14, pedido de Gonzalo): texto libre complementario a
    # los campos estructurados (universidad/carrera/promedio) — facultad,
    # promedio de la facultad si difiere del promedio general, colegio
    # secundario, cursos, carreras anteriores, etc. La IA lo completa al
    # analizar el CV (ver app/services/cv_parser.py), pero no reemplaza a los
    # campos estructurados existentes.
    educacion = Column(Text, nullable=True, comment="Educación complementaria en texto libre: facultad/promedio si difiere, colegio, cursos, carreras anteriores, etc.")
    # Proyectos destacados (2026-08-14, campo sugerido: suele venir en un CV y
    # hoy no se captura en ningún lado del perfil).
    proyectos_destacados = Column(Text, nullable=True, comment="Proyectos personales o académicos relevantes.")
    trabaja_actualmente = Column(Boolean, nullable=True, comment="Si el alumno está trabajando actualmente (más allá de la pasantía). Nullable = sin especificar. Campo pospuesto a propósito hasta el CV automático (ver claude/diseno-cv-automatico.md) — siempre manual, la IA no lo infiere de un CV viejo.")
    estado_busqueda = Column(SAEnum(EstadoBusqueda), nullable=False, default=EstadoBusqueda.ACTIVO, index=True)
    # Anti-ghosting (Ronda 75, ver app/services/postulaciones.py). ultima_actividad:
    # se actualiza al usar la plataforma, de a una vez por hora como máximo.
    # busqueda_pausada_auto: la pausó la tarea diaria, no el rookee; vuelve a activa
    # sola cuando entra. Si la pausó él a mano, solo la cambia él.
    ultima_actividad = Column(DateTime(timezone=True), nullable=True, default=lambda: datetime.now(timezone.utc))
    busqueda_pausada_auto = Column(Boolean, nullable=False, default=False, server_default='false')
    # Interés automático (Ronda 78, ver app/services/interes_automatico.py). Sin
    # condiciones, cuenta toda búsqueda cuyos filtros duros cumple.
    interes_auto_activo = Column(Boolean, nullable=False, default=False, server_default='false')
    interes_auto_sueldo_minimo = Column(Integer, nullable=True)
    interes_auto_matcheabilidad_minima = Column(Integer, nullable=True)
    # Listas de valores aceptados y duración máxima (Ronda 80). Lista vacía = da igual.
    interes_auto_filtros = Column(JSON, nullable=True)
    proximo_checkin = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc) + timedelta(days=90))
    fecha_ultimo_checkin = Column(DateTime(timezone=True), nullable=True)
    estado_certificado = Column(SAEnum(EstadoCertificado), nullable=False, default=EstadoCertificado.PENDIENTE)
    fecha_verificacion_certificado = Column(DateTime(timezone=True), nullable=True)
    perfil_completo = Column(Boolean, nullable=False, default=False)

    # Verificación de email: el perfil no se considera "activo" (no puede ver ofertas)
    # hasta que email_verificado sea True. En este entorno de desarrollo no hay un
    # servicio de mail conectado todavía, así que el código se imprime en la consola
    # del backend (ver app/services/verificacion.py) en vez de enviarse de verdad.
    email_verificado           = Column(Boolean, nullable=False, default=False)
    email_codigo_verificacion  = Column(String(10), nullable=True)
    email_codigo_expira        = Column(DateTime(timezone=True), nullable=True)


    # Verificación de estudiante (2026-09-14, pedido de Gonzalo — ver
    # app/services/verificacion_dominio.py y EstadoVerificacionEstudiante en
    # app/models/enums.py). No bloquea nada, es solo un badge informativo.
    estado_verificacion_estudiante = Column(
        SAEnum(EstadoVerificacionEstudiante), nullable=False,
        default=EstadoVerificacionEstudiante.SIN_VERIFICAR,
    )
    # Quién de una facultad tocó la verificación por última vez (Ronda 101):
    # la facultad, la persona del equipo (nombre en ese momento) y el estado
    # que dejó. Se muestra solo si el estado sigue siendo ese (si después la
    # cambió el admin o la IA, ya no corresponde).
    verificacion_fac_id     = Column(Integer, nullable=True)
    verificacion_fac_por    = Column(String(120), nullable=True)
    verificacion_fac_estado = Column(String(30), nullable=True)
    verificacion_fac_fecha  = Column(DateTime(timezone=True), nullable=True)
    # Hasta cuándo vale una verificación a mano (facultad o admin) que no
    # respalda un documento vigente (Ronda 104, 2026-12-03): 12 meses. La pone
    # situacion.vencimiento_verificacion_manual; la vence la tarea diaria.
    verificacion_manual_vence_el = Column(Date, nullable=True)
    # Google Sign-In (2026-09-14): 'sub' del token de Google, único por
    # cuenta de Google. Nullable — sigue existiendo el login con contraseña.
    # Si un alumno ya tenía cuenta con password y loguea con Google usando el
    # mismo email, se vincula acá en vez de crear una cuenta duplicada (ver
    # POST /auth/google/alumno en app/routers/auth.py).
    google_sub = Column(String(255), nullable=True, unique=True, index=True)

    # Suspensión por un administrador (2026-09-25, panel admin). No borra nada:
    # la cuenta no puede iniciar sesión ni usar la API hasta que se reactive.
    suspendido = Column(Boolean, nullable=False, default=False, server_default='false')
    # Papelera (2026-11-05, migrar_ronda72.py): con fecha = dada de baja por el usuario, ver app/services/cuenta.py.
    eliminada_en = Column(DateTime(timezone=True), nullable=True)
    fecha_registro  = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    ultima_actualizacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (
        CheckConstraint("porcentaje_materias_aprobadas >= 0.0 AND porcentaje_materias_aprobadas <= 100.0", name="ck_alumno_porcentaje_valido"),
        CheckConstraint("año_ingreso IS NULL OR (año_ingreso >= 1990 AND año_ingreso <= 2100)", name="ck_alumno_año_ingreso_valido"),
        CheckConstraint("anio_carrera IS NULL OR (anio_carrera >= 1 AND anio_carrera <= 10)", name="ck_alumno_anio_carrera_valido"),
        CheckConstraint("promedio IS NULL OR (promedio >= 0.0 AND promedio <= 10.0)", name="ck_alumno_promedio_valido"),
    )
    cvs              = relationship("ArchivoCV",           back_populates="alumno", cascade="all, delete-orphan")
    fotos            = relationship("ArchivoFoto",         back_populates="alumno", cascade="all, delete-orphan")
    certificados     = relationship("ArchivoCertificado",  back_populates="alumno", cascade="all, delete-orphan")
    constancias      = relationship("ArchivoConstancia",   back_populates="alumno", cascade="all, delete-orphan")
    franjas_horarias = relationship("AlumnoFranjaHoraria",  back_populates="alumno", cascade="all, delete-orphan")
    modalidades      = relationship("AlumnoModalidad",      back_populates="alumno", cascade="all, delete-orphan")
    interacciones    = relationship("InteraccionMatch",    back_populates="alumno", cascade="all, delete-orphan")
    notificaciones   = relationship("Notificacion",        back_populates="alumno", cascade="all, delete-orphan")
    # Ronda 47: dejó de ser 1 a 1 (un alumno puede guardar varios CVs en
    # paralelo, ver app/models/cv_generado.py) — la relación pasa a lista.
    cv_generados     = relationship("CVGenerado", back_populates="alumno", cascade="all, delete-orphan")
    # Entradas estructuradas de "Experiencia laboral"/"Educación"/"Otras
    # experiencias" (2026-08-18, pedido de Gonzalo — ver
    # claude/diseno-cv-automatico.md, sección de entradas estructuradas).
    # Reemplazan a los campos de texto libre `experiencia_laboral`/
    # `educacion`/`otras_experiencias` de más arriba PARA LA CARGA/EDICIÓN:
    # esos tres campos de texto se dejan sin migrar: se dejan de editar/mostrar
    # desde la UI nueva, pero no se tocan datos existentes. El orden lo
    # controla el alumno a mano (NO se ordena por fecha) — por eso
    # `order_by=orden`, y por eso el router reasigna `orden` según la
    # posición de cada entrada en la lista que manda el frontend (ver
    # actualizar_mi_perfil en app/routers/alumnos.py).
    experiencias_laborales = relationship(
        "ExperienciaLaboral", back_populates="alumno", cascade="all, delete-orphan", order_by="ExperienciaLaboral.orden",
    )
    educaciones = relationship(
        "EducacionAlumno", back_populates="alumno", cascade="all, delete-orphan", order_by="EducacionAlumno.orden",
    )
    otras_experiencias_lista = relationship(
        "OtraExperienciaAlumno", back_populates="alumno", cascade="all, delete-orphan", order_by="OtraExperienciaAlumno.orden",
    )
    # "Hobbies" (2026-09-18, pedido de Gonzalo: tarjetas repetibles después
    # de "Otras experiencias", la más simple de todas — solo título y
    # descripción, sin fechas). Mismo patrón que las de arriba.
    hobbies_lista = relationship(
        "HobbyAlumno", back_populates="alumno", cascade="all, delete-orphan", order_by="HobbyAlumno.orden",
    )
    # Entradas estructuradas de "Idiomas"/"Habilidades" (2026-08-19, pedido
    # de Gonzalo — ver claude/diseno-cv-automatico.md, sección de entradas
    # estructuradas). Mismo criterio que experiencias_laborales/educaciones/
    # otras_experiencias_lista de arriba: reemplazan a los Text libres
    # `idiomas`/`habilidades` de más arriba PARA LA CARGA/EDICIÓN — esos dos
    # campos quedan sin migrar, se dejan de editar/mostrar desde la UI
    # nueva pero no se tocan datos existentes. `orden` lo controla el
    # alumno a mano.
    idiomas_lista = relationship(
        "IdiomaAlumno", back_populates="alumno", cascade="all, delete-orphan", order_by="IdiomaAlumno.orden",
    )
    habilidades_lista = relationship(
        "HabilidadAlumno", back_populates="alumno", cascade="all, delete-orphan", order_by="HabilidadAlumno.orden",
    )

    @property
    def franjas_disponibles(self):
        """Franjas horarias en las que el alumno está disponible para trabajar
        (no en las que cursa — ver AlumnoFranjaHoraria). Selección múltiple."""
        return [fh.franja for fh in self.franjas_horarias]

    @property
    def respondio_alguna_busqueda(self):
        """Si alguna vez aplicó o descartó una búsqueda: hasta entonces, el Inicio
        le muestra la bienvenida. Se mira acá y no en su lista de búsquedas
        porque esa lista no incluye las que ya se cerraron."""
        from app.models.enums import EstadoInteraccion
        return any(i.estado in (EstadoInteraccion.INTERESADO, EstadoInteraccion.DESCARTADO) for i in self.interacciones)

    @property
    def tipos_puesto_preferidos(self):
        """Lista de tipos de puesto que busca ([] = todos). Ver
        `tipos_puesto_buscados`."""
        return [t for t in (self.tipos_puesto_buscados or "").split(",") if t]

    @tipos_puesto_preferidos.setter
    def tipos_puesto_preferidos(self, valor):
        self.tipos_puesto_buscados = ",".join(valor) if valor else None

    @property
    def modalidades_disponibles(self):
        """Modalidades de trabajo en las que el alumno está disponible (presencial/
        remoto/híbrido). Selección múltiple, mismo patrón que franjas_disponibles."""
        return [m.modalidad for m in self.modalidades]

    @property
    def cv_activo(self):
        """El ArchivoCV marcado es_activo=True, si existe (a lo sumo uno por
        alumno — ver subir_cv en app/routers/alumnos.py, que desactiva los
        anteriores al subir uno nuevo). Se usa para mostrar "CV cargado:
        <nombre>.pdf" en el panel, con opción de descargarlo de nuevo (ver
        ArchivoCVResumen en app/schemas/alumnos.py, ronda 23)."""
        for cv in self.cvs:
            if cv.es_activo:
                return cv
        return None

    @property
    def foto_activa(self):
        """Mismo patrón que cv_activo: el ArchivoFoto marcado es_activo=True,
        si existe (a lo sumo uno por alumno). Agregado en la Fase B1 del CV
        automático (ver claude/diseno-cv-automatico.md §2.3) — reemplaza a
        `foto_perfil_url` (un link, nunca un archivo real) como fuente de la
        foto que se muestra en el CV generado. `foto_perfil_url` queda como
        estaba, sin migrar: se deja de editar/mostrar desde la UI nueva, pero
        no se tocan datos existentes."""
        for foto in self.fotos:
            if foto.es_activo:
                return foto
        return None

    @property
    def foto_url(self):
        """URL relativa para servir la foto de perfil activa (ver
        `foto_activa` arriba) vía `GET /alumnos/{id}/foto`. Pasa a ser la
        fuente de la foto que se muestra en toda la plataforma (tarjeta de
        candidato, perfil público visto por una empresa, carpetas, "Editar
        perfil" del propio alumno) — no solo en el CV, que ya usaba
        `foto_activa` directamente. Sin autenticación (mismo nivel de
        exposición que ya tenía `foto_perfil_url`: un link plano, sin
        control de acceso — no es un dato más sensible que antes, solo pasa
        de "link externo pegado a mano" a "archivo real servido acá").
        `None` si el alumno no subió ninguna foto."""
        foto = self.foto_activa
        if not foto:
            return None
        from app.services.fotos import token_foto
        return f"/alumnos/{self.id}/foto?t={token_foto(self.id, foto.id)}"

    @property
    def constancia_activa(self):
        """La ArchivoConstancia más reciente, si existe. Mismo patrón que
        cv_activo/foto_activa pero sin `es_activo` (el alumno puede volver a
        subir una constancia sin que se borren los intentos previos — ver
        ArchivoConstancia). Se usa para mostrar el estado de revisión en el
        perfil y en /admin/panel."""
        if not self.constancias:
            return None
        return max(self.constancias, key=lambda c: c.fecha_subida)

    @property
    def certificado_vencido(self):
        """Sin verificar porque venció su documento (2026-12-02): el chip dice
        "Constancia vencida" en vez de "Sin certificado". Lo pone la tarea
        diaria (avisos_programados.generar_documentos_por_vencer)."""
        if self.estado_verificacion_estudiante != EstadoVerificacionEstudiante.SIN_VERIFICAR:
            return False
        hoy = datetime.now(timezone.utc).date()
        if self.verificacion_manual_vence_el is not None and self.verificacion_manual_vence_el <= hoy:
            return True
        c = self.constancia_activa
        return c is not None and c.vence_el is not None and c.vence_el <= hoy

    @property
    def verificacion_vence_el(self):
        """Hasta cuándo vale la verificación (o cuándo venció), para Mi Perfil."""
        from app.services.situacion import vencimiento_verificacion
        if self.estado_verificacion_estudiante == EstadoVerificacionEstudiante.SIN_VERIFICAR and self.certificado_vencido \
                and self.verificacion_manual_vence_el is not None:
            return self.verificacion_manual_vence_el
        return vencimiento_verificacion(self)

class AlumnoFranjaHoraria(Base):
    """Una fila por cada franja horaria en la que el alumno marcó estar disponible
    para trabajar. Reemplaza al viejo campo único `franja_horaria_cursada`: ahora
    es el alumno quien elige en qué franjas puede hacer la pasantía, en vez de que
    el sistema infiera (y potencialmente bloquee) en base a su horario de cursada."""
    __tablename__ = "alumno_franjas_horarias"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    franja    = Column(SAEnum(FranjaHoraria), nullable=False)
    alumno    = relationship("Alumno", back_populates="franjas_horarias")

class AlumnoModalidad(Base):
    """Una fila por cada modalidad de trabajo en la que el alumno marcó estar
    disponible. Reemplaza al viejo campo único `modalidad_disponible`: ahora el
    alumno puede elegir más de una (ej. presencial e híbrido), igual que ya pasa
    con las franjas horarias (AlumnoFranjaHoraria)."""
    __tablename__ = "alumno_modalidades"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    modalidad = Column(SAEnum(Modalidad), nullable=False)
    alumno    = relationship("Alumno", back_populates="modalidades")

class ExperienciaLaboral(Base):
    """Una entrada de "Experiencia laboral" del perfil (2026-08-18, pedido de
    Gonzalo — ver claude/diseno-cv-automatico.md, sección de entradas
    estructuradas). Antes era un único Text libre (Alumno.experiencia_laboral,
    que queda sin migrar); ahora el alumno carga una entrada por puesto, con
    un layout inspirado en plataformas de empleo (puesto, empresa, jerarquía,
    ubicación/industria/área, fechas, descripción), pensado para que el CV
    generado pueda mostrar cada puesto como un bullet separado en vez de un
    párrafo único (ver _texto_crudo_experiencia en app/services/cv_generador.py).
    `orden` lo controla el alumno a mano (arrastrando o con los botones ↑/↓
    del frontend) — no hay ordenamiento automático por fecha."""
    __tablename__ = "experiencias_laborales"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    orden     = Column(Integer, nullable=False, default=0)
    puesto    = Column(String(200), nullable=False, comment="Nombre del puesto/título, ej. 'Analista Jr.'")
    jerarquia = Column(SAEnum(JerarquiaExperiencia), nullable=True)
    empresa   = Column(String(200), nullable=False, comment="Nombre de la empresa o negocio.")
    pais      = Column(String(100), nullable=True)
    # Industria/área: strings libres respaldados por listas curadas del
    # frontend (INDUSTRIAS_DISPONIBLES/AREAS_DISPONIBLES en frontend/src/data/,
    # ya reutilizadas en los formularios de PanelEmpresa.js) con opción "Otra"
    # — no son Enum acá porque esas listas viven y se editan solo en el
    # frontend, mismo criterio que Alumno.nacionalidad.
    industria = Column(String(100), nullable=True, comment="Tipo de industria (lista curada + 'Otra' en el frontend, ver frontend/src/data/industrias.js).")
    area      = Column(String(100), nullable=True, comment="Área de trabajo (lista curada + 'Otra' en el frontend, ver frontend/src/data/areas.js).")
    # Subárea: texto libre a propósito (decidido con Gonzalo, 2026-08-18) —
    # no se arma una lista curada nueva para esto todavía.
    subarea   = Column(String(150), nullable=True, comment="Subárea de trabajo, texto libre.")
    mes_inicio  = Column(Integer, nullable=True, comment="1-12.")
    anio_inicio = Column(Integer, nullable=True)
    actualmente = Column(Boolean, nullable=False, default=False, comment="'Actualmente trabajo aquí' — si es True, mes_fin/anio_fin se ignoran.")
    mes_fin     = Column(Integer, nullable=True, comment="1-12. Null si actualmente=True.")
    anio_fin    = Column(Integer, nullable=True)
    descripcion = Column(Text, nullable=True, comment="Detalle del puesto, hasta 1000 caracteres (validado en el schema).")
    alumno = relationship("Alumno", back_populates="experiencias_laborales")


class EducacionAlumno(Base):
    """Una entrada de "Educación" complementaria del perfil (2026-08-18,
    pedido de Gonzalo). No reemplaza a los campos estructurados principales
    (Alumno.universidad/carrera/promedio, la carrera que el alumno cursa
    hoy) — es para lo mismo que cubría el viejo Text libre
    Alumno.educacion (que queda sin migrar): secundario, cursos, posgrados,
    carreras previas, etc., ahora una entrada por ítem en vez de un solo
    párrafo. Mismo criterio de `orden` manual que ExperienciaLaboral."""
    __tablename__ = "educaciones_alumno"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    orden     = Column(Integer, nullable=False, default=0)
    titulo    = Column(String(200), nullable=False, comment="Ej. 'Bachiller en Economía y Gestión', 'Curso de Python'.")
    pais        = Column(String(100), nullable=True)
    # Institución/área de estudio: texto libre a propósito (decidido con
    # Gonzalo, 2026-08-18) — UNIVERSIDADES_DISPONIBLES (frontend/src/data/
    # universidades.js) es una lista muy chica pensada solo para la carrera
    # principal (Alumno.universidad), no cubre colegios/institutos/cursos.
    institucion    = Column(String(200), nullable=True, comment="Institución, texto libre.")
    area_estudio   = Column(String(150), nullable=True, comment="Área de estudio, texto libre.")
    nivel_estudio  = Column(SAEnum(NivelEstudio), nullable=True)
    estado_estudio = Column(SAEnum(EstadoEstudio), nullable=True)
    mes_inicio  = Column(Integer, nullable=True)
    anio_inicio = Column(Integer, nullable=True)
    actualmente = Column(Boolean, nullable=False, default=False, comment="'Actualmente asisto' — si es True, mes_fin/anio_fin se ignoran.")
    mes_fin     = Column(Integer, nullable=True, comment="Año de finalización (o previsto). Null si actualmente=True.")
    anio_fin    = Column(Integer, nullable=True)
    descripcion = Column(Text, nullable=True, comment="Hasta 1000 caracteres (validado en el schema).")
    alumno = relationship("Alumno", back_populates="educaciones")


class OtraExperienciaAlumno(Base):
    """Una entrada de "Otras experiencias" (viajes, voluntariados, etc.),
    versión estructurada del viejo Text libre Alumno.otras_experiencias
    (que queda sin migrar). A pedido explícito de Gonzalo (2026-08-18) esta
    es la más simple de las tres: sin jerarquía/país/industria/área — solo
    título, fechas y una descripción a desarrollar."""
    __tablename__ = "otras_experiencias_alumno"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    orden     = Column(Integer, nullable=False, default=0)
    titulo    = Column(String(200), nullable=False, comment="Título/nombre de la experiencia.")
    mes_inicio  = Column(Integer, nullable=True)
    anio_inicio = Column(Integer, nullable=True)
    # "actualmente" (2026-09-18, pedido de Gonzalo: "una cajita que diga
    # 'actual', la cual en caso de seleccionarla desaparece la fecha de
    # fin") — falta desde el 2026-08-18, mismo campo/comportamiento que
    # ExperienciaLaboral.actualmente/EducacionAlumno.actualmente de arriba.
    # Requiere migración manual en una base ya existente (ver migrar_ronda56.py).
    actualmente = Column(Boolean, nullable=False, default=False, comment="'Actual' — si es True, mes_fin/anio_fin se ignoran.")
    mes_fin     = Column(Integer, nullable=True)
    anio_fin    = Column(Integer, nullable=True)
    descripcion = Column(Text, nullable=True, comment="Hasta 1000 caracteres (validado en el schema).")
    alumno = relationship("Alumno", back_populates="otras_experiencias_lista")


class HobbyAlumno(Base):
    """Una entrada de "Hobbies" del perfil (2026-09-18, pedido de Gonzalo:
    sección nueva después de "Otras experiencias", la más simple de todas
    las entradas estructuradas — solo título y descripción, sin fechas).
    Mismo patrón "borrar todo y volver a crear" que el resto (ver
    actualizar_mi_perfil en app/routers/alumnos.py)."""
    __tablename__ = "hobbies_alumno"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    orden     = Column(Integer, nullable=False, default=0)
    titulo    = Column(String(200), nullable=False, comment="Título/nombre del hobby.")
    descripcion = Column(Text, nullable=True, comment="Hasta 1000 caracteres (validado en el schema).")
    alumno = relationship("Alumno", back_populates="hobbies_lista")


class IdiomaAlumno(Base):
    """Una entrada de "Idiomas" del perfil (2026-08-19, pedido de Gonzalo —
    ver claude/diseno-cv-automatico.md, sección de entradas estructuradas).
    Reemplaza al viejo Text libre Alumno.idiomas (que queda sin migrar,
    mismo criterio que experiencia_laboral/educacion/otras_experiencias
    desde el 2026-08-18) para la carga/edición: el alumno agrega un idioma
    por vez, con un nivel de fluidez general (oral + escrito juntos,
    confirmado con Gonzalo — no dos desplegables separados). `orden` lo
    controla el alumno a mano, mismo patrón que las otras entradas
    estructuradas."""
    __tablename__ = "idiomas_alumno"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    orden     = Column(Integer, nullable=False, default=0)
    idioma    = Column(String(100), nullable=False, comment="Nombre del idioma, ej. 'Inglés'.")
    nivel     = Column(SAEnum(NivelIdioma), nullable=True)
    alumno = relationship("Alumno", back_populates="idiomas_lista")


class HabilidadAlumno(Base):
    """Una entrada de "Habilidades" del perfil (2026-08-19, pedido de
    Gonzalo: "que se separen en bullet points, por que sino despues en el
    armado del cv queda feo"). Reemplaza al viejo Text libre
    Alumno.habilidades (que queda sin migrar) para la carga/edición — a
    diferencia de ExperienciaLaboral/EducacionAlumno/OtraExperienciaAlumno,
    es la más simple de todas las entradas estructuradas (confirmado con
    Gonzalo, "Lista simple de habilidades"): un solo campo de texto por
    habilidad, sin fechas ni descripción."""
    __tablename__ = "habilidades_alumno"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    orden     = Column(Integer, nullable=False, default=0)
    habilidad = Column(String(150), nullable=False, comment="Una habilidad puntual, ej. 'Manejo de paquete Office'.")
    alumno = relationship("Alumno", back_populates="habilidades_lista")


class ArchivoCV(Base):
    __tablename__ = "archivos_cv"
    id                = Column(Integer, primary_key=True, index=True)
    alumno_id         = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    es_activo         = Column(Boolean, nullable=False, default=True)
    ia_procesado          = Column(Boolean, nullable=False, default=False)
    ia_resumen_extraido   = Column(Text, nullable=True)
    ia_skills_detectadas  = Column(Text, nullable=True)
    ia_score_completitud  = Column(Float, nullable=True)
    ia_fecha_procesamiento = Column(DateTime(timezone=True), nullable=True)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    alumno = relationship("Alumno", back_populates="cvs")

class ArchivoFoto(Base):
    """Foto de perfil como upload real (Fase B1 del CV automático, ver
    claude/diseno-cv-automatico.md §2.3) — calcada de ArchivoCV: mismo
    patrón de storage en disco local (uploads_fotos/, gitignored) y mismo
    concepto de "activa" (a lo sumo una a la vez, la anterior queda
    es_activo=False al subir una nueva en vez de borrarse). Se usa como
    fuente de la foto en el CV generado (app/services/cv_render.py); a
    diferencia de ArchivoCV, acá solo se aceptan imágenes (jpg/png), no PDF."""
    __tablename__ = "archivos_foto"
    id                = Column(Integer, primary_key=True, index=True)
    alumno_id         = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    es_activo         = Column(Boolean, nullable=False, default=True)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    alumno = relationship("Alumno", back_populates="fotos")

class ArchivoCertificado(Base):
    """PDF de un certificado (idioma, curso, habilidad, etc.) que el alumno
    sube para respaldar lo que declaró en `idiomas`/`habilidades` (ver
    claude/roadmap-pendientes.md, sección "Verificación de idiomas/
    habilidades vía certificados", pedido de Gonzalo del 2026-08-13).
    A diferencia de ArchivoCV (uno solo "activo" a la vez), acá el alumno
    puede tener varios certificados al mismo tiempo — no hay concepto de
    "activo", todos los que suba quedan visibles hasta que los borre.
    Visible para el propio alumno (subir/descargar/borrar los suyos) y para
    cualquier empresa que lo tenga como candidato en alguna de sus ofertas
    (solo descargar, ver app/routers/empresas.py). Mismo patrón de storage
    que ArchivoCV: PDF en disco, gitignored (ver DIRECTORIO_CERTIFICADOS en
    app/routers/alumnos.py)."""
    __tablename__ = "archivos_certificado"
    id                = Column(Integer, primary_key=True, index=True)
    alumno_id         = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    titulo            = Column(String(150), nullable=True, comment="Descripción corta que carga el alumno, ej. 'Inglés - First Certificate (FCE)'. Opcional — si no se carga, se muestra el nombre del archivo.")
    # 'idioma' | 'habilidad' (2026-09-19, pedido de Gonzalo): decide en cuál
    # de los dos campos del perfil aparece el certificado (junto a los
    # idiomas o junto a las habilidades). NULL = certificados anteriores a
    # esta ronda, que el frontend trata como 'habilidad'. Ver migrar_ronda58.py.
    tipo              = Column(String(20), nullable=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    alumno = relationship("Alumno", back_populates="certificados")

class ArchivoConstancia(Base):
    """PDF/imagen de constancia de alumno regular, fallback de verificación
    de estudiante para emails personales (2026-09-14, pedido de Gonzalo —
    ver EstadoVerificacionEstudiante en app/models/enums.py). Mismo patrón
    que ArchivoCertificado: sin `es_activo`, el alumno puede volver a subir
    si la primera constancia fue rechazada/venció, todos los intentos quedan
    visibles para revisión manual (ver `constancia_activa` en Alumno, que
    toma la más reciente). Subir una constancia nueva deja
    estado_verificacion_estudiante en PENDIENTE_REVISION (ver POST
    /alumnos/constancia en app/routers/alumnos.py) — no autoverifica, un
    admin la revisa a mano desde /admin/panel."""
    __tablename__ = "archivos_constancia"
    id                = Column(Integer, primary_key=True, index=True)
    alumno_id         = Column(Integer, ForeignKey("alumnos.id", ondelete="CASCADE"), nullable=False, index=True)
    nombre_original   = Column(String(255), nullable=False)
    nombre_almacenado = Column(String(255), nullable=False, unique=True)
    ruta_archivo      = Column(String(500), nullable=False)
    tamaño_bytes      = Column(Integer, nullable=False)
    fecha_subida = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    # Qué documento es (Ronda 65): constancia de alumno regular para un
    # estudiante; título, analítico o título en trámite para un graduado
    # (ver TIPOS_DOCUMENTO en app/services/situacion.py). Las filas viejas
    # son constancias de alumno regular.
    tipo_documento = Column(String(40), nullable=False, default="constancia_alumno_regular", server_default="constancia_alumno_regular")
    # Pre-revisión con IA (Ronda 65, ver app/services/revision_documentos.py):
    # 'aprobado' (verificó sola), 'a_revisar' (algo no cierra: queda para el
    # admin o la facultad, con el motivo en revision_ia_detalle) o
    # 'no_procesado' (sin IA configurada, archivo ilegible, error).
    # None = todavía corriendo.
    revision_ia_estado  = Column(String(20), nullable=True)
    revision_ia_detalle = Column(Text, nullable=True)
    revision_ia_fecha   = Column(DateTime(timezone=True), nullable=True)
    # Hasta cuándo vale (2026-12-02, migrar_ronda102.py): fecha de emisión (si
    # la IA la encontró) o de subida + VIGENCIA_DOCUMENTO_DIAS de
    # app/services/situacion.py. NULL = no vence (título, analítico).
    vence_el = Column(Date, nullable=True)
    alumno = relationship("Alumno", back_populates="constancias")
