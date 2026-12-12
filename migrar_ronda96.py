"""
Migración de la Ronda 96 (2026-11-21) — compartir una preselección.

La tabla nueva `preselecciones_compartidas` la crea `create_all`. Acá se
agregan a `notas_candidato` las columnas de las opiniones que deja alguien sin
cuenta desde un link compartido: `autor_externo` (el nombre que puso) y
`compartido_id` (desde qué link). Ver app/routers/compartir.py.

No destructiva y se puede correr más de una vez. La corre sola
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE notas_candidato ADD COLUMN IF NOT EXISTS autor_externo VARCHAR(80)"))
        conn.execute(text("ALTER TABLE notas_candidato ADD COLUMN IF NOT EXISTS compartido_id INTEGER"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_notas_candidato_compartido_id ON notas_candidato (compartido_id)"))
    print("[migrar_ronda96] opiniones de preselecciones compartidas listas")


if __name__ == "__main__":
    main()
