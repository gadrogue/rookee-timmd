"""Migración Ronda 53 — Google Sign-In para empresa (2026-09-16, pedido de
Gonzalo, paridad con el Google Sign-In de alumno de la Ronda 50).

Agrega:
  - empresas.google_sub (nullable/unique)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 53 (Google Sign-In para empresa)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ empresas.google_sub (VARCHAR(255), UNIQUE)...")
            conn.execute(text(
                "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255)"
            ))
            conn.execute(text(
                "DO $$ BEGIN "
                "IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'empresas_google_sub_key') THEN "
                "ALTER TABLE empresas ADD CONSTRAINT empresas_google_sub_key UNIQUE (google_sub); "
                "END IF; END $$;"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
