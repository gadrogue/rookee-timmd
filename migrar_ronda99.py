"""
Migración de la Ronda 99 (2026-11-24) — coordinar al equipo de una empresa:

- `ofertas_pasantia.responsable_id`: quién del equipo está a cargo de la
  búsqueda (le llegan sus recordatorios). Las que no tienen se completan con el
  primer administrador de la empresa; al publicar ya queda quien la publica.
- `notas_candidato.menciones`: personas mencionadas con @ en una nota.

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
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS responsable_id INTEGER"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_ofertas_pasantia_responsable_id ON ofertas_pasantia (responsable_id)"))
        conn.execute(text("ALTER TABLE notas_candidato ADD COLUMN IF NOT EXISTS menciones JSONB"))
        conn.execute(text(
            "UPDATE ofertas_pasantia o SET responsable_id = ("
            "  SELECT MIN(u.id) FROM usuarios_empresa u"
            "  WHERE u.empresa_id = o.empresa_id AND u.rol = 'administrador' AND u.aceptado_en IS NOT NULL"
            ") WHERE o.responsable_id IS NULL"
        ))
    print("[migrar_ronda99] responsable de búsquedas y menciones listos")


if __name__ == "__main__":
    main()
