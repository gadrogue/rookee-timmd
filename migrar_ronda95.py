"""
Migración de la Ronda 95 (2026-11-21) — etapa "Entrevista".

Agrega `shortlist_ofertas.entrevista_en`: cuándo la empresa pasó a un rookee
preseleccionado a entrevista (NULL = no está en entrevista). Es una marca
dentro de la preselección: sacarlo de la preselección la borra. El rookee la
ve en su chip ("En entrevista") y recibe un aviso. Ver
app/routers/carpetas.py (`/ofertas/{id}/entrevista/{alumno_id}`).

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
        conn.execute(text("ALTER TABLE shortlist_ofertas ADD COLUMN IF NOT EXISTS entrevista_en TIMESTAMPTZ"))
    print("[migrar_ronda95] etapa entrevista lista")


if __name__ == "__main__":
    main()
