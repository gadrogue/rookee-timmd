"""
Migración de la Ronda 85 (2026-11-12) — editar mensajes del chat.

Agrega `mensajes_chat.editado_en` (cuándo se editó por última vez; NULL = nunca).
La tabla nueva `versiones_mensaje_chat` (textos anteriores, solo para el admin)
la crea `create_all` (`init_db.py` / `preparar_base.py`).

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE mensajes_chat ADD COLUMN IF NOT EXISTS editado_en TIMESTAMP WITH TIME ZONE",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda85] editar mensajes del chat listo")


if __name__ == "__main__":
    main()
