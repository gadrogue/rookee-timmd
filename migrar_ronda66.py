"""Migración Ronda 66 — tipos de puesto que busca el candidato (2026-11-03).

Agrega alumnos.tipos_puesto_buscados (VARCHAR, separado por comas; NULL =
todos los que le corresponden). Ver app/services/tipo_puesto.py.

Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS tipos_puesto_buscados VARCHAR(60)",
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 66 (tipos de puesto que busca el candidato)")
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
