"""
Migración de la Ronda 81 (2026-11-09) — responder y reenviar mensajes del chat.

Agrega a `mensajes_chat`:
- `responde_a_id`: el mensaje de la misma conversación al que responde (si se
  borra la fila, queda en NULL; si solo se "elimina para ambos", la cita
  muestra "Mensaje eliminado").
- `reenviado`: el mensaje es una copia reenviada desde otra conversación.

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

SENTENCIAS = [
    "ALTER TABLE mensajes_chat ADD COLUMN IF NOT EXISTS responde_a_id INTEGER REFERENCES mensajes_chat(id) ON DELETE SET NULL",
    "ALTER TABLE mensajes_chat ADD COLUMN IF NOT EXISTS reenviado BOOLEAN NOT NULL DEFAULT FALSE",
]


def main():
    with engine.begin() as conn:
        for sql in SENTENCIAS:
            conn.execute(text(sql))
    print("[migrar_ronda81] responder y reenviar en el chat listos")


if __name__ == "__main__":
    main()
