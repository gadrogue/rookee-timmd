import enum

class EstadoBusqueda(str, enum.Enum):
    ACTIVO = "activo"; PAUSADO = "pausado"; NO_DISPONIBLE = "no_disponible"

class FranjaHoraria(str, enum.Enum):
    MANANA = "MANANA"; TARDE = "TARDE"; NOCHE = "NOCHE"; FLEXIBLE = "FLEXIBLE"

class Modalidad(str, enum.Enum):
    PRESENCIAL = "presencial"; REMOTO = "remoto"; HIBRIDO = "hibrido"

class EstadoCertificado(str, enum.Enum):
    PENDIENTE = "pendiente"; SOLICITADO = "solicitado"; VERIFICADO = "verificado"; VENCIDO = "vencido"

class EstadoEmpresa(str, enum.Enum):
    ACTIVA = "activa"; SUSPENDIDA = "suspendida"; PENDIENTE_VERIFICACION = "pendiente_verificacion"

class EstadoOferta(str, enum.Enum):
    # CUBIERTA: nuevo (2026-08-13, pedido de Gonzalo) — la empresa ya
    # seleccionó a un candidato. A diferencia de CERRADA (cierre genérico,
    # la empresa decidió no continuar por cualquier motivo), CUBIERTA
    # dispara una notificación específica a los interesados avisando que
    # se eligió a otro candidato (ver cambiar_estado_oferta en
    # app/routers/empresas.py). Ninguno de los tres estados no-ACTIVA
    # (PAUSADA/CERRADA/CUBIERTA) le aparece al alumno en "Ofertas" ni le
    # permite cambiar su interés (ver _verificar_oferta_editable) — ver
    # claude/diseno-filtros-alumno.md.
    ACTIVA = "activa"; PAUSADA = "pausada"; CERRADA = "cerrada"; CUBIERTA = "cubierta"

class ModalidadOferta(str, enum.Enum):
    PRESENCIAL = "presencial"; REMOTO = "remoto"; HIBRIDO = "hibrido"

class FranjaHorariaOferta(str, enum.Enum):
    MANANA = "MANANA"; TARDE = "TARDE"; NOCHE = "NOCHE"; FLEXIBLE = "FLEXIBLE"

class EstadoInteraccion(str, enum.Enum):
    VISTO = "visto"; INTERESADO = "interesado"; DESCARTADO = "descartado"

class TipoFechaEgreso(str, enum.Enum):
    ANTERIOR = "anterior"; POSTERIOR = "posterior"

class Genero(str, enum.Enum):
    FEMENINO = "femenino"; MASCULINO = "masculino"; NO_BINARIO = "no_binario"
    OTRO = "otro"; PREFIERO_NO_INFORMAR = "prefiero_no_informar"

class JerarquiaExperiencia(str, enum.Enum):
    # Jerarquía del puesto en una entrada de "Experiencia laboral" (2026-08-18,
    # pedido de Gonzalo — ver claude/diseno-cv-automatico.md, sección de
    # entradas estructuradas). Set completo confirmado con Gonzalo: cubre
    # desde el primer trabajo de un estudiante hasta roles directivos.
    PASANTE_TRAINEE = "pasante_trainee"; JUNIOR = "junior"; SEMI_SENIOR = "semi_senior"
    SENIOR = "senior"; JEFE_SUPERVISOR = "jefe_supervisor"; GERENTE_MANAGER = "gerente_manager"
    DIRECTOR = "director"; DUEÑO_EMPRENDEDOR = "dueño_emprendedor"

class NivelEstudio(str, enum.Enum):
    # Nivel de estudio de una entrada de "Educación" (2026-08-18, pedido de
    # Gonzalo). No confundir con Alumno.carrera/universidad (la carrera
    # principal en curso) — esto es para las entradas complementarias:
    # secundario, cursos, posgrados, carreras previas, etc.
    SECUNDARIO = "secundario"; TERCIARIO = "terciario"; UNIVERSITARIO = "universitario"
    POSGRADO_MAESTRIA = "posgrado_maestria"; DOCTORADO = "doctorado"; CURSO_CERTIFICACION = "curso_certificacion"

class EstadoEstudio(str, enum.Enum):
    # Estado de una entrada de "Educación" (2026-08-18, pedido de Gonzalo).
    EN_CURSO = "en_curso"; COMPLETO = "completo"; INCOMPLETO = "incompleto"

class NivelIdioma(str, enum.Enum):
    # Nivel general de fluidez de un idioma en una entrada de "Idiomas"
    # (2026-08-19, pedido de Gonzalo: "que cada idioma que agregas, al lado
    # haya una lista desplegable con el nivel de fluidez tanto oral como
    # escrito" — confirmado con Gonzalo que es UN SOLO nivel general por
    # idioma, cubriendo oral y escrito juntos, no dos desplegables
    # separados. Ver claude/diseno-cv-automatico.md.
    BASICO = "basico"; INTERMEDIO = "intermedio"; AVANZADO = "avanzado"
    FLUIDO = "fluido"; MUY_FLUIDO = "muy_fluido"; NATIVO = "nativo"

class CartaPresentacionModo(str, enum.Enum):
    # Configuración por oferta (2026-08-13, pedido de Gonzalo — ver
    # claude/diseno-filtros-alumno.md) de si el alumno puede/debe adjuntar
    # una carta de presentación al marcar interés en esa oferta puntual.
    # NO_INCLUIDA: no se le muestra el campo al alumno. OPTATIVA: se le
    # muestra pero puede dejarlo vacío. OBLIGATORIA: no puede marcar interés
    # sin cargar texto — ver marcar_interes en app/routers/alumnos.py.
    NO_INCLUIDA = "no_incluida"; OPTATIVA = "optativa"; OBLIGATORIA = "obligatoria"

class EstadoVerificacionEstudiante(str, enum.Enum):
    # Verificación de que el alumno es efectivamente un estudiante (2026-09-14,
    # pedido de Gonzalo). SIN_VERIFICAR: default, email personal sin acción
    # todavía. VERIFICADO_AUTOMATICO: el dominio del email (propio o el que
    # devolvió Google) matchea .edu.ar o DOMINIOS_INSTITUCIONALES_EXTRA (ver
    # app/services/verificacion_dominio.py) — sin intervención humana.
    # PENDIENTE_REVISION: subió una constancia de alumno regular
    # (ArchivoConstancia) y espera revisión manual. VERIFICADO_MANUAL: un
    # admin aprobó la constancia desde /admin/panel. No bloquea el uso de la
    # plataforma en ningún estado — es solo informativo (badge en el perfil).
    SIN_VERIFICAR = "sin_verificar"; VERIFICADO_AUTOMATICO = "verificado_automatico"
    PENDIENTE_REVISION = "pendiente_revision"; VERIFICADO_MANUAL = "verificado_manual"

class EstadoVerificacionEmpresa(str, enum.Enum):
    # Verificación automática de cuenta de empresa (2026-09-15, pedido de
    # Gonzalo — ver app/services/verificacion_empresa.py). Combina dos
    # señales independientes (CUIT contra el padrón de AFIP + dominio del
    # email contra el sitio web declarado), cada una guardada por separado
    # en Empresa para poder auditarlas en /admin/panel.
    # SIN_VERIFICAR: default, todavía no se corrió ninguna verificación.
    # VERIFICADO_AUTOMATICO: CUIT válido + razón social coincide + dominio
    # de email coincide con el sitio web — sin intervención humana.
    # PENDIENTE_REVISION: CUIT válido pero alguna de las otras dos señales
    # falló (o el sitio web todavía no está cargado) — ver
    # Empresa.verificacion_motivo para el detalle de qué falló.
    # RECHAZADO: el CUIT no existe o está dado de baja en el padrón de AFIP.
    # VERIFICADO_MANUAL: un admin aprobó la cuenta a mano desde /admin/panel
    # (típicamente sobre un caso PENDIENTE_REVISION o RECHAZADO que el admin
    # decide igualmente válido). No bloquea el uso de la plataforma más allá
    # del gate ya existente de Empresa.verificada (que se mantiene en sync
    # con este estado — ver _aplicar_estado_verificacion en
    # app/services/verificacion_empresa.py).
    SIN_VERIFICAR = "sin_verificar"; VERIFICADO_AUTOMATICO = "verificado_automatico"
    PENDIENTE_REVISION = "pendiente_revision"; RECHAZADO = "rechazado"; VERIFICADO_MANUAL = "verificado_manual"

class ExperienciaLaboralDeseadaModo(str, enum.Enum):
    # Configuración por oferta (auditoría 2026-08-27, pedido de Gonzalo) de
    # si la búsqueda quiere candidatos con experiencia laboral previa. SI
    # habilita un campo de texto libre (OfertaPasantia.
    # experiencia_laboral_deseada_detalle) para que la empresa describa qué
    # tipo de experiencia busca — ese texto (y el modo en sí) se suma al
    # criterio de IA "perfil_buscado" en app/services/matcheabilidad.py, que
    # del lado del frontend ahora se muestra como "Perfil + Experiencia
    # laboral". INDIFERENTE es el default: no afecta el score.
    INDIFERENTE = "indiferente"; SI = "si"; NO = "no"
