"""
PDF de una preselección (2026-11-22, boceto aprobado
https://claude.ai/artifact/Dq1KAwMJrxMAwJAwkbykk1).

Antes el PDF era la página del link impresa desde el navegador; ahora se arma
acá y se descarga como archivo. Hoja 1: la búsqueda y los preseleccionados de
un vistazo. Después, una hoja por rookee con lo mismo que muestra el link
(y las notas y opiniones si se eligió incluirlas). Los CV no entran: son
archivos aparte, y la portada lo aclara.

Recibe los datos ya armados por `app/routers/compartir.py` (`_armar`), así
el PDF nunca muestra algo que el link no muestra.
"""
import base64
import mimetypes
import os
from datetime import datetime, timedelta, timezone
from html import escape


AZUL = "#2F6BA0"
AZUL_OSCURO = "#16406B"
TEXTO = "#14181F"
GRIS = "#57626F"
LINEA = "#E3E8EE"

MESES = ["", "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]
NIVELES_IDIOMA = {"basico": "básico", "intermedio": "intermedio", "avanzado": "avanzado", "fluido": "fluido", "nativo": "nativo"}
TEXTO_NOTA = {"favor": "A favor", "contra": "En contra", "neutro": "Nota"}
TEXTO_OPINION = {"favor": "Me gusta", "contra": "No me convence"}
TIPOS_PUESTO = {"pasantia": "Pasantía", "part_time": "Part-time", "full_time": "Full-time"}
MODALIDADES = {"presencial": "Presencial", "remoto": "Remoto", "hibrido": "Híbrido"}
FRANJAS = {"manana": "mañana", "tarde": "tarde", "noche": "noche", "flexible": "horario flexible"}


def _e(texto) -> str:
    return escape(str(texto)) if texto is not None else ""


def _data_uri(ruta: str | None) -> str | None:
    if not ruta or not os.path.exists(ruta):
        return None
    tipo = mimetypes.guess_type(ruta)[0] or "image/png"
    with open(ruta, "rb") as f:
        return f"data:{tipo};base64,{base64.b64encode(f.read()).decode()}"


def _pesos(n) -> str:
    return "$" + f"{int(round(n)):,}".replace(",", ".")


def condiciones(o: dict) -> list[str]:
    """La línea de condiciones de la búsqueda, igual que en el link."""
    partes = [TIPOS_PUESTO.get(o.get("tipo_puesto") or "pasantia", "Pasantía")]
    if (o.get("tipo_puesto") or "pasantia") == "pasantia":
        partes.append(f"{o.get('horas_semanales') or 20} hs/semana")
    elif o.get("horas_diarias"):
        partes.append(f"{o['horas_diarias']} hs/día")
    modalidad = MODALIDADES.get(o.get("modalidad"), o.get("modalidad"))
    if o.get("modalidad") == "hibrido" and o.get("esquema_hibrido"):
        modalidad = f"Híbrido {o['esquema_hibrido']}"
    if modalidad:
        partes.append(modalidad)
    if o.get("remuneracion_mensual") and o.get("remuneracion_maxima"):
        partes.append(f"{_pesos(o['remuneracion_mensual'])} – {_pesos(o['remuneracion_maxima'])} / mes")
    elif o.get("remuneracion_mensual"):
        partes.append(f"{_pesos(o['remuneracion_mensual'])} / mes")
    if o.get("duracion_meses"):
        partes.append(f"{o['duracion_meses']} meses")
    if o.get("vacantes_disponibles"):
        v = o["vacantes_disponibles"]
        partes.append("1 vacante" if v == 1 else f"{v} vacantes")
    return partes


def avance(r: dict) -> str:
    if r.get("situacion") == "graduado":
        egreso = str(r.get("fecha_egreso_estimada") or "")[:4]
        return f"Profesional (se recibió en {egreso})" if egreso else "Profesional"
    partes = []
    if r.get("anio_carrera"):
        partes.append(f"{r['anio_carrera']}.º año")
    if r.get("porcentaje_materias_aprobadas") is not None:
        partes.append(f"{round(r['porcentaje_materias_aprobadas'])}% de la carrera")
    return " · ".join(partes) or "—"


def _promedio(r) -> str:
    p = r.get("promedio")
    return f"{p:.2f}".rstrip("0").rstrip(".").replace(".", ",") if p is not None else "—"


def _experiencia_corta(r) -> str:
    exps = r.get("experiencias_laborales") or []
    if not exps:
        return "Todavía no"
    e = exps[0]
    texto = e.get("puesto") or ""
    return texto + (f" y {len(exps) - 1} más" if len(exps) > 1 else "")


def _fecha(f) -> str:
    if not f:
        return ""
    if isinstance(f, str):
        f = datetime.fromisoformat(f.replace("Z", "+00:00"))
    return f.strftime("%d/%m/%Y")


def _rango(e) -> str:
    def mes(m, a):
        return f"{MESES[m]} {a}" if m and a else (str(a) if a else "")
    inicio = mes(e.get("mes_inicio"), e.get("anio_inicio"))
    fin = "Actual" if e.get("actualmente") else mes(e.get("mes_fin"), e.get("anio_fin"))
    return " – ".join(x for x in (inicio, fin) if x)


def _link_corto(url):
    if not url:
        return None
    for prefijo in ("https://", "http://", "www."):
        if url.startswith(prefijo):
            url = url[len(prefijo):]
    return url.rstrip("/")


def _gauge(valor) -> str:
    if valor is None:
        return ""
    return (
        f'<div class="gauge" style="background: conic-gradient({AZUL} {round(valor * 3.6)}deg, {LINEA} 0)">'
        f'<span>{valor}%</span></div>'
    )


def _avatar(r, foto) -> str:
    if foto:
        return f'<img class="avatar" src="{foto}" alt="">'
    ini = f"{(r.get('nombre') or ' ')[0]}{(r.get('apellido') or ' ')[0]}".upper()
    return f'<div class="avatar avatar-ini">{_e(ini)}</div>'


def _dato(rotulo, valor, ancho=False) -> str:
    if not valor:
        return ""
    return f'<div class="dato{" dato-ancho" if ancho else ""}"><span>{_e(rotulo)}</span><strong>{_e(valor)}</strong></div>'


def _hoja_rookee(r: dict, foto: str | None, oferta: dict) -> str:
    sub = " · ".join(x for x in (r.get("carrera"), r.get("universidad"), r.get("localidad")) if x)
    partes = [f"""
    <section class="hoja">
      <div class="cab-rookee">
        {_avatar(r, foto)}
        <div class="cab-textos">
          <h2>{_e(r.get('nombre'))} {_e(r.get('apellido'))}{' <span class="chip">En entrevista</span>' if r.get('en_entrevista') else ''}</h2>
          <p>{_e(sub)}</p>
        </div>
        {_gauge(r.get('matcheabilidad'))}
      </div>
      <div class="datos">
        {_dato('Avance', avance(r))}
        {_dato('Promedio', _promedio(r) if r.get('promedio') is not None else None)}
        {_dato('Egreso estimado' if r.get('situacion') != 'graduado' else 'Egreso', _fecha(r.get('fecha_egreso_estimada')))}
        {_dato('Pretensión salarial', _pesos(r['pretension_salarial']) + ' / mes' if r.get('pretension_salarial') else 'A convenir')}
      </div>"""]

    notas = r.get("notas") or []
    opiniones = r.get("opiniones") or []
    if notas or opiniones:
        filas = "".join(
            f'<li><strong>{_e(TEXTO_NOTA.get(n["tipo"], "Nota"))}.</strong> '
            + (f'<em>“{_e(n["cita"])}”</em> ' if n.get("cita") else "") + f'{_e(n["texto"])}</li>'
            for n in notas
        ) + "".join(
            f'<li><strong>{_e(o["nombre"])}: {_e(TEXTO_OPINION.get(o["tipo"], ""))}.</strong>'
            + (f' {_e(o["comentario"])}' if o.get("comentario") else "") + "</li>"
            for o in opiniones
        )
        partes.append(f'<div class="notas"><h3>Notas y opiniones</h3><ul>{filas}</ul></div>')

    if r.get("presentacion_personal"):
        partes.append(f'<h3>Cómo se presenta</h3><p>{_e(r["presentacion_personal"])}</p>')

    detalle = [d for d in (r.get("matcheabilidad_detalle") or []) if d.get("score") is not None and d.get("peso_efectivo")]
    if detalle and r.get("matcheabilidad") is not None:
        filas = "".join(
            f'<div class="crit-nombre"><strong>{_e(d["nombre"])}</strong><span>{d["score"]}/100 · pesa {round(d["peso_efectivo"])}%</span>'
            f'<div class="barra"><div style="width:{d["score"]}%"></div></div></div>'
            f'<div class="crit-texto">{_e(d.get("explicacion") or "")}</div>'
            for d in detalle
        )
        partes.append(f'<h3>Por qué matchea un {r["matcheabilidad"]}%</h3><div class="criterios">{filas}</div>')

    if r.get("respuestas_preguntas"):
        def valor(p):
            if p.get("valor") is None:
                return "Aplicó antes de esta pregunta"
            texto = ("Sí" if p["valor"] == "si" else "No") if p.get("tipo") == "si_no" else p["valor"]
            return texto + (" · no es la respuesta que esperaban" if p.get("cumple") is False else "")
        filas = "".join(
            f'<li><span>{_e(p.get("texto"))}</span><strong>{_e(valor(p))}</strong></li>'
            for p in r["respuestas_preguntas"]
        )
        partes.append(f'<h3>Respuestas a las preguntas de la búsqueda</h3><ul class="respuestas">{filas}</ul>')

    if r.get("carta_presentacion"):
        partes.append(f'<h3>Carta de presentación</h3><p class="pre">{_e(r["carta_presentacion"])}</p>')

    exps = r.get("experiencias_laborales") or []
    if exps:
        filas = "".join(
            f'<li><strong>{_e(e.get("puesto"))}</strong> · {_e(e.get("empresa"))}'
            + (f' <span class="gris">({_e(_rango(e))})</span>' if _rango(e) else "")
            + (f'<br><span class="gris">{_e(e.get("descripcion"))}</span>' if e.get("descripcion") else "") + "</li>"
            for e in exps
        )
        partes.append(f'<h3>Experiencia laboral</h3><ul class="lista">{filas}</ul>')

    habilidades = ", ".join(h.get("habilidad") for h in (r.get("habilidades_lista") or []) if h.get("habilidad"))
    idiomas = ", ".join(
        i.get("idioma") + (f" ({NIVELES_IDIOMA.get(i.get('nivel'), i.get('nivel'))})" if i.get("nivel") else "")
        for i in (r.get("idiomas_lista") or []) if i.get("idioma")
    )
    otra = "; ".join(
        " · ".join(x for x in (ed.get("titulo"), ed.get("institucion")) if x)
        for ed in (r.get("educaciones") or [])
    )
    otras = "; ".join(x.get("titulo") for x in (r.get("otras_experiencias_lista") or []) if x.get("titulo"))
    modalidades = ", ".join(MODALIDADES.get(str(m).lower(), str(m)).lower() for m in (r.get("modalidades_disponibles") or []))
    franjas = ", ".join(FRANJAS.get(str(f).lower(), str(f).lower()) for f in (r.get("franjas_disponibles") or []))
    disponibilidad = " · ".join(x for x in (modalidades, franjas) if x).capitalize()
    grilla = "".join((
        _dato("Habilidades", habilidades, True),
        _dato("Idiomas", idiomas),
        _dato("Disponibilidad", disponibilidad),
        _dato("Otra formación", otra, True),
        _dato("Otras experiencias", otras, True),
        _dato("Portfolio", _link_corto(r.get("portfolio_url"))),
        _dato("LinkedIn", _link_corto(r.get("linkedin_url")) if not r.get("linkedin_bloqueado") else None),
    ))
    if grilla:
        partes.append(f'<h3>Más sobre {_e(r.get("nombre"))}</h3><div class="grilla">{grilla}</div>')

    partes.append("</section>")
    return "".join(partes)


def armar_html(datos: dict, logo: str | None, fotos: dict) -> str:
    oferta = datos["oferta"]
    rookees = datos["rookees"]
    hoy = datetime.now(timezone(timedelta(hours=-3))).strftime("%d/%m/%Y")
    cantidad = "1 rookee preseleccionado" if len(rookees) == 1 else f"{len(rookees)} rookees preseleccionados"
    logo_html = f'<img class="logo" src="{logo}" alt="">' if logo else (
        f'<div class="logo logo-ini">{_e((datos["empresa"] or "?")[:3].upper())}</div>'
    )
    filas = "".join(
        f'<tr><td><strong>{_e(r.get("nombre"))} {_e(r.get("apellido"))}</strong><br>'
        f'<span class="gris">{_e(" · ".join(x for x in (r.get("carrera"), r.get("universidad")) if x))}</span></td>'
        f'<td class="match">{_e(str(r["matcheabilidad"]) + "%") if r.get("matcheabilidad") is not None else "—"}</td>'
        f'<td>{_e(avance(r))}</td><td>{_e(_promedio(r))}</td><td>{_e(_experiencia_corta(r))}</td></tr>'
        for r in rookees
    )
    descripcion = f'<h3>Qué van a hacer</h3><p>{_e(oferta.get("descripcion"))}</p>' if oferta.get("descripcion") else ""
    hojas = "".join(_hoja_rookee(r, fotos.get(r["alumno_id"]), oferta) for r in rookees)
    return f"""<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Red+Hat+Text:wght@400;600;700&family=Red+Hat+Display:wght@700;800&display=swap" rel="stylesheet">
<style>
@page {{ size: A4; margin: 16mm 16mm 18mm; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; font-family: 'Red Hat Text', 'Segoe UI', Arial, sans-serif; font-size: 10pt; line-height: 1.42; color: {TEXTO}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
h1, h2 {{ font-family: 'Red Hat Display', 'Red Hat Text', Arial, sans-serif; margin: 0; }}
h3 {{ font-size: 10.5pt; color: {AZUL}; margin: 14px 0 5px; break-after: avoid; }}
p {{ margin: 0; }}
.gris {{ color: {GRIS}; }}
.marca {{ display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 2px solid {AZUL}; }}
.marca b {{ font-family: 'Red Hat Display', Arial, sans-serif; font-size: 18pt; color: {AZUL}; font-weight: 800; }}
.marca span {{ font-size: 9pt; color: {GRIS}; }}
.portada-cab {{ display: flex; gap: 14px; align-items: center; margin: 22px 0 4px; }}
.logo {{ width: 52px; height: 52px; border-radius: 10px; object-fit: contain; border: 1px solid {LINEA}; flex: none; }}
.logo-ini {{ display: flex; align-items: center; justify-content: center; background: {AZUL}; color: #fff; font-weight: 800; border: 0; }}
.portada-cab h1 {{ font-size: 19pt; line-height: 1.15; }}
.portada-cab p {{ color: {GRIS}; margin-top: 2px; }}
.condiciones {{ margin-top: 10px; color: #3D4652; }}
table {{ width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 10pt; }}
th {{ text-align: left; background: #F1F7FC; color: {AZUL_OSCURO}; padding: 7px 9px; font-weight: 700; }}
td {{ padding: 8px 9px; border-bottom: 1px solid {LINEA}; vertical-align: top; }}
td.match {{ font-weight: 700; color: {AZUL_OSCURO}; }}
.aclaracion {{ margin-top: 18px; padding: 12px 14px; border-radius: 8px; background: #F8F9FB; color: #3D4652; font-size: 9.5pt; }}
.hoja {{ break-before: page; }}
.cab-rookee {{ display: flex; gap: 14px; align-items: center; padding-bottom: 12px; border-bottom: 1px solid {LINEA}; }}
.avatar {{ width: 56px; height: 56px; border-radius: 50%; object-fit: cover; flex: none; }}
.avatar-ini {{ display: flex; align-items: center; justify-content: center; background: #F1F7FC; color: {AZUL_OSCURO}; font-weight: 700; font-size: 15pt; }}
.cab-textos {{ flex: 1; }}
.cab-textos h2 {{ font-size: 17pt; }}
.cab-textos p {{ color: #3D4652; margin-top: 2px; }}
.chip {{ font-family: 'Red Hat Text', Arial, sans-serif; font-size: 8.5pt; font-weight: 700; background: {AZUL}; color: #fff; border-radius: 99px; padding: 2px 9px; vertical-align: middle; }}
.gauge {{ width: 58px; height: 58px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex: none; }}
.gauge span {{ width: 46px; height: 46px; border-radius: 50%; background: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; color: {AZUL_OSCURO}; }}
.datos {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }}
.datos .dato {{ background: #F8F9FB; border-radius: 8px; padding: 8px 10px; }}
.dato span {{ display: block; font-size: 8.5pt; color: {GRIS}; }}
.dato strong {{ font-weight: 600; }}
.grilla {{ display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; }}
.grilla .dato strong {{ font-weight: 400; }}
.grilla .dato span {{ display: inline; }}
.grilla .dato span::after {{ content: ': '; }}
.dato-ancho {{ grid-column: span 2; }}
.notas {{ margin-top: 16px; padding: 10px 14px; border: 1px solid #BFDCF2; background: #F1F7FC; border-radius: 8px; break-inside: avoid; }}
.notas h3 {{ margin: 0 0 4px; color: {AZUL_OSCURO}; }}
.notas ul, .lista, .respuestas {{ margin: 0; padding-left: 16px; }}
.notas li, .lista li {{ margin: 3px 0; }}
.respuestas {{ list-style: none; padding: 0; }}
.respuestas li {{ display: flex; justify-content: space-between; gap: 16px; padding: 5px 0; border-bottom: 1px solid {LINEA}; }}
.criterios {{ display: grid; grid-template-columns: 160px 1fr; gap: 8px 16px; }}
.crit-nombre span {{ display: block; font-size: 9pt; color: {GRIS}; }}
.barra {{ height: 5px; background: {LINEA}; border-radius: 3px; margin-top: 4px; }}
.barra div {{ height: 5px; background: {AZUL}; border-radius: 3px; }}
.crit-texto {{ color: #3D4652; break-inside: avoid; }}
.pre {{ white-space: pre-line; }}
</style></head>
<body>
  <div class="marca"><b>rookee</b><span>Preselección · {_e(datos['empresa'])} · {hoy} · Confidencial</span></div>
  <div class="portada-cab">
    {logo_html}
    <div><h1>{_e(oferta.get('titulo'))}</h1><p>{_e(datos['empresa'])} · {_e(cantidad)}</p></div>
  </div>
  <p class="condiciones">{_e(' · '.join(condiciones(oferta)))}</p>
  {descripcion}
  <h3>De un vistazo</h3>
  <table>
    <thead><tr><th>Rookee</th><th>Matchea</th><th>Avance</th><th>Promedio</th><th>Experiencia</th></tr></thead>
    <tbody>{filas}</tbody>
  </table>
  <div class="aclaracion">La matcheabilidad es un puntaje de 0 a 100 que arma rookee comparando el perfil de cada rookee con lo que pide la búsqueda. Ordena, no decide: en la hoja de cada rookee está el porqué de cada criterio. No se incluyen datos de contacto, y los CV se ven desde rookee.</div>
  {hojas}
</body></html>"""


def renderizar(html_str: str, empresa: str) -> bytes:
    from playwright.sync_api import sync_playwright

    pie = (
        '<div style="width:100%;font-family:Arial,sans-serif;font-size:8px;color:#687282;padding:0 16mm;'
        'display:flex;justify-content:space-between;">'
        f'<span>Preselección de {_e(empresa)} · Confidencial</span>'
        '<span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>'
    )
    with sync_playwright() as p:
        navegador = p.chromium.launch()
        pagina = navegador.new_page()
        try:
            pagina.set_content(html_str, wait_until="networkidle", timeout=15000)
        except Exception:  # sin red las fuentes no llegan: sale con la de respaldo
            pass
        pagina.evaluate("document.fonts.ready.then(() => true)")
        pdf = pagina.pdf(format="A4", print_background=True, prefer_css_page_size=True,
                         display_header_footer=True, header_template="<span></span>", footer_template=pie)
        navegador.close()
    return pdf


def generar(datos: dict, ruta_logo: str | None, rutas_fotos: dict) -> bytes:
    fotos = {aid: _data_uri(ruta) for aid, ruta in rutas_fotos.items()}
    html_str = armar_html(datos, _data_uri(ruta_logo), {k: v for k, v in fotos.items() if v})
    return renderizar(html_str, datos["empresa"])
