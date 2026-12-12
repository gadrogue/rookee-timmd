"""
Migración de la Ronda 101 (2026-12-02) — varios usuarios por facultad.

- La tabla `usuarios_facultad` la crea `create_all`. Acá se le arma a cada
  facultad que todavía no tiene ninguno su primer usuario, administrador, con
  lo que la facultad ya tenía para entrar (email, contraseña, Google). Va con
  el MISMO id que la facultad: el MFA (`mfa_usuarios`, tipo 'facultad'), la
  confianza guardada en los navegadores, los avisos, las preferencias y las
  guías ya vistas (todos con destinatario "facultad" + ese id) quedan a su
  nombre sin mover nada. Después se corre la secuencia.
- Autoría: `interacciones_match.mediacion_por_*` (quién decidió una
  postulación) y `alumnos.verificacion_fac_*` (quién de la facultad tocó la
  verificación).

No destructiva y se puede correr más de una vez. La corre sola
`preparar_base.py`. SQL directo, sin el ORM: puede ir con las de columnas.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

COLUMNAS = {
    "interacciones_match": [("mediacion_por_id", "INTEGER"), ("mediacion_por_nombre", "VARCHAR(120)")],
    "alumnos": [
        ("verificacion_fac_id", "INTEGER"), ("verificacion_fac_por", "VARCHAR(120)"),
        ("verificacion_fac_estado", "VARCHAR(30)"), ("verificacion_fac_fecha", "TIMESTAMP WITH TIME ZONE"),
    ],
}


def main():
    with engine.begin() as conn:
        for tabla, columnas in COLUMNAS.items():
            for nombre, tipo in columnas:
                conn.execute(text(f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {nombre} {tipo}"))
        creados = conn.execute(text("""
            INSERT INTO usuarios_facultad
                (id, facultad_id, email, password_hash, google_sub, rol, aceptado_en, creado_en)
            SELECT f.id, f.id, f.email, f.password_hash, f.google_sub, 'administrador',
                   COALESCE(f.fecha_registro, NOW()), COALESCE(f.fecha_registro, NOW())
            FROM facultades f
            WHERE NOT EXISTS (SELECT 1 FROM usuarios_facultad u WHERE u.facultad_id = f.id)
              AND NOT EXISTS (SELECT 1 FROM usuarios_facultad u WHERE u.id = f.id OR lower(u.email) = lower(f.email))
        """)).rowcount
        if conn.dialect.name == "postgresql":
            conn.execute(text(
                "SELECT setval(pg_get_serial_sequence('usuarios_facultad', 'id'), "
                "GREATEST((SELECT COALESCE(MAX(id), 0) FROM usuarios_facultad), "
                "(SELECT COALESCE(MAX(id), 0) FROM facultades)) + 1, false)"
            ))
    print(f"[migrar_ronda101] equipos de facultad listos ({creados} usuarios creados)")


if __name__ == "__main__":
    main()
