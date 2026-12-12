"""Migración Ronda 63 — planes de empresa y control de las facultades (2026-10-28).

Agrega:
  - empresas.plan ('tradicional' | 'premium'). Las empresas que YA existen
    quedan en 'premium' (para no sacarles nada a las cuentas actuales); el
    default de la columna pasa después a 'tradicional', que es con lo que
    arrancan las cuentas nuevas.
  - facultades.mediacion_activada (default false).
  - interacciones_match.estado_mediacion / mediacion_facultad_id / mediacion_fecha.
  - Tabla nueva facultad_empresas_restringidas.

Ver app/services/planes.py. Seguro de correr más de una vez (si la columna
`plan` ya existe, no se vuelve a poner premium a nadie)."""
import sys
from sqlalchemy import text
from app.database import engine
from app.models import FacultadEmpresaRestringida  # importa todos los modelos (las FK se resuelven por nombre de tabla)

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS plan VARCHAR(20) NOT NULL DEFAULT 'premium'",
    "ALTER TABLE empresas ALTER COLUMN plan SET DEFAULT 'tradicional'",
    "ALTER TABLE facultades ADD COLUMN IF NOT EXISTS mediacion_activada BOOLEAN NOT NULL DEFAULT FALSE",
    "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS estado_mediacion VARCHAR(20)",
    "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS mediacion_facultad_id INTEGER REFERENCES facultades(id) ON DELETE SET NULL",
    "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS mediacion_fecha TIMESTAMP WITH TIME ZONE",
    "CREATE INDEX IF NOT EXISTS ix_interacciones_match_mediacion_facultad_id ON interacciones_match (mediacion_facultad_id)",
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 63 (planes de empresa y control de facultades)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for s in SENTENCIAS:
                print(f"   ➕ {s}")
                conn.execute(text(s))
            FacultadEmpresaRestringida.__table__.create(conn, checkfirst=True)
            print("   ➕ tabla facultad_empresas_restringidas (si no existía)")
            premium = conn.execute(text("SELECT COUNT(*) FROM empresas WHERE plan = 'premium'")).scalar()
            print(f"\n   ℹ️  Empresas en plan premium: {premium}")
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
