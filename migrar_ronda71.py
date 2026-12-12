"""
Migración de la Ronda 71 (2026-11-05) — rango de remuneración en las ofertas.

Agrega `ofertas_pasantia.remuneracion_maxima` (FLOAT, NULL). Con esa columna
una oferta puede informar un monto fijo (solo `remuneracion_mensual`), un
rango (`remuneracion_mensual` = mínimo, `remuneracion_maxima` = máximo) o no
informar la remuneración (las dos en NULL). Las ofertas existentes quedan
igual que antes (monto fijo o sin informar).

No destructivo y se puede correr más de una vez (ADD COLUMN IF NOT EXISTS).
Además lo corre solo `preparar_base.py` en cada arranque del backend, así
que en Railway no hace falta correrlo a mano.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS remuneracion_maxima DOUBLE PRECISION",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda71] ofertas_pasantia.remuneracion_maxima lista")


if __name__ == "__main__":
    main()
