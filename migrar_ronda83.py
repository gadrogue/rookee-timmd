"""
Migración de la Ronda 83 (2026-11-11) — saca el mensaje predeterminado del chat.

Borra `empresas.mensaje_predeterminado_chat` y
`ofertas_pasantia.mensaje_predeterminado_chat` (pedido de Gonzalo: que no haya
mensaje predeterminado; "Contactar" abre el chat vacío). DESTRUCTIVA: los
mensajes que hubiera guardados no se pueden recuperar.

Se puede correr más de una vez (DROP COLUMN IF EXISTS). Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE empresas DROP COLUMN IF EXISTS mensaje_predeterminado_chat"))
        conn.execute(text("ALTER TABLE ofertas_pasantia DROP COLUMN IF EXISTS mensaje_predeterminado_chat"))
    print("[migrar_ronda83] mensaje predeterminado del chat eliminado")


if __name__ == "__main__":
    main()
