"""
Migración de la Ronda 93 (2026-11-21) — estado del sistema en el panel admin.

Agrega a `tareas_programadas` cuándo terminó la última corrida, qué hizo y el
error si falló (antes solo se guardaba cuándo arrancó). Las tablas nuevas
(`contadores_diarios`, `errores_sistema`, `invitaciones_facultad`) las crea
`create_all`. Ver app/models/sistema.py.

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
        conn.execute(text("ALTER TABLE tareas_programadas ADD COLUMN IF NOT EXISTS terminada_en TIMESTAMPTZ"))
        conn.execute(text("ALTER TABLE tareas_programadas ADD COLUMN IF NOT EXISTS resultado TEXT"))
        conn.execute(text("ALTER TABLE tareas_programadas ADD COLUMN IF NOT EXISTS error TEXT"))
    print("[migrar_ronda93] tareas programadas con resultado")


if __name__ == "__main__":
    main()
