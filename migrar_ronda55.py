"""Migración Ronda 55 — Nombre de usuario en redes sociales de empresa
(2026-09-18, pedido de Gonzalo: "faltaría agregar un campo donde la empresa
completa su nombre de usuario en la red").

Agrega:
  - redes_sociales_empresa.usuario (nullable)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 55 (usuario en redes sociales de empresa)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ redes_sociales_empresa.usuario (VARCHAR(100))...")
            conn.execute(text(
                "ALTER TABLE redes_sociales_empresa ADD COLUMN IF NOT EXISTS usuario VARCHAR(100)"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
