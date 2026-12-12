from datetime import datetime
from pydantic import BaseModel, field_validator
from app.models.enums import EstadoBusqueda, FranjaHoraria, Modalidad, ModalidadOferta
from app.schemas.empresas import RedSocialOutput, SedeOutput

# Ver claude/diseno-chat-empresa-alumno.md para el diseño completo.

class IniciarConversacionInput(BaseModel):
    # Oferta desde la que la empresa contacta al alumno — opcional y
    # puramente informativo (ver Conversacion.oferta_id). Si la empresa ya
    # tiene una conversación con ese alumno, este valor se ignora (no pisa
    # la referencia original).
    oferta_id: int | None = None

class EnviarMensajeInput(BaseModel):
    contenido: str
    # Respuesta a un mensaje puntual de la misma conversación (Ronda 81).
    responde_a_id: int | None = None

    @field_validator("contenido")
    @classmethod
    def val_contenido(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("El mensaje no puede estar vacío.")
        if len(v) > 4000:
            raise ValueError("El mensaje es demasiado largo (máximo 4000 caracteres).")
        return v

class EditarMensajeInput(BaseModel):
    """Body de PUT /chat/{rol}/conversaciones/{id}/mensajes/{id} (Ronda 85)."""
    contenido: str

    @field_validator("contenido")
    @classmethod
    def val_contenido(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("El mensaje no puede estar vacío.")
        if len(v) > 4000:
            raise ValueError("El mensaje es demasiado largo (máximo 4000 caracteres).")
        return v

class ContactarVariosInput(BaseModel):
    """Body de POST /chat/empresa/ofertas/{id}/contactar-varios (2026-11-09):
    un mismo mensaje para varios rookees de la preselección. "{nombre}" se
    reemplaza por el nombre de pila de cada uno (el front lo escribe así
    cuando la empresa inserta el chip de la variable)."""
    alumno_ids: list[int]
    mensaje: str

    @field_validator("alumno_ids")
    @classmethod
    def val_alumno_ids(cls, v):
        v = list(dict.fromkeys(v or []))
        if not v:
            raise ValueError("Elegí al menos un rookee.")
        if len(v) > 50:
            raise ValueError("Podés escribirles a 50 rookees por vez como máximo.")
        return v

    @field_validator("mensaje")
    @classmethod
    def val_mensaje(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("El mensaje no puede estar vacío.")
        if len(v) > 4000:
            raise ValueError("El mensaje es demasiado largo (máximo 4000 caracteres).")
        return v

class ReenviarMensajeInput(BaseModel):
    """Body de POST /chat/{rol}/mensajes/{id}/reenviar (Ronda 81): a qué
    conversaciones propias mandar una copia del mensaje."""
    conversacion_ids: list[int]

    @field_validator("conversacion_ids")
    @classmethod
    def val_ids(cls, v):
        v = list(dict.fromkeys(v or []))
        if not v:
            raise ValueError("Elegí al menos una conversación.")
        if len(v) > 20:
            raise ValueError("Podés reenviar a 20 conversaciones por vez como máximo.")
        return v

class ReportarConversacionInput(BaseModel):
    """Body de POST .../conversaciones/{id}/reportar (2026-08-23,
    "Sugerencias adicionales" del roadmap) — motivo de una lista predefinida
    (ver MOTIVOS_REPORTE_VALIDOS en app/services/chat.py) + detalle de texto
    libre opcional, mismo criterio que el motivo de descarte de un candidato
    (categorías + texto libre)."""
    motivo: str
    detalle: str | None = None

    @field_validator("motivo")
    @classmethod
    def val_motivo(cls, v):
        from app.services.chat import MOTIVOS_REPORTE_VALIDOS
        if v not in MOTIVOS_REPORTE_VALIDOS:
            raise ValueError(f"Motivo inválido. Válidos: {', '.join(MOTIVOS_REPORTE_VALIDOS)}.")
        return v

    @field_validator("detalle")
    @classmethod
    def val_detalle(cls, v):
        if v is None:
            return v
        v = v.strip()
        if not v:
            return None
        if len(v) > 1000:
            raise ValueError("El detalle es demasiado largo (máximo 1000 caracteres).")
        return v

class MensajeOutput(BaseModel):
    id: int
    remitente_tipo: str
    # None cuando `eliminado` es True (ver mensaje_a_dict en
    # app/services/chat.py) — el frontend muestra un placeholder tipo "Este
    # mensaje fue eliminado" en vez del contenido real.
    contenido: str | None
    leido: bool
    fecha_envio: datetime
    # Calculado según quién pide la lista (no es una columna) — True si el
    # remitente es el propio usuario logueado, para que el frontend pinte
    # el mensaje a la derecha/izquierda sin tener que comparar ids a mano.
    es_propio: bool
    # Adjunto opcional (2026-08-23, ver MensajeChat en app/models/chat.py) —
    # los 4 quedan en None si el mensaje no tiene archivo, o si fue eliminado.
    archivo_url: str | None = None
    archivo_nombre_original: str | None = None
    archivo_tipo_mime: str | None = None
    archivo_tamano_bytes: int | None = None
    # "Eliminar para todos" (2026-08-23) — `eliminado` es visible para
    # cualquiera de las dos partes; `eliminado_por_mi` (calculado, no
    # columna) distingue si fui yo quien lo borró, para que el frontend
    # pueda mostrar un texto ligeramente distinto ("Eliminaste este
    # mensaje" vs. "La otra parte eliminó este mensaje") si quiere.
    eliminado: bool = False
    eliminado_por_mi: bool = False
    # Ronda 81: cita del mensaje al que responde ({id, contenido, es_propio,
    # eliminado, archivo_nombre_original}) y marca de reenviado.
    responde_a: dict | None = None
    reenviado: bool = False
    # Ronda 85: "Editado" para las dos partes; `editable_hasta` solo para quien
    # lo mandó y mientras esté dentro de los 15 minutos (si no, None).
    editado: bool = False
    editado_en: datetime | None = None
    editable_hasta: datetime | None = None
    # Ronda 98, solo para la empresa: quién del equipo lo mandó ({nombre,
    # soy_yo}; None con una sola persona) y si quien mira lo puede eliminar
    # (no el de otra persona del equipo).
    autor: dict | None = None
    eliminable: bool = False
    model_config = {"from_attributes": True}

class ConversacionOutput(BaseModel):
    id: int
    mensajes: list[MensajeOutput]
    model_config = {"from_attributes": True}

class ConversacionResumen(BaseModel):
    # Un renglón de la bandeja de entrada — no trae el historial completo
    # de mensajes, solo lo necesario para listar conversaciones (ver
    # GET .../chat/conversaciones en app/routers/chat.py).
    id: int
    alumno_id: int
    empresa_id: int
    otra_parte_nombre: str
    otra_parte_subtitulo: str | None = None
    # Foto de perfil del alumno (Alumno.foto_url) o logo de la empresa
    # (Empresa.logo_url), según `viendo_como` en resumen_conversacion —
    # ambos campos ya existían en sus modelos, esto solo los expone acá
    # (auditoría 2026-08-27, ronda 7: preview de conversación estilo
    # LinkedIn con foto/logo, pedido de Gonzalo).
    otra_parte_foto: str | None = None
    # Agregado 2026-09-21 (pedido de Gonzalo: "el perfil del alumno visto
    # desde el chat tiene que ser exactamente igual al de 'detalle de
    # candidato'") — permite navegar a la página real de detalle de
    # candidato (que es por-oferta) en vez de mostrar un perfil aparte y más
    # pobre. None si la conversación no quedó asociada a ninguna oferta
    # puntual (ver Conversacion.oferta_id).
    oferta_id: int | None = None
    oferta_titulo: str | None = None
    ultimo_mensaje_contenido: str | None = None
    ultimo_mensaje_fecha: datetime | None = None
    ultimo_mensaje_es_propio: bool | None = None
    no_leidos: int
    marcada_no_leida: bool = False
    fecha_creacion: datetime
    # Bloqueo mutuo (2026-08-23, ver Conversacion.bloqueada_por) —
    # `bloqueada_por_mi` ya viene resuelto relativo a quién pide esto (ver
    # resumen_conversacion en app/services/chat.py), el frontend no tiene
    # que comparar "alumno"/"empresa" contra su propio rol.
    bloqueada: bool = False
    bloqueada_por_mi: bool = False
    # "Ya no sigo en este proceso" (Ronda 75, ver Conversacion.cerrada_por).
    cerrada: bool = False
    cerrada_por_mi: bool = False

# Perfiles "públicos" (2026-08-13, pedido de Gonzalo): se muestran al
# apretar el nombre de la otra parte dentro de un hilo de chat — ver
# GET .../chat/empresa/alumno/{id}/perfil y .../chat/alumno/empresa/{id}/perfil
# en app/routers/chat.py, que solo dejan verlos si ya existe una
# conversación entre las dos partes. Deliberadamente NO incluyen datos de
# contacto/privados (email, dni, teléfono, CUIT) — mismo criterio de
# privacidad que ya usa _detalle_candidato en app/routers/empresas.py.

class OfertaResumenPerfilOutput(BaseModel):
    # Resumen chico de una oferta, para mostrar dentro de un perfil completo
    # (2026-08-15, pedido de Gonzalo: "Ver perfil completo" en vez de un
    # cartel al apretar un nombre en el chat/una tarjeta de oferta/"Explorar
    # empresas") — no es el detalle completo de la oferta (eso ya se ve en
    # las pestañas de ofertas), solo lo suficiente para identificarla.
    id: int
    titulo: str
    # Agregado 2026-09-14 (pedido de Gonzalo: "quiero que el preview... sean
    # exactamente iguales en todos lados... incluso si se ve la oferta desde
    # el perfil de la empresa") — antes este resumen no traía descripción,
    # así que el preview acá se armaba con un layout propio en vez de
    # reusar renderPreviewOferta (PanelAlumno.js), que sí la necesita.
    descripcion: str | None
    area: str | None
    modalidad: ModalidadOferta
    localidad_trabajo: str | None
    provincia_trabajo: str | None
    remuneracion_mensual: float | None
    remuneracion_maxima: float | None = None
    # Ronda 64: tipo de puesto (pasantia/part_time/full_time) y horas.
    tipo_puesto: str = "pasantia"
    horas_semanales: int | None = None
    horas_diarias: int | None = None
    esquema_hibrido: str | None = None
    # Agregados 2026-09-14 (mismo pedido de arriba): el chip de estado acá
    # tiene que mostrar fecha de publicación + "Te interesa"/"No te
    # interesa" igual que en "Ofertas disponibles" (ver
    # formatRangoActividadChip/renderIndicadorInteres en PanelAlumno.js).
    fecha_publicacion: datetime | None = None
    estado_interaccion: str | None = None
    # Agregado 2026-09-14 (mismo pedido de arriba): hace falta para poder
    # sumar acá los botones "Me interesa"/"No me interesa" — ver
    # abrirModalCarta/abrirModalReconsiderar en PanelAlumno.js, que lo usan
    # para saber si la carta de presentación es obligatoria/optativa.
    carta_presentacion_modo: str | None = None
    # Agregados 2026-09-14 (mismo pedido): hace falta para el botón "Editar
    # motivo" cuando la oferta ya está descartada, igual que en las otras
    # pestañas (ver abrirModalEditarMotivo en PanelAlumno.js).
    motivo_descarte: str | None = None
    comentario_descarte: str | None = None
    # Agregado 2026-09-11 (pedido de Gonzalo): mismo gauge de matcheabilidad
    # que ya se ve en el header de cada tarjeta de "Ofertas disponibles" —
    # ver matching.ofertas_activas_que_aplica_en_empresa, que la calcula.
    matcheabilidad: float | None = None
    model_config = {"from_attributes": True}

class AlumnoPerfilPublicoOutput(BaseModel):
    id: int
    nombre: str
    apellido: str
    # Avatar servido por la plataforma (ver Alumno.foto_url en
    # app/models/alumnos.py) — reemplaza al viejo foto_perfil_url (link
    # plano) también en el perfil público visto desde el chat.
    foto_url: str | None
    carrera: str
    universidad: str
    localidad: str | None
    provincia: str | None
    porcentaje_materias_aprobadas: float
    promedio: float | None
    estado_busqueda: EstadoBusqueda
    franjas_disponibles: list[FranjaHoraria]
    modalidades_disponibles: list[Modalidad]
    idiomas: str | None
    habilidades: str | None
    intereses: str | None
    presentacion_personal: str | None
    experiencia_laboral: str | None
    otras_experiencias: str | None
    educacion: str | None
    proyectos_destacados: str | None
    pretension_salarial: float | None
    linkedin_url: str | None
    portfolio_url: str | None
    # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo" del lado empresa):
    # ofertas ACTIVAS de la empresa que está mirando este perfil a las que
    # el alumno aplica hoy — ver matching.ofertas_activas_que_aplica_en_empresa.
    # Solo lo llena GET /chat/empresa/alumno/{id}/perfil (el único lugar
    # donde este schema se usa en un contexto "de una empresa puntual") —
    # queda en [] en cualquier otro uso futuro de este mismo schema.
    ofertas_empresa: list[OfertaResumenPerfilOutput] = []
    model_config = {"from_attributes": True}

class EmpresaPerfilPublicoOutput(BaseModel):
    id: int
    razon_social: str
    nombre_comercial: str | None
    industria: str | None
    descripcion: str | None
    sitio_web: str | None
    logo_url: str | None
    verificada: bool
    # Campos agregados 2026-08-14 (perfil de empresa más completo, pedido de
    # Gonzalo — ver Empresa en app/models/empresas.py). Igual que el resto de
    # este schema, ninguno es un dato de contacto directo.
    localidad: str | None
    provincia: str | None
    anio_fundacion: int | None
    cantidad_empleados: str | None
    tipo_empresa: str | None
    # Redes sociales (2026-09-18, reemplaza a linkedin_url — ver
    # RedSocialEmpresa en app/models/empresas.py).
    redes_sociales: list[RedSocialOutput] = []
    # Sedes (Ronda 82), para el mapa de "Explorar empresas".
    sedes: list[SedeOutput] = []
    # Cómo la ven los rookees (Ronda 86). Color, portada y fotos solo si la
    # empresa es premium (las propiedades devuelven None/[] si no).
    frase: str | None = None
    como_es_trabajar: str | None = None
    aprende_primer_mes: str | None = None
    aprende_tres_meses: str | None = None
    aprende_al_terminar: str | None = None
    testimonio_texto: str | None = None
    testimonio_autor: str | None = None
    color_publico: str | None = None
    portada_url: str | None = None
    fotos_urls: list[str] = []
    # Búsquedas activas de la empresa en total, para decir cuántas más tiene
    # que no coinciden con el rookee (solo en el perfil completo).
    ofertas_activas_total: int = 0
    # Si la empresa tiene plan premium CON este rookee (planes.es_premium_con:
    # una facultad que la restringió la deja en tradicional). Se muestra como
    # chip en su perfil (2026-11-15, pedido de Gonzalo).
    plan_premium: bool = False
    # 2026-08-15 (pedido de Gonzalo, "Ver perfil completo" del lado alumno):
    # ofertas ACTIVAS de esta empresa a las que el alumno que pide el perfil
    # aplica hoy — ver matching.ofertas_activas_que_aplica_en_empresa. Se
    # llena en GET /chat/alumno/empresa/{id}/perfil y GET /alumnos/empresas
    # (los dos únicos lugares donde este schema se usa ya logueado como
    # alumno, así que siempre hay a quién calcularle "aplica").
    ofertas_activas: list[OfertaResumenPerfilOutput] = []
    model_config = {"from_attributes": True}
