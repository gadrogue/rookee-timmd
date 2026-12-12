"""
Corre a mano la tarea diaria de avisos (recordatorios + resumen diario y,
con --semanal, también el semanal). Normalmente no hace falta: la API la
corre sola todos los días después de las 9 (ver
app/services/avisos_programados.py). Sirve para probar.

    python enviar_resumenes.py            # diario
    python enviar_resumenes.py --semanal  # diario + semanal
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401
from app.database import SessionLocal
from app.services.avisos_programados import correr_tarea_diaria

if __name__ == "__main__":
    db = SessionLocal()
    try:
        print(correr_tarea_diaria(db, semanal="--semanal" in sys.argv))
    finally:
        db.close()
