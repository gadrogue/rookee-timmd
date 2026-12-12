"""Validación del ID token de Google Sign-In (2026-09-14, pedido de
Gonzalo). Solo se usa el flujo de "Google Identity Services" (botón JS en el
frontend que devuelve un ID token ya firmado por Google) — no hay OAuth
authorization-code flow del lado servidor, así que no hace falta
GOOGLE_CLIENT_SECRET, solo GOOGLE_CLIENT_ID (para chequear que el token fue
emitido para esta app)."""
import os
from dataclasses import dataclass
from dotenv import load_dotenv
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests

load_dotenv()

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()


class TokenGoogleInvalido(Exception):
    pass


@dataclass
class InfoUsuarioGoogle:
    sub: str
    email: str
    nombre: str | None
    apellido: str | None


def validar_id_token_google(credential: str) -> InfoUsuarioGoogle:
    if not GOOGLE_CLIENT_ID:
        raise TokenGoogleInvalido("Google Sign-In no está configurado en el servidor — falta GOOGLE_CLIENT_ID en el .env.")
    try:
        datos = google_id_token.verify_oauth2_token(credential, google_requests.Request(), GOOGLE_CLIENT_ID)
    except ValueError:
        raise TokenGoogleInvalido("Token de Google inválido o vencido.")

    email = datos.get("email")
    if not email or not datos.get("email_verified"):
        raise TokenGoogleInvalido("La cuenta de Google no tiene un email verificado.")

    return InfoUsuarioGoogle(
        sub=datos["sub"], email=email,
        nombre=datos.get("given_name"), apellido=datos.get("family_name"),
    )
