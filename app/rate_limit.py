"""Límite de intentos en memoria (auditoría de seguridad 2026-09-25).

Sirve para frenar fuerza bruta sobre login, códigos de verificación, MFA y
el token del panel admin. Es por proceso: si el backend corre con varios
workers/instancias, cada uno cuenta por separado (para un límite global
habría que moverlo a Redis/Postgres). Suficiente como primera barrera."""
import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request

_intentos: dict[str, deque] = defaultdict(deque)


def _ip(request: Request) -> str:
    # Detrás de Railway/Vercel la IP real llega en X-Forwarded-For (primer valor).
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "desconocida"


def limitar(request: Request, clave: str, maximo: int, ventana_seg: int, extra: str = "") -> None:
    """Levanta 429 si `clave` (+ IP + `extra`, ej. el email) superó `maximo`
    pedidos en la ventana. Cuenta cada llamada, exitosa o no."""
    k = f"{clave}:{_ip(request)}:{extra.lower()}"
    ahora = time.monotonic()
    cola = _intentos[k]
    while cola and ahora - cola[0] > ventana_seg:
        cola.popleft()
    if len(cola) >= maximo:
        raise HTTPException(status_code=429, detail="Demasiados intentos. Esperá unos minutos y volvé a probar.")
    cola.append(ahora)
