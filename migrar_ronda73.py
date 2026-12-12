"""
Migración de la Ronda 73 (2026-11-05) — saca el DNI y el teléfono del rookee.

Borra de `alumnos` las columnas de DNI y teléfono, sin uso desde el 2026-09-28
(pedido de Gonzalo: no se usan para nada). DESTRUCTIVA: esos datos no se pueden
recuperar. Empresa y facultad conservan su teléfono, que está en otras tablas.

Se puede correr más de una vez (DROP COLUMN IF EXISTS). Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

COLUMNAS = [
    "dni",
    "telefono_codigo_area",
    "telefono_numero",
    "telefono_verificado",
    "telefono_codigo_verificacion",
    "telefono_codigo_expira",
]


def main():
    with engine.begin() as conn:
        for columna in COLUMNAS:
            conn.execute(text(f"ALTER TABLE alumnos DROP COLUMN IF EXISTS {columna}"))
    print("[migrar_ronda73] DNI y teléfono del rookee eliminados")


if __name__ == "__main__":
    main()
