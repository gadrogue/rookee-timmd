"""
Corrige las justificaciones de matcheabilidad ya guardadas para que no hablen de
"el alumno" ni de "la búsqueda": las leen los dos lados. No hace falta correrlo:
la tarea diaria hace lo mismo (ver app/services/avisos_programados.py). Sirve para
no esperar a la próxima corrida.

Solo toca los textos de ofertas ACTIVAS que todavía usan esas palabras, sin cambiar
puntajes. Llama a la IA una vez por fila.

    python reescribir_justificaciones.py          # dice cuántas filas tocaría
    python reescribir_justificaciones.py --aplicar
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from dotenv import load_dotenv

load_dotenv()

import app.models  # noqa: E402,F401 — registra los modelos
from app.database import SessionLocal  # noqa: E402
from app.services.matcheabilidad import corregir_explicaciones_guardadas  # noqa: E402

if __name__ == "__main__":
    aplicar = "--aplicar" in sys.argv
    db = SessionLocal()
    try:
        cantidad = corregir_explicaciones_guardadas(db, aplicar=aplicar)
        print(f"{cantidad} filas corregidas" if aplicar else f"{cantidad} filas para corregir (sin --aplicar no se cambió nada)")
    finally:
        db.close()
