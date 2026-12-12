"""
Migración de la Ronda 69 (2026-11-04) — tanda 3 del rediseño de "Mi CV".

Qué hace (no destructivo, se puede correr más de una vez):
1. `fuentes_cv.css_stack_titulos` (VARCHAR(200), nullable): las tipografías
   pasan a ser combinaciones "letra de títulos + letra de texto".
2. Carga/actualiza las 8 combinaciones de tipografía del boceto aprobado y
   desactiva las fuentes sueltas de la Ronda 47 que ya no se ofrecen (los CVs
   que las usan se siguen viendo igual: una fuente desactivada sigue
   renderizando, solo deja de aparecer en el selector).
3. Reescribe las 3 plantillas que ya existían (Minimalista, Sidebar moderno,
   Corporativo) y suma 5 nuevas (Crema, Banda, Línea de tiempo, Simple ATS,
   Bloques). Todas:
   - tienen el <!DOCTYPE> al principio (antes el <link> de Google Fonts iba
     antes y el navegador entraba en "modo compatibilidad");
   - usan @@FONT_TITULOS@@ para nombre y títulos;
   - escriben los tamaños de letra como calc(Npx * var(--ft)) y los espacios
     verticales como calc(Npx * var(--fe)), que es lo que usa el ajuste
     automático a una hoja (SCRIPT_AJUSTE en app/services/cv_render.py y
     ajustarAUnaHoja en frontend/src/MiCV.js).
   En este archivo se escriben como ~f14~ (letra) y ~e30~ (espacio); se
   expanden antes de guardar (ver _expandir).

Uso:
    python migrar_ronda69.py
"""
import re

from sqlalchemy import text

import app.models  # noqa: F401 — registra los modelos
from app.database import engine, SessionLocal
from app.models.cv_biblioteca import FuenteCV, PlantillaCV
from app.services.cv_render import FUENTES_LINK

# --- Tipografías ---------------------------------------------------------------

SERIF = "Georgia, serif"
SANS = "Helvetica, Arial, sans-serif"

FUENTES = [
    # clave, nombre, (familia títulos, pila), (familia texto, pila), google_fonts
    ("inter", "Inter (moderna)", ("Inter", SANS), ("Inter", SANS),
     "Inter:wght@400;500;600;700"),
    ("lora_inter", "Lora + Inter (clásica y moderna)", ("Lora", SERIF), ("Inter", SANS),
     "Lora:wght@500;600;700&family=Inter:wght@400;500;600;700"),
    ("playfair_source", "Playfair Display + Source Sans (elegante)", ("Playfair Display", SERIF), ("Source Sans 3", SANS),
     "Playfair+Display:wght@500;600;700&family=Source+Sans+3:wght@400;600;700"),
    ("montserrat_nunito", "Montserrat + Nunito Sans (actual)", ("Montserrat", SANS), ("Nunito Sans", SANS),
     "Montserrat:wght@500;600;700&family=Nunito+Sans:wght@400;600;700"),
    ("poppins", "Poppins (geométrica)", ("Poppins", SANS), ("Poppins", SANS),
     "Poppins:wght@400;500;600;700"),
    ("garamond_work", "EB Garamond + Work Sans (editorial)", ("EB Garamond", SERIF), ("Work Sans", SANS),
     "EB+Garamond:wght@500;600;700&family=Work+Sans:wght@400;500;600"),
    ("dmsans", "DM Sans (simple)", ("DM Sans", SANS), ("DM Sans", SANS),
     "DM+Sans:wght@400;500;700"),
    ("merriweather_roboto", "Merriweather + Roboto (formal)", ("Merriweather", SERIF), ("Roboto", SANS),
     "Merriweather:wght@400;700&family=Roboto:wght@400;500;700"),
]

# --- Plantillas ----------------------------------------------------------------

# CSS común a todas: variables, reset y el contenido editable de la vista
# previa (.cv-contenido no cambia nada visualmente).
BASE = """
:root{--accent:@@ACCENT@@;--font-stack:@@FONT_STACK@@;--font-titulos:@@FONT_TITULOS@@;--ft:1;--fe:1;
--tint:color-mix(in srgb, var(--accent) 13%, white);--ink:#1c2230;--muted:#5b6472;--texto:#333c48;}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;background:#fff;}
body{font-family:var(--font-stack);color:var(--ink);-webkit-font-smoothing:antialiased;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.page{width:794px;min-height:1123px;background:#fff;overflow:hidden;}
.cv-foto{display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 auto;font-weight:700;}
.cv-foto-img{width:100%;height:100%;object-fit:cover;}
.cv-contacto-item{word-break:break-word;}
.cv-lista{margin:0;padding-left:18px;}
.cv-lista li{margin-bottom:~e2~;}
.cv-entrada-bullets{margin-top:~e3~;}
.cv-entrada:last-child{margin-bottom:0;}
.cv-edu-item:last-child,.cv-idioma-item:last-child{margin-bottom:0;}
.cv-entrada-fechas{font-weight:400;opacity:.72;}
.cv-entradas-simples{margin-bottom:~e12~;}
.cv-entradas-simples:last-child{margin-bottom:0;}
"""


def _doc(css, cuerpo):
    return ("<!DOCTYPE html><html lang=\"es\"><head><meta charset=\"UTF-8\">" + FUENTES_LINK
            + "<style>" + BASE + css + "</style></head><body>" + cuerpo + "</body></html>")


MINIMALISTA = _doc("""
.page{padding:~e58~ 68px ~e52~;}
.header{display:flex;align-items:center;gap:26px;padding-bottom:~e24~;border-bottom:2px solid var(--ink);}
.cv-foto{width:100px;height:100px;border-radius:50%;background:var(--tint);color:var(--accent);font-size:30px;}
h1{font-family:var(--font-titulos);margin:0 0 ~e4~;font-size:~f34~;font-weight:700;line-height:1.1;}
.titulo{margin:0 0 ~e10~;font-size:~f15.5~;color:var(--accent);font-weight:600;}
.contacto{display:flex;flex-wrap:wrap;gap:~e4~ 18px;font-size:~f12.5~;color:var(--muted);}
.body{margin-top:~e30~;}
section{margin-bottom:~e24~;}
section:last-child{margin-bottom:0;}
h2{font-family:var(--font-titulos);font-size:~f12.5~;text-transform:uppercase;letter-spacing:1.6px;color:var(--accent);margin:0 0 ~e10~;font-weight:700;}
.cv-parrafo{margin:0;font-size:~f14~;line-height:1.65;color:var(--texto);}
.cv-lista{font-size:~f13.5~;line-height:1.6;color:var(--texto);}
.cv-habilidades-lista{columns:3;column-gap:28px;}
.cv-edu-item{font-size:~f14~;line-height:1.6;color:var(--texto);margin-bottom:~e8~;}
.cv-idioma-item{font-size:~f13.5~;color:var(--texto);margin-bottom:~e5~;}
.cv-entrada{margin-bottom:~e14~;}
.cv-entrada-header{font-size:~f14~;font-weight:700;color:#232b38;}
""", """<div class="page">
<div class="header"><div class="cv-foto">@@FOTO_HTML@@</div>
<div><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div></div>
<div class="body">@@CUERPO@@</div>
</div>""")

SIDEBAR = _doc("""
:root{--side-bg:@@FONDO@@;}
.page{display:grid;grid-template-columns:280px 1fr;}
.sidebar{background:var(--side-bg);color:#e7edf2;padding:~e48~ 28px;}
.cv-foto{width:112px;height:112px;border-radius:50%;background:var(--accent);color:#fff;font-size:34px;margin:0 auto ~e20~;border:3px solid rgba(255,255,255,.25);}
.side-name{font-family:var(--font-titulos);text-align:center;font-size:~f21~;font-weight:700;margin-bottom:~e6~;line-height:1.25;color:#fff;}
.side-titulo{text-align:center;font-size:~f12.5~;color:color-mix(in srgb, var(--accent) 55%, white);font-weight:600;margin-bottom:~e24~;line-height:1.5;}
.side-block{margin-bottom:~e24~;}
.side-h{font-family:var(--font-titulos);font-size:~f11.5~;text-transform:uppercase;letter-spacing:1.3px;color:color-mix(in srgb, var(--accent) 55%, white);font-weight:700;margin-bottom:~e10~;border-bottom:1px solid rgba(255,255,255,.15);padding-bottom:~e7~;}
.sidebar .cv-contacto-item{font-size:~f12~;color:#b8c5cf;margin-bottom:~e7~;line-height:1.45;}
.sidebar .cv-lista{font-size:~f12.5~;line-height:1.6;color:#e7edf2;}
.sidebar .cv-idioma-item{font-size:~f12.5~;color:#e7edf2;margin-bottom:~e6~;}
.sidebar .cv-edu-item{font-size:~f12.5~;line-height:1.6;color:#e7edf2;margin-bottom:~e8~;}
.sidebar .cv-parrafo{margin:0;font-size:~f12.5~;line-height:1.65;color:#e7edf2;}
.sidebar .cv-entrada-header{font-size:~f12.5~;font-weight:700;color:#fff;}
.sidebar .cv-entrada{margin-bottom:~e12~;}
.main{padding:~e48~ 44px;}
section{margin-bottom:~e26~;}
section:last-child{margin-bottom:0;}
h2{font-family:var(--font-titulos);font-size:~f14~;text-transform:uppercase;letter-spacing:1.2px;color:var(--side-bg);margin:0 0 ~e12~;font-weight:700;padding-bottom:~e6~;border-bottom:2px solid var(--accent);}
.main .cv-parrafo{margin:0;font-size:~f14~;line-height:1.7;color:var(--texto);}
.main .cv-lista{font-size:~f13.5~;line-height:1.65;color:var(--texto);}
.main .cv-edu-item{font-size:~f14~;line-height:1.6;color:var(--texto);margin-bottom:~e8~;}
.main .cv-idioma-item{font-size:~f13.5~;color:var(--texto);margin-bottom:~e5~;}
.main .cv-entrada{margin-bottom:~e14~;}
.main .cv-entrada-header{font-size:~f14~;font-weight:700;color:#232b38;}
""", """<div class="page">
<aside class="sidebar"><div class="cv-foto">@@FOTO_HTML@@</div>
<div class="side-name">@@NOMBRE_COMPLETO@@</div><div class="side-titulo">@@TITULO@@</div>
<div class="side-block"><div class="side-h">Contacto</div>@@CONTACTO@@</div>
@@COLUMNA_IZQUIERDA@@
</aside>
<main class="main">@@COLUMNA_DERECHA@@</main>
</div>""")

CORPORATIVO = _doc("""
:root{--fondo-oscuro:@@FONDO@@;--line:#dcdfe4;}
.band{background:var(--fondo-oscuro);color:#fff;padding:~e40~ 56px;display:flex;align-items:center;gap:26px;}
.cv-foto{width:92px;height:92px;border-radius:6px;background:var(--accent);color:#fff;font-size:28px;}
.band h1{font-family:var(--font-titulos);margin:0 0 ~e6~;font-size:~f30~;font-weight:700;line-height:1.15;}
.band .titulo{margin:0;font-size:~f14.5~;color:#cfd3da;}
.contact-band{background:var(--tint);padding:~e12~ 56px;display:flex;flex-wrap:wrap;gap:~e4~ 24px;font-size:~f12.5~;color:var(--accent);font-weight:600;}
.cbody{padding:~e36~ 56px ~e44~;display:grid;grid-template-columns:215px 1fr;gap:38px;}
.col-left{border-right:1px solid var(--line);padding-right:26px;}
h2{font-family:var(--font-titulos);font-size:~f12~;text-transform:uppercase;letter-spacing:1.5px;color:var(--accent);font-weight:700;margin:0 0 ~e12~;padding-bottom:~e7~;border-bottom:2px solid var(--accent);}
section{margin-bottom:~e26~;}
section:last-child{margin-bottom:0;}
.cv-parrafo{margin:0;font-size:~f14~;line-height:1.7;color:var(--texto);}
.cv-lista{font-size:~f13.5~;line-height:1.65;color:var(--texto);}
.cv-idioma-item{font-size:~f13~;color:var(--texto);margin-bottom:~e6~;}
.cv-edu-item{font-size:~f13.5~;line-height:1.55;color:var(--texto);margin-bottom:~e8~;}
.cv-entrada{margin-bottom:~e14~;}
.cv-entrada-header{font-size:~f14~;font-weight:700;color:#1a1f2b;}
.col-left .cv-lista,.col-left .cv-parrafo,.col-left .cv-edu-item,.col-left .cv-entrada-header{font-size:~f12.5~;}
""", """<div class="page">
<div class="band"><div class="cv-foto">@@FOTO_HTML@@</div><div><h1>@@NOMBRE_COMPLETO@@</h1><p class="titulo">@@TITULO@@</p></div></div>
<div class="contact-band">@@CONTACTO@@</div>
<div class="cbody">
<div class="col-left">@@COLUMNA_IZQUIERDA@@</div>
<div class="col-right">@@COLUMNA_DERECHA@@</div>
</div></div>""")

CREMA = _doc("""
:root{--crema:#f5efe6;--linea:#d8cbb8;--cafe:#2b2620;--cafe-claro:#6e6255;}
.page{background:var(--crema);color:var(--cafe);padding:~e56~ 56px ~e48~;}
.head{text-align:center;padding-bottom:~e22~;border-bottom:1px solid var(--linea);}
h1{font-family:var(--font-titulos);font-size:~f48~;font-weight:500;letter-spacing:.02em;margin:0 0 ~e10~;line-height:1.05;color:var(--cafe);}
.titulo{font-size:~f12~;letter-spacing:.3em;text-transform:uppercase;color:var(--accent);}
.contacto{display:flex;flex-wrap:wrap;justify-content:center;gap:~e4~ 22px;margin-top:~e14~;font-size:~f12.5~;color:var(--cafe-claro);}
.cuerpo{display:grid;grid-template-columns:225px 1fr;gap:36px;margin-top:~e28~;}
.col-izq{padding-right:26px;border-right:1px solid var(--linea);}
section{margin-bottom:~e24~;}
section:last-child{margin-bottom:0;}
.col-izq h2{font-family:var(--font-stack);font-size:~f11.5~;letter-spacing:.22em;text-transform:uppercase;font-weight:600;color:var(--accent);margin:0 0 ~e8~;}
.col-der h2{font-family:var(--font-titulos);font-size:~f22~;font-weight:500;color:var(--cafe);margin:0 0 ~e8~;}
.cv-parrafo{margin:0;font-size:~f13.5~;line-height:1.7;color:var(--cafe);}
.cv-lista{font-size:~f13~;line-height:1.65;color:var(--cafe);}
.col-izq .cv-lista{list-style:none;padding-left:0;}
.cv-edu-item{font-size:~f13~;line-height:1.55;margin-bottom:~e8~;}
.cv-idioma-item{font-size:~f13~;margin-bottom:~e5~;}
.cv-entrada{margin-bottom:~e14~;}
.cv-entrada-header{font-size:~f13.5~;font-weight:600;color:var(--cafe);}
.col-izq .cv-parrafo,.col-izq .cv-entrada-header{font-size:~f12.5~;}
""", """<div class="page">
<div class="head"><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div>
<div class="cuerpo"><div class="col-izq">@@COLUMNA_IZQUIERDA@@</div><div class="col-der">@@COLUMNA_DERECHA@@</div></div>
</div>""")

BANDA = _doc("""
.banda{background:var(--accent);color:#fff;padding:~e44~ 52px;display:flex;align-items:center;justify-content:space-between;gap:24px;}
h1{font-family:var(--font-titulos);font-size:~f38~;font-weight:600;line-height:1.08;margin:0 0 ~e6~;}
.titulo{font-size:~f15~;opacity:.92;}
.contacto{display:flex;flex-wrap:wrap;gap:~e3~ 16px;margin-top:~e10~;font-size:~f12~;opacity:.9;}
.cv-foto{width:118px;height:118px;border-radius:50%;background:rgba(255,255,255,.2);border:4px solid #fff;color:#fff;font-size:34px;}
.cuerpo{display:grid;grid-template-columns:215px 1fr;gap:36px;padding:~e34~ 52px ~e40~;}
section{margin-bottom:~e22~;}
section:last-child{margin-bottom:0;}
h2{font-family:var(--font-titulos);font-size:~f15~;font-weight:600;color:var(--accent);margin:0 0 ~e8~;}
.cv-parrafo{margin:0;font-size:~f13.5~;line-height:1.7;color:var(--texto);}
.cv-lista{font-size:~f13~;line-height:1.65;color:var(--texto);}
.cv-habilidades-lista{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:6px;}
.cv-habilidades-lista li{background:var(--tint);color:var(--ink);border-radius:6px;padding:~e3~ 9px;font-size:~f12~;line-height:1.4;margin:0;}
.cv-edu-item{font-size:~f13~;line-height:1.55;color:var(--texto);margin-bottom:~e8~;}
.cv-idioma-item{font-size:~f13~;color:var(--texto);margin-bottom:~e5~;}
.cv-entrada{margin-bottom:~e14~;}
.cv-entrada-header{font-size:~f13.5~;font-weight:700;color:var(--ink);}
.col-izq .cv-parrafo,.col-izq .cv-entrada-header{font-size:~f12.5~;}
""", """<div class="page">
<div class="banda"><div><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div>
<div class="cv-foto">@@FOTO_HTML@@</div></div>
<div class="cuerpo"><div class="col-izq">@@COLUMNA_IZQUIERDA@@</div><div class="col-der">@@COLUMNA_DERECHA@@</div></div>
</div>""")

TIMELINE = _doc("""
.page{padding:~e50~ 58px ~e46~;}
.head{display:flex;align-items:center;gap:22px;margin-bottom:~e26~;}
.cv-foto{width:92px;height:92px;border-radius:24px;background:var(--accent);color:#fff;font-size:30px;}
h1{font-family:var(--font-titulos);font-size:~f34~;font-weight:700;line-height:1.05;margin:0 0 ~e6~;}
.titulo{font-size:~f15~;color:var(--accent);font-weight:500;margin-bottom:~e8~;}
.contacto{display:flex;flex-wrap:wrap;gap:6px;}
.cv-contacto-item{background:var(--tint);border-radius:999px;padding:~e2~ 10px;font-size:~f11.5~;}
section{margin-bottom:~e22~;}
section:last-child{margin-bottom:0;}
h2{font-family:var(--font-titulos);font-size:~f16~;font-weight:700;color:var(--ink);margin:0 0 ~e10~;display:flex;align-items:center;gap:10px;}
h2::after{content:"";flex:1;height:1px;background:#e3e8ee;}
.cv-bloque-presentacion_personal .cv-contenido{background:var(--tint);border-radius:10px;padding:~e12~ 16px;}
.cv-parrafo{margin:0;font-size:~f13.5~;line-height:1.7;color:var(--texto);}
.cv-lista{font-size:~f13~;line-height:1.65;color:var(--texto);}
.cv-entrada{position:relative;margin:0 0 0 6px;padding:0 0 ~e14~ 22px;border-left:2px solid #e3e8ee;}
.cv-entrada:last-child{padding-bottom:0;border-left-color:transparent;}
.cv-entrada::before{content:"";position:absolute;left:-7px;top:3px;width:12px;height:12px;border-radius:50%;background:var(--accent);}
.cv-bloque-educacion .cv-entrada::before,.cv-bloque-otras_experiencias .cv-entrada::before{background:#fff;border:2px solid var(--accent);}
.cv-entrada-header{font-size:~f13.5~;font-weight:700;color:var(--ink);}
.cv-edu-item{font-size:~f13.5~;line-height:1.55;color:var(--texto);margin-bottom:~e8~;}
.cv-idioma-item{display:inline-block;font-size:~f13~;color:var(--texto);margin:0 18px ~e4~ 0;}
.cv-habilidades-lista{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:6px;}
.cv-habilidades-lista li{border:1px solid var(--accent);border-radius:999px;padding:~e2~ 10px;font-size:~f12~;line-height:1.4;margin:0;color:var(--ink);}
""", """<div class="page">
<div class="head"><div class="cv-foto">@@FOTO_HTML@@</div>
<div><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div></div>
@@CUERPO@@
</div>""")

ATS = _doc("""
.page{padding:~e54~ 62px ~e48~;color:#14181f;}
.head{text-align:center;margin-bottom:~e22~;}
h1{font-family:var(--font-titulos);font-size:~f28~;font-weight:700;margin:0 0 ~e4~;}
.titulo{font-size:~f14~;margin-bottom:~e4~;}
.contacto{display:flex;flex-wrap:wrap;justify-content:center;font-size:~f12.5~;}
.contacto .cv-contacto-item+.cv-contacto-item::before{content:"|";margin:0 8px;}
section{margin-bottom:~e18~;}
section:last-child{margin-bottom:0;}
h2{font-family:var(--font-titulos);font-size:~f13.5~;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin:0 0 ~e7~;padding-bottom:~e3~;border-bottom:1.5px solid var(--accent);}
.cv-parrafo{margin:0;font-size:~f13.5~;line-height:1.6;}
.cv-lista{font-size:~f13~;line-height:1.55;}
.cv-habilidades-lista,.cv-intereses-lista{list-style:none;padding:0;}
.cv-habilidades-lista li,.cv-intereses-lista li{display:inline;margin:0;}
.cv-habilidades-lista li+li::before,.cv-intereses-lista li+li::before{content:" · ";}
.cv-edu-item{font-size:~f13.5~;line-height:1.5;margin-bottom:~e6~;}
.cv-idioma-item{font-size:~f13~;margin-bottom:~e3~;}
.cv-entrada{margin-bottom:~e10~;}
.cv-entrada-header{font-size:~f13.5~;font-weight:700;}
""", """<div class="page">
<div class="head"><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div>
@@CUERPO@@
</div>""")

BLOQUES = _doc("""
.page{padding:~e34~ 34px;}
.head{background:var(--tint);border-radius:18px;padding:~e26~ 28px;display:flex;align-items:center;gap:22px;margin-bottom:~e14~;}
.cv-foto{width:104px;height:104px;border-radius:50%;background:var(--accent);color:#fff;font-size:32px;}
h1{font-family:var(--font-titulos);font-size:~f34~;font-weight:700;line-height:1.05;margin:0 0 ~e4~;}
.titulo{font-size:~f14.5~;font-weight:600;color:var(--accent);margin-bottom:~e6~;}
.contacto{display:flex;flex-wrap:wrap;gap:~e2~ 14px;font-size:~f12~;color:#3d4652;}
.cuerpo{display:grid;grid-template-columns:1fr 1.55fr;gap:14px;align-items:start;}
.col-izq,.col-der{display:flex;flex-direction:column;gap:~e14~;}
section{border:1.5px solid #e3e8ee;border-radius:14px;padding:~e16~ 18px;}
h2{font-family:var(--font-titulos);font-size:~f15~;font-weight:700;color:var(--accent);margin:0 0 ~e8~;}
.cv-parrafo{margin:0;font-size:~f13~;line-height:1.65;color:var(--texto);}
.cv-lista{font-size:~f12.5~;line-height:1.6;color:var(--texto);}
.cv-habilidades-lista{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:6px;}
.cv-habilidades-lista li{background:var(--accent);color:#fff;border-radius:999px;padding:~e3~ 10px;font-size:~f11.5~;line-height:1.4;margin:0;}
.cv-edu-item{font-size:~f13~;line-height:1.55;color:var(--texto);margin-bottom:~e8~;}
.cv-idioma-item{font-size:~f12.5~;color:var(--texto);margin-bottom:~e5~;}
.cv-entrada{margin-bottom:~e12~;}
.cv-entrada-header{font-size:~f13~;font-weight:700;color:var(--ink);}
""", """<div class="page">
<div class="head"><div class="cv-foto">@@FOTO_HTML@@</div>
<div><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div></div>
<div class="cuerpo"><div class="col-izq">@@COLUMNA_IZQUIERDA@@</div><div class="col-der">@@COLUMNA_DERECHA@@</div></div>
</div>""")

# clave, nombre, descripción, html, color, fuente, fondo, columnas, columna_oscura
PLANTILLAS = [
    ("minimalista", "Minimalista", "Una columna, mucho aire y un solo color.",
     MINIMALISTA, "#2f6ba0", "inter", None, False, None),
    ("sidebar", "Sidebar moderno", "Barra lateral de color con foto y contacto.",
     SIDEBAR, "#2f6ba0", "montserrat_nunito", "#1f2f3d", True, "izquierda"),
    ("corporativo", "Corporativo", "Clásico y formal, en dos columnas.",
     CORPORATIVO, "#8a1f2b", "merriweather_roboto", "#1a1f2b", True, None),
    ("crema", "Crema", "Fondo cálido y nombre grande en letra serif.",
     CREMA, "#8a6a4f", "garamond_work", None, True, None),
    ("banda", "Banda", "Encabezado de color a todo el ancho, con foto.",
     BANDA, "#1f7a6d", "poppins", None, True, None),
    ("timeline", "Línea de tiempo", "Experiencia y estudios como un recorrido.",
     TIMELINE, "#6b4fa0", "dmsans", None, False, None),
    ("ats", "Simple (ATS)", "Sin columnas ni foto, para filtros automáticos.",
     ATS, "#14181f", "inter", None, False, None),
    ("bloques", "Bloques", "Cada sección en su tarjeta redondeada.",
     BLOQUES, "#b4532a", "montserrat_nunito", None, True, None),
]

_TOKEN_TAMANO = re.compile(r"~([fe])([0-9.]+)~")


def _expandir(html_str):
    return _TOKEN_TAMANO.sub(
        lambda m: f"calc({m.group(2)}px * var(--{'ft' if m.group(1) == 'f' else 'fe'}))", html_str
    )


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE fuentes_cv ADD COLUMN IF NOT EXISTS css_stack_titulos VARCHAR(200)"))

    db = SessionLocal()
    try:
        claves_nuevas = {f[0] for f in FUENTES}
        for orden, (clave, nombre, (fam_t, pila_t), (fam_c, pila_c), google) in enumerate(FUENTES):
            f = db.query(FuenteCV).filter(FuenteCV.clave == clave).first()
            if f is None:
                f = FuenteCV(clave=clave)
                db.add(f)
            f.nombre = nombre
            f.css_stack = f"'{fam_c}', {pila_c}"
            f.css_stack_titulos = f"'{fam_t}', {pila_t}"
            f.google_fonts = google
            f.activa = True
            f.orden = orden
        for f in db.query(FuenteCV).filter(FuenteCV.clave.notin_(claves_nuevas)).all():
            f.activa = False
            f.orden = 100 + (f.orden or 0)
        db.flush()

        for orden, (clave, nombre, desc, html_str, color, fuente, fondo, columnas, oscura) in enumerate(PLANTILLAS):
            p = db.query(PlantillaCV).filter(PlantillaCV.clave == clave).first()
            if p is None:
                p = PlantillaCV(clave=clave)
                db.add(p)
            p.nombre = nombre
            p.descripcion = desc
            p.html = _expandir(html_str)
            p.color_default = color
            p.fuente_default = fuente
            p.fondo_default = fondo
            p.columnas = columnas
            p.columna_oscura = oscura
            p.activa = True
            p.orden = orden
        db.commit()
        print(f"Listo: {len(FUENTES)} tipografías y {len(PLANTILLAS)} plantillas al día.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
