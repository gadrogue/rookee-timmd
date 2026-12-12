"""Lógica de MFA por TOTP (RFC 6238) — auditoría de seguridad 2026-09-25.

- El secreto se guarda cifrado (Fernet). La clave sale de MFA_ENCRYPTION_KEY
  (una clave Fernet válida) o, si no está, se deriva de SECRET_KEY. Si se
  rota SECRET_KEY sin definir MFA_ENCRYPTION_KEY, los secretos guardados
  dejan de poder descifrarse: definí MFA_ENCRYPTION_KEY en producción.
- Los códigos de recuperación se guardan como SHA-256 (son aleatorios de alta
  entropía, no hace falta un hash lento) y se consumen al usarse.
"""
import base64
import hashlib
import io
import json
import os
import secrets
import time
from cryptography.fernet import Fernet, InvalidToken
from dotenv import dotenv_values
import pyotp
import qrcode
import qrcode.image.svg
from sqlalchemy.orm import Session
from app.auth_jwt import SECRET_KEY
from app.models.mfa import MfaUsuario

EMISOR = "Rookee"

# Quién debe pasar por MFA (2026-09-25). Regla general: solo empresas y admins;
# los estudiantes no lo usan. Mientras la plataforma no esté publicada, además
# se pueden eximir cuentas puntuales con MFA_EMAILS_EXENTOS (emails separados
# por comas, cualquier rol): al publicar, se borra esa variable del .env y
# empresas y admins vuelven a exigirlo sin tocar código.
TIPOS_CON_MFA = {"empresa", "admin", "facultad"}


def mfa_exigido(tipo: str, email: str | None) -> bool:
    if tipo not in TIPOS_CON_MFA:
        return False
    # Se relee el .env en cada login (si existe; en producción las variables
    # vienen del entorno): así una cuenta de prueba que se suma a la lista
    # queda exenta sin reiniciar el backend (--reload no mira el .env).
    valor = dotenv_values(".env").get("MFA_EMAILS_EXENTOS") or os.getenv("MFA_EMAILS_EXENTOS", "")
    exentos = {e.strip().lower() for e in valor.split(",") if e.strip()}
    return not (email and email.strip().lower() in exentos)
CANTIDAD_RECOVERY = 10
PASO_SEGUNDOS = 30


def _fernet() -> Fernet:
    clave = os.getenv("MFA_ENCRYPTION_KEY", "").strip()
    if clave:
        return Fernet(clave.encode())
    derivada = hashlib.sha256(("mfa-v1|" + SECRET_KEY).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(derivada))


def _cifrar(s: str) -> str:
    return _fernet().encrypt(s.encode()).decode()


def _descifrar(s: str) -> str | None:
    try:
        return _fernet().decrypt(s.encode()).decode()
    except InvalidToken:
        return None


def obtener(db: Session, tipo: str, user_id: int) -> MfaUsuario | None:
    return db.query(MfaUsuario).filter(MfaUsuario.tipo == tipo, MfaUsuario.user_id == user_id).first()


def tiene_mfa_activo(db: Session, tipo: str, user_id: int) -> bool:
    m = obtener(db, tipo, user_id)
    return bool(m and m.confirmado)


def iniciar_enrolamiento(db: Session, tipo: str, user_id: int, etiqueta: str) -> dict:
    """Genera (o regenera, si todavía no se confirmó) el secreto. Si ya hay un
    MFA confirmado NO lo pisa: levanta ValueError — así una contraseña robada
    no alcanza para reemplazar el segundo factor."""
    m = obtener(db, tipo, user_id)
    if m and m.confirmado:
        raise ValueError("Esta cuenta ya tiene MFA configurado.")
    secreto = pyotp.random_base32()
    if m:
        m.secreto_cifrado = _cifrar(secreto)
    else:
        db.add(MfaUsuario(tipo=tipo, user_id=user_id, secreto_cifrado=_cifrar(secreto), confirmado=False))
    db.commit()
    uri = pyotp.TOTP(secreto).provisioning_uri(name=etiqueta, issuer_name=EMISOR)
    img = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage, box_size=8)
    buf = io.BytesIO(); img.save(buf)
    return {"secreto": secreto, "otpauth_uri": uri, "qr_svg": buf.getvalue().decode()}


def _verificar_totp(m: MfaUsuario, codigo: str) -> bool:
    secreto = _descifrar(m.secreto_cifrado)
    if not secreto or not codigo.isdigit() or len(codigo) != 6:
        return False
    totp = pyotp.TOTP(secreto, interval=PASO_SEGUNDOS)
    paso_actual = int(time.time()) // PASO_SEGUNDOS
    for paso in (paso_actual - 1, paso_actual, paso_actual + 1):  # tolerancia de ±30 s
        if m.ultimo_paso is not None and paso <= m.ultimo_paso:
            continue  # ya usado (o más viejo que el último aceptado)
        if secrets.compare_digest(totp.at(paso * PASO_SEGUNDOS), codigo):
            m.ultimo_paso = paso
            return True
    return False


def _hash_recovery(c: str) -> str:
    return hashlib.sha256(c.replace("-", "").strip().lower().encode()).hexdigest()


def _generar_recovery(m: MfaUsuario) -> list[str]:
    codigos = [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}-{secrets.token_hex(2)}" for _ in range(CANTIDAD_RECOVERY)]
    m.recovery_hashes = json.dumps([_hash_recovery(c) for c in codigos])
    return codigos


def confirmar_enrolamiento(db: Session, tipo: str, user_id: int, codigo: str) -> list[str] | None:
    """Valida el primer código; si es correcto activa el MFA y devuelve los
    códigos de recuperación (única vez que se muestran). None si es inválido."""
    m = obtener(db, tipo, user_id)
    if not m or m.confirmado or not _verificar_totp(m, codigo.strip()):
        return None
    m.confirmado = True
    codigos = _generar_recovery(m)
    db.commit()
    return codigos


def verificar_codigo(db: Session, tipo: str, user_id: int, codigo: str) -> bool:
    """Acepta un código TOTP de 6 dígitos o un código de recuperación (un solo uso)."""
    m = obtener(db, tipo, user_id)
    if not m or not m.confirmado:
        return False
    codigo = codigo.strip()
    if _verificar_totp(m, codigo):
        db.commit()
        return True
    hashes = json.loads(m.recovery_hashes or "[]")
    h = _hash_recovery(codigo)
    if h in hashes:
        hashes.remove(h)
        m.recovery_hashes = json.dumps(hashes)
        db.commit()
        return True
    db.rollback()
    return False
