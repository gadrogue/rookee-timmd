"""
Migración de la Ronda 72 (2026-11-05) — papelera de cuentas.

Agrega `eliminada_en` a alumnos, empresas y facultades (NULL = cuenta normal;
con fecha = en la papelera, se borra a los 30 días) y
`empresas.ofertas_pausadas_papelera` (qué ofertas volver a activar si la
empresa recupera la cuenta). Ver app/services/cuenta.py.

No destructivo y se puede correr más de una vez (ADD COLUMN IF NOT EXISTS).
Además lo corre solo `preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS eliminada_en TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS eliminada_en TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS eliminada_en TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS ofertas_pausadas_papelera TEXT",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda72] columnas de la papelera de cuentas listas")


if __name__ == "__main__":
    main()
