"""Migración Ronda 58 — tipo de certificado (2026-09-19, pedido de Gonzalo:
que un certificado de idioma aparezca junto a los idiomas del candidato y uno
de habilidad junto a las habilidades, sin un campo aparte de certificaciones).

Agrega:
  - archivos_certificado.tipo (VARCHAR(20), nullable): 'idioma' | 'habilidad'.

No hay tablas nuevas. Los certificados ya subidos quedan con tipo NULL (el
frontend los muestra junto a las habilidades)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 58 (tipo de certificado)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ archivos_certificado.tipo (VARCHAR(20) NULL)...")
            conn.execute(text(
                "ALTER TABLE archivos_certificado ADD COLUMN IF NOT EXISTS tipo VARCHAR(20)"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
