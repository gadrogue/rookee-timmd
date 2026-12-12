"""
Ronda 47 (2026-08-23) — CRUD, sanitización y validación de PlantillaCV/
FuenteCV (app/models/cv_biblioteca.py). Este es el único lugar del backend
que sabe leer/escribir esas dos tablas — app/services/cv_generador.py y
app/routers/admin.py pasan siempre por acá, nunca hacen la query directo.

Riesgo de seguridad que motiva sanitizar_html_plantilla/validar_render_
plantilla (ver claude/diseno-cv-biblioteca-admin.md para la discusión
completa): una plantilla es HTML/CSS completo que se inyecta tal cual en
tres lugares — el PDF real (Playwright), la vista previa en vivo (un
<iframe srcDoc={...}> en el panel del alumno) y, en el medio, el texto
libre que el alumno cargó en su perfil. Si el panel de administración
dejara guardar HTML sin ningún control, un error de tipeo (o, si este
panel dejara de ser solo de Gonzalo en el futuro, un uso malicioso)
podría: (a) romper el CV de todos los alumnos que ya eligieron esa
plantilla, sin ningún test automático que lo agarre antes de que llegue a
producción; (b) ejecutar JavaScript arbitrario dentro del iframe de vista
previa — que, al no estar sandboxeado con `allow-scripts` deshabilitado
(ver frontend/src/PanelAlumno.js), corre en el mismo origen que el resto
del panel del alumno y en teoría podría leer su `localStorage` (el token
de sesión). Dos mitigaciones, en capas:

1. `sanitizar_html_plantilla`: antes de guardar, se le sacan al HTML los
   tags <script>/<iframe>/<object>/<embed>/<applet>/<base>, cualquier
   atributo `on*` (onclick, onload, etc.), y cualquier atributo de tipo
   URL (href/src/action/formaction/etc.) que empiece con un esquema
   peligroso (`javascript:`, `vbscript:`, `data:text/html`). Implementado
   con `html.parser` (stdlib, sin dependencias nuevas) en vez de una
   regex — un regex sobre HTML es notoriamente fácil de esquivar.
2. `validar_render_plantilla`: después de sanitizar, se arma un alumno de
   prueba (datos ficticios) y se renderiza la plantilla de punta a punta
   con Playwright (mismo motor que el PDF real) ANTES de guardar — si el
   render tira una excepción, o el HTML final le quedan tokens @@...@@
   sin reemplazar (señal de un token mal escrito), el guardado se
   rechaza con el error explicado, en vez de dejar disponible una
   plantilla rota para que cualquier alumno la elija.

Ninguna de las dos mitigaciones convierte esto en "arbitrariamente
seguro" — siguen siendo HTML/CSS de confianza (hoy solo vos accedés al
panel, ver app/admin_auth.py) — pero reducen bastante el radio de daño de
un error de tipeo, que es el riesgo más probable en la práctica.
"""
import re
from html.parser import HTMLParser

from app.database import Base  # noqa: F401 (referencia, no se usa directo acá)
from app.models.cv_biblioteca import PlantillaCV, FuenteCV
from app.models.cv_generado import CVGenerado
from app.services.cv_render import generar_html, CLAVES_BLOQUES_CV, ORDEN_SECCIONES_DEFAULT, FUENTES_LINK


class PlantillaCVInexistente(Exception):
    pass


class FuenteCVInexistente(Exception):
    pass


class ClaveDuplicada(Exception):
    pass


class PlantillaCVInvalida(Exception):
    """La plantilla no pasó la validación (sanitización + render de
    prueba) — el mensaje explica qué falló, para mostrárselo tal cual a
    quien está editando en el panel."""
    pass


class RecursoEnUso(Exception):
    """Se intentó borrar una plantilla/fuente que todavía tiene al menos
    un CVGenerado apuntándola — bloqueado a propósito, mismo criterio de
    "no perder datos existentes" que el resto del proyecto. Desactivarla
    (activa=False) sigue siendo seguro: los CVs que ya la eligieron
    siguen renderizando normal, solo deja de aparecer para elegir de
    nuevo."""
    pass


# --- Sanitización de HTML/CSS de una plantilla -------------------------------

_TAGS_PROHIBIDOS = {"script", "iframe", "object", "embed", "applet", "base"}
# De estos, a los que además hay que descartarles el CONTENIDO de texto
# (no solo el tag) — un <script>...</script> sin las etiquetas pero con el
# código JS suelto como texto visible sería feo pero no peligroso; se
# descarta igual, por prolijidad.
_TAGS_CONTENIDO_PELIGROSO = {"script"}
_ESQUEMAS_PROHIBIDOS = ("javascript:", "vbscript:", "data:text/html")
_ATRIB_URI = {"href", "src", "action", "formaction", "poster", "background", "xlink:href"}


class _SanitizadorHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.salida = []
        self._profundidad_peligrosa = 0

    def _limpiar_attrs(self, attrs):
        limpios = []
        for nombre, valor in attrs:
            nombre_l = (nombre or "").lower()
            if nombre_l.startswith("on"):
                continue
            if nombre_l == "srcdoc":
                continue
            if nombre_l in _ATRIB_URI and valor:
                v_norm = valor.strip().lower()
                if any(v_norm.startswith(esq) for esq in _ESQUEMAS_PROHIBIDOS):
                    continue
            if nombre_l == "style" and valor and "expression(" in valor.lower():
                continue
            limpios.append((nombre, valor))
        return limpios

    def _armar_tag(self, tag, attrs, autocierre):
        partes = "".join(
            (f' {n}="{html_escape_attr(v)}"' if v is not None else f" {n}")
            for n, v in self._limpiar_attrs(attrs)
        )
        return f"<{tag}{partes}{'/' if autocierre else ''}>"

    def handle_starttag(self, tag, attrs):
        tag_l = tag.lower()
        if tag_l in _TAGS_PROHIBIDOS:
            if tag_l in _TAGS_CONTENIDO_PELIGROSO:
                self._profundidad_peligrosa += 1
            return
        if self._profundidad_peligrosa:
            return
        self.salida.append(self._armar_tag(tag, attrs, autocierre=False))

    def handle_startendtag(self, tag, attrs):
        tag_l = tag.lower()
        if tag_l in _TAGS_PROHIBIDOS or self._profundidad_peligrosa:
            return
        self.salida.append(self._armar_tag(tag, attrs, autocierre=True))

    def handle_endtag(self, tag):
        tag_l = tag.lower()
        if tag_l in _TAGS_PROHIBIDOS:
            if tag_l in _TAGS_CONTENIDO_PELIGROSO and self._profundidad_peligrosa:
                self._profundidad_peligrosa -= 1
            return
        if self._profundidad_peligrosa:
            return
        self.salida.append(f"</{tag}>")

    def handle_data(self, data):
        if self._profundidad_peligrosa:
            return
        self.salida.append(data)

    def handle_entityref(self, name):
        if not self._profundidad_peligrosa:
            self.salida.append(f"&{name};")

    def handle_charref(self, name):
        if not self._profundidad_peligrosa:
            self.salida.append(f"&#{name};")

    def handle_comment(self, data):
        pass  # se descartan comentarios HTML por completo

    def handle_decl(self, decl):
        self.salida.append(f"<!{decl}>")  # permite <!DOCTYPE html>


def html_escape_attr(valor):
    return (str(valor).replace("&", "&amp;").replace('"', "&quot;")
            .replace("<", "&lt;").replace(">", "&gt;"))


def sanitizar_html_plantilla(html_str: str) -> str:
    """Ver el docstring del módulo para el detalle de qué se saca. No
    toca el contenido de <style> (queda como texto libre — es CSS, no HTML,
    HTMLParser lo pasa tal cual por handle_data)."""
    parser = _SanitizadorHTML()
    parser.feed(html_str or "")
    parser.close()
    return "".join(parser.salida)


def _con_link_de_fuentes(html_str: str) -> str:
    """Quien crea una plantilla desde el panel de administración no
    debería tener que acordarse de incluir a mano el <link> de Google
    Fonts con el token @@GOOGLE_FONTS_PARAM@@ (ver cv_render.FUENTES_LINK)
    — si el HTML pegado no lo trae ya, se lo antepone acá. Detecta que ya
    está presente buscando el token del que depende, no el dominio (una
    plantilla podría, en teoría, cargar tipografías de otra forma)."""
    if "@@GOOGLE_FONTS_PARAM@@" in (html_str or ""):
        return html_str
    return FUENTES_LINK + (html_str or "")


# --- Validación: render de prueba con Playwright -----------------------------

_PATRON_TOKEN_SUELTO = re.compile(r"@@[A-Z_]+@@")

# Ronda 69: todas las secciones del CV salen de texto (ver cv_render.py).
_SECCIONES_PRUEBA = ("presentacion_personal", "educacion_estructurada", "habilidades", "idiomas",
                      "experiencia_laboral", "otras_experiencias", "proyectos_destacados", "educacion",
                      "intereses")


class _AlumnoFicticio:
    """Fixture mínima para renderizar una plantilla de prueba sin tocar la
    base de datos — mismos atributos que _armar_contexto (cv_render.py)
    lee de un Alumno real."""
    nombre = "Ana"
    apellido = "Pérez"
    carrera = "Ingeniería en Sistemas"
    universidad = "Universidad de Buenos Aires"
    email = "ana.perez@ejemplo.com"
    localidad = "CABA"
    provincia = "Buenos Aires"
    linkedin_url = "https://linkedin.com/in/ejemplo"
    portfolio_url = "https://ejemplo.dev"
    promedio = 8.5
    fecha_egreso_estimada = None
    foto_activa = None
    habilidades_lista = []
    idiomas_lista = []


def _textos_seccion_prueba():
    return {clave: f"Texto de prueba para la sección {clave}, con varias palabras de relleno." for clave in _SECCIONES_PRUEBA}


def validar_render_plantilla(html_sanitizado: str, color_default: str, fuente: dict, fondo_default, columna_oscura):
    """Levanta PlantillaCVInvalida si algo falla. No devuelve nada en el
    caso exitoso. `fuente`: dict con css_stack/google_fonts (se usa
    cualquier fuente activa como estand-in, no importa cuál — acá solo se
    valida que la plantilla en sí renderiza)."""
    plantilla_dict = {
        "html": html_sanitizado, "color_default": color_default,
        "fondo_default": fondo_default, "columna_oscura": columna_oscura,
    }
    try:
        html_final = generar_html(
            _AlumnoFicticio(), plantilla_dict, None, fuente, _textos_seccion_prueba(),
            color_fondo=None, vista_previa=False, orden_secciones=None,
        )
    except Exception as e:
        raise PlantillaCVInvalida(f"No se pudo armar el HTML de prueba: {e}")

    tokens_sueltos = sorted(set(_PATRON_TOKEN_SUELTO.findall(html_final)))
    if tokens_sueltos:
        raise PlantillaCVInvalida(
            "La plantilla tiene tokens sin reemplazar: " + ", ".join(tokens_sueltos)
            + ". Revisá que estén bien escritos (@@NOMBRE_COMPLETO@@, @@TITULO@@, @@CONTACTO@@, @@FOTO_HTML@@, "
              "@@ACCENT@@, @@FONDO@@, @@FONT_STACK@@, @@FONT_TITULOS@@, @@GOOGLE_FONTS_PARAM@@, y @@CUERPO@@ o "
              "@@COLUMNA_IZQUIERDA@@/@@COLUMNA_DERECHA@@)."
        )

    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            navegador = p.chromium.launch()
            pagina = navegador.new_page()
            errores_js = []
            pagina.on("pageerror", lambda exc: errores_js.append(str(exc)))
            pagina.set_content(html_final, wait_until="load", timeout=15000)
            navegador.close()
        if errores_js:
            raise PlantillaCVInvalida("El navegador encontró errores de JavaScript al renderizar: " + " | ".join(errores_js))
    except PlantillaCVInvalida:
        raise
    except Exception as e:
        raise PlantillaCVInvalida(f"El render de prueba con Playwright falló: {e}")


# --- CRUD: plantillas ---------------------------------------------------------

def listar_plantillas(db, solo_activas=True):
    q = db.query(PlantillaCV)
    if solo_activas:
        q = q.filter(PlantillaCV.activa.is_(True))
    return q.order_by(PlantillaCV.orden, PlantillaCV.id).all()


def obtener_plantilla(db, clave: str, solo_activas=False) -> PlantillaCV:
    q = db.query(PlantillaCV).filter(PlantillaCV.clave == clave)
    if solo_activas:
        q = q.filter(PlantillaCV.activa.is_(True))
    plantilla = q.first()
    if plantilla is None:
        raise PlantillaCVInexistente(f"La plantilla '{clave}' no existe.")
    return plantilla


def plantilla_a_dict(p: PlantillaCV) -> dict:
    """El dict que espera cv_render.generar_html — ver ese módulo."""
    return {
        "html": p.html, "color_default": p.color_default,
        "fondo_default": p.fondo_default, "columna_oscura": p.columna_oscura,
    }


def crear_plantilla(db, clave, nombre, descripcion, html_str, color_default, fuente_default_id,
                     fondo_default, columnas, columna_oscura) -> PlantillaCV:
    if db.query(PlantillaCV).filter(PlantillaCV.clave == clave).first():
        raise ClaveDuplicada(f"Ya existe una plantilla con la clave '{clave}'.")
    fuente = obtener_fuente(db, fuente_default_id)
    html_limpio = sanitizar_html_plantilla(_con_link_de_fuentes(html_str))
    validar_render_plantilla(html_limpio, color_default, fuente_a_dict(fuente), fondo_default, columna_oscura)
    orden_max = db.query(PlantillaCV).count()
    p = PlantillaCV(
        clave=clave, nombre=nombre, descripcion=descripcion or "", html=html_limpio,
        color_default=color_default, fuente_default=fuente_default_id, fondo_default=fondo_default,
        columnas=columnas, columna_oscura=columna_oscura, activa=True, orden=orden_max,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def actualizar_plantilla(db, clave, campos: dict) -> PlantillaCV:
    """`campos`: cualquier subconjunto de nombre/descripcion/html/
    color_default/fuente_default/fondo_default/columnas/columna_oscura/
    activa. `clave` NUNCA se puede cambiar (es lo que referencia
    CVGenerado.plantilla) — si viene en `campos` se ignora."""
    p = obtener_plantilla(db, clave)
    if "html" in campos and campos["html"] is not None:
        campos["html"] = sanitizar_html_plantilla(_con_link_de_fuentes(campos["html"]))
    fuente_id_final = campos.get("fuente_default", p.fuente_default)
    color_final = campos.get("color_default", p.color_default)
    fondo_final = campos.get("fondo_default", p.fondo_default)
    columna_oscura_final = campos.get("columna_oscura", p.columna_oscura)
    html_final = campos.get("html", p.html)
    if any(k in campos for k in ("html", "color_default", "fuente_default", "fondo_default", "columna_oscura")):
        fuente = obtener_fuente(db, fuente_id_final)
        validar_render_plantilla(html_final, color_final, fuente_a_dict(fuente), fondo_final, columna_oscura_final)
    for k, v in campos.items():
        if k == "clave":
            continue
        if hasattr(p, k) and v is not None:
            setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return p


def eliminar_plantilla(db, clave):
    p = obtener_plantilla(db, clave)
    en_uso = db.query(CVGenerado).filter(CVGenerado.plantilla == clave).count()
    if en_uso:
        raise RecursoEnUso(f"No se puede borrar: {en_uso} CV(s) generado(s) siguen usando esta plantilla. Desactivala en cambio.")
    db.delete(p)
    db.commit()


# --- CRUD: fuentes -------------------------------------------------------------

def listar_fuentes(db, solo_activas=True):
    q = db.query(FuenteCV)
    if solo_activas:
        q = q.filter(FuenteCV.activa.is_(True))
    return q.order_by(FuenteCV.orden, FuenteCV.id).all()


def obtener_fuente(db, clave: str) -> FuenteCV:
    fuente = db.query(FuenteCV).filter(FuenteCV.clave == clave).first()
    if fuente is None:
        raise FuenteCVInexistente(f"La fuente '{clave}' no existe.")
    return fuente


def fuente_a_dict(f: FuenteCV) -> dict:
    return {"css_stack": f.css_stack, "google_fonts": f.google_fonts, "css_stack_titulos": f.css_stack_titulos}


def crear_fuente(db, clave, nombre, css_stack, google_fonts) -> FuenteCV:
    if db.query(FuenteCV).filter(FuenteCV.clave == clave).first():
        raise ClaveDuplicada(f"Ya existe una fuente con la clave '{clave}'.")
    orden_max = db.query(FuenteCV).count()
    f = FuenteCV(clave=clave, nombre=nombre, css_stack=css_stack, google_fonts=google_fonts, activa=True, orden=orden_max)
    db.add(f)
    db.commit()
    db.refresh(f)
    return f


def actualizar_fuente(db, clave, campos: dict) -> FuenteCV:
    f = obtener_fuente(db, clave)
    for k, v in campos.items():
        if k == "clave":
            continue
        if hasattr(f, k) and v is not None:
            setattr(f, k, v)
    db.commit()
    db.refresh(f)
    return f


def eliminar_fuente(db, clave):
    f = obtener_fuente(db, clave)
    en_uso = db.query(CVGenerado).filter(CVGenerado.fuente_id == clave).count()
    en_uso_plantillas = db.query(PlantillaCV).filter(PlantillaCV.fuente_default == clave).count()
    if en_uso or en_uso_plantillas:
        raise RecursoEnUso(
            f"No se puede borrar: {en_uso} CV(s) y {en_uso_plantillas} plantilla(s) siguen usando esta fuente. Desactivala en cambio."
        )
    db.delete(f)
    db.commit()


def fuentes_google_para_precarga(db) -> list:
    """Lista de parámetros `google_fonts` de todas las fuentes ACTIVAS —
    para precargarlas todas de una en la vista previa en vivo (ver
    cv_render.generar_html, `fuentes_precarga`)."""
    return [f.google_fonts for f in listar_fuentes(db, solo_activas=True)]
