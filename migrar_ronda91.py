"""
Migración de la Ronda 91 (2026-11-19) — programa armado de lo común a los perfiles.

Agrega `ofertas_pasantia.tareas_perfil`: qué va a hacer quien entre en un
perfil de un programa (la descripción queda para el programa). El área pasó a
ser de cada perfil, pero esa columna ya existía. Ver app/services/programa.py.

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
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS tareas_perfil TEXT"))
    print("[migrar_ronda91] tareas de cada perfil listas")


if __name__ == "__main__":
    main()
