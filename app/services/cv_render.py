"""
Fase B1-B2 del CV automático — renderizado del CV generado a HTML y PDF (ver
claude/diseno-cv-automatico.md y claude/diseno-cv-reorden-vista-en-vivo.md en
el Project de Cowork para el diseño técnico completo).

Motor: Playwright + Chromium headless, NO WeasyPrint (cambio respecto de
la primera propuesta de diseño). Motivo: las plantillas usan CSS Grid/
Flexbox/variables CSS a fondo, y este motor es el mismo que se usaría para
cualquier previsualización HTML en el navegador — así el PDF final queda
garantizado igual a lo que el alumno vio al elegir plantilla/color/fuente,
sin depender de las diferencias de soporte CSS de un motor de PDF aparte.

Requiere en el entorno del proyecto (paso de setup nuevo):
    pip install playwright
    playwright install chromium

Las plantillas están armadas con placeholders de texto ("@@TOKEN@@") en vez
de f-strings/.format() a propósito: el HTML/CSS de cada plantilla tiene
muchísimas llaves ({ }) por las reglas CSS, y escaparlas todas para
.format() es frágil. Con placeholders + str.replace() no hace falta tocar
el CSS para nada.

--- Ronda 42 (2026-08-20) — bloques reordenables + bullets anidados --------
Antes, cada plantilla tenía el orden de secciones hardcodeado en el HTML.
Gonzalo pidió que las 8 secciones ("bloques") del CV sean reordenables a
mano y que se puedan mover libremente entre la columna izquierda y derecha
en las plantillas de dos columnas — ver CLAVES_BLOQUES_CV/
ORDEN_SECCIONES_DEFAULT/_render_bloque más abajo.

--- Ronda 47 (2026-08-23) — plantillas/fuentes pasan a la base de datos ----
Antes de esta ronda, FUENTES_CV y PLANTILLAS_CV (con las 3 plantillas
HTML/CSS completas embebidas como strings de Python) vivían hardcodeadas
en este módulo — agregar o tocar una plantilla/fuente requería una sesión
de Cowork. Ahora ese registro vive en la tabla plantillas_cv/fuentes_cv
(ver app/models/cv_biblioteca.py) y se administra desde un panel propio
(app/routers/admin.py) — este módulo dejó de conocer NADA sobre cuáles
plantillas/fuentes existen: recibe `plantilla`/`fuente` ya resueltos como
dict (armados por app/services/cv_biblioteca.py o app/services/
cv_generador.py) y solo sabe renderizar. Esto mantiene cv_render.py sin
ningún import de SQLAlchemy, fácil de reusar tal cual para el render de
prueba que hace el panel de administración antes de guardar una plantilla
nueva (ver cv_biblioteca.validar_render_plantilla).

`plantilla` (dict) necesita las claves: html, color_default, fondo_default
(puede ser None), columna_oscura (puede ser None).
`fuente` (dict) necesita las claves: css_stack, google_fonts.
"""
import base64
import html
import os
import re
import unicodedata

from app.models.enums import NivelIdioma

# --- Sistema de bloques reordenables (Ronda 42) ------------------------------
# 8 bloques posibles en el CV — las 5 secciones narrativas de siempre
# (SECCIONES_CV en cv_generador.py) más los 3 bloques "estructurados" que
# antes estaban fijos (educación de la carrera principal, habilidades,
# idiomas). "Contacto" (nombre/foto/datos de contacto) NO es un bloque
# reordenable — queda siempre fijo en el header de cada plantilla, no fue
# parte de lo que Gonzalo pidió reordenar.
#
# Ronda 68 (rediseño de "Mi CV", 2026-11-04): se sumó "intereses" (sale de
# los Hobbies del perfil, Alumno.hobbies_lista). Un CV guardado antes sin
# "intereses" en su orden lo recibe solo, al final de su columna default (ver
# orden_secciones_normalizado). El alumno puede además sacar cualquier bloque
# (CVGenerado.secciones_ocultas, ver _armar_columnas).
CLAVES_BLOQUES_CV = (
    "presentacion_personal", "educacion_estructurada", "habilidades", "idiomas",
    "experiencia_laboral", "otras_experiencias", "proyectos_destacados", "educacion",
    "intereses",
)

# Títulos mostrados como <h2>/encabezado de cada bloque. "Experiencia" pasó a
# "Experiencia laboral" (pedido de Gonzalo); "educacion" es la sección
# narrativa de estudios COMPLEMENTARIOS (ver cv_generador.py), separada de
# "educacion_estructurada" (la carrera principal, siempre no-IA). Desde la
# Ronda 68 se muestra como "Formación complementaria" (en el perfil es
# "Educación (colegio, cursos, otras carreras, etc.)").
TITULOS_SECCION = {
    "presentacion_personal": "Presentación",
    "educacion_estructurada": "Educación",
    "habilidades": "Habilidades",
    "idiomas": "Idiomas",
    "experiencia_laboral": "Experiencia laboral",
    "otras_experiencias": "Otras experiencias",
    "proyectos_destacados": "Proyectos destacados",
    "educacion": "Formación complementaria",
    "intereses": "Intereses",
}
_TITULOS_SECCION = TITULOS_SECCION

# Orden/columna por default — un único orden global, igual para cualquier
# plantilla (cambiar de plantilla nunca reordena nada por su cuenta). En
# las plantillas de una sola columna la columna se ignora y el orden se
# aplica de arriba a abajo tal cual esta lista. Presentación arranca en la
# columna izquierda, arriba de Educación — el layout que pidió Gonzalo como
# ejemplo concreto de qué tiene que poder lograrse arrastrando; de acá en
# adelante el alumno puede reordenar/mover cualquier bloque, este es solo
# el punto de partida para un CV nunca personalizado.
ORDEN_SECCIONES_DEFAULT = [
    {"clave": "presentacion_personal", "columna": "izquierda"},
    {"clave": "educacion_estructurada", "columna": "izquierda"},
    {"clave": "habilidades", "columna": "izquierda"},
    {"clave": "idiomas", "columna": "izquierda"},
    {"clave": "intereses", "columna": "izquierda"},
    {"clave": "experiencia_laboral", "columna": "derecha"},
    {"clave": "otras_experiencias", "columna": "derecha"},
    {"clave": "proyectos_destacados", "columna": "derecha"},
    {"clave": "educacion", "columna": "derecha"},
]


def orden_secciones_normalizado(orden_secciones):
    """`orden_secciones`: lista de dicts {"clave", "columna"} (ya decodificada
    de JSON) tal como se guarda en CVGenerado.orden_secciones, o None. Se usa
    tanto acá (para renderizar) como en app/services/cv_generador.py (para
    devolverle al frontend el orden completo y válido, nunca uno parcial).

    Degrada con gracia ante datos viejos/parciales/corruptos: ignora
    cualquier clave que no sea una de las 8 válidas, ignora duplicados
    (se queda con la primera aparición), y agrega al final — con la columna
    que tenían en el default — cualquier clave válida que falte (cubre tanto
    un bloque nuevo agregado a CLAVES_BLOQUES_CV en el futuro como cualquier
    entrada corrupta). None/vacío/no-lista devuelve el default completo tal
    cual, sin tocarlo."""
    if not orden_secciones or not isinstance(orden_secciones, list):
        return [dict(item) for item in ORDEN_SECCIONES_DEFAULT]
    vistos = set()
    resultado = []
    for item in orden_secciones:
        if not isinstance(item, dict):
            continue
        clave = item.get("clave")
        if clave not in CLAVES_BLOQUES_CV or clave in vistos:
            continue
        columna = item.get("columna") if item.get("columna") in ("izquierda", "derecha") else "derecha"
        resultado.append({"clave": clave, "columna": columna})
        vistos.add(clave)
    for default_item in ORDEN_SECCIONES_DEFAULT:
        if default_item["clave"] not in vistos:
            resultado.append(dict(default_item))
    return resultado


def _esc(valor):
    return html.escape(str(valor)) if valor not in (None, "") else ""


def _iniciales(nombre, apellido):
    letras = "".join([(nombre or " ")[0], (apellido or " ")[0]]).strip().upper()
    return letras or "?"


def _foto_data_uri(alumno):
    """Si el alumno tiene una foto activa (ArchivoFoto, ver app/models/
    alumnos.py) y el archivo sigue en disco, la devuelve como data URI para
    incrustarla directo en el HTML — Playwright renderiza desde un string
    en memoria (page.set_content), así que una ruta de archivo relativa no
    serviría; el data URI evita tener que servir el archivo por HTTP."""
    foto = getattr(alumno, "foto_activa", None)
    if not foto or not os.path.exists(foto.ruta_archivo):
        return None
    ext = os.path.splitext(foto.ruta_archivo)[1].lower().lstrip(".") or "jpeg"
    if ext == "jpg":
        ext = "jpeg"
    with open(foto.ruta_archivo, "rb") as f:
        contenido = f.read()
    return f"data:image/{ext};base64,{base64.b64encode(contenido).decode('ascii')}"


def _lineas_a_html(texto):
    """Un campo de texto libre SIN entradas estructuradas (presentación
    personal, proyectos destacados) puede venir como un solo párrafo o como
    varias líneas (bullets informales que el alumno tipeó, o que la IA armó
    al redactar la sección). Una sola línea se muestra como párrafo; más de
    una, como lista con viñetas."""
    lineas = [l.strip(" -•\t") for l in (texto or "").split("\n") if l.strip()]
    if not lineas:
        return ""
    if len(lineas) == 1:
        return f'<p class="cv-parrafo">{_esc(lineas[0])}</p>'
    items = "".join(f"<li>{_esc(l)}</li>" for l in lineas)
    return f'<ul class="cv-lista">{items}</ul>'


# Separadores de oración: punto/signo de cierre seguido de espacio — no es
# perfecto (una abreviatura de una letra como "Sr." puede cortar de más),
# pero es el mismo tipo de heurística "degradar con gracia, no bloquear"
# que ya usa el resto del proyecto (ver cv_parser.py) — preferible a no
# bulletear nada cuando la descripción es un solo párrafo con varias tareas
# separadas por puntos, que es el caso más común hoy en los perfiles reales.
_PATRON_FIN_ORACION = re.compile(r"(?<=[.!?])\s+")


def _dividir_en_bullets(texto):
    """Separa la descripción de una entrada (Experiencia laboral/Otras
    experiencias/Educación complementaria) en bullets — Ronda 42, ver nota
    del módulo. Primero por salto de línea (si el alumno ya escribió
    renglones separados, o la IA los conservó al redactar), y dentro de cada
    renglón, además por oración — así una descripción cargada como un solo
    párrafo (el caso más común) también sale bulleteada."""
    lineas = [l.strip() for l in (texto or "").split("\n") if l.strip()]
    bullets = []
    for linea in lineas:
        for parte in _PATRON_FIN_ORACION.split(linea):
            parte = parte.strip(" -•\t")
            if parte:
                bullets.append(parte)
    return bullets


def _entradas_con_bullets_html(texto):
    """Renderiza el texto de una sección de entradas (experiencia_laboral/
    otras_experiencias/educacion — ver _SECCIONES_ENTRADAS en
    cv_generador.py) como una entrada por bloque: encabezado (puesto/título +
    fechas, armado en Python, nunca tocado por la IA) en su propia línea,
    seguido de la descripción de esa entrada en bullets (ver
    _dividir_en_bullets). Los bloques de entrada vienen separados por línea
    en blanco ("\\n\\n") — ver _texto_crudo_seccion_entradas en
    cv_generador.py, que arma el texto con ese formato desde la Ronda 42."""
    bloques = [b for b in (texto or "").split("\n\n") if b.strip()]
    if not bloques:
        return ""
    partes = []
    simples = []  # entradas seguidas sin descripción: van juntas como viñetas

    def cerrar_simples():
        if simples:
            partes.append(f'<ul class="cv-lista cv-entradas-simples">{"".join(simples)}</ul>')
            simples.clear()

    for bloque in bloques:
        lineas_bloque = [l for l in bloque.split("\n") if l.strip()]
        if not lineas_bloque:
            continue
        encabezado, *resto = lineas_bloque
        descripcion = "\n".join(resto).strip()
        bullets = _dividir_en_bullets(descripcion)
        # Ronda 69: una entrada sin descripción (ej. "Capitán del equipo de
        # fútbol (2017 – 2022)") se ve como una viñeta más, con la letra del
        # resto del texto — antes era un título en negrita suelto y la sección
        # no seguía la estética del CV.
        if not bullets:
            simples.append(f"<li>{_encabezado_entrada_html(encabezado)}</li>")
            continue
        cerrar_simples()
        items = "".join(f"<li>{_esc(b)}</li>" for b in bullets)
        partes.append(
            f'<div class="cv-entrada"><div class="cv-entrada-header">{_encabezado_entrada_html(encabezado)}</div>'
            f'<ul class="cv-lista cv-entrada-bullets">{items}</ul></div>'
        )
    cerrar_simples()
    return "".join(partes)


_PATRON_FECHAS_FINAL = re.compile(r"^(.*\S)\s+(\([^()]*\))$")


def _encabezado_entrada_html(encabezado):
    """"Puesto — Empresa (Ene 2023 – Actualidad)": las fechas del final entre
    paréntesis van aparte (.cv-entrada-fechas), sin negrita y más suaves."""
    m = _PATRON_FECHAS_FINAL.match(encabezado.strip())
    if not m:
        return f'<span class="cv-entrada-titulo">{_esc(encabezado)}</span>'
    return f'<span class="cv-entrada-titulo">{_esc(m.group(1))}</span> <span class="cv-entrada-fechas">{_esc(m.group(2))}</span>'


def _lineas(texto):
    return [l.strip(" -•\t") for l in (texto or "").split("\n") if l.strip(" -•\t")]


def _educacion_estructurada_html(texto):
    """Educación (carrera principal). Ronda 69: sale de texto, como el resto
    de las secciones (ver texto_original_seccion en cv_generador.py): un
    bloque por estudio separado por línea en blanco, primera línea en negrita
    (la carrera) y el resto debajo ("UBA · Promedio 7,50 · Egreso 2025")."""
    partes = []
    for bloque in [b for b in (texto or "").split("\n\n") if b.strip()]:
        lineas = [l.strip() for l in bloque.split("\n") if l.strip()]
        if not lineas:
            continue
        primera, *resto = lineas
        detalle = "<br>".join(_esc(l) for l in resto)
        partes.append(f'<div class="cv-edu-item"><strong>{_esc(primera)}</strong>' + (f"<br>{detalle}" if detalle else "") + "</div>")
    return "".join(partes)


_ETIQUETAS_NIVEL_IDIOMA = {
    NivelIdioma.BASICO: "Básico", NivelIdioma.INTERMEDIO: "Intermedio", NivelIdioma.AVANZADO: "Avanzado",
    NivelIdioma.FLUIDO: "Fluido", NivelIdioma.MUY_FLUIDO: "Muy fluido", NivelIdioma.NATIVO: "Nativo",
}


def _habilidades_html(texto):
    """Habilidades: una por línea, como lista. Cada plantilla decide si la
    muestra con viñetas, como etiquetas o separadas por " · " (CSS sobre
    .cv-habilidades-lista)."""
    items = "".join(f"<li>{_esc(l)}</li>" for l in _lineas(texto))
    return f'<ul class="cv-lista cv-habilidades-lista">{items}</ul>' if items else ""


def _lista_idiomas_html(texto):
    """Idiomas: uno por línea ("Inglés — Avanzado")."""
    return "".join(f'<div class="cv-idioma-item">{_esc(l)}</div>' for l in _lineas(texto))


def _intereses_html(texto):
    """Intereses: uno por línea; si la línea es "Título: descripción", el
    título va en negrita."""
    items = []
    for l in _lineas(texto):
        titulo, sep, descripcion = l.partition(": ")
        if sep and descripcion.strip() and len(titulo) <= 60:
            items.append(f"<li><strong>{_esc(titulo)}</strong>: {_esc(descripcion.strip())}</li>")
        else:
            items.append(f"<li>{_esc(l)}</li>")
    return f'<ul class="cv-lista cv-intereses-lista">{"".join(items)}</ul>' if items else ""


def _contenido_bloque(clave, alumno, textos_secciones):
    """Arma el HTML INTERNO de un bloque (sin encabezado ni wrapper — eso lo
    agrega _envolver_bloque). Ronda 69 (2026-11-04): TODAS las secciones se
    arman desde su texto (el del perfil, el de la IA o el que editó el
    rookee), así cualquiera se puede editar en el CV sin tocar el perfil."""
    texto = textos_secciones.get(clave)
    if clave == "educacion_estructurada":
        return _educacion_estructurada_html(texto)
    if clave == "habilidades":
        return _habilidades_html(texto)
    if clave == "idiomas":
        return _lista_idiomas_html(texto)
    if clave == "intereses":
        return _intereses_html(texto)
    if clave in ("experiencia_laboral", "otras_experiencias", "educacion"):
        return _entradas_con_bullets_html(texto)
    # presentacion_personal, proyectos_destacados: texto narrativo simple.
    return _lineas_a_html(texto)


def _envolver_bloque(clave, contenido, estilo):
    """Envuelve el contenido interno de un bloque con su título y wrapper —
    dos estilos posibles (ver ORDEN_SECCIONES_DEFAULT/plantilla["columna_oscura"]):
    "claro" (<section><h2>, fondo blanco, el de siempre) y "oscuro"
    (<div class="side-block"><div class="side-h">, pensado para la columna
    de fondo oscuro de "sidebar"). Sección vacía = no se muestra.

    Ronda 69: el contenido va dentro de `.cv-contenido[data-clave]` — la
    vista previa de "Mi CV" lo vuelve editable (contenteditable) para que el
    rookee corrija el texto directo sobre la hoja."""
    if not contenido:
        return ""
    titulo = _esc(_TITULOS_SECCION[clave])
    contenido = f'<div class="cv-contenido" data-clave="{clave}">{contenido}</div>'
    if estilo == "oscuro":
        return f'<div class="side-block cv-bloque-{clave}"><div class="side-h">{titulo}</div>{contenido}</div>'
    return f'<section class="cv-bloque-{clave}"><h2>{titulo}</h2>{contenido}</section>'


def _render_bloque(clave, alumno, textos_secciones, estilo):
    return _envolver_bloque(clave, _contenido_bloque(clave, alumno, textos_secciones), estilo)


def _armar_columnas(alumno, textos_secciones, orden, columna_oscura, secciones_ocultas=None):
    """Devuelve un dict con 3 strings de HTML ya armado: CUERPO (todos los
    bloques en orden, una sola columna — para plantillas de una columna,
    que ignoran la columna asignada a cada bloque), COLUMNA_IZQUIERDA y
    COLUMNA_DERECHA (para las plantillas de dos columnas). `columna_oscura`
    (ver plantilla["columna_oscura"]): si coincide con "izquierda" o
    "derecha", esa columna se renderiza con el estilo "oscuro" de
    _envolver_bloque — hoy solo pasa en la columna izquierda de "sidebar".
    `secciones_ocultas` (Ronda 68): claves que el alumno sacó del CV — no se
    renderizan."""
    ocultas = set(secciones_ocultas or ())
    cuerpo, izquierda, derecha = [], [], []
    for item in orden:
        clave = item["clave"]
        if clave in ocultas:
            continue
        cuerpo.append(_render_bloque(clave, alumno, textos_secciones, "claro"))
        estilo_columna = "oscuro" if item["columna"] == columna_oscura else "claro"
        bloque_columna = _render_bloque(clave, alumno, textos_secciones, estilo_columna)
        (izquierda if item["columna"] == "izquierda" else derecha).append(bloque_columna)
    return {
        "CUERPO": "".join(b for b in cuerpo if b),
        "COLUMNA_IZQUIERDA": "".join(b for b in izquierda if b),
        "COLUMNA_DERECHA": "".join(b for b in derecha if b),
    }


_NOMBRES_CABA = {
    "ciudad autonoma de buenos aires", "ciudad de buenos aires", "capital federal", "caba",
}


def _ubicacion(localidad, provincia):
    """"Localidad, provincia" mostrando "CABA" en vez de "Ciudad Autónoma de
    Buenos Aires" y sin repetidos (mismo criterio que unirUbicacion en
    frontend/src/ubicacion.js): "CABA, CABA" queda "CABA"."""
    partes = []
    for valor in (localidad, provincia):
        valor = (valor or "").strip()
        if not valor:
            continue
        sin_tildes = "".join(c for c in unicodedata.normalize("NFKD", valor) if not unicodedata.combining(c)).lower()
        if sin_tildes in _NOMBRES_CABA:
            valor = "CABA"
        if valor not in partes:
            partes.append(valor)
    return ", ".join(partes) or None


def _armar_contexto(alumno, textos_secciones, color_acento, fuente: dict, plantilla: dict, color_fondo=None,
                     vista_previa=False, orden_secciones=None, fuentes_precarga=None, secciones_ocultas=None):
    """`fuente`/`plantilla`: dicts ya resueltos (ver docstring del módulo,
    Ronda 47) — este módulo no sabe de dónde salen (DB, fallback, lo que
    sea), solo los usa. `fuentes_precarga` (Ronda 47): lista de strings
    (el parámetro `google_fonts` de TODAS las fuentes activas, ver
    cv_biblioteca.fuentes_google_para_precarga) — reemplaza a lo que antes
    era `FUENTES_CV.values()` para armar GOOGLE_FONTS_PARAM en la vista
    previa (precarga todas para que el selector de tipografía pueda
    cambiar --font-stack del lado del cliente sin otro pedido al backend);
    si viene None/vacía en modo vista_previa, se precarga solo la elegida."""
    titulo = " — ".join(p for p in [getattr(alumno, "carrera", None), getattr(alumno, "universidad", None)] if p)
    contacto_items = [v for v in [
        alumno.email,
        _ubicacion(alumno.localidad, alumno.provincia),
        getattr(alumno, "linkedin_url", None),
        getattr(alumno, "portfolio_url", None),
    ] if v]
    foto_uri = _foto_data_uri(alumno)
    if foto_uri:
        foto_html = f'<img src="{foto_uri}" alt="Foto de {_esc(alumno.nombre)}" class="cv-foto-img">'
    else:
        foto_html = _esc(_iniciales(alumno.nombre, alumno.apellido))

    orden = orden_secciones_normalizado(orden_secciones)
    columnas = _armar_columnas(alumno, textos_secciones, orden, plantilla.get("columna_oscura"), secciones_ocultas)

    if vista_previa and fuentes_precarga:
        # La elegida va siempre, aunque esté desactivada (un CV viejo puede
        # seguir usando una fuente que ya no aparece en el selector).
        precarga = list(dict.fromkeys([fuente["google_fonts"], *fuentes_precarga]))
        google_fonts_param = "&".join(f"family={g}" for g in precarga)
    else:
        google_fonts_param = f"family={fuente['google_fonts']}"

    contexto = {
        "NOMBRE_COMPLETO": _esc(f"{alumno.nombre} {alumno.apellido}".strip()),
        "TITULO": _esc(titulo),
        # <div>, no <span>: los items de contacto tienen que separarse en
        # líneas propias dentro de la sidebar (contenedor sin flex) y en
        # fila con gap dentro del header de las otras plantillas (sí flex)
        # — un elemento "blockified" como flex item se comporta igual de
        # bien en los dos casos (ver .cv-contacto-item en el CSS de cada
        # plantilla), a diferencia de un <span> suelto.
        "CONTACTO": "".join(f'<div class="cv-contacto-item">{_esc(c)}</div>' for c in contacto_items),
        "FOTO_HTML": foto_html,
        "ACCENT": color_acento or plantilla["color_default"],
        # FONDO solo lo usan las plantillas de dos columnas con bloque de
        # fondo oscuro/banda — en una plantilla de una sola columna sin
        # ese bloque, el token @@FONDO@@ simplemente no aparece en su
        # HTML/CSS, así que este valor no tiene ningún efecto ahí.
        "FONDO": color_fondo or plantilla.get("fondo_default") or "#1c2230",
        "FONT_STACK": fuente["css_stack"],
        # Ronda 69: las tipografías son combinaciones título + texto. Una
        # fuente sin letra de títulos propia usa la misma para todo.
        "FONT_TITULOS": fuente.get("css_stack_titulos") or fuente["css_stack"],
        "GOOGLE_FONTS_PARAM": google_fonts_param,
    }
    contexto.update(columnas)
    return contexto


def _reemplazar_tokens(plantilla_str, contexto):
    salida = plantilla_str
    for clave, valor in contexto.items():
        salida = salida.replace(f"@@{clave}@@", valor)
    return salida


def generar_html(alumno, plantilla: dict, color_acento, fuente: dict, textos_secciones, color_fondo=None,
                  vista_previa=False, orden_secciones=None, fuentes_precarga=None, secciones_ocultas=None):
    """Arma el documento HTML completo (con CSS inline, sin dependencias
    externas salvo la tipografía de Google Fonts) para la plantilla e
    inputs dados. `textos_secciones`: dict clave_seccion -> texto vigente
    (ya resuelto por app/services/cv_generador.py, sea el redactado por IA
    o el texto crudo del alumno según el toggle de cada sección).

    `plantilla`/`fuente` (Ronda 47): dicts ya resueltos por el llamador
    (app/services/cv_generador.py, vía app/services/cv_biblioteca.py) —
    ver docstring del módulo. `plantilla["html"]` es el HTML/CSS completo
    con tokens @@...@@, tal cual se guardó en la tabla plantillas_cv.

    `orden_secciones` (Ronda 42): lista de {"clave","columna"} o None (usa
    el default) — determina en qué orden y columna aparece cada uno de los
    8 bloques posibles (ver CLAVES_BLOQUES_CV/orden_secciones_normalizado).

    `vista_previa`: True para GET /alumnos/cv-generado/vista-previa
    (precarga las fuentes activas para edición en vivo del lado del
    cliente, ver _armar_contexto) — el PDF real (renderizar_pdf) siempre
    usa False.

    `secciones_ocultas` (Ronda 68): claves de bloques que no se renderizan."""
    contexto = _armar_contexto(alumno, textos_secciones, color_acento, fuente, plantilla, color_fondo,
                                vista_previa, orden_secciones, fuentes_precarga, secciones_ocultas)
    return _con_doctype_primero(_reemplazar_tokens(plantilla["html"], contexto))


def _con_doctype_primero(html_str):
    """Las plantillas de antes de la Ronda 69 tienen el <link> de Google Fonts
    ANTES del <!DOCTYPE> (ver cv_biblioteca._con_link_de_fuentes), y eso pone
    al navegador en "modo compatibilidad": entre otras cosas, la vista previa
    medía mal el alto de la hoja (decía "2 páginas" de más). Se mueve el
    doctype al principio; el <link> igual queda dentro del <head>."""
    marca = "<!DOCTYPE html>"
    pos = html_str.find(marca)
    if pos <= 0 or not html_str[:pos].strip():
        return html_str
    return marca + html_str[:pos] + html_str[pos + len(marca):]


# --- Ajuste automático a una hoja (Ronda 69, 2026-11-04) ---------------------
# Las plantillas escriben los tamaños de letra como calc(Npx * var(--ft)) y
# los espacios verticales como calc(Npx * var(--fe)). Este script busca el
# factor más grande que deja todo en una hoja A4 (1123 px): si sobra lugar
# agranda un poco la letra y bastante más los espacios, y si falta los achica.
# Si ni con el mínimo entra en una hoja, queda en tamaño normal (y el CV pasa
# a dos hojas). La vista previa de "Mi CV" corre EXACTAMENTE la misma cuenta
# en el navegador (ajustarAUnaHoja en frontend/src/MiCV.js): si se cambia
# algo acá, cambiarlo allá también.
AJUSTE_MIN, AJUSTE_MAX, ALTO_HOJA = 0.82, 1.12, 1123

SCRIPT_AJUSTE = """() => {
  const MIN = %s, MAX = %s, ALTO = %s;
  const pagina = document.querySelector('.page');
  if (!pagina) return 1;
  const raiz = document.documentElement;
  const fijar = (f) => {
    raiz.style.setProperty('--ft', String(f));
    raiz.style.setProperty('--fe', String(f >= 1 ? 1 + (f - 1) * 3 : 1 + (f - 1) * 2));
  };
  pagina.style.minHeight = '0px';
  const entra = (f) => { fijar(f); return pagina.scrollHeight <= ALTO; };
  let mejor;
  if (entra(1)) {
    let lo = 1, hi = MAX; mejor = 1;
    for (let i = 0; i < 7; i += 1) { const m = (lo + hi) / 2; if (entra(m)) { mejor = m; lo = m; } else { hi = m; } }
  } else if (!entra(MIN)) {
    mejor = 1;
  } else {
    let lo = MIN, hi = 1; mejor = MIN;
    for (let i = 0; i < 7; i += 1) { const m = (lo + hi) / 2; if (entra(m)) { mejor = m; lo = m; } else { hi = m; } }
  }
  fijar(mejor);
  pagina.style.minHeight = '';
  return mejor;
}""" % (AJUSTE_MIN, AJUSTE_MAX, ALTO_HOJA)


def renderizar_pdf(html_str: str) -> bytes:
    """Renderiza el HTML final a PDF con Chromium headless (Playwright,
    API sync). Import perezoso, mismo criterio que ia_provider.py con el
    SDK de OpenAI: si Playwright no está instalado y esta función nunca se
    llama, el resto del backend no se rompe por un import que falta."""
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        navegador = p.chromium.launch()
        pagina = navegador.new_page(viewport={"width": 794, "height": 1123})
        pagina.set_content(html_str, wait_until="networkidle")
        pagina.evaluate("document.fonts.ready.then(() => true)")
        pagina.evaluate(SCRIPT_AJUSTE)
        pdf_bytes = pagina.pdf(width="794px", height="1123px", print_background=True,
                               margin={"top": "0", "bottom": "0", "left": "0", "right": "0"})
        navegador.close()
    return pdf_bytes


# Bloque común de <link> de Google Fonts, compartido por cualquier plantilla
# (las 3 originales seedeadas por la migración de la Ronda 47 y cualquiera
# que se agregue después desde el panel de administración) — GOOGLE_FONTS_PARAM
# ya trae el prefijo "family=" incluido (una sola fuente en el PDF real, las
# activas separadas por "&" en la vista previa — ver _armar_contexto) para
# poder listar más de una en el mismo link cuando hace falta. Este bloque no
# forma parte del HTML de cada plantilla en la base — el panel de
# administración lo agrega automáticamente antes de guardar (ver
# app/services/cv_biblioteca.py) para que quien cree una plantilla nueva no
# tenga que acordarse de incluirlo a mano.
FUENTES_LINK = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">'
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    '<link href="https://fonts.googleapis.com/css2?@@GOOGLE_FONTS_PARAM@@&display=swap" rel="stylesheet">'
)
# Alias retrocompatible (nombre interno que tenía antes de la Ronda 47).
_FUENTES_LINK = FUENTES_LINK
