"""Tipo de puesto de una oferta y a quién va dirigida (Ronda 64, 2026-11-03).

La plataforma pasó de cubrir solo pasantías a cubrir también puestos
part-time y full-time para estudiantes y graduados recientes. Las reglas:

  - Pasantía (Ley 26.427, art. 13): 20 hs SEMANALES, duración de 2 a 12
    meses (o sin especificar; se puede renovar hasta 6 meses más, con un
    acuerdo nuevo) y SOLO para estudiantes — un graduado no puede hacer una
    pasantía.
  - Part-time / full-time: se publican en horas POR DÍA (Ronda 65, pedido
    de Gonzalo), entre HORAS_DIARIAS_PART_TIME / HORAS_DIARIAS_FULL_TIME;
    duración opcional (None = por tiempo indeterminado) entre 1 y
    DURACION_MAXIMA meses; dirigidas a estudiantes, graduados o ambos.
  - Modalidad híbrida: opcionalmente, cuántos días presencial x cuántos
    remoto (ESQUEMAS_HIBRIDOS, Ronda 65). Con otra modalidad queda vacío.

`normalizar_y_validar` se usa en el publish (PublicarOfertaInput) y en la
edición (editar_oferta, sobre el estado final de la oferta, porque el
payload puede cambiar el tipo sin tocar las horas o al revés). Los mismos
límites están en frontend/src/tipoPuesto.js.
"""
from datetime import date

from sqlalchemy import and_, false, or_

from app.services.situacion import ESTUDIANTE, GRADUADO, es_graduado_reciente, limite_egreso_reciente

PASANTIA, PART_TIME, FULL_TIME = "pasantia", "part_time", "full_time"
TIPOS_PUESTO = (PASANTIA, PART_TIME, FULL_TIME)

ESTUDIANTES, GRADUADOS, AMBOS = "estudiantes", "graduados", "ambos"
DIRIGIDA_A = (ESTUDIANTES, GRADUADOS, AMBOS)

HORAS_PASANTIA = 20
HORAS_DIARIAS_PART_TIME = (1, 6)
HORAS_DIARIAS_FULL_TIME = (7, 9)
DURACION_PASANTIA = (2, 12)
DURACION_MAXIMA = 60

# "4x1" = 4 días presencial y 1 remoto.
ESQUEMAS_HIBRIDOS = ("4x1", "3x2", "2x3", "1x4")


def normalizar_y_validar(o):
    """`o` es un PublicarOfertaInput o una OfertaPasantia (mismos nombres de
    atributo). Limpia los campos que no aplican al tipo de puesto/modalidad
    (horas semanales fuera de pasantía, horas por día en pasantía, esquema
    híbrido fuera de híbrido) y devuelve el mensaje de error (str) si la
    combinación no es válida, o None si está todo bien."""
    error = validar_remuneracion(o)
    if error:
        return error
    modalidad = getattr(o.modalidad, "value", o.modalidad)
    if modalidad != "hibrido":
        o.esquema_hibrido = None
    elif o.esquema_hibrido is not None and o.esquema_hibrido not in ESQUEMAS_HIBRIDOS:
        return "Esquema híbrido inválido."
    if o.tipo_puesto not in TIPOS_PUESTO:
        return "Tipo de puesto inválido."
    if o.dirigida_a not in DIRIGIDA_A:
        return "Indicá si la búsqueda está dirigida a estudiantes, graduados o ambos."
    if o.tipo_puesto == PASANTIA:
        o.horas_diarias = None
        if o.dirigida_a != ESTUDIANTES:
            return "Las pasantías son solo para estudiantes (Ley de Pasantías)."
        if o.horas_semanales != HORAS_PASANTIA:
            return "Las pasantías son de 20 horas semanales (Ley de Pasantías)."
        if o.duracion_meses is not None and not (DURACION_PASANTIA[0] <= o.duracion_meses <= DURACION_PASANTIA[1]):
            return "Una pasantía dura de 2 a 12 meses (Ley de Pasantías). Después se puede renovar hasta 6 meses más, con un acuerdo nuevo."
        return None
    o.horas_semanales = None
    minimo, maximo = HORAS_DIARIAS_PART_TIME if o.tipo_puesto == PART_TIME else HORAS_DIARIAS_FULL_TIME
    nombre = "part-time" if o.tipo_puesto == PART_TIME else "full-time"
    if o.horas_diarias is None or not (minimo <= o.horas_diarias <= maximo):
        return f"Un puesto {nombre} tiene que ser de entre {minimo} y {maximo} horas por día."
    if o.duracion_meses is not None and not (1 <= o.duracion_meses <= DURACION_MAXIMA):
        return f"La duración debe estar entre 1 y {DURACION_MAXIMA} meses (o dejarla vacía si es por tiempo indeterminado)."
    return None


def validar_remuneracion(o):
    """Remuneración de la oferta (Ronda 71): monto fijo (solo
    remuneracion_mensual), rango (remuneracion_mensual = mínimo y
    remuneracion_maxima = máximo) o sin informar (las dos vacías). Un monto
    en 0 cuenta como sin informar."""
    minimo = getattr(o, "remuneracion_mensual", None)
    maximo = getattr(o, "remuneracion_maxima", None)
    if minimo is not None and minimo < 0 or maximo is not None and maximo < 0:
        return "La remuneración no puede ser negativa."
    if not minimo:
        o.remuneracion_mensual = None
    if not maximo:
        o.remuneracion_maxima = None
        return None
    if not minimo:
        return "Para un rango de remuneración indicá el monto mínimo y el máximo."
    if maximo <= minimo:
        return "En el rango de remuneración, el máximo tiene que ser mayor que el mínimo."
    return None


def remuneracion_de_referencia(minimo, maximo):
    """Un solo número para comparar ofertas (estadísticas del mercado): el
    monto fijo, o el punto medio del rango."""
    if not minimo:
        return None
    return (minimo + maximo) / 2 if maximo else minimo


# --- A quién va dirigida (estudiantes / graduados recientes) ---------------
# Ver app/services/situacion.py: un graduado de hace más de 3 años no entra
# en ninguna búsqueda.
def dirigidas_al_alumno(alumno):
    """Valores de `OfertaPasantia.dirigida_a` que incluyen a este alumno."""
    if alumno.situacion == GRADUADO:
        return (GRADUADOS, AMBOS) if es_graduado_reciente(alumno) else ()
    return (ESTUDIANTES, AMBOS)


def tipos_buscados(alumno):
    """Tipos de puesto que el alumno busca (Ronda 66): los que marcó, o
    todos si no marcó ninguno; un graduado nunca pasantías."""
    tipos = [t for t in TIPOS_PUESTO if t in (alumno.tipos_puesto_preferidos or TIPOS_PUESTO)]
    if alumno.situacion == GRADUADO:
        tipos = [t for t in tipos if t != PASANTIA]
    return tipos


def oferta_dirigida_al_alumno(alumno, oferta):
    """La oferta incluye al alumno (estudiante/graduado) y es de un tipo de
    puesto que busca."""
    return oferta.dirigida_a in dirigidas_al_alumno(alumno) and oferta.tipo_puesto in tipos_buscados(alumno)


def filtrar_alumnos_por_dirigida(query_alumnos, oferta):
    """Acota una query de Alumno a los que entran en `oferta.dirigida_a` y
    buscan este tipo de puesto (filtro duro sin excepción, como
    carrera/universidad)."""
    from app.models.alumnos import Alumno
    query_alumnos = query_alumnos.filter(or_(
        Alumno.tipos_puesto_buscados.is_(None), Alumno.tipos_puesto_buscados.like(f"%{oferta.tipo_puesto}%"),
    ))
    # Sin fecha de finalización (opcional desde 2026-11-27) cuenta como
    # reciente, igual que es_graduado_reciente.
    graduado_reciente = and_(
        Alumno.situacion == GRADUADO,
        or_(
            Alumno.fecha_egreso_estimada.is_(None),
            and_(
                Alumno.fecha_egreso_estimada >= limite_egreso_reciente(),
                Alumno.fecha_egreso_estimada <= date.today(),
            ),
        ),
    )
    if oferta.dirigida_a == ESTUDIANTES:
        return query_alumnos.filter(Alumno.situacion == ESTUDIANTE)
    if oferta.dirigida_a == GRADUADOS:
        return query_alumnos.filter(graduado_reciente)
    if oferta.dirigida_a == AMBOS:
        return query_alumnos.filter((Alumno.situacion == ESTUDIANTE) | graduado_reciente)
    return query_alumnos.filter(false())
