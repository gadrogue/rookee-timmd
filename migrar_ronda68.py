"""Migración Ronda 68 — rediseño de "Mi CV" (2026-11-04).

- cv_generado.secciones_ocultas (TEXT, JSON): bloques que el alumno sacó del CV.
- seccion_cv_generado.modo (VARCHAR): 'original' | 'ia' | 'retocado'.
- Tabla nueva versiones_cv: historial de versiones aplicadas del CV completo
  (también la crea `python init_db.py`, acá se crea por las dudas).

Ver app/models/cv_generado.py y app/services/cv_generador.py.
Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine
from app.models.cv_generado import VersionCV

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE cv_generado ADD COLUMN IF NOT EXISTS secciones_ocultas TEXT",
    "ALTER TABLE seccion_cv_generado ADD COLUMN IF NOT EXISTS modo VARCHAR(20)",
]


def migrar():
    print("\n🔧 Rookee — Migración Ronda 68 (rediseño de Mi CV)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for s in SENTENCIAS:
                print(f"   ➕ {s}")
                conn.execute(text(s))
        VersionCV.__table__.create(bind=engine, checkfirst=True)
        print("   ➕ CREATE TABLE IF NOT EXISTS versiones_cv")
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
