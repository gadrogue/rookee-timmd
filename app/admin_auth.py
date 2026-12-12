"""Acceso al panel de administración (auditoría de seguridad 2026-09-25).

Antes: un token fijo en ADMIN_PANEL_TOKEN (header X-Admin-Token), sin usuario,
sin MFA, sin revocación. Ahora: administradores reales (tabla `administradores`,
alta con `python crear_admin.py`), login con email + contraseña + MFA (TOTP) y
un JWT de sesión corto (`tipo: admin`) en el header Authorization: Bearer.
`verificar_admin` mantiene su nombre para no tocar los routers que lo usan."""
from fastapi import Depends
from app.auth_jwt import get_admin_actual


def verificar_admin(admin=Depends(get_admin_actual)):
    return admin
