"""Situación académica del candidato: estudiante o graduado (Ronda 65,
2026-11-03, fase 2 de la ampliación a part-time/full-time).

Un mismo modelo `Alumno` cubre a los dos (decisión de Gonzalo: no hay un
perfil "graduado" aparte). `Alumno.situacion` dice cuál es, y para un
graduado `Alumno.fecha_egreso_estimada` es la fecha REAL de egreso (para un
estudiante sigue siendo la estimada). Solo se aceptan graduados recientes:
recibidos hace ANIOS_GRADUADO_RECIENTE años o menos. Uno que se pasa de ese
plazo sigue teniendo cuenta, pero deja de aparecerle cualquier oferta (ver
app/services/tipo_puesto.py).

Para un graduado no aplican el año de carrera ni el % de materias: se
guardan como None / 100 (`normalizar_academico`), así los filtros de las
ofertas los dan por cumplidos sin casos especiales en el SQL.

La verificación es la misma que la del estudiante (EstadoVerificacionEstudiante,
informativa), pero con otro documento: título, certificado analítico o
constancia de título en trámite (DOCUMENTOS_POR_SITUACION). El email
académico ya no verifica (2026-12-02).
"""
from datetime import date

EDAD_MINIMA = 18


def validar_mayor_de_edad(nacimiento: date) -> date:
    """Rookee es solo para mayores de 18 (Términos y Política de Privacidad; la
    Ley 26.427 tampoco admite pasantes menores). Espejo en situacion.js."""
    hoy = date.today()
    edad = hoy.year - nacimiento.year - ((hoy.month, hoy.day) < (nacimiento.month, nacimiento.day))
    if edad < EDAD_MINIMA:
        raise ValueError(f"Tenés que ser mayor de {EDAD_MINIMA} años para usar rookee.")
    return nacimiento

ESTUDIANTE, GRADUADO = "estudiante", "graduado"
SITUACIONES = (ESTUDIANTE, GRADUADO)
ANIOS_GRADUADO_RECIENTE = 3

TIPOS_DOCUMENTO = {
    "constancia_alumno_regular": "Constancia de alumno regular",
    "titulo": "Título",
    "analitico": "Certificado analítico",
    "titulo_en_tramite": "Constancia de título en trámite",
}
DOCUMENTOS_POR_SITUACION = {
    ESTUDIANTE: ("constancia_alumno_regular",),
    GRADUADO: ("titulo", "analitico", "titulo_en_tramite"),
}


def limite_egreso_reciente(hoy=None):
    """Fecha de egreso más vieja que todavía cuenta como "graduado reciente".
    Desde 2026-11-27 el graduado carga solo mes y año (se guarda el día 1),
    así que el límite es el primer día del mes de hace 3 años."""
    hoy = hoy or date.today()
    return date(hoy.year - ANIOS_GRADUADO_RECIENTE, hoy.month, 1)


def es_graduado_reciente(alumno):
    """Sin fecha de finalización (es opcional desde 2026-11-27, para no frenar
    el registro de quien no la tiene a mano) cuenta como reciente."""
    if alumno.situacion != GRADUADO:
        return False
    f = alumno.fecha_egreso_estimada
    return f is None or limite_egreso_reciente() <= f <= date.today()


def validar_situacion(situacion, fecha_egreso):
    """Mensaje de error (str) o None. Para un graduado la fecha de egreso es
    opcional, pero si viene no puede ser futura y tiene que ser de los
    últimos 3 años."""
    if situacion not in SITUACIONES:
        return "Indicá si sos estudiante o graduado/a."
    if situacion == GRADUADO and fecha_egreso is not None:
        if fecha_egreso > date.today():
            return "La fecha de finalización no puede ser futura. Si todavía no te recibiste, elegí \"Estudiante\"."
        if fecha_egreso < limite_egreso_reciente():
            return f"rookee es para jóvenes profesionales: tu fecha de finalización tiene que ser de los últimos {ANIOS_GRADUADO_RECIENTE} años."
    return None


def normalizar_academico(alumno):
    """Graduado: sin año de carrera y con el 100% de las materias."""
    if alumno.situacion == GRADUADO:
        alumno.anio_carrera = None
        alumno.porcentaje_materias_aprobadas = 100.0


def limpiar_tipos_buscados(situacion, tipos):
    """Tipos de puesto que busca (Ronda 66), sin repetidos y sin pasantías
    para un graduado. Si no queda ninguno, [] (= todos)."""
    tipos = list(dict.fromkeys(tipos or []))
    if situacion == GRADUADO:
        tipos = [t for t in tipos if t != "pasantia"]
    return tipos


def estado_verificacion_inicial(situacion, email):
    """Al registrarse o cambiar de situación. Desde el 2026-12-02 el email
    académico ya no verifica: solo el documento (constancia de alumno regular
    o título), que además dice desde cuándo vale."""
    from app.models.enums import EstadoVerificacionEstudiante as EV
    return EV.SIN_VERIFICAR


# Cuánto vale cada documento desde que se emitió (2026-12-02, decisión de
# Gonzalo: la regularidad vale por el año académico). El título y el analítico
# no vencen. Si la IA no encuentra la fecha de emisión, cuenta desde que se subió.
VIGENCIA_DOCUMENTO_DIAS = {
    "constancia_alumno_regular": 365,
    "titulo_en_tramite": 365,
}
# Cuántos días antes de que venza se le avisa al rookee.
DIAS_AVISO_VENCIMIENTO_DOCUMENTO = 15


# Verificación a mano sin un documento que venza (2026-12-03, decisión de
# Gonzalo): cuando una facultad o el admin verifican a un estudiante sin
# documento (o con uno ya vencido), la verificación también vale 12 meses.
VIGENCIA_VERIFICACION_MANUAL_DIAS = 365


def vencimiento_verificacion_manual(alumno):
    """Fecha para Alumno.verificacion_manual_vence_el al verificarlo a mano, o
    None si lo respalda un documento vigente (manda su vence_el) o si es un
    profesional (recibirse no vence)."""
    from datetime import timedelta
    c = alumno.constancia_activa
    hoy = date.today()
    if c is not None and c.vence_el is not None and c.vence_el > hoy:
        return None
    if alumno.situacion == "graduado":
        return None
    return hoy + timedelta(days=VIGENCIA_VERIFICACION_MANUAL_DIAS)


def vencimiento_verificacion(alumno):
    """Hasta cuándo vale la verificación actual (date), o None si no vence."""
    from app.models.enums import EstadoVerificacionEstudiante as EV
    if alumno.estado_verificacion_estudiante == EV.VERIFICADO_MANUAL and alumno.verificacion_manual_vence_el:
        return alumno.verificacion_manual_vence_el
    c = alumno.constancia_activa
    return c.vence_el if c is not None else None


def vencimiento_documento(tipo_documento, emitido=None, subido=None):
    """Fecha (date) en que deja de valer el documento, o None si no vence."""
    from datetime import timedelta
    dias = VIGENCIA_DOCUMENTO_DIAS.get(tipo_documento)
    if dias is None:
        return None
    base = emitido or (subido.date() if hasattr(subido, "date") else subido) or date.today()
    return base + timedelta(days=dias)
