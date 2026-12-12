"""
Migración de la Ronda 84 (2026-11-12) — quién crea la cuenta de empresa.

Agrega `empresas.contacto_nombre`, `empresas.contacto_apellido` y
`empresas.contacto_rol` (nombre, apellido y rol en la empresa de la persona que
se registra; el registro de empresa ahora los pide en el paso 1). Las empresas
de antes quedan con NULL.

No destructiva y se puede correr más de una vez (ADD COLUMN IF NOT EXISTS).
Además la corre sola `preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS contacto_nombre VARCHAR(100)"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS contacto_apellido VARCHAR(100)"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS contacto_rol VARCHAR(20)"))
    print("[migrar_ronda84] columnas de contacto de la empresa listas")


if __name__ == "__main__":
    main()
