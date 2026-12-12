from sqlalchemy.orm import Session, selectinload
from sqlalchemy import or_
from app.database import SessionLocal
from app.models.alumnos import Alumno
from app.models.empresas import Empresa, OfertaPasantia, OfertaCarrera, OfertaUniversidad
from app.services.demo import es_demo, mismo_mundo
from app.models.interacciones import InteraccionMatch
from app.models.matcheabilidad import ExcepcionFiltroDuro, MatchScoreIA
from app.models.enums import EstadoOferta, FranjaHorariaOferta, Modalidad, ModalidadOferta, EstadoInteraccion
from app.services.matcheabilidad import calcular_matcheabilidad
from app.services.planes import es_premium_con, interes_visible
from app.services import interes_automatico
from app.services import tipo_puesto
from app.services import programa as programa_service

# CABA y la provincia de Buenos Aires cuentan como una sola zona para decidir
# quién ve una oferta presencial o híbrida (2026-11-06, pedido de Gonzalo): hay
# mucha gente que vive de un lado y trabaja o estudia del otro.
ZONA_CABA_BUENOS_AIRES = ("Buenos Aires", "Ciudad Autónoma de Buenos Aires")


def provincias_compatibles(provincia):
    """Las provincias que se consideran la misma zona que `provincia`."""
    if provincia in ZONA_CABA_BUENOS_AIRES:
        return ZONA_CABA_BUENOS_AIRES
    return (provincia,)


MODALIDAD_COMPATIBILIDAD = {
    Modalidad.PRESENCIAL: [ModalidadOferta.PRESENCIAL, ModalidadOferta.HIBRIDO],
    Modalidad.REMOTO:     [ModalidadOferta.REMOTO,     ModalidadOferta.HIBRIDO],
    Modalidad.HIBRIDO:    [ModalidadOferta.PRESENCIAL, ModalidadOferta.REMOTO, ModalidadOferta.HIBRIDO],
}

def _ofertas_franjas_compatibles(alumno):
    # El alumno ahora elige directamente en qué franjas está disponible para
    # trabajar (AlumnoFranjaHoraria, selección múltiple) — ya no se infiere ni
    # se excluye a partir de una única franja de cursada. Una oferta es
    # compatible si pide una franja en la que el alumno dijo estar disponible,
    # si la oferta es FLEXIBLE (le sirve cualquier franja), o si el alumno
    # marcó FLEXIBLE (está disponible en cualquier franja).
    valores = {f.value for f in alumno.franjas_disponibles}
    if not valores:
        return []
    if "FLEXIBLE" in valores:
        return list(FranjaHorariaOferta)
    compatibles = {FranjaHorariaOferta.FLEXIBLE}
    compatibles.update(FranjaHorariaOferta(v) for v in valores)
    return list(compatibles)

def _modalidades_ofertas_compatibles(alumno):
    # El alumno puede marcar más de una modalidad disponible (AlumnoModalidad,
    # selección múltiple, mismo patrón que las franjas horarias). Una oferta es
    # compatible si su modalidad entra en la unión de lo compatible para
    # cualquiera de las modalidades que el alumno marcó.
    modalidades_alumno = alumno.modalidades_disponibles
    if not modalidades_alumno:
        return []
    compatibles = set()
    for m in modalidades_alumno:
        compatibles.update(MODALIDAD_COMPATIBILIDAD[m])
    return list(compatibles)

def _excepciones_alumno(db, alumno_id):
    """{oferta_id: {criterio, ...}} — todas las excepciones de filtro duro
    activas para este alumno, sin importar la oferta (una sola consulta, se
    reusa para filtrar la lista completa de ofertas y para re-chequear una
    oferta puntual). `criterio` es el nombre de columna `filtro_duro_*`
    correspondiente (mismos strings que CRITERIOS_FILTRO_DURO), por eso se
    puede comparar directo contra esos nombres en el resto de este archivo."""
    filas = (
        db.query(ExcepcionFiltroDuro.oferta_id, ExcepcionFiltroDuro.criterio)
        .filter(ExcepcionFiltroDuro.alumno_id == alumno_id)
        .all()
    )
    mapa = {}
    for oferta_id, criterio in filas:
        mapa.setdefault(oferta_id, set()).add(criterio)
    return mapa

def _ofertas_con_excepcion(mapa_excepciones, criterio):
    """IDs de oferta donde este alumno tiene una excepción activa para el
    criterio dado — se usa para relajar el WHERE de get_ofertas_para_alumno
    sin tener que traer todas las ofertas y filtrar en Python (que además
    rompería la paginación/orden si se agregara más adelante)."""
    return [oferta_id for oferta_id, criterios in mapa_excepciones.items() if criterio in criterios]

def get_ofertas_para_alumno(db, alumno, incluir_descartadas=False, desde_el_final=False):
    franjas_ok     = _ofertas_franjas_compatibles(alumno)
    modalidades_ok = _modalidades_ofertas_compatibles(alumno)
    # Excepciones de filtro duro (ver app/models/matcheabilidad.py): si la
    # empresa "rescató" a este alumno de alguno de estos cuatro criterios
    # para una oferta puntual, ese criterio deja de excluirlo de la lista
    # para esa oferta específica — el resto de los criterios se sigue
    # evaluando normalmente. Franja y modalidad excluyen siempre; promedio y %
    # de materias, solo si la empresa los marcó como "Excluyente" — la misma
    # regla que del lado de la empresa (ver filtro_activo, 2026-11-29).
    excepciones = _excepciones_alumno(db, alumno.id)
    ofertas_exc_porcentaje = _ofertas_con_excepcion(excepciones, "filtro_duro_porcentaje_minimo")
    ofertas_exc_promedio   = _ofertas_con_excepcion(excepciones, "filtro_duro_promedio_minimo")
    ofertas_exc_franja     = _ofertas_con_excepcion(excepciones, "filtro_duro_franja_horaria")
    ofertas_exc_modalidad  = _ofertas_con_excepcion(excepciones, "filtro_duro_modalidad")
    query = (
        db.query(OfertaPasantia)
        .join(OfertaCarrera, OfertaPasantia.id == OfertaCarrera.oferta_id)
        .filter(
            OfertaPasantia.estado == EstadoOferta.ACTIVA,
            # Cuentas demo y reales no se ven entre sí (app/services/demo.py).
            OfertaPasantia.empresa.has(mismo_mundo(Empresa.email, es_demo(alumno.email))),
            # Programa de pasantías (Ronda 89): el rookee nunca ve un perfil
            # suelto; el programa se filtra más abajo, perfil por perfil.
            OfertaPasantia.programa_id.is_(None),
            OfertaCarrera.carrera == alumno.carrera,
            # Estudiantes / graduados / ambos (Ronda 64): sin excepción, igual
            # que carrera.
            OfertaPasantia.dirigida_a.in_(tipo_puesto.dirigidas_al_alumno(alumno)),
            # Tipos de puesto que busca (Ronda 66), mismo criterio.
            OfertaPasantia.tipo_puesto.in_(tipo_puesto.tipos_buscados(alumno)),
            # porcentaje_minimo_materias ahora es opcional ("sin mínimo"). En SQL, comparar
            # contra NULL da NULL (no True), así que sin este or_ esas ofertas quedarían
            # excluidas para todos los alumnos por error.
            or_(
                OfertaPasantia.porcentaje_minimo_materias.is_(None),
                OfertaPasantia.filtro_duro_porcentaje_minimo.is_(False),
                OfertaPasantia.porcentaje_minimo_materias <= alumno.porcentaje_materias_aprobadas,
                OfertaPasantia.id.in_(ofertas_exc_porcentaje),
            ),
            # promedio_minimo es un filtro opcional de la empresa. Si el alumno no cargó
            # su promedio (None), no puede cumplir un mínimo pedido explícitamente, así que
            # queda afuera de esas ofertas (pero sigue viendo las que no piden promedio).
            or_(
                OfertaPasantia.promedio_minimo.is_(None),
                OfertaPasantia.filtro_duro_promedio_minimo.is_(False),
                OfertaPasantia.promedio_minimo <= (alumno.promedio if alumno.promedio is not None else -1),
                OfertaPasantia.id.in_(ofertas_exc_promedio),
            ),
            or_(
                OfertaPasantia.franja_horaria_trabajo.in_(franjas_ok),
                OfertaPasantia.id.in_(ofertas_exc_franja),
            ),
            or_(
                OfertaPasantia.modalidad.in_(modalidades_ok),
                OfertaPasantia.id.in_(ofertas_exc_modalidad),
            ),
            # Universidad aceptada (ver claude/roadmap-pendientes.md, pedido de
            # Gonzalo del 2026-08-11): filtro duro sin excepción, igual que
            # carrera. A diferencia de carrera, es OPCIONAL para la oferta —
            # una oferta sin ninguna fila en OfertaUniversidad no restringe
            # por universidad ("cualquiera"/"todas"), por eso no puede ser un
            # JOIN simple (excluiría a las ofertas sin restricción): se arma
            # como OR de subqueries — o la oferta no tiene ninguna
            # universidad cargada, o la del alumno está entre las cargadas.
            or_(
                ~OfertaPasantia.id.in_(db.query(OfertaUniversidad.oferta_id)),
                OfertaPasantia.id.in_(
                    db.query(OfertaUniversidad.oferta_id).filter(OfertaUniversidad.universidad == alumno.universidad)
                ),
            ),
        ).distinct()
    )
    if alumno.provincia:
        query = query.filter(or_(
            OfertaPasantia.modalidad == ModalidadOferta.REMOTO,
            OfertaPasantia.provincia_trabajo.in_(provincias_compatibles(alumno.provincia)),
        ))
    ofertas = query.all()
    # Año de carrera mínimo / fecha de egreso / disponible desde: antes solo
    # excluían candidatos del lado de la empresa (get_candidatos_para_oferta).
    # Ahora, si la empresa los marcó como filtro duro, tampoco se le muestran
    # al alumno acá — ver _oferta_bloqueada_por_filtro_duro_adicional, más
    # abajo en este archivo, que es la misma función que usa
    # alumno_cumple_requisitos_oferta para mantener esto consistente. Se le
    # pasan las excepciones de cada oferta puntual para que tampoco excluya
    # a un alumno rescatado de alguno de estos tres criterios.
    ofertas = [
        o for o in ofertas
        if (alumno_cumple_requisitos_oferta(db, alumno, o) if o.es_programa
            else not _oferta_bloqueada_por_filtro_duro_adicional(alumno, o, excepciones.get(o.id, set())))
    ]
    oferta_ids = [o.id for o in ofertas]
    interacciones_map = {}
    if oferta_ids:
        ints = db.query(InteraccionMatch).filter(InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id.in_(oferta_ids)).all()
        interacciones_map = {i.oferta_id: i for i in ints}
    from app.services import postulaciones  # import acá para evitar un import circular
    datos_postulacion = postulaciones.datos_de_alumno(db, alumno.id, oferta_ids)
    resultado = []
    premium_por_empresa = {}
    def premium_con_empresa(empresa, oferta=None):
        # Ronda 87: lo que cuenta es la búsqueda (paga o gratis), no la empresa.
        clave = (empresa.id, oferta.id if oferta is not None else None)
        if clave not in premium_por_empresa:
            premium_por_empresa[clave] = es_premium_con(db, empresa, alumno, oferta=oferta)
        return premium_por_empresa[clave]
    for oferta in (reversed(ofertas) if desde_el_final else ofertas):
        interaccion = interacciones_map.get(oferta.id)
        estado_interaccion = interaccion.estado if interaccion else None
        if not incluir_descartadas and estado_interaccion == EstadoInteraccion.DESCARTADO:
            continue
        # Todas las ofertas que llegan hasta acá son ofertas que el alumno
        # HOY aplica (con o sin excepciones) — tiene sentido calcularle la
        # matcheabilidad a todas, a diferencia de get_candidatos_para_oferta
        # que solo la calcula para "aplican" y no para "no_aplican". El
        # alumno solo ve esto para ofertas que aplica (nunca para las que
        # no), y sin ninguna marca de que hubo una excepción de por medio —
        # ver claude/diseno-matcheabilidad-ia.md §2.
        resultado_match = calcular_matcheabilidad(db, alumno, oferta)
        resultado.append({
            "oferta": oferta,
            "estado_interaccion": estado_interaccion,
            "carreras_aceptadas": [c.carrera for c in oferta.carreras],
            "nombre_empresa": oferta.empresa.nombre_comercial or oferta.empresa.razon_social,
            # Logo de la empresa (auditoría 2026-08-27, pedido de Gonzalo:
            # que el logo también se vea en las ofertas del lado del
            # alumno) — ver Empresa.logo_url en app/models/empresas.py.
            # None si la empresa no subió ninguno, el frontend ya
            # contempla ese caso (no rompe el layout de la tarjeta).
            "logo_empresa": oferta.empresa.logo_url,
            "matcheabilidad": resultado_match["score"],
            "matcheabilidad_explicacion": resultado_match["explicacion"],
            "matcheabilidad_detalle": resultado_match["detalle"],
            "perfiles": resultado_match.get("perfiles"),
            # Carta de presentación ya mandada (si la oferta la pide y el
            # alumno ya está interesado) — para poder precargar el modal de
            # "editar carta" también desde la pestaña "Ofertas" (ver
            # claude/diseno-filtros-alumno.md, pedido de Gonzalo del
            # 2026-08-13).
            "carta_presentacion": interaccion.carta_presentacion if interaccion else None,
            # Cuándo el alumno marcó por última vez que le interesaba esta
            # oferta (None si todavía no interactuó) — ver
            # claude/diseno-filtros-alumno.md, pedido de Gonzalo del
            # 2026-08-13.
            "fecha_interaccion": interaccion.fecha_ultima_accion if interaccion else None,
            # Agregados 2026-09-14 (pedido de Gonzalo: agregar el botón
            # "Editar motivo" también en "Ofertas disponibles", igual que ya
            # existía en "No me interesa"/"Históricas" — ese botón precarga
            # el modal con estos dos campos, ver abrirModalEditarMotivo en
            # PanelAlumno.js).
            "motivo_descarte": interaccion.motivo_descarte if interaccion else None,
            "comentario_descarte": interaccion.comentario_descarte if interaccion else None,
            # Mediación de la facultad (2026-10-28, ver app/services/planes.py).
            "estado_mediacion": interaccion.estado_mediacion if interaccion else None,
            "estado_postulacion": postulaciones.estado_postulacion(interaccion, oferta, datos_postulacion),
            # Marca "Interés automático" del rookee (ya no depende de si respondió).
            "interes_automatico": (
                interes_automatico.cumple_condiciones(alumno, oferta, resultado_match["score"])
                and premium_con_empresa(oferta.empresa, oferta)
            ),
        })
    def orden(item):
        e = item["estado_interaccion"]
        return 0 if e == EstadoInteraccion.INTERESADO else (1 if e == EstadoInteraccion.VISTO else 2)
    resultado.sort(key=orden)
    return resultado

def _cumple_filtro_promedio(alumno, oferta):
    if oferta.promedio_minimo is None:
        return True
    return alumno.promedio is not None and alumno.promedio >= oferta.promedio_minimo

def _cumple_filtro_porcentaje(alumno, oferta):
    if oferta.porcentaje_minimo_materias is None:
        return True
    return alumno.porcentaje_materias_aprobadas >= oferta.porcentaje_minimo_materias

def _cumple_filtro_anio_carrera(alumno, oferta):
    # Un graduado ya terminó la carrera (Ronda 65).
    if oferta.anio_carrera_minimo is None or alumno.situacion == "graduado":
        return True
    return alumno.anio_carrera is not None and alumno.anio_carrera >= oferta.anio_carrera_minimo

def _cumple_filtro_franja(alumno, oferta):
    return oferta.franja_horaria_trabajo in _ofertas_franjas_compatibles(alumno)

def _cumple_filtro_modalidad(alumno, oferta):
    return oferta.modalidad in _modalidades_ofertas_compatibles(alumno)

def _cumple_filtro_fecha_egreso(alumno, oferta):
    if oferta.fecha_egreso_tipo is None or oferta.fecha_egreso_referencia is None:
        return True
    if alumno.fecha_egreso_estimada is None:
        return False
    referencia = oferta.fecha_egreso_referencia.date() if hasattr(oferta.fecha_egreso_referencia, "date") else oferta.fecha_egreso_referencia
    if oferta.fecha_egreso_tipo.value == "anterior":
        return alumno.fecha_egreso_estimada <= referencia
    return alumno.fecha_egreso_estimada >= referencia

# Cada entrada: (nombre del campo "filtro duro" en OfertaPasantia, función que
# evalúa si el alumno lo cumple, etiqueta legible para explicar por qué quedó
# afuera). La carrera no está acá porque siempre es un filtro excluyente (ver
# get_candidatos_para_oferta) y no tiene flag de "filtro duro" opcional.
CRITERIOS_FILTRO_DURO = [
    ("filtro_duro_porcentaje_minimo",   _cumple_filtro_porcentaje,          "% mínimo de materias aprobadas"),
    ("filtro_duro_promedio_minimo",     _cumple_filtro_promedio,            "promedio mínimo"),
    ("filtro_duro_anio_carrera_minimo", _cumple_filtro_anio_carrera,        "año de carrera mínimo"),
    ("filtro_duro_franja_horaria",      _cumple_filtro_franja,              "franja horaria"),
    ("filtro_duro_modalidad",           _cumple_filtro_modalidad,           "modalidad de trabajo"),
    ("filtro_duro_fecha_egreso",        _cumple_filtro_fecha_egreso,        "fecha de egreso"),
]

# Franja horaria y modalidad son la disponibilidad del rookee: excluyen
# siempre, de los dos lados, sin mirar la marca de la búsqueda (2026-11-29;
# antes del lado de la empresa solo excluían con la marca, y del lado del
# rookee siempre, así que la empresa veía como compatible a alguien que no
# podía ver la búsqueda). El resto sigue la marca "Excluyente / Suma puntos"
# en los dos lados: con "Suma puntos", quien no llega al promedio o al % de
# materias ve la búsqueda y puede aplicar, con menos puntaje académico.
FILTROS_SIEMPRE_EXCLUYENTES = ("filtro_duro_franja_horaria", "filtro_duro_modalidad")


def filtro_activo(oferta, campo_flag):
    """True si el requisito `campo_flag` excluye a quien no lo cumple."""
    return campo_flag in FILTROS_SIEMPRE_EXCLUYENTES or bool(getattr(oferta, campo_flag, False))

# Hasta ahora, año de carrera mínimo / fecha de egreso solo excluían
# candidatos del lado de la empresa (get_candidatos_para_oferta), nunca del
# lado del alumno — get_ofertas_para_alumno y alumno_cumple_requisitos_oferta
# los ignoraban a propósito (ver ronda 5 del roadmap). Gonzalo pidió unificar
# esto: si la empresa marcó alguno de estos como filtro duro, el alumno que
# no lo cumple deja de ver la oferta directamente, en vez de enterarse recién
# si la empresa lo descarta como candidato. Se separan del resto de
# CRITERIOS_FILTRO_DURO porque son los únicos que necesitan lógica de fechas
# que get_ofertas_para_alumno no puede resolver en la consulta SQL (a
# diferencia de porcentaje/promedio, que sí van en el WHERE, y
# franja/modalidad, que se resuelven con las listas de
# _ofertas_franjas_compatibles/_modalidades_ofertas_compatibles) — se aplican
# como filtro en Python, después de traer las ofertas candidatas.
CRITERIOS_FILTRO_DURO_FECHAS = [
    c for c in CRITERIOS_FILTRO_DURO
    if c[0] in ("filtro_duro_anio_carrera_minimo", "filtro_duro_fecha_egreso")
]

def _oferta_bloqueada_por_filtro_duro_adicional(alumno, oferta, excepciones=frozenset()):
    """True si el alumno queda excluido por alguno de los filtros duros de
    CRITERIOS_FILTRO_DURO_FECHAS que la empresa marcó como excluyentes para
    esta oferta y que el alumno no tiene exceptuados. La usan tanto
    get_ofertas_para_alumno como alumno_cumple_requisitos_oferta, para que
    "aplica" signifique exactamente lo mismo en las tres vistas del alumno
    (explorar, Mis intereses, No me interesa) y en el panel de candidatos de
    la empresa. `excepciones` es el set de nombres de columna filtro_duro_*
    que la empresa perdonó puntualmente para este alumno en esta oferta
    (ver ExcepcionFiltroDuro) — por defecto vacío, o sea sin excepciones."""
    return any(
        getattr(oferta, campo_flag)
        and campo_flag not in excepciones
        and not funcion_check(alumno, oferta)
        for campo_flag, funcion_check, _etiqueta in CRITERIOS_FILTRO_DURO_FECHAS
    )

def alumno_cumple_requisitos_oferta(db, alumno, oferta):
    """Chequea si el alumno cumple, con sus datos ACTUALES, los mismos
    requisitos que get_ofertas_para_alumno aplica como filtro para decidir
    qué ofertas puede ver un alumno al explorar: carrera, % mínimo de
    materias, promedio mínimo, franja horaria, modalidad, provincia, y —
    desde esta unificación — año de carrera mínimo / fecha de egreso /
    disponible desde cuando la empresa los marcó como filtro duro. También
    respeta las excepciones de filtro duro que la empresa haya cargado para
    este alumno puntual en esta oferta (ExcepcionFiltroDuro).

    Se usa para volver a chequear ofertas en las que el alumno YA
    interactuó (por ejemplo las que tiene en "Mis intereses" o en "No me
    interesa"): el perfil del alumno puede cambiar después de esa
    interacción (bajar su % de materias aprobadas, por ejemplo), o la
    empresa puede cambiar los filtros duros de la oferta (o exceptuarlo/
    dejar de exceptuarlo), y si con los datos de hoy ya no cumple, no
    debería seguir viendo esa oferta como vigente — aunque la interacción
    se mantenga guardada en la base para historial, y reaparezca sola si
    más adelante vuelve a cumplir."""
    if es_demo(alumno.email) != es_demo(oferta.empresa.email):
        return False
    if oferta.es_programa:
        from app.services import programa
        return any(alumno_cumple_requisitos_oferta(db, alumno, p) for p in programa.perfiles_abiertos(oferta))
    carreras_aceptadas = {c.carrera for c in oferta.carreras}
    if alumno.carrera not in carreras_aceptadas:
        return False
    if not tipo_puesto.oferta_dirigida_al_alumno(alumno, oferta):
        return False
    universidades_aceptadas = {u.universidad for u in oferta.universidades}
    if universidades_aceptadas and alumno.universidad not in universidades_aceptadas:
        return False
    excepciones = {
        criterio for (criterio,) in
        db.query(ExcepcionFiltroDuro.criterio)
        .filter(ExcepcionFiltroDuro.alumno_id == alumno.id, ExcepcionFiltroDuro.oferta_id == oferta.id)
        .all()
    }
    for campo_flag, cumple, _etiqueta in CRITERIOS_FILTRO_DURO:
        if campo_flag in excepciones or not filtro_activo(oferta, campo_flag):
            continue
        if not cumple(alumno, oferta):
            return False
    if alumno.provincia and oferta.modalidad != ModalidadOferta.REMOTO and oferta.provincia_trabajo not in provincias_compatibles(alumno.provincia):
        return False
    if _oferta_bloqueada_por_filtro_duro_adicional(alumno, oferta, excepciones):
        return False
    return True

def ofertas_activas_que_aplica_en_empresa(db, alumno, empresa_id, para_empresa=False):
    """Ofertas ACTIVAS de una empresa puntual a las que este alumno aplica
    hoy (mismo criterio que alumno_cumple_requisitos_oferta, arriba).

    2026-08-15 (pedido de Gonzalo, "Ver perfil completo" desde el chat/las
    ofertas): se usa para dos cosas a la vez, del lado del alumno viendo el
    perfil de una empresa —
      1. Mostrarle "todas las ofertas activas a las que aplica" en ese perfil
         completo (ver GET /chat/alumno/empresa/{id}/perfil,
         GET /alumnos/empresas en app/routers/alumnos.py).
      2. Como criterio EXTRA de visibilidad de ese perfil, además de "ya
         existe una conversación" (ver obtener_empresa_visible_para_alumno
         en app/services/chat.py): si esta lista no está vacía, el alumno
         puede ver el perfil de la empresa aunque todavía no le haya
         escrito por chat — mismo espíritu que "Ver candidatos" del lado
         empresa, que tampoco exige que haya contacto previo.
    Es la MISMA lista, mirada al revés, la que sirve para decidir si la
    EMPRESA puede ver el perfil completo de este alumno (ver
    obtener_alumno_visible_para_empresa): si el alumno aplica a alguna
    oferta activa de la empresa, la empresa ya lo puede ver como candidato
    desde "Ver candidatos" igual, así que no tiene sentido bloquearle
    también el perfil completo. En ambos usos como chequeo de visibilidad
    (obtener_alumno_visible_para_empresa/obtener_empresa_visible_para_alumno,
    app/services/chat.py) solo importa si la lista da vacía o no, así que el
    shape del resultado no les afecta.

    Devuelve dicts, no los objetos ORM (2026-09-11, pedido de Gonzalo: sumar
    matcheabilidad al preview de oferta dentro de "Ver perfil completo" de
    una empresa, igual que en "Ofertas disponibles") — se arma acá mismo el
    dict con los campos de OfertaResumenPerfilOutput (app/schemas/chat.py)
    más `matcheabilidad`, calculada con el mismo criterio que el resto de la
    plataforma (ver calcular_matcheabilidad, que ya cachea en MatchScoreIA:
    no dispara una llamada a la IA nueva si no cambió el texto relevante)."""
    # Programa de pasantías (Ronda 89): el rookee ve el programa; la empresa,
    # cada perfil (`para_empresa`).
    ofertas = (
        db.query(OfertaPasantia)
        .filter(
            OfertaPasantia.empresa_id == empresa_id, OfertaPasantia.estado == EstadoOferta.ACTIVA,
            OfertaPasantia.es_programa.is_(False) if para_empresa else OfertaPasantia.programa_id.is_(None),
        )
        .all()
    )
    oferta_ids = [o.id for o in ofertas]
    interacciones_map = {}
    if oferta_ids:
        ints = db.query(InteraccionMatch).filter(
            InteraccionMatch.alumno_id == alumno.id, InteraccionMatch.oferta_id.in_(oferta_ids),
        ).all()
        interacciones_map = {i.oferta_id: i for i in ints}
    resultado = []
    for o in ofertas:
        if not alumno_cumple_requisitos_oferta(db, alumno, o):
            continue
        resultado_match = calcular_matcheabilidad(db, alumno, o)
        interaccion = interacciones_map.get(o.id)
        resultado.append({
            "id": o.id,
            "titulo": o.titulo,
            "descripcion": o.descripcion,
            "area": o.area, "areas": programa_service.areas_de_oferta(o),
            "modalidad": o.modalidad,
            "localidad_trabajo": o.localidad_trabajo,
            "provincia_trabajo": o.provincia_trabajo,
            "tipo_puesto": o.tipo_puesto, "horas_semanales": o.horas_semanales,
            "horas_diarias": o.horas_diarias, "esquema_hibrido": o.esquema_hibrido,
            "remuneracion_mensual": o.remuneracion_mensual,
            "remuneracion_maxima": o.remuneracion_maxima,
            "matcheabilidad": resultado_match["score"],
            # Agregados 2026-09-14 (pedido de Gonzalo: que el chip de estado acá
            # sea igual al de "Ofertas disponibles", con fecha de publicación e
            # indicador de "Te interesa"/"No te interesa" — antes solo tenía
            # "Activa", sin fecha ni interacción).
            "fecha_publicacion": o.fecha_publicacion,
            "estado_interaccion": interaccion.estado.value if interaccion else None,
            # Agregado 2026-09-14 (pedido de Gonzalo: sumar acá los botones
            # "Me interesa"/"No me interesa" — abrirModalCarta en
            # PanelAlumno.js necesita este campo para saber si la carta de
            # presentación es obligatoria/optativa/no se pide).
            "carta_presentacion_modo": o.carta_presentacion_modo.value,
            "preguntas_aplicar": [{"id": p["id"], "texto": p["texto"], "tipo": p["tipo"]} for p in (o.preguntas_aplicar or [])],
            # Igual que arriba: hace falta para el botón "Editar motivo"
            # cuando la oferta ya está descartada (ver abrirModalEditarMotivo
            # en PanelAlumno.js).
            "motivo_descarte": interaccion.motivo_descarte if interaccion else None,
            "comentario_descarte": interaccion.comentario_descarte if interaccion else None,
        })
    return resultado

def get_candidatos_para_oferta(db, oferta, incluir_no_aplican=False, premium_con=None, alumnos_base=None, con_matcheabilidad=True):
    """Candidatos de una oferta, desde el punto de vista de la empresa.

    A diferencia de get_ofertas_para_alumno (que decide qué ofertas ve CADA
    alumno), acá partimos de la oferta y buscamos TODOS los alumnos cuya
    carrera es una de las aceptadas — ya no hace falta que el alumno haya
    marcado "me interesa" (ni siquiera que haya visto la oferta) para que la
    empresa pueda verlo.

    Filtros duros: franja horaria y modalidad excluyen siempre. De los demás
    campos opcionales de la oferta (promedio mínimo, % de materias, año de
    carrera, fecha de egreso), solo excluyen a un alumno los que la empresa
    marcó como "filtro duro" (OfertaPasantia.filtro_duro_*, ver
    filtro_activo — la misma regla que usa el lado del rookee). Los que no están
    marcados son informativos: no sacan a nadie de la lista todavía, pero sí
    alimentan igual el cálculo de matcheabilidad (que no depende del flag).

    Excepciones: si la empresa "rescató" a un alumno puntual de alguno de
    estos filtros para esta oferta (ExcepcionFiltroDuro), ese criterio deja
    de contar en su contra acá — pasa a "aplican" si no le queda ningún otro
    filtro duro incumplido, igual que si nunca lo hubiera incumplido. El
    subscore de regla correspondiente en la matcheabilidad se sigue
    calculando con su valor real (la excepción no lo maquilla, solo evita
    que lo excluya de la lista).

    Matcheabilidad: se calcula (app/services/matcheabilidad.py) para cada
    alumno que queda en "aplican" — no tiene sentido puntuar a quien va a
    quedar afuera de la lista igual. Dentro de cada tier (interesados / sin
    interacción / descartados) los candidatos quedan ordenados de mayor a
    menor matcheabilidad.

    Devuelve un dict con:
      - "aplican": alumnos que pasan carrera + todos los filtros duros activos
        (o exceptuados), agrupados en 3 niveles y, dentro de cada uno,
        ordenados por matcheabilidad de mayor a menor: 1) interesados,
        2) sin interacción (ni interés ni descarte), 3) descartados por el
        alumno.
      - "no_aplican": solo si incluir_no_aplican=True — alumnos de la carrera
        aceptada que fallan al menos un filtro duro no exceptuado, con el
        detalle de qué filtro(s) no cumplen y, si tiene alguna, qué criterios
        ya le fueron exceptuados (para mostrar el chip de excepción en la
        tarjeta del candidato, del lado de la empresa). No se les calcula
        matcheabilidad (quedan con "matcheabilidad": None). Por defecto no se
        devuelven (la empresa pidió explícitamente que si un filtro es duro,
        quien no lo cumple no le figure); este flag existe para el caso en
        que igual quiera verlos (coincide con el nivel 4 del orden que pidió:
        "no aplican").

    Plan de la empresa (2026-10-28, ver app/services/planes.py): con
    `premium_con` (función alumno -> bool, la arma
    planes.evaluador_premium) los estudiantes con los que la empresa NO es
    premium solo aparecen si su "Me interesa" es visible (marcado y no
    pendiente/rechazado por la facultad), y sin matcheabilidad. Sin
    `premium_con` (precálculo, mails a estudiantes) no se filtra nada. Desde
    los endpoints de empresa se llama vía planes.candidatos_para_empresa.

    Panel de facultad (2026-10-29): `alumnos_base` (query de Alumno) acota la
    búsqueda a los estudiantes de una facultad y `con_matcheabilidad=False`
    evita calcularla (la facultad no la ve).
    """
    if oferta.es_programa:
        from app.services import programa
        return programa.candidatos_programa(
            db, oferta, premium_con=premium_con, alumnos_base=alumnos_base, con_matcheabilidad=con_matcheabilidad,
        )
    carreras_aceptadas = [c.carrera for c in oferta.carreras]
    if not carreras_aceptadas:
        return {"aplican": [], "no_aplican": []} if incluir_no_aplican else {"aplican": []}

    # Universidad aceptada: mismo filtro duro sin excepción que carrera, pero
    # opcional para la oferta (lista vacía = sin restricción, "cualquiera").
    # Por eso el .filter() extra solo se agrega si la oferta cargó al menos
    # una universidad — a diferencia de carreras_aceptadas, que siempre
    # filtra porque nunca puede estar vacía (ver PublicarOfertaInput).
    universidades_aceptadas = [u.universidad for u in oferta.universidades]
    query_alumnos = (alumnos_base if alumnos_base is not None else db.query(Alumno)).filter(
        Alumno.carrera.in_(carreras_aceptadas), Alumno.eliminada_en.is_(None),
        # Un alta sin el email confirmado no es un rookee todavía (2026-12-02).
        Alumno.email_verificado.is_(True),
        mismo_mundo(Alumno.email, es_demo(oferta.empresa.email)),
    )
    if universidades_aceptadas:
        query_alumnos = query_alumnos.filter(Alumno.universidad.in_(universidades_aceptadas))
    # Provincia (fix ronda 45, 2026-08-22): get_ofertas_para_alumno y
    # alumno_cumple_requisitos_oferta excluyen al alumno cuando cargó una
    # provincia, la oferta NO es remota, y esa provincia no coincide con
    # OfertaPasantia.provincia_trabajo — pero esta función, la que arma "Ver
    # candidatos" del lado de la empresa, nunca chequeaba la provincia en
    # absoluto. Resultado: la empresa veía como candidato a un alumno que,
    # del otro lado, ni siquiera podía ver la oferta en su lista — reportado
    # por Gonzalo el 2026-08-22 ("me pasa que con el perfil del alumno no me
    # aparece la oferta disponible, por mas que a la empresa el alumno le
    # figure como candidato"). Mismo criterio que el resto de este filtro:
    # sin excepción posible (no hay ExcepcionFiltroDuro para provincia,
    # tampoco la tenía del lado del alumno) y directamente fuera de la
    # consulta — igual que carrera/universidad, un alumno excluido acá no
    # aparece ni en "aplican" ni en "no_aplican" (no tiene sentido mostrarlo
    # como "no aplica por filtro duro": del lado del alumno esta oferta
    # directamente no existe en su lista, no es algo que rescatar con una
    # excepción). Un alumno sin provincia cargada nunca se excluye por esto
    # (mismo criterio que get_ofertas_para_alumno), y una oferta remota
    # tampoco filtra a nadie por provincia.
    if oferta.modalidad != ModalidadOferta.REMOTO:
        query_alumnos = query_alumnos.filter(
            or_(Alumno.provincia.is_(None), Alumno.provincia.in_(provincias_compatibles(oferta.provincia_trabajo)))
        )
    query_alumnos = tipo_puesto.filtrar_alumnos_por_dirigida(query_alumnos, oferta)
    if con_matcheabilidad:
        # El texto que se compara con el caché de la IA usa estas entradas:
        # se traen juntas en vez de una consulta por rookee (2026-11-20).
        # Lo mismo con lo que muestra la tarjeta de cada rookee en la lista de
        # la empresa (foto, CV, certificados, franjas, modalidades).
        query_alumnos = query_alumnos.options(
            selectinload(Alumno.habilidades_lista), selectinload(Alumno.experiencias_laborales),
            selectinload(Alumno.otras_experiencias_lista), selectinload(Alumno.hobbies_lista), selectinload(Alumno.educaciones),
            selectinload(Alumno.fotos), selectinload(Alumno.cvs), selectinload(Alumno.certificados),
            selectinload(Alumno.franjas_horarias), selectinload(Alumno.modalidades),
        )
    alumnos = query_alumnos.all()
    alumno_ids = [a.id for a in alumnos]
    interacciones_map = {}
    excepciones_map = {}
    cache_ia = None
    if alumno_ids and con_matcheabilidad:
        cache_ia = {f.alumno_id: f for f in db.query(MatchScoreIA).filter(
            MatchScoreIA.oferta_id == oferta.id, MatchScoreIA.alumno_id.in_(alumno_ids),
        )}
    if alumno_ids:
        ints = db.query(InteraccionMatch).filter(
            InteraccionMatch.oferta_id == oferta.id, InteraccionMatch.alumno_id.in_(alumno_ids),
        ).all()
        interacciones_map = {i.alumno_id: i for i in ints}
        excs = db.query(ExcepcionFiltroDuro.alumno_id, ExcepcionFiltroDuro.criterio).filter(
            ExcepcionFiltroDuro.oferta_id == oferta.id, ExcepcionFiltroDuro.alumno_id.in_(alumno_ids),
        ).all()
        for alumno_id, criterio in excs:
            excepciones_map.setdefault(alumno_id, set()).add(criterio)

    aplican, no_aplican = [], []
    for alumno in alumnos:
        excepciones_alumno = excepciones_map.get(alumno.id, set())
        filtros_incumplidos = []
        for campo_flag, funcion_check, etiqueta in CRITERIOS_FILTRO_DURO:
            if campo_flag in excepciones_alumno:
                continue
            if filtro_activo(oferta, campo_flag) and not funcion_check(alumno, oferta):
                filtros_incumplidos.append(etiqueta)

        interaccion = interacciones_map.get(alumno.id)
        premium = premium_con(alumno) if premium_con else True
        if not premium and not interes_visible(interaccion):
            continue
        estado_interaccion = interaccion.estado if interaccion else None
        if estado_interaccion == EstadoInteraccion.INTERESADO:
            tier, interes_label = 1, "interesado"
        elif estado_interaccion == EstadoInteraccion.DESCARTADO:
            tier, interes_label = 3, "no le interesa"
        else:
            tier, interes_label = 2, "no dijo nada"

        item = {
            "alumno": alumno,
            "interes_label": interes_label,
            "estado_interaccion": estado_interaccion.value if estado_interaccion else None,
            "motivo_descarte": interaccion.motivo_descarte if interaccion else None,
            "comentario_descarte": interaccion.comentario_descarte if interaccion else None,
            "comentario_reconsideracion": interaccion.comentario_reconsideracion if interaccion else None,
            # Encuesta del "Me interesa" (2026-09-18) — alimenta las
            # estadísticas de interés/cómo conocen la empresa del detalle de
            # la oferta, ver DetalleOfertaEmpresa.js.
            "motivo_interes": interaccion.motivo_interes if interaccion else None,
            "como_conocio_empresa": interaccion.como_conocio_empresa if interaccion else None,
            "carta_presentacion": interaccion.carta_presentacion if interaccion else None,
            "respuestas_preguntas": interaccion.respuestas_preguntas if interaccion else None,
            # Cuándo el alumno marcó por última vez que le interesaba o no
            # esta oferta (ver claude/diseno-filtros-alumno.md, pedido de
            # Gonzalo del 2026-08-13) — None si todavía no interactuó
            # ("sin interacción").
            "fecha_interaccion": interaccion.fecha_ultima_accion if interaccion else None,
            # Placeholder por defecto — se sobreescribe más abajo con el resultado real
            # de calcular_matcheabilidad SOLO si el alumno termina en "aplican" (no
            # tiene sentido puntuar a quien va a quedar en "no_aplican" de todos modos).
            "matcheabilidad": None,
            "matcheabilidad_explicacion": None,
            "matcheabilidad_subscores": None,
            "matcheabilidad_detalle": None,
            # Criterios filtro_duro_* que la empresa le exceptuó puntualmente a este
            # alumno en esta oferta (puede estar vacío). Solo se muestra del lado de
            # la empresa (acá) — el alumno no ve ninguna marca de excepción, ver
            # claude/diseno-matcheabilidad-ia.md §2. Todavía sin endpoint para
            # cargar/consultar excepciones (eso es el paso 7 del plan) ni expuesto en
            # la respuesta del router (paso 9) — el dato ya viaja acá para cuando se
            # conecte.
            "criterios_exceptuados": sorted(excepciones_alumno),
            # Plan con ESTE estudiante (ver docstring): el frontend apaga
            # matcheabilidad/contacto/rescate en las tarjetas con False.
            "plan_premium": premium,
            "interes_automatico": False,
        }

        if filtros_incumplidos:
            if incluir_no_aplican:
                item_no_aplica = dict(item, filtros_incumplidos=filtros_incumplidos, tier=4)
                no_aplican.append(item_no_aplica)
            continue

        # Matcheabilidad: solo se calcula para quien aplica (con o sin
        # excepciones de por medio) — no tiene sentido puntuar a alguien que
        # va a quedar afuera de la lista igual. calcular_matcheabilidad
        # (app/services/matcheabilidad.py) cachea el subscore de IA en
        # MatchScoreIA por alumno+oferta, así que en el caso común (nada de
        # texto cambió desde la última vez) esto no dispara ninguna llamada
        # nueva a la IA — vuelve a leer el cache. Si la IA todavía no está
        # configurada (estado actual del proyecto), el score sale igual con
        # los subscores de regla disponibles nada más.
        if premium and con_matcheabilidad:
            # Con premium_con el plan ya está resuelto; sin él (precálculo,
            # mails) lo resuelve calcular_matcheabilidad, que no llama a la IA
            # en un par no premium.
            resultado_match = calcular_matcheabilidad(
                db, alumno, oferta, premium=True if premium_con is not None else None, cache_ia=cache_ia,
            )
            item["matcheabilidad"] = resultado_match["score"]
            item["matcheabilidad_explicacion"] = resultado_match["explicacion"]
            item["matcheabilidad_subscores"] = resultado_match["subscores"]
            item["matcheabilidad_detalle"] = resultado_match["detalle"]
        # Solo desde los endpoints de empresa (premium_con) y con par premium.
        item["interes_automatico"] = (
            premium_con is not None and premium
            and interes_automatico.coincide(alumno, oferta, estado_interaccion, item["matcheabilidad"])
        )
        item["tier"] = tier
        aplican.append(item)

    # Dentro de cada tier (interesados / sin interacción / descartados),
    # ordenar por matcheabilidad de mayor a menor — pedido explícito de
    # Gonzalo. Un candidato sin score (None — puede pasar si la oferta no
    # cargó ningún criterio de regla y la IA todavía no está configurada)
    # se ordena al final del tier, no rompe el sort ni se confunde con un
    # score de 0.
    # Entre los que no respondieron, primero los que marcaron interés automático.
    aplican.sort(key=lambda i: (i["tier"], not i["interes_automatico"], -(i["matcheabilidad"] if i["matcheabilidad"] is not None else -1)))
    if premium_con is not None and not any(i["plan_premium"] for i in aplican):
        # Plan tradicional (2026-10-28): sin matcheabilidad, en el orden en que
        # fueron marcando "Me interesa" (el primero arriba).
        aplican.sort(key=lambda i: i["fecha_interaccion"])
    resultado = {"aplican": aplican}
    if incluir_no_aplican:
        resultado["no_aplican"] = no_aplican
    return resultado

# --- Precálculo / recálculo de matcheabilidad en background ------------------
#
# calcular_matcheabilidad (app/services/matcheabilidad.py) ya cachea el
# subscore de IA en MatchScoreIA por alumno+oferta — si el texto no cambió,
# no vuelve a llamar a la IA. El problema que resuelven las dos funciones de
# acá abajo es OTRO: la primera vez que alguien pide una matcheabilidad
# nueva (porque se publicó una oferta, se editó su texto, o un alumno editó
# su perfil), ese cálculo tiene que pasar en algún momento — y si se deja
# para "la próxima vez que la empresa abra el panel de candidatos", esa
# carga del panel se vuelve lenta (una llamada a la IA por candidato, en el
# momento, bloqueando la respuesta) apenas la IA esté configurada de verdad.
#
# La idea es disparar estas funciones desde FastAPI BackgroundTasks justo
# después de publicar/editar una oferta o de que un alumno edite los campos
# de texto de su perfil (ver app/routers/empresas.py y
# app/routers/alumnos.py) — corren DESPUÉS de mandar la respuesta al
# cliente, así no le agregan latencia a esas requests. También sirven para
# un backfill manual (ver backfill_matcheabilidad.py en la raíz del
# proyecto), para el caso en que se pierda un background task (ej. el
# servidor se reinicia a mitad de camino) o para la primera corrida después
# de cargar la API key de IA por primera vez.

def precalcular_matcheabilidad_oferta(db, oferta):
    """Calcula (o recalcula, si cambió el texto) la matcheabilidad de todos
    los alumnos que HOY aplican a esta oferta — filtros duros + excepciones
    incluidos. get_candidatos_para_oferta ya llama a calcular_matcheabilidad
    para cada uno que aplica, alcanza con invocarla una vez acá. Devuelve
    cuántos candidatos se (re)calcularon."""
    resultado = get_candidatos_para_oferta(db, oferta, incluir_no_aplican=False)
    return len(resultado["aplican"])

def precalcular_matcheabilidad_alumno(db, alumno, desde_el_final=False):
    """Calcula (o recalcula) la matcheabilidad de todas las ofertas activas a
    las que HOY aplica este alumno — incluidas las que descartó (por si en
    algún momento vuelve a aplicar, conviene tener el cálculo listo). Se usa
    después de que el alumno edite campos de su perfil que alimentan el
    prompt de IA (habilidades, experiencia laboral, otras experiencias,
    presentación personal, intereses). get_ofertas_para_alumno ya calcula la
    matcheabilidad de cada oferta que devuelve, alcanza con invocarla.
    Devuelve cuántas ofertas se (re)calcularon."""
    ofertas_info = get_ofertas_para_alumno(db, alumno, incluir_descartadas=True, desde_el_final=desde_el_final)
    return len(ofertas_info)

# --- Wrappers para BackgroundTasks (fix ronda 29) ---
#
# `publicar_oferta`/`editar_oferta` (app/routers/empresas.py) y
# `actualizar_mi_perfil` (app/routers/alumnos.py) agendaban
# `precalcular_matcheabilidad_oferta`/`_alumno` como BackgroundTask
# pasándole directamente la sesión de DB del request (`db`) y el objeto ORM
# ya cargado. El problema: un BackgroundTask corre DESPUÉS de que la
# respuesta ya se armó, momento en el que `db` ya está cerrada (el
# `finally: db.close()` de `get_db`, en app/database.py, se ejecuta al
# salir del generador de la dependencia, antes de que Starlette dispare los
# background tasks) — reusarla revienta con `DetachedInstanceError` apenas
# se toca cualquier relación lazy-loaded (ej. `oferta.carreras`). En
# producción esto no rompe la respuesta que ya se le mandó al cliente, pero
# sí hace que el recálculo de matcheabilidad falle en silencio cada vez que
# se publica/edita una oferta o se edita un perfil de alumno.
#
# Fix: estos dos wrappers abren su propia sesión (independiente de la del
# request), recargan la entidad por id en esa sesión nueva, y son los que
# se agendan como BackgroundTask en vez de las funciones de arriba
# directamente. Si algo falla acá no hay nada que responderle al
# cliente —la respuesta ya se mandó—, así que se loguea con `print` (mismo
# criterio que el resto del proyecto, que no usa un logger formal) y se
# descarta en vez de propagar y tirar abajo el proceso.

def precalcular_matcheabilidad_oferta_bg(oferta_id):
    db = SessionLocal()
    try:
        oferta = db.get(OfertaPasantia, oferta_id)
        if oferta is None:
            return
        precalcular_matcheabilidad_oferta(db, oferta)
    except Exception as e:
        print(f"[ERROR] precalcular_matcheabilidad_oferta_bg falló para oferta {oferta_id}: {e}")
    finally:
        db.close()

def precalcular_matcheabilidad_alumno_bg(alumno_id, desde_el_final=False):
    db = SessionLocal()
    try:
        alumno = db.get(Alumno, alumno_id)
        if alumno is None:
            return
        precalcular_matcheabilidad_alumno(db, alumno, desde_el_final)
    except Exception as e:
        print(f"[ERROR] precalcular_matcheabilidad_alumno_bg falló para alumno {alumno_id}: {e}")
    finally:
        db.close()


def contar_compatibles(db, borrador):
    """Cuántos rookees verían una búsqueda que todavía no existe (2026-11-11,
    contador en vivo de "Crear Nueva Búsqueda"). `borrador` tiene los mismos
    atributos que usa get_candidatos_para_oferta (carreras/universidades como
    listas de texto). Aplica los filtros sin excepción (carrera, universidad,
    provincia, destinatarios y tipo de puesto), los requisitos marcados como
    excluyentes, y deja afuera a quien no está buscando. Devuelve el total y,
    por cada requisito excluyente, a cuántos deja afuera él solo."""
    from sqlalchemy.orm import selectinload
    from app.models.enums import EstadoBusqueda
    if not borrador.carreras:
        return {"total": 0, "recortes": []}
    q = db.query(Alumno).options(selectinload(Alumno.franjas_horarias), selectinload(Alumno.modalidades)).filter(
        Alumno.carrera.in_(borrador.carreras), Alumno.eliminada_en.is_(None),
        Alumno.email_verificado.is_(True),
        Alumno.estado_busqueda == EstadoBusqueda.ACTIVO,
        mismo_mundo(Alumno.email, getattr(borrador, "demo", False)),
    )
    if borrador.universidades:
        q = q.filter(Alumno.universidad.in_(borrador.universidades))
    if borrador.modalidad != ModalidadOferta.REMOTO and borrador.provincia_trabajo:
        q = q.filter(or_(Alumno.provincia.is_(None), Alumno.provincia.in_(provincias_compatibles(borrador.provincia_trabajo))))
    q = tipo_puesto.filtrar_alumnos_por_dirigida(q, borrador)
    activos = [c for c in CRITERIOS_FILTRO_DURO if filtro_activo(borrador, c[0])]
    total = 0
    recortes = {etiqueta: 0 for _, _, etiqueta in activos}
    for alumno in q.all():
        fallas = [etiqueta for _, cumple, etiqueta in activos if not cumple(alumno, borrador)]
        if not fallas:
            total += 1
        elif len(fallas) == 1:
            recortes[fallas[0]] += 1
    return {
        "total": total,
        "recortes": sorted(
            [{"criterio": k, "excluidos": v} for k, v in recortes.items() if v > 0],
            key=lambda r: -r["excluidos"],
        ),
    }
