"""
Servicio de matcheabilidad IA oferta-alumno (ver
claude/diseno-matcheabilidad-ia.md en el proyecto para el diseño completo).

Score híbrido de 5 grupos, cada uno 0-100, combinados con los pesos que la
empresa configuró para esa oferta puntual (OfertaPasantia.peso_*, ronda 11,
reacomodados en la Ronda 35 al sacarse "disponibilidad" de la fórmula, y de
nuevo en la Ronda 52 al separar "perfil"/"experiencia laboral" en dos
criterios propios y sumar "habilidades blandas"):

- "habilidades" (habilidades DURAS), "habilidades_blandas", "experiencia"
  (laboral) y "perfil_buscado" (perfil GENERAL): afinidad de texto libre
  (habilidades deseadas, título/descripción/área/prompt de perfil buscado de
  la oferta vs. habilidades, experiencia, presentación, intereses, educación
  y proyectos destacados del alumno). Los calcula la IA en un único llamado
  (ver app/services/ia_provider.py) y se cachean en MatchScoreIA — no se
  vuelve a llamar a la IA si el texto relevante no cambió desde la última vez
  (ver _hash_entradas).
- "academico": regla simple sobre datos estructurados (solo promedio si la
  oferta lo pide; si no, 100/0 según cumpla el % de materias y el año de
  carrera mínimos — ver _subscore_academico). Se calcula siempre en vivo, gratis, sin IA — nunca está
  desactualizado y cambiar un peso o un dato numérico del alumno nunca
  dispara una llamada a la IA.

`calcular_matcheabilidad` puede tardar (llamada de red a la IA) la primera
vez que se pide un par alumno-oferta, o si cambió el texto relevante desde
la última vez — por eso hay triggers de recálculo en segundo plano (ver
precalcular_matcheabilidad_oferta_bg/_alumno_bg en app/services/matching.py)
en vez de llamarla en el momento de responder un GET con muchos candidatos.

Nota (2026-08-20, ronda 40): "habilidades"/"experiencia laboral"/"otras
experiencias"/"educación" del alumno se arman a partir de las entradas
estructuradas (habilidades_lista/experiencias_laborales/
otras_experiencias_lista/educaciones — ver app/models/alumnos.py y
claude/diseno-cv-automatico.md §2.9/§2.12), NO de los campos Text libres
viejos de Alumno (habilidades/experiencia_laboral/otras_experiencias/
educacion), que quedaron deprecados sin migrar cuando esas secciones
pasaron a "Editar perfil"/registro estructurados (2026-08-18/19) y ya no
se editan desde ningún lado. Antes de este fix, este servicio seguía
leyendo esos 4 campos deprecados — funcionaba, pero con datos cada vez
más viejos para cualquier alumno que editara su perfil con los
formularios nuevos (deuda técnica anotada en la ronda 39, resuelta acá).
Ver _entradas_texto más abajo.
"""
import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import IntegrityError

from app.models.matcheabilidad import MatchScoreIA
from app.models.enums import ExperienciaLaboralDeseadaModo
from app.services.cv_generador import _texto_crudo_seccion_entradas, _texto_intereses
from app.services.ia_provider import completar_json_ia, IAProveedorNoConfigurado, IARespuestaInvalida

# --- Subscore de regla (académico) -------------------------------------------
# Sin IA, sin red, se recalcula siempre en vivo con los datos actuales de
# alumno y oferta. Devuelve None cuando la oferta no pidió nada para este
# criterio (no hay con qué comparar, no debería restar en el promedio
# ponderado — ver _combinar_subscores).
#
# El grupo "disponibilidad y tiempos" (año de carrera, fecha de egreso) se
# sacó de la fórmula de matcheabilidad en la Ronda 35 (2026-08-16, pedido de
# Gonzalo: la matcheabilidad pasa a depender solo de perfil buscado,
# habilidades, experiencia y académico). Los filtros duros sobre esos mismos
# datos (filtro_duro_anio_carrera_minimo, filtro_duro_fecha_egreso en
# app/services/matching.py) NO se tocaron — siguen excluyendo candidatos
# igual que antes, esto solo afecta el score ponderado.

def _clamp_score(valor):
    return max(0, min(100, round(valor)))

def _subscore_minimo_creciente(valor_alumno, minimo, escala_maxima):
    """'Cuánto por encima de un mínimo está el alumno', en una escala de 0 a
    escala_maxima (ej. 0-10 para promedio, 0-100 para %, 1-10 para año de
    carrera). 50 exactamente en el mínimo, sube a 100 en escala_maxima, baja
    proporcionalmente por debajo de 0 si no llega al mínimo. None si la
    oferta no pidió mínimo para este criterio; 0 si lo pidió pero el alumno
    no cargó el dato (no se puede verificar, no es lo mismo que "no se pidió")."""
    if minimo is None:
        return None
    if valor_alumno is None:
        return 0
    if escala_maxima <= minimo:
        return 100 if valor_alumno >= minimo else _clamp_score(50 * valor_alumno / minimo) if minimo > 0 else 0
    if valor_alumno >= minimo:
        return _clamp_score(50 + 50 * (valor_alumno - minimo) / (escala_maxima - minimo))
    return _clamp_score(50 * valor_alumno / minimo) if minimo > 0 else 0

def _requisitos_avance(alumno, oferta):
    """[(etiqueta, cumple)] de los requisitos de avance de carrera que pidió
    la oferta (% de materias aprobadas, año de carrera mínimo)."""
    if alumno.situacion == "graduado" and (oferta.porcentaje_minimo_materias is not None or oferta.anio_carrera_minimo is not None):
        # Ronda 65: un graduado cumple cualquier requisito de avance.
        return [("ya se recibió, cumple los requisitos de avance de carrera", True)]
    reqs = []
    if oferta.porcentaje_minimo_materias is not None:
        tiene = alumno.porcentaje_materias_aprobadas
        reqs.append((
            f"{_formato_numero(tiene)}% de materias aprobadas (la oferta pide {_formato_numero(oferta.porcentaje_minimo_materias)}% o más)"
            if tiene is not None else f"% de materias aprobadas sin cargar (la oferta pide {_formato_numero(oferta.porcentaje_minimo_materias)}% o más)",
            tiene is not None and tiene >= oferta.porcentaje_minimo_materias,
        ))
    if oferta.anio_carrera_minimo is not None:
        tiene = alumno.anio_carrera
        reqs.append((
            f"está en {tiene}° año (la oferta pide {oferta.anio_carrera_minimo}° año o más)"
            if tiene is not None else f"año de carrera sin cargar (la oferta pide {oferta.anio_carrera_minimo}° año o más)",
            tiene is not None and tiene >= oferta.anio_carrera_minimo,
        ))
    return reqs

def _subscore_academico(alumno, oferta):
    """Criterio académico (reglas de Gonzalo, 2026-09-28):
    - Si la oferta pide promedio mínimo, cuenta SOLO el promedio: 50 justo en
      el mínimo, sube hasta 100 en 10, baja proporcionalmente por debajo.
    - Si no pide promedio pero sí % de materias y/o año de carrera mínimo:
      100 si cumple todos esos requisitos, 0 si no cumple alguno.
    - Si no pide nada de eso: None (el criterio no cuenta)."""
    if oferta.promedio_minimo is not None:
        return _subscore_minimo_creciente(alumno.promedio, oferta.promedio_minimo, 10.0)
    reqs = _requisitos_avance(alumno, oferta)
    if not reqs:
        return None
    return 100 if all(cumple for _, cumple in reqs) else 0

# --- Subscores de IA (habilidades y experiencia), cacheados en MatchScoreIA -

_SYSTEM_PROMPT = """Sos un asistente que evalúa la afinidad entre el perfil de un estudiante y una búsqueda laboral (pasantía, puesto part-time o full-time), para una plataforma argentina que conecta empresas con estudiantes y graduados recientes (Rookee). Evaluás CUATRO cosas por separado, cada una con un score de 0 a 100 y una explicación breve (1-2 frases, en español). Las explicaciones las leen tanto la empresa como la persona evaluada, así que escribilas sin sujeto y sin nombrar a ninguno de los dos: nunca digas "el alumno", "el candidato", "el estudiante", "vos" ni "la empresa" (por ejemplo: "Tiene experiencia en Java y React, pero no menciona herramientas de diseño"). Para referirte a la publicación decí siempre "el puesto", nunca "la búsqueda" ni "la oferta":

1. "habilidades" (DURAS): qué tan bien las habilidades TÉCNICAS/concretas del alumno (herramientas, lenguajes, tecnologías, conocimientos específicos) coinciden con las habilidades que pide la búsqueda.
2. "habilidades_blandas": qué tan bien el alumno demuestra habilidades BLANDAS relevantes para el puesto (comunicación, trabajo en equipo, liderazgo, proactividad, adaptabilidad, organización, etc.), a partir de su presentación personal, sus intereses y sus otras experiencias no laborales (voluntariados, viajes, actividades extracurriculares, participación en proyectos grupales, etc.) — evaluado en general, sin comparar contra un requisito puntual de la búsqueda salvo que la descripción del puesto mencione alguna explícitamente.
3. "experiencia": qué tan relevante es la experiencia LABORAL previa del alumno para este puesto puntual (a partir de área, título y descripción de la búsqueda). Además, tené en cuenta la preferencia explícita de la búsqueda sobre "Experiencia laboral previa deseada": si la empresa pidió específicamente que el candidato tenga experiencia previa (y describió de qué tipo), valorá mejor a los alumnos con experiencia relevante a lo descripto y peor a los que no tengan ninguna; si la empresa indicó que NO quiere candidatos con experiencia previa (busca a alguien sin trayectoria armada), no penalices al alumno por no tener experiencia — al contrario, si tiene mucha experiencia previa relevante y la búsqueda pidió explícitamente que no la tenga, bajá un poco el score; si es indiferente, no la tengas en cuenta para esta parte del criterio.
4. "perfil_buscado": qué tan bien el perfil GENERAL del alumno (carrera, educación, proyectos destacados, y su trayectoria en conjunto) coincide con el "perfil de candidato buscado" que la empresa describió en texto libre para esta búsqueda puntual. Si ese texto viene vacío, respondé igual con tu mejor estimación en base al resto de los datos (este criterio se descarta aparte, del lado de la aplicación, cuando la empresa no cargó nada). NO tengas en cuenta acá la experiencia laboral previa ni las habilidades puntuales (duras o blandas) — esas ya se evalúan en los otros tres criterios; este es solo sobre qué tan bien encaja el perfil general descripto.

Rúbrica para los cuatro scores:
- 85-100: coincidencia directa y fuerte.
- 60-84: coincidencia relevante pero parcial.
- 30-59: coincidencia débil, poco en común más allá de lo genérico.
- 0-29: prácticamente sin coincidencia.

La carrera, el % de materias aprobadas, el promedio, la franja horaria, la modalidad y otros requisitos estructurados YA se verificaron aparte — no los tengas en cuenta para "habilidades", "habilidades_blandas" ni "experiencia" (para "perfil_buscado" sí podés usar la carrera como dato de contexto, si el prompt de la empresa la menciona). Evaluá solamente afinidad de contenido a partir de los textos que te paso. Si algún campo viene vacío, evaluá con lo que sí haya; no inventes información que no está.

Respondé ÚNICAMENTE con un objeto JSON con esta forma exacta, sin texto adicional:
{"score_habilidades": <entero 0-100>, "explicacion_habilidades": "<texto>", "score_habilidades_blandas": <entero 0-100>, "explicacion_habilidades_blandas": "<texto>", "score_experiencia": <entero 0-100>, "explicacion_experiencia": "<texto>", "score_perfil_buscado": <entero 0-100>, "explicacion_perfil_buscado": "<texto>"}"""

# --- Justificaciones sin lector ------------------------------------------------
# Las leen la empresa y el rookee, así que no pueden hablar de "el alumno" ni de
# "la búsqueda". gpt-4o-mini a veces ignora esa regla del prompt: lo que venga
# mal se le pide reescribir una vez y, si sigue mal, se corrige con reemplazos.
CAMPOS_EXPLICACION = (
    "explicacion_habilidades", "explicacion_habilidades_blandas",
    "explicacion_experiencia", "explicacion_perfil_buscado",
)
_A_CAMBIAR = re.compile(
    r"\balumn[oa]s?\b|\bcandidat[oa]s?\b|\b(?:el|la|los|las|del|al) estudiantes?\b"
    r"|\b(?:la|esta) (?:b[uú]squeda|oferta|empresa)\b",
    re.IGNORECASE,
)
_SISTEMA_REESCRITURA = """Reescribís explicaciones breves de una plataforma de empleo. Las leen tanto la empresa como la persona evaluada.
Reglas: escribilas sin sujeto y sin nombrar a ninguno de los dos, nunca "el alumno", "el candidato", "el estudiante", "vos" ni "la empresa". Para referirte a la publicación decí "el puesto", nunca "la búsqueda" ni "la oferta".
No cambies el sentido, no agregues ni saques información y mantené la longitud.
Antes de responder, revisá cada texto: no puede quedar ninguna de esas palabras, tampoco en frases como "del alumno" o "en la búsqueda".
Ejemplo: "El alumno tiene habilidades en Java, útiles para esta búsqueda" pasa a "Tiene habilidades en Java, útiles para el puesto".
Respondé ÚNICAMENTE con un objeto JSON con las mismas claves que recibís."""

_PERSONA = r"(?:alumn[oa]|candidat[oa]|estudiante)"
_PUBLICACION = r"(?:b[uú]squeda|oferta|empresa)"
_REEMPLAZOS = (
    (rf"\b(?:los|las) (?:alumn|candidat)[oa]s\b", "los perfiles"),
    (rf"\b(?:los|las) estudiantes\b", "los perfiles"),
    (rf"\bdel {_PERSONA}\b|\bde la {_PERSONA}\b", "del perfil"),
    (rf"\bal {_PERSONA}\b|\ba la {_PERSONA}\b", "al perfil"),
    (rf"\b(?:el|la) {_PERSONA}\b", "el perfil"),
    (r"\b(?:alumn|candidat)[oa]s\b", "perfiles"),
    (r"\b(?:alumn|candidat)[oa]\b", "perfil"),
    (rf"\bde (?:la|esta) {_PUBLICACION}\b", "del puesto"),
    (rf"\ba (?:la|esta) {_PUBLICACION}\b", "al puesto"),
    (rf"\besta {_PUBLICACION}\b", "este puesto"),
    (rf"\bla {_PUBLICACION}\b", "el puesto"),
)

def _con_mayuscula_como(original, nuevo):
    return nuevo[0].upper() + nuevo[1:] if original[0].isupper() else nuevo

def _reemplazar_fijo(texto):
    """Último recurso. Al empezar una oración se saca el sujeto ("El alumno tiene"
    pasa a "Tiene"); en el medio se reemplaza por "el perfil" o "el puesto"."""
    texto = re.sub(
        rf"(^|[.;:]\s+)(?:el|la) {_PERSONA}\s+(\w)",
        lambda m: m.group(1) + (m.group(2) if m.group(1).strip() in (';', ':') else m.group(2).upper()), texto, flags=re.IGNORECASE,
    )
    for patron, nuevo in _REEMPLAZOS:
        texto = re.sub(patron, lambda m: _con_mayuscula_como(m.group(0), nuevo), texto, flags=re.IGNORECASE)
    return texto

def explicacion_a_corregir(texto):
    return bool(texto and _A_CAMBIAR.search(texto))

def explicaciones_sin_lector(textos):
    """Recibe {campo: texto} y devuelve los mismos campos sin mencionar al lector.
    Solo llama a la IA si hay algo para corregir; un fallo de la IA no rompe nada."""
    if not any(explicacion_a_corregir(t) for t in textos.values()):
        return textos
    resultado = dict(textos)
    try:
        nuevo = completar_json_ia(_SISTEMA_REESCRITURA, json.dumps(textos, ensure_ascii=False))
        for campo in textos:
            valor = nuevo.get(campo)
            if isinstance(valor, str) and valor.strip():
                resultado[campo] = valor.strip()
    except Exception:
        pass
    return {c: (_reemplazar_fijo(t) if explicacion_a_corregir(t) else t) for c, t in resultado.items()}

def corregir_explicaciones_guardadas(db, aplicar=True):
    """Corrige las justificaciones ya guardadas de ofertas activas, sin tocar
    puntajes ni `entradas_hash`. Solo procesa las que todavía están mal, así que
    correrla de nuevo no gasta en las ya arregladas. Devuelve cuántas tocó."""
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoOferta
    filas = (
        db.query(MatchScoreIA).join(OfertaPasantia, OfertaPasantia.id == MatchScoreIA.oferta_id)
        .filter(OfertaPasantia.estado == EstadoOferta.ACTIVA).all()
    )
    pendientes = [f for f in filas if any(explicacion_a_corregir(getattr(f, c)) for c in CAMPOS_EXPLICACION)]
    if not aplicar:
        return len(pendientes)
    for fila in pendientes:
        textos = {c: getattr(fila, c) for c in CAMPOS_EXPLICACION if getattr(fila, c)}
        for campo, texto in explicaciones_sin_lector(textos).items():
            setattr(fila, campo, texto)
        db.commit()
    return len(pendientes)

def _texto_experiencia_deseada(oferta):
    """Texto legible para el prompt de IA a partir de
    OfertaPasantia.experiencia_laboral_deseada_modo/_detalle (auditoría
    2026-08-27) — se suma al criterio "experiencia" (ver _SYSTEM_PROMPT;
    hasta la Ronda 52 se sumaba a "perfil_buscado", se movió porque es sobre
    experiencia laboral, no sobre el perfil general). Con INDIFERENTE
    devuelve un texto neutro explícito en vez de vacío, para que la IA no
    tenga que adivinar si la empresa no dijo nada o si dijo "me da igual" a
    propósito."""
    modo = oferta.experiencia_laboral_deseada_modo
    if modo == ExperienciaLaboralDeseadaModo.SI:
        detalle = (oferta.experiencia_laboral_deseada_detalle or "").strip()
        return f"Sí, busca candidatos con experiencia laboral previa" + (f": {detalle}" if detalle else " (sin más detalle).")
    if modo == ExperienciaLaboralDeseadaModo.NO:
        return "No — la búsqueda prefiere candidatos sin experiencia laboral previa."
    return "Indiferente — la experiencia laboral previa no es un factor para esta búsqueda."

def _texto_intereses_ia(alumno):
    """Intereses para la IA: el texto libre viejo y las entradas de hobbies.
    Sin hobbies queda igual que antes, así no cambia el hash de quien no tiene."""
    partes = [(alumno.intereses or "").strip(), _texto_intereses(alumno)]
    return "\n".join(p for p in partes if p) if partes[1] else (alumno.intereses or "")


def _texto_habilidades_lista(alumno):
    """Arma un texto plano separado por comas a partir de
    Alumno.habilidades_lista (entradas estructuradas, ver
    claude/diseno-cv-automatico.md §2.12) — reemplaza al viejo
    Alumno.habilidades (Text libre, deprecado)."""
    return ", ".join(h.habilidad for h in alumno.habilidades_lista)

def _entradas_texto(alumno, oferta):
    """Solo texto libre, sin datos personales (nombre, DNI, email, etc. no
    se mandan al proveedor de IA — ver sección de privacidad del diseño).

    habilidades/experiencia_laboral/otras_experiencias/educacion se arman a
    partir de las entradas estructuradas del alumno, no de los campos Text
    libres deprecados (ver la nota al principio del archivo). Para las 3
    secciones de "entradas" se reusa _texto_crudo_seccion_entradas (mismo
    armador de encabezados — fechas, jerarquía, institución, etc. — que ya
    usa cv_generador.py para el CV) con usa_ia=False, así nunca dispara una
    llamada de IA extra acá: solo arma el texto crudo, sin pulir nada."""
    return {
        "oferta_titulo": oferta.titulo or "",
        # Un perfil de un programa suma lo que va a hacer ahí (Ronda 91). Va
        # dentro de la descripción y no como clave nueva: una clave nueva
        # cambiaría el hash de todas las búsquedas y recalcularía todo.
        "oferta_descripcion": (oferta.descripcion or "") + (
            f"\nEn este perfil va a: {oferta.tareas_perfil}" if getattr(oferta, "tareas_perfil", None) else ""
        ),
        "oferta_area": oferta.area or "",
        "oferta_habilidades_deseadas": oferta.habilidades_deseadas or "",
        # Perfil de candidato buscado (Ronda 34, 2026-08-15) — ver
        # prompt_perfil_buscado en app/models/empresas.py.
        "oferta_prompt_perfil_buscado": oferta.prompt_perfil_buscado or "",
        # Experiencia laboral previa deseada (auditoría 2026-08-27) — se
        # arma acá como un texto legible para el prompt, ver
        # _texto_experiencia_deseada más abajo.
        "oferta_experiencia_laboral_deseada": _texto_experiencia_deseada(oferta),
        # Ronda 65: la IA sabe si es estudiante o graduado/a reciente, y el
        # tipo de puesto (pasantía / part-time / full-time).
        "alumno_carrera": (
            f"{alumno.carrera or ''} (graduado/a"
            + (f", egresó el {alumno.fecha_egreso_estimada.strftime('%d/%m/%Y')})" if alumno.fecha_egreso_estimada else ")")
            if alumno.situacion == "graduado" else (alumno.carrera or "")
        ),
        "oferta_tipo_puesto": {"pasantia": "Pasantía", "part_time": "Part-time", "full_time": "Full-time"}.get(oferta.tipo_puesto, ""),
        "alumno_habilidades": _texto_habilidades_lista(alumno),
        "alumno_experiencia_laboral": _texto_crudo_seccion_entradas("experiencia_laboral", alumno, usa_ia=False)["texto"],
        "alumno_otras_experiencias": _texto_crudo_seccion_entradas("otras_experiencias", alumno, usa_ia=False)["texto"],
        "alumno_presentacion_personal": alumno.presentacion_personal or "",
        # Hobbies e intereses son una sola sección del perfil (2026-11-23): el
        # texto libre viejo más las entradas de hobbies, que antes la IA no veía.
        "alumno_intereses": _texto_intereses_ia(alumno),
        # Se suman acá porque "perfil_buscado" evalúa el perfil COMPLETO del
        # alumno, no solo habilidades/experiencia (a diferencia de los otros
        # dos criterios, que no los necesitaban).
        "alumno_educacion": _texto_crudo_seccion_entradas("educacion", alumno, usa_ia=False)["texto"],
        "alumno_proyectos_destacados": alumno.proyectos_destacados or "",
    }

def _hash_entradas(entrada):
    canonico = json.dumps(entrada, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(canonico.encode("utf-8")).hexdigest()

def _armar_user_prompt(entrada):
    return (
        "BÚSQUEDA:\n"
        f"Título: {entrada['oferta_titulo']}\n"
        f"Tipo de puesto: {entrada['oferta_tipo_puesto']}\n"
        f"Área: {entrada['oferta_area']}\n"
        f"Descripción: {entrada['oferta_descripcion']}\n"
        f"Habilidades deseadas: {entrada['oferta_habilidades_deseadas']}\n"
        f"Perfil de candidato buscado (texto libre de la empresa): {entrada['oferta_prompt_perfil_buscado']}\n"
        f"Experiencia laboral previa deseada: {entrada['oferta_experiencia_laboral_deseada']}\n\n"
        "ALUMNO:\n"
        f"Carrera: {entrada['alumno_carrera']}\n"
        f"Habilidades: {entrada['alumno_habilidades']}\n"
        f"Experiencia laboral: {entrada['alumno_experiencia_laboral']}\n"
        f"Otras experiencias: {entrada['alumno_otras_experiencias']}\n"
        f"Presentación personal: {entrada['alumno_presentacion_personal']}\n"
        f"Intereses: {entrada['alumno_intereses']}\n"
        f"Educación: {entrada['alumno_educacion']}\n"
        f"Proyectos destacados: {entrada['alumno_proyectos_destacados']}"
    )

def _score_valido(valor):
    try:
        return _clamp_score(float(valor))
    except (TypeError, ValueError):
        return None

def _cache_incompleto(match_ia, oferta):
    """Cálculos guardados antes de que existiera algún criterio (ej. los de
    antes de la Ronda 52 no tienen "habilidades blandas"): el hash de las
    entradas no cambió, pero les falta un score, y ese criterio quedaba
    afuera de la fórmula sin que nadie lo notara (2026-09-28). Se recalculan."""
    if match_ia.score_habilidades is None or match_ia.score_habilidades_blandas is None or match_ia.score_experiencia is None:
        return True
    return bool(oferta.prompt_perfil_buscado) and match_ia.score_perfil_buscado is None

# Si la IA falló para un par, no se reintenta en cada carga de la lista (con
# OpenAI caído, cada apertura reintentaba todos los pares fallidos): se espera
# este plazo, salvo que cambien los datos del rookee o de la búsqueda (2026-11-20).
REINTENTO_TRAS_ERROR = timedelta(hours=1)


def _error_reciente(match_ia):
    cuando = match_ia.calculado_en
    if cuando is None:
        return False
    if cuando.tzinfo is None:
        cuando = cuando.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - cuando < REINTENTO_TRAS_ERROR


def _obtener_o_calcular_match_ia(db, alumno, oferta, cache=None):
    """Devuelve el MatchScoreIA cacheado para este par, llamando a la IA
    solo si no existe todavía o si cambió el texto relevante desde la
    última vez (entradas_hash). Nunca lanza — si la IA no está configurada
    (IAProveedorNoConfigurado) o falla (red, JSON inválido, etc.), guarda el
    error en la fila y deja los scores en None (o los valores viejos, si
    ya había un cálculo previo exitoso y esta vez solo falló el reintento)."""
    entrada = _entradas_texto(alumno, oferta)
    hash_actual = _hash_entradas(entrada)
    # `cache` = {alumno_id: MatchScoreIA} de esta oferta, traído en una sola
    # consulta por quien recorre una lista (get_candidatos_para_oferta).
    existente = (
        cache.get(alumno.id) if cache is not None
        else db.query(MatchScoreIA).filter_by(alumno_id=alumno.id, oferta_id=oferta.id).first()
    )
    if existente and existente.entradas_hash == hash_actual and existente.error is None and not _cache_incompleto(existente, oferta):
        return existente
    if existente and existente.entradas_hash == hash_actual and existente.error is not None and _error_reciente(existente):
        return existente
    if not existente:
        existente = MatchScoreIA(alumno_id=alumno.id, oferta_id=oferta.id)
        db.add(existente)
    try:
        resultado = completar_json_ia(_SYSTEM_PROMPT, _armar_user_prompt(entrada))
        resultado.update(explicaciones_sin_lector({c: resultado[c] for c in CAMPOS_EXPLICACION if isinstance(resultado.get(c), str)}))
        existente.score_habilidades = _score_valido(resultado.get("score_habilidades"))
        existente.explicacion_habilidades = resultado.get("explicacion_habilidades")
        existente.score_habilidades_blandas = _score_valido(resultado.get("score_habilidades_blandas"))
        existente.explicacion_habilidades_blandas = resultado.get("explicacion_habilidades_blandas")
        existente.score_experiencia = _score_valido(resultado.get("score_experiencia"))
        existente.explicacion_experiencia = resultado.get("explicacion_experiencia")
        # "perfil_buscado" solo tiene sentido si la oferta cargó un prompt —
        # si no, se descarta lo que haya devuelto la IA (ver _SYSTEM_PROMPT:
        # igual le pedimos que responda algo, para no complicar el JSON con
        # un campo condicional) y queda en None, igual que cualquier otro
        # criterio "sin dato" (ver _combinar_subscores).
        if oferta.prompt_perfil_buscado:
            existente.score_perfil_buscado = _score_valido(resultado.get("score_perfil_buscado"))
            existente.explicacion_perfil_buscado = resultado.get("explicacion_perfil_buscado")
        else:
            existente.score_perfil_buscado = None
            existente.explicacion_perfil_buscado = None
        existente.proveedor_ia = f"{os.getenv('IA_PROVIDER', 'openai')}:{os.getenv('IA_MODELO', 'gpt-4o-mini')}"
        existente.error = None
    except (IAProveedorNoConfigurado, IARespuestaInvalida, Exception) as e:
        existente.error = str(e)
    existente.entradas_hash = hash_actual
    existente.calculado_en = datetime.now(timezone.utc)
    try:
        db.commit()
    except IntegrityError:
        # Otro proceso calculó este mismo par al mismo tiempo (el precálculo del
        # registro y la carga del panel): vale el que llegó primero.
        db.rollback()
        return db.query(MatchScoreIA).filter_by(alumno_id=alumno.id, oferta_id=oferta.id).one()
    db.refresh(existente)
    return existente

# --- Combinación ponderada ---------------------------------------------------

def _combinar_subscores(subscores, pesos):
    """subscores/pesos: dict con claves 'habilidades'/'habilidades_blandas'/
    'experiencia'/'academico'/'perfil_buscado'. Ignora (renormaliza sobre) los criterios
    sin dato (None) — ej. si la oferta no pidió nada académico, ese grupo
    no resta ni suma, se reparte el peso entre los que sí tienen dato.
    Devuelve None solo si NINGÚN criterio tiene dato todavía (típicamente,
    la IA no se calculó nunca y la oferta tampoco pidió nada de regla)."""
    disponibles = [(clave, valor) for clave, valor in subscores.items() if valor is not None]
    if not disponibles:
        return None
    peso_total = sum(pesos.get(clave, 0) for clave, _ in disponibles)
    if peso_total <= 0:
        return round(sum(valor for _, valor in disponibles) / len(disponibles))
    return round(sum(valor * pesos.get(clave, 0) for clave, valor in disponibles) / peso_total)

def _armar_explicacion(match_ia):
    # Orden alineado con los sliders del frontend (Ronda 52, pedido de
    # Gonzalo): perfil, experiencia laboral, habilidades blandas,
    # habilidades duras.
    partes = []
    # Solo si la oferta cargó el prompt (ver _obtener_o_calcular_match_ia,
    # que ya deja explicacion_perfil_buscado en None si no).
    if match_ia and match_ia.explicacion_perfil_buscado:
        partes.append(f"Perfil: {match_ia.explicacion_perfil_buscado}")
    if match_ia and match_ia.explicacion_experiencia:
        partes.append(f"Experiencia laboral: {match_ia.explicacion_experiencia}")
    if match_ia and match_ia.explicacion_habilidades_blandas:
        partes.append(f"Habilidades blandas: {match_ia.explicacion_habilidades_blandas}")
    if match_ia and match_ia.explicacion_habilidades:
        partes.append(f"Habilidades duras: {match_ia.explicacion_habilidades}")
    return " ".join(partes) if partes else None

def _formato_numero(valor):
    return f"{valor:g}" if isinstance(valor, (int, float)) else str(valor)

def _explicacion_academico(alumno, oferta):
    """Texto de la regla académica (no usa IA): qué pidió la oferta y qué
    tiene el alumno, más cómo se traduce a puntaje."""
    if oferta.promedio_minimo is not None:
        tiene = _formato_numero(alumno.promedio) if alumno.promedio is not None else "sin cargar"
        return (
            f"Promedio {tiene} (la oferta pide {_formato_numero(oferta.promedio_minimo)} o más). "
            "Tener justo el promedio mínimo equivale a 50 puntos; sube hasta 100 con un promedio de 10 "
            "y baja por debajo de 50 si no llega al mínimo. Como la oferta pide promedio, "
            "solo se tiene en cuenta el promedio."
        )
    reqs = _requisitos_avance(alumno, oferta)
    if not reqs:
        return None
    cumple_todos = all(cumple for _, cumple in reqs)
    detalle = "; ".join(etiqueta for etiqueta, _ in reqs)
    return (
        f"La oferta no pide promedio, así que se evalúa el avance de carrera: {detalle}. "
        + ("Cumple el requisito, por eso tiene 100 puntos." if cumple_todos and len(reqs) == 1
           else "Cumple todos los requisitos, por eso tiene 100 puntos." if cumple_todos
           else "No cumple con lo pedido, por eso tiene 0 puntos.")
    )

# Orden de los sliders de la oferta (Ronda 52) y nombres visibles.
CRITERIOS = [
    ("perfil_buscado", "Perfil", "peso_perfil_buscado"),
    ("experiencia", "Experiencia laboral", "peso_experiencia"),
    ("habilidades_blandas", "Habilidades blandas", "peso_habilidades_blandas"),
    ("habilidades", "Habilidades duras", "peso_habilidades"),
    ("academico", "Desempeño académico", "peso_academico"),
]

def _armar_detalle(match_ia, alumno, oferta, subscores):
    """Desglose por criterio para la empresa (2026-09-28): puntaje 0-100,
    peso configurado, peso efectivo (el que realmente usó la fórmula, tras
    repartir el de los criterios sin puntaje) y justificación — o el motivo
    por el que el criterio no cuenta."""
    explicaciones = {
        "perfil_buscado": match_ia.explicacion_perfil_buscado,
        "experiencia": match_ia.explicacion_experiencia,
        "habilidades_blandas": match_ia.explicacion_habilidades_blandas,
        "habilidades": match_ia.explicacion_habilidades,
        "academico": _explicacion_academico(alumno, oferta),
    }
    cuentan = {c for c, _, campo in CRITERIOS if subscores[c] is not None and (getattr(oferta, campo) or 0) > 0}
    peso_total = sum(getattr(oferta, campo) or 0 for c, _, campo in CRITERIOS if c in cuentan)
    detalle = []
    for clave, nombre, campo in CRITERIOS:
        peso = getattr(oferta, campo) or 0
        score = subscores[clave]
        motivo = None
        if peso <= 0:
            motivo = "La oferta le dio peso 0: no cuenta para el puntaje."
        elif score is None:
            if clave == "perfil_buscado" and not oferta.prompt_perfil_buscado:
                motivo = "La oferta no describió un perfil de rookee buscado: su peso se reparte entre los demás criterios."
            elif clave == "academico":
                motivo = "La oferta no pidió promedio, % de materias ni año de carrera mínimos: su peso se reparte entre los demás criterios."
            else:
                motivo = "Todavía no se pudo calcular (la IA no respondió): su peso se reparte entre los demás criterios."
        detalle.append({
            "clave": clave,
            "nombre": nombre,
            "score": score,
            "peso": peso,
            "peso_efectivo": round(100 * peso / peso_total, 1) if clave in cuentan and peso_total else None,
            "explicacion": explicaciones[clave] if score is not None else None,
            "motivo_sin_puntaje": motivo,
        })
    return detalle

SIN_MATCHEABILIDAD = {"score": None, "explicacion": None, "subscores": None, "detalle": None}


def calcular_matcheabilidad(db, alumno, oferta, premium=None, cache_ia=None):
    """Punto de entrada del servicio. Devuelve:
        {"score": int|None, "explicacion": str|None, "subscores": {...}}
    Nunca lanza — un fallo de la IA se refleja como subscores de
    habilidades/habilidades_blandas/experiencia/perfil_buscado en None (el
    score final se arma solo con lo que sí hay), no como una excepción que
    tumbe el endpoint que llama a esto.

    Plan tradicional (2026-10-28, ver app/services/planes.py): si con este
    estudiante la empresa de la oferta no es premium, no hay matcheabilidad
    para nadie (ni la empresa ni el estudiante la ven) y no se llama a la IA.
    Todos los cálculos pasan por acá, así que este es el único corte.

    Para recorrer una lista (2026-11-20): `premium` = el plan del par ya
    resuelto por quien llama (evita una consulta de facultades por rookee) y
    `cache_ia` = las filas de MatchScoreIA de la oferta, traídas juntas."""
    if oferta.es_programa:
        # Programa de pasantías (Ronda 89): la del perfil donde más matchea, más
        # `perfiles` (ver app/services/programa.py). El programa no tiene la suya.
        from app.services.programa import matcheabilidad_programa
        return matcheabilidad_programa(db, alumno, oferta)
    if premium is None:
        from app.services.planes import es_premium_con
        premium = es_premium_con(db, oferta.empresa, alumno, oferta=oferta)
    if not premium:
        return dict(SIN_MATCHEABILIDAD)
    match_ia = _obtener_o_calcular_match_ia(db, alumno, oferta, cache=cache_ia)
    subscores = {
        "habilidades": match_ia.score_habilidades,
        "habilidades_blandas": match_ia.score_habilidades_blandas,
        "experiencia": match_ia.score_experiencia,
        "academico": _subscore_academico(alumno, oferta),
        "perfil_buscado": match_ia.score_perfil_buscado,
    }
    pesos = {
        "habilidades": oferta.peso_habilidades,
        "habilidades_blandas": oferta.peso_habilidades_blandas,
        "experiencia": oferta.peso_experiencia,
        "academico": oferta.peso_academico,
        "perfil_buscado": oferta.peso_perfil_buscado,
    }
    return {
        "score": _combinar_subscores(subscores, pesos),
        "explicacion": _armar_explicacion(match_ia),
        "subscores": subscores,
        "detalle": _armar_detalle(match_ia, alumno, oferta, subscores),
    }
