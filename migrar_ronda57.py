"""Migración Ronda 57 — "¿Por qué te interesa?" (2026-09-18, pedido de
Gonzalo: encuesta de motivo de interés en el "Me interesa" del alumno, con
estadísticas en el detalle de la oferta de la empresa).

Agrega:
  - interacciones_match.motivo_interes (VARCHAR(100), nullable).

No hay tablas nuevas. No toca datos existentes (interacciones viejas quedan
con motivo_interes NULL)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 57 (motivo de interés)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ interacciones_match.motivo_interes (VARCHAR(100) NULL)...")
            conn.execute(text(
                "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS motivo_interes VARCHAR(100)"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
