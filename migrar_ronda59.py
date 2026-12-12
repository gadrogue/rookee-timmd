"""Migración Ronda 59 — panel de administración (2026-09-25).

Agrega:
  - alumnos.suspendido / empresas.suspendido (BOOLEAN NOT NULL DEFAULT false)
  - reportes_conversacion.resuelto (BOOLEAN NOT NULL DEFAULT false),
    .nota_admin (TEXT NULL), .resuelto_en (TIMESTAMPTZ NULL)

No hay tablas nuevas. Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS suspendido BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS suspendido BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE reportes_conversacion ADD COLUMN IF NOT EXISTS resuelto BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE reportes_conversacion ADD COLUMN IF NOT EXISTS nota_admin TEXT",
    "ALTER TABLE reportes_conversacion ADD COLUMN IF NOT EXISTS resuelto_en TIMESTAMPTZ",
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 59 (panel admin)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for s in SENTENCIAS:
                print(f"   ➕ {s}")
                conn.execute(text(s))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
