"""
Códigos de verificación de email. El mail sale por app/services/email.py
(Resend si está `RESEND_API_KEY`; si no, se imprime en la consola del
backend, como en desarrollo local).
"""
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

from app.services.email import _parrafos, bloque_codigo, enviar_email

MINUTOS_VALIDEZ_CODIGO = 15


def verificacion_email_automatica() -> bool:
    """`VERIFICAR_EMAIL_AUTOMATICO=true`: el registro del estudiante deja el
    email verificado sin pedir código. SOLO para el entorno de prueba mientras
    no haya dominio verificado en Resend (sin dominio, Resend no deja mandar
    mails a terceros). Nunca en producción."""
    return os.getenv("VERIFICAR_EMAIL_AUTOMATICO", "false").strip().lower() == "true"

def generar_codigo():
    # `secrets` (CSPRNG), no `random`: los códigos de `random` son predecibles.
    return f"{secrets.randbelow(1_000_000):06d}"

def calcular_expiracion():
    return datetime.now(timezone.utc) + timedelta(minutes=MINUTOS_VALIDEZ_CODIGO)

def enviar_codigo_email(email: str, codigo: str):
    """Manda el código por mail (Resend, o consola sin RESEND_API_KEY — ver
    app/services/email.py). Si el envío falla no corta el registro: el
    usuario puede pedir el código de nuevo."""
    cuerpo = (
        f"Tu código de verificación de rookee es: {codigo}\n\n"
        f"Vence en {MINUTOS_VALIDEZ_CODIGO} minutos. Si no pediste este código, ignorá este mail."
    )
    try:
        enviar_email(
            email, f"Tu código de verificación: {codigo}", cuerpo,
            titulo="Tu código de verificación",
            cuerpo_html="Escribilo en rookee para confirmar tu email.",
            html_extra=bloque_codigo(codigo) + _parrafos(f"Vence en {MINUTOS_VALIDEZ_CODIGO} minutos."),
            pie="Si no pediste este código, ignorá este mail.",
            preheader=f"Vence en {MINUTOS_VALIDEZ_CODIGO} minutos.",
        )
    except Exception as e:
        print(f"[verificacion] no se pudo enviar el código a {email}: {e}")

def codigo_valido(codigo_ingresado: str, codigo_guardado: str | None, expira: datetime | None) -> bool:
    if not codigo_guardado or not expira:
        return False
    if expira.tzinfo is None:
        expira = expira.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > expira:
        return False
    return hmac.compare_digest(codigo_ingresado.strip().encode(), codigo_guardado.encode())
