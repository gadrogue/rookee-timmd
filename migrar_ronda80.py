"""
Migración de la Ronda 80 (2026-11-09) — más condiciones del interés automático.

Agrega a `alumnos` `interes_auto_filtros` (JSON con rubros, áreas, modalidades,
etc.; ver app/services/interes_automatico.py).

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS interes_auto_filtros JSON"))
    print("[migrar_ronda80] condiciones del interés automático listas")


if __name__ == "__main__":
    main()
