"""
Migración de la Ronda 89 (2026-11-15) — programa de pasantías.

Agrega a `ofertas_pasantia` las columnas del programa: `es_programa` (la
búsqueda que ven los rookees), `programa_id` (un perfil apunta a su
programa) y `nombre_perfil`. Ver app/services/programa.py.

No destructiva y se puede correr más de una vez (ADD COLUMN IF NOT EXISTS).
La corre sola `preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS es_programa BOOLEAN NOT NULL DEFAULT false"))
        conn.execute(text(
            "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS programa_id INTEGER "
            "REFERENCES ofertas_pasantia(id) ON DELETE CASCADE"
        ))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ofertas_pasantia_programa_id ON ofertas_pasantia (programa_id)"))
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS nombre_perfil VARCHAR(120)"))
    print("[migrar_ronda89] programa de pasantías listo")


if __name__ == "__main__":
    main()
