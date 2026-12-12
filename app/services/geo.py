"""Ubicaciones de Argentina con Georef (Ronda 82, 2026-11-10).

Georef es la API pública del Estado (https://apis.datos.gob.ar/georef), sin
clave y sin costo. Se usa para dos cosas:

- La lista de localidades de cada provincia, para que la empresa elija la
  localidad de una sede de una lista en vez de escribirla a mano. Se pide una
  vez por provincia y queda en memoria del proceso.
- Pasar una sede (dirección + localidad + provincia) a coordenadas, para el
  mapa de "Explorar empresas". Si la dirección no aparece, queda el centro de
  la localidad y, si tampoco, el de la provincia.

Si Georef no responde, nada se rompe: las localidades vuelven vacías (el
formulario deja escribirla a mano) y la sede queda sin coordenadas hasta el
próximo intento (ver app/services/sedes.py).
"""
import logging
import math
import threading
import unicodedata

import httpx

log = logging.getLogger(__name__)

URL_GEOREF = "https://apis.datos.gob.ar/georef/api"
TIMEOUT = 6.0

# Nombre que usa la plataforma (frontend/src/data/ubicaciones.js) -> id de
# Georef, y un punto para cuando no se encuentra ni la localidad. El de
# Tierra del Fuego es la Isla Grande (el centroide oficial cae en la Antártida).
PROVINCIAS = {
    "Buenos Aires": ("06", -36.68, -60.56),
    "Ciudad Autónoma de Buenos Aires": ("02", -34.61, -58.45),
    "Catamarca": ("10", -27.34, -66.95),
    "Chaco": ("22", -26.39, -60.77),
    "Chubut": ("26", -43.79, -68.53),
    "Córdoba": ("14", -32.14, -63.80),
    "Corrientes": ("18", -28.77, -57.80),
    "Entre Ríos": ("30", -32.06, -59.20),
    "Formosa": ("34", -24.90, -59.93),
    "Jujuy": ("38", -23.32, -65.76),
    "La Pampa": ("42", -37.14, -65.45),
    "La Rioja": ("46", -29.68, -67.18),
    "Mendoza": ("50", -34.63, -68.58),
    "Misiones": ("54", -26.88, -54.65),
    "Neuquén": ("58", -38.64, -70.12),
    "Río Negro": ("62", -40.41, -67.23),
    "Salta": ("66", -24.30, -64.81),
    "San Juan": ("70", -30.87, -68.89),
    "San Luis": ("74", -33.76, -66.03),
    "Santa Cruz": ("78", -48.82, -69.96),
    "Santa Fe": ("82", -30.71, -60.95),
    "Santiago del Estero": ("86", -27.78, -63.25),
    "Tierra del Fuego": ("94", -54.20, -67.80),
    "Tucumán": ("90", -26.95, -65.36),
}
ALIAS_PROVINCIA = {
    "caba": "Ciudad Autónoma de Buenos Aires",
    "capital federal": "Ciudad Autónoma de Buenos Aires",
    "ciudad de buenos aires": "Ciudad Autónoma de Buenos Aires",
    "provincia de buenos aires": "Buenos Aires",
    "tierra del fuego, antartida e islas del atlantico sur": "Tierra del Fuego",
}


def normalizar(texto: str | None) -> str:
    t = unicodedata.normalize("NFD", (texto or "").strip().lower())
    return " ".join("".join(c for c in t if unicodedata.category(c) != "Mn").split())


def provincia_valida(nombre: str | None) -> str | None:
    """El nombre tal como lo usa la plataforma, o None si no es una provincia."""
    n = normalizar(nombre)
    for p in PROVINCIAS:
        if normalizar(p) == n:
            return p
    return ALIAS_PROVINCIA.get(n)


_cache_localidades: dict[str, list[dict]] = {}
_lock = threading.Lock()


def localidades_de(provincia: str) -> list[dict]:
    """Localidades de una provincia: [{nombre, departamento_id, lat, lon}],
    sin repetidos y en orden alfabético. Lista vacía si Georef no responde
    (y no se guarda, así el próximo pedido vuelve a intentar)."""
    prov = provincia_valida(provincia)
    if not prov:
        return []
    with _lock:
        if prov in _cache_localidades:
            return _cache_localidades[prov]
    try:
        with httpx.Client(timeout=TIMEOUT) as client:
            r = client.get(f"{URL_GEOREF}/localidades", params={
                "provincia": PROVINCIAS[prov][0], "max": 5000,
                "campos": "nombre,departamento.id,centroide",
            })
            r.raise_for_status()
            datos = r.json().get("localidades", [])
    except Exception as e:  # noqa: BLE001 — Georef caído no tiene que romper nada
        log.warning("Georef: no se pudieron traer las localidades de %s: %s", prov, e)
        return []
    vistas, salida = set(), []
    for l in datos:
        nombre = (l.get("nombre") or "").strip()
        clave = normalizar(nombre)
        if not nombre or clave in vistas:
            continue
        vistas.add(clave)
        c = l.get("centroide") or {}
        salida.append({
            "nombre": nombre, "departamento_id": (l.get("departamento") or {}).get("id"),
            "lat": c.get("lat"), "lon": c.get("lon"),
        })
    salida.sort(key=lambda l: normalizar(l["nombre"]))
    with _lock:
        _cache_localidades[prov] = salida
    return salida


def _localidad(provincia: str, localidad: str) -> dict | None:
    n = normalizar(localidad)
    return next((l for l in localidades_de(provincia) if normalizar(l["nombre"]) == n), None)


def geocodificar(direccion: str | None, localidad: str, provincia: str) -> tuple[float, float, str] | None:
    """(latitud, longitud, precision) de una sede, o None si Georef no
    respondió (para volver a intentar más tarde). Con la dirección y varios
    resultados posibles (la misma calle en distintas localidades), se queda
    con el más cercano al centro de la localidad elegida."""
    prov = provincia_valida(provincia)
    if not prov:
        return None
    loc = _localidad(prov, localidad)
    if direccion and direccion.strip():
        params = {"direccion": direccion.strip(), "provincia": PROVINCIAS[prov][0], "max": 10,
                  "campos": "ubicacion"}
        if loc and loc.get("departamento_id"):
            params["departamento"] = loc["departamento_id"]
        try:
            with httpx.Client(timeout=TIMEOUT) as client:
                r = client.get(f"{URL_GEOREF}/direcciones", params=params)
                r.raise_for_status()
                resultados = [d["ubicacion"] for d in r.json().get("direcciones", [])
                              if (d.get("ubicacion") or {}).get("lat") is not None]
        except Exception as e:  # noqa: BLE001
            log.warning("Georef: no se pudo ubicar la dirección %r: %s", direccion, e)
            return None
        if resultados:
            if loc and loc.get("lat") is not None:
                resultados.sort(key=lambda u: math.hypot(u["lat"] - loc["lat"], u["lon"] - loc["lon"]))
            return resultados[0]["lat"], resultados[0]["lon"], "direccion"
    if loc and loc.get("lat") is not None:
        return loc["lat"], loc["lon"], "localidad"
    if not localidades_de(prov):
        return None  # Georef no respondió: mejor reintentar que dejar la provincia
    _, lat, lon = PROVINCIAS[prov]
    return lat, lon, "provincia"
