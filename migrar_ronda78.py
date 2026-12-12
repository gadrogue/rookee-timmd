"""
Migración de la Ronda 78 (2026-11-09) — interés automático del rookee.

Agrega a `alumnos` la configuración: `interes_auto_activo`,
`interes_auto_sueldo_minimo` e `interes_auto_matcheabilidad_minima`.

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS interes_auto_activo BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS interes_auto_sueldo_minimo INTEGER",
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS interes_auto_matcheabilidad_minima INTEGER",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda78] columnas de interés automático listas")


if __name__ == "__main__":
    main()
