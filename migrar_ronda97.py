"""
Migración de la Ronda 97 (2026-11-22) — varios usuarios por empresa.

La tabla `usuarios_empresa` la crea `create_all`. Acá se le arma a cada empresa
que todavía no tiene ninguno su primer usuario, administrador, con lo que la
empresa ya tenía para entrar (email, contraseña, Google) y el nombre de quien
la creó. Va con el MISMO id que la empresa: el MFA (`mfa_usuarios`, tipo
'empresa') y los "dispositivos de confianza" guardados en los navegadores
quedan apuntando a ese id y siguen valiendo sin mover nada. Después se corre
la secuencia para que los usuarios nuevos no choquen.

No destructiva y se puede correr más de una vez (solo toca empresas sin
usuarios). La corre sola `preparar_base.py`. Usa SQL directo, no el ORM, así
que puede ir con las de columnas.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        creados = conn.execute(text("""
            INSERT INTO usuarios_empresa
                (id, empresa_id, email, password_hash, google_sub, nombre, apellido, puesto, rol, aceptado_en, creado_en)
            SELECT e.id, e.id, e.email, e.password_hash, e.google_sub, e.contacto_nombre, e.contacto_apellido,
                   e.contacto_rol, 'administrador', COALESCE(e.fecha_registro, NOW()), COALESCE(e.fecha_registro, NOW())
            FROM empresas e
            WHERE NOT EXISTS (SELECT 1 FROM usuarios_empresa u WHERE u.empresa_id = e.id)
              AND NOT EXISTS (SELECT 1 FROM usuarios_empresa u WHERE u.id = e.id OR lower(u.email) = lower(e.email))
        """)).rowcount
        if conn.dialect.name == "postgresql":
            conn.execute(text(
                "SELECT setval(pg_get_serial_sequence('usuarios_empresa', 'id'), "
                "GREATEST((SELECT COALESCE(MAX(id), 0) FROM usuarios_empresa), "
                "(SELECT COALESCE(MAX(id), 0) FROM empresas)) + 1, false)"
            ))
    print(f"[migrar_ronda97] usuarios de empresa listos ({creados} creados)")


if __name__ == "__main__":
    main()
