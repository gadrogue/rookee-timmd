"""
Migración de la Ronda 94 (2026-11-21) — preguntas propias al aplicar.

Agrega `ofertas_pasantia.preguntas_aplicar` (hasta 3 preguntas de la empresa:
Sí/No con respuesta esperada opcional, o texto corto) e
`interacciones_match.respuestas_preguntas` (lo que contestó el rookee al
aplicar, con el texto de cada pregunta tal como la vio). Ver
app/services/preguntas.py.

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
        # JSONB y no JSON: hay consultas con SELECT DISTINCT sobre estas
        # tablas y Postgres no sabe comparar JSON. El ALTER ... TYPE corrige
        # una base donde se haya creado como JSON (no hace nada si ya es JSONB).
        for tabla, columna in (("ofertas_pasantia", "preguntas_aplicar"), ("interacciones_match", "respuestas_preguntas")):
            conn.execute(text(f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} JSONB"))
            conn.execute(text(f"ALTER TABLE {tabla} ALTER COLUMN {columna} TYPE JSONB USING {columna}::jsonb"))
    print("[migrar_ronda94] preguntas al aplicar listas")


if __name__ == "__main__":
    main()
