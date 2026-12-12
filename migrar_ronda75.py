"""
Migración de la Ronda 75 (2026-11-05) — anti-ghosting, tanda 2.

Agrega a `alumnos`: `ultima_actividad` y `busqueda_pausada_auto`. Agrega a
`conversaciones`: `cerrada_por`, `cerrada_en` y `motivo_cierre`.

Los rookees que ya existen arrancan con la actividad en este momento, para que
el primer deploy no les mande a todos juntos el mail de "¿seguís buscando?".

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS ultima_actividad TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS busqueda_pausada_auto BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS cerrada_por VARCHAR(10)",
    "ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS cerrada_en TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS motivo_cierre VARCHAR(30)",
    "UPDATE alumnos SET ultima_actividad = NOW() WHERE ultima_actividad IS NULL",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda75] columnas de anti-ghosting (tanda 2) listas")


if __name__ == "__main__":
    main()
