"""
Migración de la Ronda 74 (2026-11-05) — anti-ghosting.

Agrega a `ofertas_pasantia`: `mostrar_avance` (arranca apagado; la empresa decide
si el rookee ve "Vista"/"En evaluación"), `ultima_actividad_empresa` (de ahí sale el vencimiento),
`pausada_por_vencimiento` y `contratacion_tipo`. Agrega a `interacciones_match`:
`fecha_vista_empresa` y `descarte_comunicado_en`.

Las búsquedas que ya existen arrancan con la actividad en este momento, para que
el primer deploy no les mande a todas juntas el mail de "¿sigue vigente?".

Las tablas `contactos_pedidos` y `contrataciones` las crea `create_all`.
No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS mostrar_avance BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE ofertas_pasantia ALTER COLUMN mostrar_avance SET DEFAULT FALSE",
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS ultima_actividad_empresa TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS pausada_por_vencimiento BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS contratacion_tipo VARCHAR(20)",
    "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS fecha_vista_empresa TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS descarte_comunicado_en TIMESTAMP WITH TIME ZONE",
    "UPDATE ofertas_pasantia SET ultima_actividad_empresa = NOW() WHERE ultima_actividad_empresa IS NULL",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda74] columnas de anti-ghosting listas")


if __name__ == "__main__":
    main()
