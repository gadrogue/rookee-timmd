"""
Migración de la Ronda 87 (2026-11-15) — búsqueda paga de 60 días.

Agrega a `ofertas_pasantia` el plan de cada búsqueda (`plan_busqueda`) y su
vencimiento (`vence_el`), y a `empresas` la fecha de la última búsqueda gratis
(`ultima_gratis_en`). Las tablas nuevas `lotes_creditos` y `pedidos_plan` las
crea `init_db.py`/`preparar_base.py`. Ver app/services/planes.py.

Las búsquedas que ya existían quedan con `plan_busqueda` NULL: siguen el plan
de la empresa y no vencen.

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
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS plan_busqueda VARCHAR(12)"))
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS vence_el TIMESTAMP WITH TIME ZONE"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS ultima_gratis_en TIMESTAMP WITH TIME ZONE"))
    print("[migrar_ronda87] búsqueda paga lista")


if __name__ == "__main__":
    main()
