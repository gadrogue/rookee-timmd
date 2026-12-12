"""Crea (o resetea) un administrador del panel de administración (/admin en el frontend).

    python crear_admin.py                 # crea un admin nuevo
    python crear_admin.py --reset-mfa     # quita el MFA de un admin existente (perdió el teléfono)

La contraseña se pide por consola (no queda en el historial ni en el repo).
El MFA (TOTP) se configura en el primer login desde el panel."""
import getpass
import sys
from app.database import SessionLocal
from app.models import Administrador, MfaUsuario
from app.security import hashear_password, validar_fortaleza_password


def main():
    db = SessionLocal()
    try:
        email = input("Email del administrador: ").strip().lower()
        if "--reset-mfa" in sys.argv:
            admin = db.query(Administrador).filter(Administrador.email == email).first()
            if not admin:
                sys.exit("No existe ese administrador.")
            db.query(MfaUsuario).filter(MfaUsuario.tipo == "admin", MfaUsuario.user_id == admin.id).delete()
            db.commit()
            print("MFA reseteado: en el próximo login va a tener que volver a enrolarlo.")
            return
        if db.query(Administrador).filter(Administrador.email == email).first():
            sys.exit("Ya existe un administrador con ese email.")
        pw = getpass.getpass("Contraseña: ")
        if pw != getpass.getpass("Repetir contraseña: "):
            sys.exit("Las contraseñas no coinciden.")
        ok, msg = validar_fortaleza_password(pw)
        if not ok or len(pw) < 12:
            sys.exit(msg or "Para admin usá al menos 12 caracteres.")
        db.add(Administrador(email=email, password_hash=hashear_password(pw)))
        db.commit()
        print("Administrador creado. Entrá a /admin en el frontend para configurar el MFA.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
