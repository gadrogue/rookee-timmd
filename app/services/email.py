"""
Envío de mails (códigos de verificación y avisos).

Con `RESEND_API_KEY` definida se mandan de verdad vía Resend
(https://resend.com, API HTTP, sin SMTP). Sin la variable se imprimen en la
consola del backend, como siempre en desarrollo local.

Variables:
- `RESEND_API_KEY`: clave de la API de Resend.
- `EMAIL_REMITENTE`: quién manda, ej. `rookee <avisos@rookee.ar>`. El dominio
  tiene que estar verificado en Resend. Mientras no haya dominio propio se
  puede usar `rookee <onboarding@resend.dev>`, pero Resend solo deja mandar
  así al email de la propia cuenta de Resend (sirve para probar, no para
  testers).
"""
import html
import os

import httpx
from dotenv import load_dotenv

load_dotenv()

RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
EMAIL_REMITENTE = os.getenv("EMAIL_REMITENTE", "").strip() or "rookee <onboarding@resend.dev>"
URL_RESEND = "https://api.resend.com/emails"


def envio_real_activo() -> bool:
    return bool(RESEND_API_KEY)


FRONTEND_URL = (
    os.getenv("FRONTEND_URL", "").strip()
    or os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")[0].strip()
).rstrip("/")
"""URL pública del frontend, para los links de los mails (botón "Ver en
rookee", configurar avisos, logo). Si falta, usa el primer origen de
ALLOWED_ORIGINS, que en cada environment de Railway ya es su frontend."""


def url_frontend(ruta: str | None) -> str:
    if not ruta:
        return FRONTEND_URL
    if ruta.startswith("http"):
        return ruta
    return f"{FRONTEND_URL}{ruta if ruta.startswith('/') else '/' + ruta}"


def _parrafos(texto: str) -> str:
    return "".join(
        f'<p style="margin:0 0 14px">{html.escape(p).replace(chr(10), "<br>")}</p>'
        for p in texto.strip().split("\n\n") if p.strip()
    )


def comillas(texto: str) -> str:
    """Comillas rectas en pares → tipográficas (“…”), solo para el HTML."""
    partes = texto.split('"')
    if len(partes) % 2 == 0:  # comillas impares: se deja como está
        return texto
    return "".join(p if i % 2 == 0 else f"“{p}”" for i, p in enumerate(partes))


# Colores de la paleta de la app (frontend/src/index.css), copiados porque un
# mail no puede leer variables CSS.
TINTA = "#16406B"      # --marca-900: títulos y logo
TEXTO = "#14181F"      # --neutral-900
SECUNDARIO = "#57626F"  # --neutral-600
TENUE = "#687282"      # --neutral-500
LINEA = "#E3E8EE"      # --neutral-200
LIENZO = "#F3F6FA"     # --neutral-100
BOTON = "#2F6BA0"      # --marca-700
SUAVE = "#F1F7FC"      # --blue-50

# Tipografía (2026-12-02): la de la marca (Red Hat) se carga con un <link> a
# Google Fonts. Apple Mail, el Mail del iPhone, Outlook de Mac y Samsung la
# muestran; Gmail y Outlook de Windows no cargan fuentes web y pasan a la
# siguiente de la lista que tenga el equipo (Segoe UI en Windows, Roboto en
# Android, Helvetica en Mac), que se parecen más a Red Hat que Arial.
FUENTE_TEXTO = "'Red Hat Text','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"
FUENTE_TITULOS = "'Red Hat Display','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"
_FUENTES_LINK = ("https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@700;800"
                 "&family=Red+Hat+Text:wght@400;700&display=swap")


def _partir_titulo(titulo: str) -> tuple[str | None, str]:
    """'Nueva oferta para vos: "Pasantía…"' → ('Nueva oferta para vos', 'Pasantía…').
    Un título sin ese formato queda entero."""
    import re
    m = re.match(r'^(.+?):\s*"([^"]+)"$', titulo.strip())
    return (m.group(1), m.group(2)) if m else (None, titulo)


def bloque_codigo(codigo: str) -> str:
    """El código de verificación grande y aparte, fácil de leer y copiar."""
    return (
        f'<div style="margin:6px 0 18px;padding:16px 20px;background:{SUAVE};border-radius:12px;'
        f'font-family:{FUENTE_TITULOS};font-size:32px;font-weight:bold;letter-spacing:8px;'
        f'color:{TINTA};text-align:center">{html.escape(codigo)}</div>'
    )


def _html(cuerpo: str, boton: tuple[str, str] | None = None, pie: str | None = None,
          links_pie: list[tuple[str, str]] | None = None, html_extra: str = "",
          titulo: str | None = None, preheader: str | None = None) -> str:
    """Plantilla de todos los mails (2026-11-04; revisada con la skill de
    marca el 2026-12-02): logo, título opcional, texto, botón opcional con
    link directo, pie con los links de configuración/baja y "rookee.ar" al
    final. Estilos en línea y tablas simples: es lo único que respetan todos
    los clientes de correo. `preheader` = la línea que muestra la bandeja de
    entrada al lado del asunto (si falta, la bandeja muestra el principio del
    texto)."""
    boton_html = ""
    if boton:
        texto_boton, url = boton
        boton_html = (
            '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px"><tr>'
            f'<td style="border-radius:999px;background:{BOTON}">'
            f'<a href="{html.escape(url, quote=True)}" style="display:inline-block;padding:12px 26px;'
            f'font-family:{FUENTE_TEXTO};font-size:15px;font-weight:bold;color:#FFFFFF;'
            f'text-decoration:none;border-radius:999px">{html.escape(texto_boton)}</a></td></tr></table>'
        )
    pie_html = ""
    if pie or links_pie:
        links = " &nbsp;·&nbsp; ".join(
            f'<a href="{html.escape(u, quote=True)}" style="color:{SECUNDARIO};text-decoration:underline">{html.escape(t)}</a>'
            for t, u in (links_pie or [])
        )
        pie_html = (
            f'<div style="margin-top:28px;padding-top:16px;border-top:1px solid {LINEA};'
            f'font-size:12px;line-height:1.5;color:{TENUE}">'
            + (f'<p style="margin:0 0 8px">{html.escape(pie)}</p>' if pie else "")
            + (f'<p style="margin:0">{links}</p>' if links else "")
            + "</div>"
        )
    titulo_html = ""
    if titulo:
        # "Nueva oferta para vos: "Pasantía…"" se parte en dos (2026-12-02): el
        # tipo de aviso chico arriba y el nombre grande sin comillas. Mezclados
        # en una sola línea en negrita quedaban pesados.
        antetitulo, principal = _partir_titulo(titulo)
        titulo_html = (
            (f'<p style="margin:0 0 4px;font-family:{FUENTE_TEXTO};font-size:14px;font-weight:bold;'
             f'color:{BOTON}">{html.escape(antetitulo)}</p>' if antetitulo else "")
            + f'<h1 style="margin:0 0 18px;font-family:{FUENTE_TITULOS};font-size:24px;line-height:1.25;'
            f'font-weight:bold;color:{TINTA}">{html.escape(comillas(principal))}</h1>'
        )
    preheader_html = (
        '<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;'
        f'color:{LIENZO};opacity:0">{html.escape(preheader)}'
        # Relleno invisible: sin él la bandeja sigue mostrando el principio del
        # mail después del preheader (con 40 repeticiones Gmail igual llegaba al
        # cuerpo). Solo espacios comunes y caracteres de ancho cero: con
        # caracteres que no se cortan el iPhone partía la notificación en
        # lugares raros ("Vence en 15" / "minutos."), y con &nbsp; (que ocupa
        # lugar) dejaba una línea en blanco al final.
        + " &#847;&zwnj;" * 200 + "</div>"
    ) if preheader else ""
    # El logo del mail trae fondo blanco y un margen chico (brand/generar_logo.py):
    # en el modo oscuro de Gmail la caja se oscurece pero las imágenes no, y el
    # nombre azul noche desaparecía. Va en su propio bloque con padding (no con
    # margin en la imagen: Gmail descartó el margin con valor negativo y el
    # título quedaba pegado al logo).
    return (
        '<!doctype html><html lang="es"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<link href="{_FUENTES_LINK}" rel="stylesheet"></head><body style="margin:0;padding:0">'
        f'{preheader_html}<div style="background:{LIENZO};padding:28px 12px">'
        f'<div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid {LINEA};'
        f'border-radius:14px;padding:24px 28px 22px;font-family:{FUENTE_TEXTO};'
        f'font-size:15px;line-height:1.55;color:{TEXTO}">'
        '<div style="padding:0 0 26px">'
        f'<img src="{html.escape(url_frontend("/rookee-logo-mail.png"), quote=True)}" alt="rookee" width="160" '
        'style="display:block;width:160px;height:auto;border:0"></div>'
        f"{titulo_html}{_parrafos(cuerpo)}{html_extra}{boton_html}{pie_html}"
        "</div>"
        f'<p style="max-width:640px;margin:14px auto 0;text-align:center;font-family:{FUENTE_TEXTO};'
        f'font-size:12px;color:{TENUE}"><a href="{html.escape(url_frontend("/"), quote=True)}" '
        f'style="color:{TENUE};text-decoration:none">rookee.ar</a></p>'
        "</div></body></html>"
    )


def enviar_email(
    destino: str, asunto: str, cuerpo: str, *,
    boton: tuple[str, str] | None = None, pie: str | None = None,
    links_pie: list[tuple[str, str]] | None = None, baja_url: str | None = None,
    html_extra: str = "", cuerpo_html: str | None = None, responder_a: str | None = None,
    titulo: str | None = None, preheader: str | None = None,
) -> None:
    """Manda un mail (texto + HTML). `boton` = (texto, url absoluta);
    `baja_url` agrega las cabeceras List-Unsubscribe (baja con un click desde
    Gmail/Outlook). Levanta una excepción si Resend lo rechaza: quien llama
    decide si eso corta el flujo o no. `cuerpo_html` reemplaza al cuerpo en
    la versión HTML (cuando esa versión lleva la lista en `html_extra`).
    `responder_a` = a quién va la respuesta si se aprieta "Responder" (el
    formulario de contacto de la landing). `titulo` va grande arriba del texto
    en el HTML (el texto plano no lo repite: ya lo lleva el cuerpo)."""
    texto = cuerpo
    if boton:
        texto += f"\n\n{boton[0]}: {boton[1]}"
    if pie:
        texto += f"\n\n{pie}"
    for t, u in links_pie or []:
        texto += f"\n{t}: {u}"
    from app.services.demo import es_demo
    if es_demo(destino):  # cuentas de demostración: el email no existe (app/services/demo.py)
        print(f"[DEMO] Email a {destino} no enviado: {asunto}")
        return
    if not RESEND_API_KEY:
        print(f"[DEV] Email a {destino} — {asunto}\n{texto}\n")
        return
    payload = {
        "from": EMAIL_REMITENTE,
        "to": [destino],
        "subject": asunto,
        "text": texto,
        "html": _html(cuerpo_html or cuerpo, boton, pie, links_pie, html_extra, titulo, preheader),
    }
    if responder_a:
        payload["reply_to"] = responder_a
    if baja_url:
        payload["headers"] = {
            "List-Unsubscribe": f"<{baja_url}>",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
    # Enviados y fallidos se cuentan para "Estado del sistema" del panel admin
    # (app/services/sistema.py); el error igual se levanta para quien llama.
    from app.services import sistema
    try:
        resp = httpx.post(URL_RESEND, headers={"Authorization": f"Bearer {RESEND_API_KEY}"}, json=payload, timeout=15)
    except Exception as e:
        sistema.sumar("mail_fallido")
        sistema.registrar_error("mail", f"«{asunto}» a {destino}: no se pudo conectar con Resend ({e})")
        raise
    if resp.status_code >= 400:
        sistema.sumar("mail_fallido")
        sistema.registrar_error("mail", f"«{asunto}» a {destino}: Resend respondió {resp.status_code}: {resp.text[:300]}")
        raise RuntimeError(f"Resend respondió {resp.status_code}: {resp.text[:300]}")
    sistema.sumar("mail_enviado")


def url_api() -> str:
    """URL pública de esta API (para el link de baja de los mails, que va
    directo al backend). `API_PUBLICA_URL` si está; si no, el dominio que
    Railway le da al servicio; si no, el backend local."""
    propia = os.getenv("API_PUBLICA_URL", "").strip()
    if propia:
        return propia.rstrip("/")
    railway = os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip()
    if railway:
        return f"https://{railway}"
    return "http://localhost:8000"
