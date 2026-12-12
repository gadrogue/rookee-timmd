"""
Migración de la Ronda 86 (2026-11-15) — cómo ven los rookees a la empresa.

Agrega a `empresas` los textos opcionales del perfil (frase, cómo es trabajar
ahí, qué aprende un rookee en tres momentos, un testimonio) y el color del
perfil (premium). La portada y las fotos van en la tabla nueva
`imagenes_empresa`, que crea `init_db.py`/`preparar_base.py`.

No destructiva y se puede correr más de una vez (ADD COLUMN IF NOT EXISTS).
Además la corre sola `preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS frase VARCHAR(120)"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS como_es_trabajar TEXT"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS aprende_primer_mes TEXT"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS aprende_tres_meses TEXT"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS aprende_al_terminar TEXT"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS testimonio_texto TEXT"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS testimonio_autor VARCHAR(150)"))
        conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS color_perfil VARCHAR(7)"))
    print("[migrar_ronda86] perfil de empresa para rookees listo")


if __name__ == "__main__":
    main()
