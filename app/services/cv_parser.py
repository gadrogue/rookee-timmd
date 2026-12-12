"""
Parseo de CV con IA — Fase A de "CV automático + autocompletado de
perfil" (ver claude/diseno-cv-automatico.md en el proyecto para el diseño
completo).

Flujo: el alumno sube un PDF → se extrae el texto (`extraer_texto_pdf`) →
se lo mandamos a la IA pidiendo un JSON con los campos del perfil que
pudo inferir (`parsear_cv`) → el resultado se devuelve tal cual al
frontend para que prellene el formulario de "Editar perfil" (POST
/alumnos/cv) o el de registro inicial (POST /auth/analizar-cv, ronda 22 —
mismo servicio para los dos, ver CAMPOS_PERSONALES más abajo) — **nunca se
guarda solo en `Alumno`**, el alumno revisa/corrige cada campo antes de
confirmar (decisión de diseño confirmada, ver §1.5 del documento).

Por eso mismo, acá adentro somos permisivos: si la IA devuelve algo raro
para un campo puntual (fecha en un formato no reconocido, promedio con
coma en vez de punto, un valor fuera de rango), preferimos descartar ESE
campo (queda `None`, el alumno lo carga a mano) antes que:
  (a) inventar/adivinar un valor, o
  (b) tirar abajo el resto de los campos que sí se pudieron leer bien.

IMPORTANTE — todavía no está conectado a ningún endpoint. Igual que
`matcheabilidad.py` en su momento, este módulo está pensado para poder
probarse standalone antes de cablearlo a `POST /alumnos/cv` (paso
siguiente del plan, pendiente de tener el repo real disponible).
"""
import re
from datetime import date, datetime

from app.services.ia_provider import completar_json_ia, IAProveedorNoConfigurado, IARespuestaInvalida
from app.models.enums import JerarquiaExperiencia, NivelEstudio, EstadoEstudio, NivelIdioma

# --- Extracción de texto del PDF ---------------------------------------------

class PDFSinTextoLegible(Exception):
    """El PDF no tiene texto seleccionable (típicamente porque es un escaneo/
    imagen). OCR queda fuera de alcance en la v1 (ver diseño, §1.2) — en vez
    de fallar en silencio o mandarle texto vacío a la IA, se lo avisamos a
    quien llama para que le muestre un mensaje claro al alumno."""

def extraer_texto_pdf(archivo) -> str:
    """`archivo`: path (str) o file-like (BytesIO) — lo que acepte
    `pypdf.PdfReader` directo. Devuelve el texto de todas las páginas
    concatenado. Lanza PDFSinTextoLegible si no se pudo extraer texto
    útil (típicamente un PDF escaneado sin capa de texto)."""
    from pypdf import PdfReader  # import perezoso, mismo criterio que ia_provider.py con openai

    lector = PdfReader(archivo)
    partes = [pagina.extract_text() or "" for pagina in lector.pages]
    texto = "\n".join(partes).strip()
    # Umbral bajo a propósito: un CV real, aunque sea cortito, tiene bastante
    # más que un puñado de caracteres. Menos que esto es casi siempre un PDF
    # sin capa de texto (imagen/escaneo) donde extract_text() devuelve basura
    # o casi nada.
    if len(texto) < 40:
        raise PDFSinTextoLegible(
            "No se pudo extraer texto legible del PDF — probablemente es un "
            "escaneo/imagen sin texto seleccionable. Completá el perfil a mano."
        )
    return texto

# --- Parseo con IA -------------------------------------------------------

# Mismos campos identificados en el diseño (§1.3): texto libre + "duros".
# Se usa tanto para el prompt como para saber qué claves esperar/validar
# en la respuesta.
CAMPOS_TEXTO_LIBRE = (
    "presentacion_personal", "linkedin_url", "portfolio_url",
    # "proyectos_destacados" es un campo nuevo sugerido — suele aparecer en
    # un CV y hoy no se captura en ningún lado del perfil.
    "proyectos_destacados",
)
CAMPOS_DUROS = (
    "universidad", "carrera", "anio_carrera", "promedio",
    "porcentaje_materias_aprobadas", "fecha_egreso_estimada",
)
# Entradas estructuradas (2026-08-18, ver claude/diseno-cv-automatico.md,
# sección de entradas estructuradas — y su seguimiento del mismo día,
# "autocompletar correctamente desde un PDF subido"): experiencia laboral,
# educación complementaria y otras experiencias dejaron de ser texto libre
# en "Editar perfil" (PanelAlumno.js) — ahora son listas de entradas
# repetibles (ExperienciaLaboral/EducacionAlumno/OtraExperienciaAlumno, ver
# app/models/alumnos.py). Acá la IA devuelve directamente una lista de
# entradas por sección (en vez de un párrafo único) para que el frontend
# pueda prellenar las tarjetas repetibles tal cual — cada entrada limpia
# pasa sin cambios por ExperienciaLaboralInput/EducacionInput/
# OtraExperienciaInput (app/schemas/alumnos.py), así que lo que devuelve
# este módulo es exactamente lo que el formulario espera.
#
# "idiomas_lista"/"habilidades_lista" (2026-08-19) se suman acá con el
# mismo criterio — ANTES eran parte de CAMPOS_TEXTO_LIBRE ("habilidades",
# "idiomas") y quedaron sacadas de ahí arriba: ya no son un párrafo único,
# son listas de IdiomaInput/HabilidadInput (ver app/models/alumnos.py,
# pedido de Gonzalo de separar habilidades en bullet points y agregar
# idiomas con nivel de fluidez).
CAMPOS_ENTRADAS = (
    "experiencias_laborales", "educaciones", "otras_experiencias_lista",
    "idiomas_lista", "habilidades_lista",
)
# Datos personales/de contacto — agregados en la ronda 23 (ver
# claude/roadmap-pendientes.md) para que POST /auth/analizar-cv pueda
# prellenar también el registro inicial, donde todavía no existe ninguna
# cuenta con estos datos ya cargados. IMPORTANTE: en "Editar perfil"
# (POST /alumnos/cv) estos campos vuelven igual en la respuesta —parsear_cv
# es el mismo servicio para los dos flujos— pero el frontend de PanelAlumno
# los descarta a propósito antes de prellenar el formulario de edición (ver
# manejarSeleccionCV en frontend/src/PanelAlumno.js): ahí ya existe una
# cuenta con estos datos, no tiene sentido pisarlos con lo que diga un CV
# viejo, y "provincia"/"localidad" ahí no tienen todavía el mismo chequeo
# "¿está en la lista?" que sí implementamos en Registro.js.
# El teléfono se sacó el 2026-09-28 (la plataforma ya no le pide teléfono al
# estudiante; el contacto es por el chat).
CAMPOS_PERSONALES = ("nombre", "apellido", "email", "provincia", "localidad")

_SYSTEM_PROMPT = """Sos un asistente que lee el texto de un CV de un estudiante universitario o graduado reciente argentino y lo traduce a los campos de un formulario de perfil, para una plataforma de pasantías y primer empleo (Rookee). El alumno va a revisar y poder corregir todo lo que devuelvas antes de guardar nada — tu trabajo es extraer lo mejor posible, NO inventar ni completar con suposiciones lo que el CV no dice.

Devolvé ÚNICAMENTE un objeto JSON con esta forma exacta (todas las claves presentes, usá null en la que no puedas inferir del texto, y lista vacía [] en las de "experiencias_laborales"/"educaciones"/"otras_experiencias_lista" si el CV no tiene nada de eso):
{
  "nombre": "<string o null, nombre de pila>",
  "apellido": "<string o null>",
  "email": "<string o null, casilla de correo>",
  "provincia": "<string o null, provincia argentina de residencia si se puede inferir>",
  "localidad": "<string o null, ciudad/localidad de residencia si se puede inferir>",
  "universidad": "<string o null>",
  "carrera": "<string o null>",
  "anio_carrera": "<entero 1-10 o null, año de la carrera que está cursando actualmente, no año calendario>",
  "promedio": "<número 0-10 o null, con punto decimal (ej. 8.5)>",
  "porcentaje_materias_aprobadas": "<número 0-100 o null>",
  "fecha_egreso_estimada": "<fecha en formato YYYY-MM-DD o null>",
  "presentacion_personal": "<string o null, un párrafo tipo 'Acerca de mí' si el CV tiene algo así, o un resumen breve armado a partir del perfil general>",
  "linkedin_url": "<string o null>",
  "portfolio_url": "<string o null, GitHub/portfolio personal>",
  "proyectos_destacados": "<string o null, proyectos personales o académicos relevantes que el CV mencione>",
  "experiencias_laborales": [
    {
      "puesto": "<string, obligatorio — nombre del puesto/título>",
      "jerarquia": "<uno de: pasante_trainee, junior, semi_senior, senior, jefe_supervisor, gerente_manager, director, dueño_emprendedor — o null si no se puede inferir>",
      "empresa": "<string, obligatorio — nombre de la empresa o negocio>",
      "pais": "<string o null, en español (ej. 'Argentina')>",
      "industria": "<string o null, tipo de industria>",
      "area": "<string o null, área de trabajo (ej. 'Marketing', 'Sistemas / Tecnología (IT)')>",
      "subarea": "<string o null, subárea más específica si el CV la menciona>",
      "mes_inicio": "<entero 1-12 o null>",
      "anio_inicio": "<entero (año) o null>",
      "actualmente": "<true si el CV indica que sigue trabajando ahí (ej. 'actualidad', 'a la fecha'), false en caso contrario>",
      "mes_fin": "<entero 1-12 o null, null si actualmente=true>",
      "anio_fin": "<entero (año) o null, null si actualmente=true>",
      "descripcion": "<string o null, breve descripción de las tareas/logros de ese puesto>"
    }
  ],
  "educaciones": [
    {
      "titulo": "<string, obligatorio — ej. 'Bachiller en Economía y Gestión', 'Curso de Python'. NO repitas acá la carrera universitaria principal (esa va en 'carrera'/'universidad' arriba) — esto es para secundario, cursos, posgrados, carreras previas, etc.>",
      "pais": "<string o null, en español>",
      "institucion": "<string o null>",
      "area_estudio": "<string o null>",
      "nivel_estudio": "<uno de: secundario, terciario, universitario, posgrado_maestria, doctorado, curso_certificacion — o null si no se puede inferir>",
      "estado_estudio": "<uno de: en_curso, completo, incompleto — o null si no se puede inferir>",
      "mes_inicio": "<entero 1-12 o null>",
      "anio_inicio": "<entero (año) o null>",
      "actualmente": "<true si el CV indica que todavía está cursando/asistiendo, false en caso contrario>",
      "mes_fin": "<entero 1-12 o null, año/mes de finalización o previsto, null si actualmente=true>",
      "anio_fin": "<entero (año) o null, null si actualmente=true>",
      "descripcion": "<string o null>"
    }
  ],
  "otras_experiencias_lista": [
    {
      "titulo": "<string, obligatorio — ej. 'Voluntariado en ONG ambiental', 'Intercambio estudiantil'. Si el CV ya trae esta información como bullets/ítems cortos (por ejemplo bajo un encabezado 'Otras experiencias'), usá el texto completo de cada bullet como 'titulo' — NUNCA lo dejes vacío ni descartes el ítem solo porque es una frase corta sin fecha por separado.>",
      "mes_inicio": "<entero 1-12 o null>",
      "anio_inicio": "<entero (año) o null>",
      "mes_fin": "<entero 1-12 o null>",
      "anio_fin": "<entero (año) o null>",
      "descripcion": "<string o null>"
    }
  ],
  "idiomas_lista": [
    {
      "idioma": "<string, obligatorio — nombre del idioma, ej. 'Inglés', 'Portugués'>",
      "nivel": "<uno de: basico, intermedio, avanzado, fluido, muy_fluido, nativo — un solo nivel general que cubra oral y escrito juntos (NO separes oral/escrito), o null si no se puede inferir>"
    }
  ],
  "habilidades_lista": [
    {
      "habilidad": "<string, obligatorio — UNA habilidad puntual y corta por entrada, ej. 'Manejo de paquete Office', 'Resolución de problemas', 'Python'. Nunca metas varias habilidades juntas en un mismo string separadas por comas o puntos.>"
    }
  ]
}

Reglas:
- Si un dato no aparece en el texto, o no estás razonablemente seguro, devolvé null para ese campo — no adivines.
- "anio_carrera" es el año de cursada actual (ej. si dice "estudiante avanzado, 4to año" -> 4), no el año calendario de ingreso.
- "nombre"/"apellido": si el CV tiene un nombre completo, separalo lo mejor que puedas en nombre y apellido. Si no podés separarlo con confianza, devolvé null en los dos antes que adivinar mal.
- "experiencias_laborales"/"educaciones"/"otras_experiencias_lista": una entrada por cada puesto/estudio/experiencia distinta que identifiques en el CV, en el mismo orden en que aparecen ahí. Si el CV menciona la experiencia laboral como un solo párrafo sin separar por puesto, hacé lo mejor posible para separarla en entradas individuales (una por empresa/puesto). "puesto"/"empresa" (experiencia) y "titulo" (educación/otras) son obligatorios — si no podés identificar ese dato mínimo para un ítem puntual, no lo incluyas como entrada.
- "otras_experiencias_lista" en particular: si el CV ya trae esta sección organizada en bullets/líneas cortas (ej. "Capitán del equipo de fútbol del colegio (2017-2022)"), CADA bullet es una entrada propia y "titulo" es el texto completo de ese bullet (podés recortar fechas al final hacia mes_inicio/anio_inicio/mes_fin/anio_fin si están entre paréntesis o claramente separadas, sin inventar) — preferí un "titulo" un poco largo antes que perder la entrada por dejarlo vacío.
- "educaciones" es para educación COMPLEMENTARIA a universidad/carrera (que ya se piden aparte arriba): secundario, cursos, posgrados, carreras previas, etc. — no dupliques ahí la carrera universitaria principal.
- "habilidades_lista": separá SIEMPRE en entradas individuales, una habilidad por ítem — si el CV las lista con viñetas, comas o puntos ("Manejo de paquete Office. Resolución de problemas. Trabajo en equipo"), separá cada una en su propia entrada; nunca agrupes varias en el mismo string.
- "idiomas_lista": una entrada por cada idioma que el CV mencione, con su nivel si se puede inferir razonablemente (uno solo, cubriendo oral y escrito juntos) — no inventes un nivel si el CV no da ninguna pista.
- "jerarquia"/"nivel_estudio"/"estado_estudio"/"nivel" (idiomas): usá EXACTAMENTE uno de los valores listados (en minúscula, con guion bajo) o null — nunca inventes un valor fuera de esa lista.
- NO pidas ni devuelvas el DNI del alumno — ese sí queda fuera del alcance de este formulario."""

def _armar_user_prompt(texto_cv: str) -> str:
    return f"TEXTO DEL CV:\n{texto_cv}"

# --- Validación/limpieza de la respuesta de la IA ----------------------------
# Mismo espíritu que _score_valido en matcheabilidad.py: la IA puede
# devolver algo mal formado (tipos raros, formatos de fecha/número que no
# esperamos) y no queremos que eso rompa el endpoint ni que se cuele un
# valor sin sentido en el formulario — mejor None (el alumno lo carga a
# mano) que un dato inventado o mal interpretado.

def _texto_o_none(valor, largo_maximo=4000):
    if not isinstance(valor, str):
        return None
    limpio = valor.strip()
    if not limpio:
        return None
    return limpio[:largo_maximo]

def _entero_o_none(valor, minimo, maximo):
    try:
        numero = int(round(float(valor)))
    except (TypeError, ValueError):
        return None
    if not (minimo <= numero <= maximo):
        return None
    return numero

def _flotante_o_none(valor, minimo, maximo):
    if isinstance(valor, str):
        # Formato argentino común en CVs ("8,50") — si no hay un punto ya
        # presente, probamos la coma como separador decimal.
        valor = valor.strip()
        if "," in valor and "." not in valor:
            valor = valor.replace(",", ".")
    try:
        numero = float(valor)
    except (TypeError, ValueError):
        return None
    if not (minimo <= numero <= maximo):
        return None
    return round(numero, 2)

_FORMATOS_FECHA = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y")

def _fecha_o_none(valor):
    if not isinstance(valor, str) or not valor.strip():
        return None
    texto = valor.strip()
    for formato in _FORMATOS_FECHA:
        try:
            return datetime.strptime(texto, formato).date().isoformat()
        except ValueError:
            continue
    return None

_URL_RE = re.compile(r"^https?://", re.IGNORECASE)
# Muchos CVs listan LinkedIn/GitHub sin el esquema ("linkedin.com/in/juan",
# "www.github.com/juan") — en vez de descartarlos (perder un dato bueno),
# si tiene pinta de dominio+path le anteponemos https://. Si ni así parece
# una URL, ahí sí la descartamos en vez de forzar algo raro.
_DOMINIO_RE = re.compile(r"^[\w.-]+\.[a-zA-Z]{2,}(/\S*)?$")

def _url_o_none(valor):
    texto = _texto_o_none(valor, largo_maximo=300)
    if texto is None:
        return None
    if _URL_RE.match(texto):
        return texto
    if _DOMINIO_RE.match(texto):
        return f"https://{texto}"
    return None

# Chequeo liviano a propósito (no es el validador final): solo para no
# devolverle al frontend algo obviamente roto ("Juan Pérez", "sin mail").
# La validación estricta de verdad pasa recién al registrarse/guardar
# (EmailStr en RegistroAlumnoInput / ActualizarAlumnoInput), donde el
# alumno ya tuvo oportunidad de revisar y corregir el campo.
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

def _email_o_none(valor):
    texto = _texto_o_none(valor, largo_maximo=200)
    if texto is None:
        return None
    texto = texto.lower()
    if not _EMAIL_RE.match(texto):
        return None
    return texto

# --- Limpieza de las entradas estructuradas (2026-08-18) ---------------------
# Mismo espíritu que el resto del módulo: preferimos descartar UNA entrada
# puntual (o un campo puntual dentro de ella) antes que tirar abajo toda la
# lista o toda la respuesta por un dato mal formado de la IA. Lo que sale de
# acá pasa sin cambios por ExperienciaLaboralInput/EducacionInput/
# OtraExperienciaInput (app/schemas/alumnos.py) — por eso las claves de cada
# dict coinciden exacto con esos schemas.

_TOPE_ENTRADAS_POR_SECCION = 20  # límite generoso — ningún CV real debería tener más puestos/estudios que esto

def _valor_en_enum_o_none(valor, enum_cls):
    if not isinstance(valor, str):
        return None
    limpio = valor.strip().lower()
    valores_validos = {m.value for m in enum_cls}
    return limpio if limpio in valores_validos else None

def _bool_o_false(valor):
    return valor is True  # cualquier cosa que no sea exactamente `true` en el JSON se toma como False, nunca se adivina

def _limpiar_entrada_experiencia(bruto):
    if not isinstance(bruto, dict):
        return None
    puesto = _texto_o_none(bruto.get("puesto"), largo_maximo=200)
    empresa = _texto_o_none(bruto.get("empresa"), largo_maximo=200)
    if not puesto or not empresa:
        return None  # puesto/empresa son obligatorios en ExperienciaLaboralInput — sin esto, la entrada no sirve
    actualmente = _bool_o_false(bruto.get("actualmente"))
    return {
        "puesto": puesto, "empresa": empresa,
        "jerarquia": _valor_en_enum_o_none(bruto.get("jerarquia"), JerarquiaExperiencia),
        "pais": _texto_o_none(bruto.get("pais"), largo_maximo=100),
        "industria": _texto_o_none(bruto.get("industria"), largo_maximo=100),
        "area": _texto_o_none(bruto.get("area"), largo_maximo=100),
        "subarea": _texto_o_none(bruto.get("subarea"), largo_maximo=150),
        "mes_inicio": _entero_o_none(bruto.get("mes_inicio"), 1, 12),
        "anio_inicio": _entero_o_none(bruto.get("anio_inicio"), 1950, 2100),
        "actualmente": actualmente,
        "mes_fin": None if actualmente else _entero_o_none(bruto.get("mes_fin"), 1, 12),
        "anio_fin": None if actualmente else _entero_o_none(bruto.get("anio_fin"), 1950, 2100),
        "descripcion": _texto_o_none(bruto.get("descripcion"), largo_maximo=1000),
    }

def _limpiar_entrada_educacion(bruto):
    if not isinstance(bruto, dict):
        return None
    titulo = _texto_o_none(bruto.get("titulo"), largo_maximo=200)
    if not titulo:
        return None  # título es obligatorio en EducacionInput
    actualmente = _bool_o_false(bruto.get("actualmente"))
    return {
        "titulo": titulo,
        "pais": _texto_o_none(bruto.get("pais"), largo_maximo=100),
        "institucion": _texto_o_none(bruto.get("institucion"), largo_maximo=200),
        "area_estudio": _texto_o_none(bruto.get("area_estudio"), largo_maximo=150),
        "nivel_estudio": _valor_en_enum_o_none(bruto.get("nivel_estudio"), NivelEstudio),
        "estado_estudio": _valor_en_enum_o_none(bruto.get("estado_estudio"), EstadoEstudio),
        "mes_inicio": _entero_o_none(bruto.get("mes_inicio"), 1, 12),
        "anio_inicio": _entero_o_none(bruto.get("anio_inicio"), 1950, 2100),
        "actualmente": actualmente,
        "mes_fin": None if actualmente else _entero_o_none(bruto.get("mes_fin"), 1, 12),
        "anio_fin": None if actualmente else _entero_o_none(bruto.get("anio_fin"), 1950, 2100),
        "descripcion": _texto_o_none(bruto.get("descripcion"), largo_maximo=1000),
    }

def _limpiar_entrada_otra_experiencia(bruto):
    if not isinstance(bruto, dict):
        return None
    titulo = _texto_o_none(bruto.get("titulo"), largo_maximo=200)
    if not titulo:
        return None
    return {
        "titulo": titulo,
        "mes_inicio": _entero_o_none(bruto.get("mes_inicio"), 1, 12),
        "anio_inicio": _entero_o_none(bruto.get("anio_inicio"), 1950, 2100),
        "mes_fin": _entero_o_none(bruto.get("mes_fin"), 1, 12),
        "anio_fin": _entero_o_none(bruto.get("anio_fin"), 1950, 2100),
        "descripcion": _texto_o_none(bruto.get("descripcion"), largo_maximo=1000),
    }

def _limpiar_entrada_idioma(bruto):
    if not isinstance(bruto, dict):
        return None
    idioma = _texto_o_none(bruto.get("idioma"), largo_maximo=100)
    if not idioma:
        return None  # idioma es obligatorio en IdiomaInput
    return {
        "idioma": idioma,
        "nivel": _valor_en_enum_o_none(bruto.get("nivel"), NivelIdioma),
    }

def _limpiar_entrada_habilidad(bruto):
    if not isinstance(bruto, dict):
        return None
    habilidad = _texto_o_none(bruto.get("habilidad"), largo_maximo=150)
    if not habilidad:
        return None  # habilidad es obligatoria en HabilidadInput
    return {"habilidad": habilidad}

def _lista_entradas_o_vacia(bruto_lista, limpiador):
    if not isinstance(bruto_lista, list):
        return []
    limpias = (limpiador(item) for item in bruto_lista[:_TOPE_ENTRADAS_POR_SECCION])
    return [entrada for entrada in limpias if entrada is not None]

def _limpiar_respuesta_ia(bruto: dict) -> dict:
    return {
        "nombre": _texto_o_none(bruto.get("nombre"), largo_maximo=100),
        "apellido": _texto_o_none(bruto.get("apellido"), largo_maximo=100),
        "email": _email_o_none(bruto.get("email")),
        "provincia": _texto_o_none(bruto.get("provincia"), largo_maximo=100),
        "localidad": _texto_o_none(bruto.get("localidad"), largo_maximo=100),
        "universidad": _texto_o_none(bruto.get("universidad"), largo_maximo=200),
        "carrera": _texto_o_none(bruto.get("carrera"), largo_maximo=200),
        "anio_carrera": _entero_o_none(bruto.get("anio_carrera"), 1, 10),
        "promedio": _flotante_o_none(bruto.get("promedio"), 0.0, 10.0),
        "porcentaje_materias_aprobadas": _flotante_o_none(bruto.get("porcentaje_materias_aprobadas"), 0.0, 100.0),
        "fecha_egreso_estimada": _fecha_o_none(bruto.get("fecha_egreso_estimada")),
        "presentacion_personal": _texto_o_none(bruto.get("presentacion_personal")),
        "linkedin_url": _url_o_none(bruto.get("linkedin_url")),
        "portfolio_url": _url_o_none(bruto.get("portfolio_url")),
        "proyectos_destacados": _texto_o_none(bruto.get("proyectos_destacados")),
        "experiencias_laborales": _lista_entradas_o_vacia(bruto.get("experiencias_laborales"), _limpiar_entrada_experiencia),
        "educaciones": _lista_entradas_o_vacia(bruto.get("educaciones"), _limpiar_entrada_educacion),
        "otras_experiencias_lista": _lista_entradas_o_vacia(bruto.get("otras_experiencias_lista"), _limpiar_entrada_otra_experiencia),
        "idiomas_lista": _lista_entradas_o_vacia(bruto.get("idiomas_lista"), _limpiar_entrada_idioma),
        "habilidades_lista": _lista_entradas_o_vacia(bruto.get("habilidades_lista"), _limpiar_entrada_habilidad),
    }

_CAMPOS_VACIOS = {
    **{campo: None for campo in CAMPOS_PERSONALES + CAMPOS_DUROS + CAMPOS_TEXTO_LIBRE},
    **{campo: [] for campo in CAMPOS_ENTRADAS},
}

def parsear_cv(texto_cv: str) -> dict:
    """Punto de entrada del servicio. Devuelve:
        {"campos": {...19 campos, cada uno string/número/None...},
         "error": str|None}
    Nunca lanza por un fallo de la IA (no configurada, rate limit, JSON
    inválido, etc.) — se refleja en "error" y "campos" queda todo en
    None, para que quien llama (el endpoint) siempre pueda devolver una
    respuesta 200 con el formulario vacío en vez de romper la carga del
    PDF. Si el texto está vacío no debería llegar hasta acá — eso ya lo
    ataja `extraer_texto_pdf` con `PDFSinTextoLegible`."""
    try:
        bruto = completar_json_ia(_SYSTEM_PROMPT, _armar_user_prompt(texto_cv))
        return {"campos": _limpiar_respuesta_ia(bruto), "error": None}
    except (IAProveedorNoConfigurado, IARespuestaInvalida) as e:
        return {"campos": dict(_CAMPOS_VACIOS), "error": str(e)}
