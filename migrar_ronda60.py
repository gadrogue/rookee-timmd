"""Migración Ronda 60 — registro de facultad completo + Google Sign-In (2026-09-28).

Agrega a `facultades` (todas nullable, las cuentas viejas quedan sin datos):
  sigla, sitio_web, provincia, localidad, direccion, telefono,
  cuit, cuit_afip_valido, cuit_razon_social_afip, cuit_motivo,
  google_sub (+ índice único).

No hay tablas nuevas. Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS sigla VARCHAR(30)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS sitio_web VARCHAR(300)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS provincia VARCHAR(100)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS localidad VARCHAR(150)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS direccion VARCHAR(300)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS telefono VARCHAR(50)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS cuit VARCHAR(11)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS cuit_afip_valido BOOLEAN",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS cuit_razon_social_afip VARCHAR(300)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS cuit_motivo VARCHAR(500)",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255)",
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_facultades_google_sub ON facultades (google_sub)",
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 60 (registro de facultad + Google)")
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
