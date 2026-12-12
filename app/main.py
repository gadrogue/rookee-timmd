import sys
import asyncio

# Fix para el CV automático (Fase B1, ver claude/diseno-cv-automatico.md
# §2.4): Playwright (app/services/cv_render.py) necesita lanzar Chromium
# como subproceso, y en Windows eso requiere el ProactorEventLoop —
# el SelectorEventLoop (a veces usado por defecto según cómo se levante
# uvicorn) no soporta subprocesos y hace fallar el render con un
# NotImplementedError **sin mensaje** (por eso "no se pudo generar el
# PDF ahora mismo:" aparecía vacío, sin texto después de los dos puntos).
# Hay que setear la policy ACÁ, antes de que uvicorn cree su loop
# principal (este import pasa antes de que arranque el server), para que
# tanto el hilo principal como los hilos donde corren los endpoints
# sync (`def`, no `async def`) —como generar_cv_endpoint— hereden la
# policy correcta. No afecta Linux/Mac (WindowsProactorEventLoopPolicy
# no existe fuera de Windows, por eso el guard de sys.platform).
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

from fastapi import FastAPI
from app.auth_jwt import renovar_sesion
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from app.routers import auth, alumnos, empresas, chat, carpetas, admin, admin_panel, admin_perfiles, admin_sistema, facultades, avisos, cuenta, geo, contacto, guias, compartir, equipo, equipo_facultad, comentarios

import os

# Auditoría 2026-09-25: CORS ya no es "*". ALLOWED_ORIGINS = lista separada por
# comas (ej. "https://rookee.vercel.app"). Default: solo el frontend local.
# La API usa Bearer en header (no cookies), así que no hace falta credentials.
_origenes = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()]

# En producción (ENTORNO=produccion) se apagan /docs, /redoc y /openapi.json.
_es_prod = os.getenv("ENTORNO", "desarrollo").lower() == "produccion"
app = FastAPI(
    title="Rookee API", version="1.0.0",
    docs_url=None if _es_prod else "/docs",
    redoc_url=None if _es_prod else "/redoc",
    openapi_url=None if _es_prod else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware, allow_origins=_origenes, allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Token-Sesion", "X-Token-Confianza"],
)


@app.middleware("http")
async def cabeceras_seguridad(request, call_next):
    resp = await call_next(request)
    # Sesión deslizante: cada pedido autenticado exitoso renueva la sesión (y
    # el "dispositivo de confianza" del MFA) por una hora más desde ESTA
    # interacción. El frontend guarda los tokens nuevos (sessionGuard.js).
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer ") and resp.status_code < 400:
        renovado = renovar_sesion(auth[7:].strip())
        if renovado:
            resp.headers["X-Token-Sesion"] = renovado[0]
            if renovado[1]:
                resp.headers["X-Token-Confianza"] = renovado[1]
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    resp.headers.setdefault("Cache-Control", "no-store")
    return resp

app.include_router(auth.router)
app.include_router(alumnos.router)
app.include_router(empresas.router)
app.include_router(chat.router)
app.include_router(carpetas.router)
# Ronda 47: panel de administración de plantillas/fuentes del CV
# automático — protegido por login de administrador + MFA,
# ver app/admin_auth.py.
app.include_router(admin.router)
app.include_router(admin_panel.router)
app.include_router(admin_perfiles.router)
app.include_router(admin_sistema.router)
app.include_router(equipo_facultad.router)
app.include_router(facultades.router)
# Centro de notificaciones de los 4 roles (Ronda 70, ver app/services/avisos.py).
app.include_router(avisos.router)
app.include_router(cuenta.router)
app.include_router(geo.router)
app.include_router(contacto.router)
app.include_router(guias.router)
app.include_router(compartir.router)
app.include_router(equipo.router)
app.include_router(comentarios.router)
app.include_router(comentarios.admin_router)


@app.on_event("startup")
def _iniciar_avisos_programados():
    # Resúmenes y recordatorios diarios, dentro de la misma API (ver
    # app/services/avisos_programados.py). AVISOS_PROGRAMADOS=false lo apaga.
    from app.services import avisos_programados
    avisos_programados.iniciar()

@app.get("/", tags=["Estado"])
def health_check():
    return {"estado": "ok", "servicio": "Rookee API", "version": "1.0.0", "docs": "/docs"}

def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(title=app.title, version=app.version, routes=app.routes)
    schema["components"]["securitySchemes"] = {
        "bearerAuth": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}
    }
    for path in schema["paths"].values():
        for method in path.values():
            if isinstance(method, dict) and method.get("security"):
                method["security"] = [{"bearerAuth": []}]
    app.openapi_schema = schema
    return schema

app.openapi = custom_openapi
