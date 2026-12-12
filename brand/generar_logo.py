"""Genera todas las versiones del logo de rookee (SVG y PNG) desde un solo lugar.

Uso (desde la raíz del repo, con el Python de .venv, que tiene Playwright):
    python brand/generar_logo.py

Escribe:
  brand/rookee-logo/          fuentes (SVG) y PNG para usar fuera de la app
  frontend/src/assets/brand/  los SVG que importa la UI
  frontend/public/            favicons, ícono de app, apple-touch-icon e imagen del mail

Decisiones (revisión de marca del 2026-11-24):
  - Dos dibujos de la credencial: el DETALLADO (ranura, foto con marco, línea) para
    40 px de alto o más, y el REDUCIDO (cinta y gancho más gruesos, sin ranura ni
    línea, la persona grande sin marco) para menos de 40 px, favicon e íconos.
  - Color: cuerpo #3F80BE (3,84:1 sobre el fondo de la app; el #5B9BD5 anterior daba
    2,73:1) y cinta en el azul del nombre, #16406B.
  - Versión toda blanca para fondos de azul medio, con los huecos calados.
  - Espaciado del nombre corregido: r +1, k -1,2, e +1,4 (antes la k casi tocaba la e).
Las letras salen de brand/rookee-logo/wordmark.json (trazos originales, sin corrimientos).
"""
import json
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
FUENTES = RAIZ / "brand" / "rookee-logo"
UI = RAIZ / "frontend" / "src" / "assets" / "brand"
PUBLICO = RAIZ / "frontend" / "public"

NAVY = "#16406B"   # nombre y cinta (--blue-900)
CUERPO = "#3F80BE"  # cuerpo de la credencial (solo del logo)
CELESTE = "#5B9BD5"  # --blue-500
CLARO = "#BFDCF2"   # --blue-100
BLANCO = "#FFFFFF"

ANCHO, ALTO = 395.7, 83.0
ESCALA_SIMBOLO = 1.15278
CORRIMIENTOS = [1.0, 0.0, 0.0, -1.2, 1.4, 1.4]  # r o o k e e

LETRAS = json.loads((FUENTES / "wordmark.json").read_text(encoding="utf-8"))["letras"]

CINTA = "M 14 0 V 6 Q 14 14 22 17 M 38 0 V 6 Q 38 14 30 17"
HOMBROS_DET = "M 18 55 Q 18 48.5 26 48.5 Q 34 48.5 34 55 Z"
HOMBROS_RED = "M 13 63 Q 13 50.5 26 50.5 Q 39 50.5 39 63 Z"


# ---------- piezas ----------

def palabra(color):
    return "".join(
        f'<path transform="translate({l["x"] + m:.2f} 81.00) scale(0.10000 -0.10000)" d="{l["d"]}" fill="{color}"/>'
        for l, m in zip(LETRAS, CORRIMIENTOS)
    )


def detallada(cinta, cuerpo, ranura, foto, persona, linea):
    return (
        f'<path d="{CINTA}" fill="none" stroke="{cinta}" stroke-width="5"/>'
        f'<rect x="20" y="14" width="12" height="11" rx="2.5" fill="{cinta}"/>'
        f'<rect x="5" y="22" width="42" height="49" rx="6" fill="{cuerpo}"/>'
        f'<rect x="18" y="27" width="16" height="3.5" rx="1.75" fill="{ranura}"/>'
        f'<rect x="14" y="35" width="24" height="20" rx="3" fill="{foto}"/>'
        f'<circle cx="26" cy="42.5" r="4.5" fill="{persona}"/>'
        f'<path d="{HOMBROS_DET}" fill="{persona}"/>'
        f'<rect x="14" y="60" width="24" height="4" rx="2" fill="{linea}"/>'
    )


def detallada_una_tinta(color):
    # Huecos calados (evenodd): se ve el fondo a través de la ranura, la foto y la línea.
    cuerpo = (
        "M 11 22 H 41 A 6 6 0 0 1 47 28 V 65 A 6 6 0 0 1 41 71 H 11 A 6 6 0 0 1 5 65 V 28 A 6 6 0 0 1 11 22 Z "
        "M 19.75 27 H 32.25 A 1.75 1.75 0 0 1 34 28.75 A 1.75 1.75 0 0 1 32.25 30.5 H 19.75 A 1.75 1.75 0 0 1 18 28.75 A 1.75 1.75 0 0 1 19.75 27 Z "
        "M 17 35 H 35 A 3 3 0 0 1 38 38 V 52 A 3 3 0 0 1 35 55 H 17 A 3 3 0 0 1 14 52 V 38 A 3 3 0 0 1 17 35 Z "
        "M 16 60 H 36 A 2 2 0 0 1 38 62 A 2 2 0 0 1 36 64 H 16 A 2 2 0 0 1 14 62 A 2 2 0 0 1 16 60 Z"
    )
    return (
        f'<path d="{CINTA}" fill="none" stroke="{color}" stroke-width="5"/>'
        f'<rect x="20" y="14" width="12" height="11" rx="2.5" fill="{color}"/>'
        f'<path fill-rule="evenodd" d="{cuerpo}" fill="{color}"/>'
        f'<circle cx="26" cy="42.5" r="4.5" fill="{color}"/>'
        f'<path d="{HOMBROS_DET}" fill="{color}"/>'
    )


def reducida(cinta, cuerpo, persona):
    return (
        f'<path d="{CINTA}" fill="none" stroke="{cinta}" stroke-width="7"/>'
        f'<rect x="19" y="13" width="14" height="12" rx="3" fill="{cinta}"/>'
        f'<rect x="5" y="22" width="42" height="49" rx="7" fill="{cuerpo}"/>'
        f'<circle cx="26" cy="40" r="7.5" fill="{persona}"/>'
        f'<path d="{HOMBROS_RED}" fill="{persona}"/>'
    )


def reducida_una_tinta(color):
    # La persona calada en el cuerpo (evenodd).
    d = (
        "M 12 22 H 40 A 7 7 0 0 1 47 29 V 64 A 7 7 0 0 1 40 71 H 12 A 7 7 0 0 1 5 64 V 29 A 7 7 0 0 1 12 22 Z "
        "M 18.5 40 A 7.5 7.5 0 1 0 33.5 40 A 7.5 7.5 0 1 0 18.5 40 Z "
        + HOMBROS_RED
    )
    return (
        f'<path d="{CINTA}" fill="none" stroke="{color}" stroke-width="7"/>'
        f'<rect x="19" y="13" width="14" height="12" rx="3" fill="{color}"/>'
        f'<path fill-rule="evenodd" d="{d}" fill="{color}"/>'
    )


def svg(viewbox, contenido, ancho, alto):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" width="{ancho}" height="{alto}">'
        f'<title>rookee</title>{contenido}</svg>\n'
    )


def logo(simbolo, color_palabra):
    return svg(f"0 0 {ANCHO} {ALTO}",
               f'<g transform="scale({ESCALA_SIMBOLO})">{simbolo}</g>{palabra(color_palabra)}',
               1583, 332)


def isotipo(simbolo):
    return svg("0 0 52 72", simbolo, 208, 288)


def icono(lado, radio, simbolo, alto_simbolo):
    # Cuadrado redondeado azul noche con la credencial centrada.
    esc = alto_simbolo / 71
    tx = lado / 2 - 26 * esc
    ty = (lado - 71 * esc) / 2
    return svg(f"0 0 {lado} {lado}",
               f'<rect width="{lado}" height="{lado}" rx="{radio}" fill="{NAVY}"/>'
               f'<g transform="translate({tx:.2f} {ty:.2f}) scale({esc:.4f})">{simbolo}</g>',
               lado, lado)


def perfil(fondo, simbolo, color_palabra=None):
    # 1080x1080 para redes. Con palabra: la credencial arriba y el nombre debajo.
    lado = 1080
    if color_palabra is None:
        alto = 560
        esc = alto / 71
        contenido = f'<g transform="translate({540 - 26 * esc:.2f} {(lado - 71 * esc) / 2:.2f}) scale({esc:.4f})">{simbolo}</g>'
    else:
        alto = 330
        esc = alto / 71
        ancho_palabra = 600
        esc_p = ancho_palabra / 312.2           # ancho real de la tinta del nombre
        centro_x = 238.7                        # centro de la tinta del nombre en el viewBox
        y_simbolo = 215
        y_palabra = y_simbolo + alto + 60
        contenido = (
            f'<g transform="translate({540 - 26 * esc:.2f} {y_simbolo}) scale({esc:.4f})">{simbolo}</g>'
            f'<g transform="translate({540 - centro_x * esc_p:.2f} {y_palabra}) scale({esc_p:.4f})">{palabra(color_palabra)}</g>'
        )
    return svg(f"0 0 {lado} {lado}", f'<rect width="{lado}" height="{lado}" fill="{fondo}"/>{contenido}', lado, lado)


# ---------- versiones ----------

SIM_COLOR = detallada(NAVY, CUERPO, BLANCO, BLANCO, CUERPO, BLANCO)
SIM_COLOR_RED = reducida(NAVY, CUERPO, BLANCO)
SIM_NEG = detallada(CLARO, CELESTE, NAVY, BLANCO, CELESTE, BLANCO)
SIM_NEG_RED = reducida(CLARO, CELESTE, BLANCO)
SIM_ICONO = reducida(CELESTE, BLANCO, NAVY)  # sobre el cuadrado azul noche

SVGS = {
    "rookee-logo-color.svg": logo(SIM_COLOR, NAVY),
    "rookee-logo-color-reducido.svg": logo(SIM_COLOR_RED, NAVY),
    "rookee-logo-negativo.svg": logo(SIM_NEG, BLANCO),
    "rookee-logo-negativo-reducido.svg": logo(SIM_NEG_RED, BLANCO),
    "rookee-logo-una-tinta.svg": logo(detallada_una_tinta(NAVY), NAVY),
    "rookee-logo-una-tinta-reducido.svg": logo(reducida_una_tinta(NAVY), NAVY),
    "rookee-logo-blanco.svg": logo(detallada_una_tinta(BLANCO), BLANCO),
    "rookee-logo-blanco-reducido.svg": logo(reducida_una_tinta(BLANCO), BLANCO),
    "rookee-isotipo.svg": isotipo(SIM_COLOR),
    "rookee-isotipo-reducido.svg": isotipo(SIM_COLOR_RED),
    "rookee-icono-app.svg": icono(512, 116, SIM_ICONO, 330),
    "favicon.svg": icono(32, 7, SIM_ICONO, 25),
}
# Los que importa la UI (CRA los pasa por SVGR: sin metadata ni namespaces raros).
EN_UI = [
    "rookee-logo-color.svg", "rookee-logo-color-reducido.svg",
    "rookee-logo-negativo.svg", "rookee-logo-negativo-reducido.svg",
    "rookee-logo-una-tinta.svg", "rookee-logo-blanco.svg", "rookee-logo-blanco-reducido.svg",
    "rookee-isotipo.svg", "rookee-isotipo-reducido.svg",
]
PERFILES = {
    "rookee-perfil-azul.png": perfil(NAVY, SIM_ICONO),
    "rookee-perfil-azul-palabra.png": perfil(NAVY, SIM_ICONO, BLANCO),
    "rookee-perfil-blanco.png": perfil(BLANCO, SIM_COLOR_RED),
    "rookee-perfil-blanco-palabra.png": perfil(BLANCO, SIM_COLOR_RED, NAVY),
}


def main():
    from playwright.sync_api import sync_playwright

    for nombre, contenido in SVGS.items():
        (FUENTES / nombre).write_text(contenido, encoding="utf-8")
    for nombre in EN_UI:
        (UI / nombre).write_text(SVGS[nombre], encoding="utf-8")
    (PUBLICO / "favicon.svg").write_text(SVGS["favicon.svg"], encoding="utf-8")

    with sync_playwright() as pw:
        nav = pw.chromium.launch()
        pag = nav.new_page()

        def png(contenido, destino, ancho, alto, fondo=False, margen=0):
            # `margen` (2026-12-02, logo del mail): fondo blanco redondeado
            # alrededor, para que no desaparezca en el modo oscuro de Gmail.
            total_w, total_h = ancho + 2 * margen, alto + 2 * margen
            pag.set_viewport_size({"width": total_w, "height": total_h})
            cuerpo = contenido.replace('width="', 'data-w="', 1).replace('height="', 'data-h="', 1)
            cuerpo = cuerpo.replace("<svg ", f'<svg style="display:block;width:{ancho}px;height:{alto}px" ', 1)
            if margen:
                cuerpo = (f'<div style="padding:{margen}px;background:#FFFFFF;border-radius:{margen}px;'
                          f'width:{ancho}px;height:{alto}px">{cuerpo}</div>')
            pag.set_content(f'<body style="margin:0;background:transparent">{cuerpo}</body>')
            pag.screenshot(path=str(destino), omit_background=not fondo,
                           clip={"x": 0, "y": 0, "width": total_w, "height": total_h})

        for base in ("color", "negativo", "una-tinta", "blanco"):
            png(SVGS[f"rookee-logo-{base}.svg"], FUENTES / f"rookee-logo-{base}.png", 1254, 263)
        png(SVGS["rookee-logo-color-reducido.svg"], PUBLICO / "rookee-logo-mail.png", 360, 76, margen=12)
        for destino in (FUENTES, PUBLICO):
            png(SVGS["rookee-icono-app.svg"], destino / "rookee-icono-app-512.png", 512, 512)
            png(SVGS["rookee-icono-app.svg"], destino / "apple-touch-icon-180.png", 180, 180)
            png(SVGS["favicon.svg"], destino / "favicon-32.png", 32, 32)
            png(SVGS["favicon.svg"], destino / "favicon-16.png", 16, 16)
            # Google muestra el favicon en los resultados solo si tiene un
            # tamaño múltiplo de 48 px (2026-12-03).
            for lado in (48, 96, 192):
                png(SVGS["rookee-icono-app.svg"], destino / f"favicon-{lado}.png", lado, lado)
            png(SVGS["favicon.svg"], destino / "_favicon-256.png", 256, 256)
            grande = Image.open(destino / "_favicon-256.png")
            grande.save(destino / "favicon.ico", sizes=[(16, 16), (32, 32)])
            (destino / "_favicon-256.png").unlink()
        for nombre, contenido in PERFILES.items():
            png(contenido, FUENTES / nombre, 1080, 1080, fondo=True)
        nav.close()

    print("Listo:", len(SVGS), "SVG,", 4 + 1 + 2 * 8 + len(PERFILES), "PNG")


if __name__ == "__main__":
    main()
