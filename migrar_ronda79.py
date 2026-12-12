"""
Migración de la Ronda 79 (2026-11-09) — "Marcar como no leído" en el chat.

Agrega a `conversaciones` una marca por cada lado: es personal, no toca
`mensajes_chat.leido`, así que la otra parte sigue viendo sus tildes de "visto".

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS marcada_no_leida_empresa BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE conversaciones ADD COLUMN IF NOT EXISTS marcada_no_leida_alumno BOOLEAN NOT NULL DEFAULT FALSE",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda79] marcas de no leído del chat listas")


if __name__ == "__main__":
    main()
