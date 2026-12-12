"""Migración Ronda 54 — Teléfono de contacto de empresa (2026-09-18, pedido
de Gonzalo: "agregar un número de teléfono a los datos de la cuenta").

Agrega:
  - empresas.telefono (nullable)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 54 (teléfono de empresa)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ empresas.telefono (VARCHAR(20))...")
            conn.execute(text(
                "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS telefono VARCHAR(20)"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
