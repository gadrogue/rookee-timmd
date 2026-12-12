"""Migración Ronda 64 — tipo de puesto en las ofertas (2026-11-03).

La plataforma deja de ser solo de pasantías: una oferta puede ser pasantía,
part-time o full-time, y estar dirigida a estudiantes, graduados o ambos.

Agrega:
  - ofertas_pasantia.tipo_puesto ('pasantia' | 'part_time' | 'full_time'),
    default 'pasantia' — las ofertas que ya existen quedan como pasantía.
  - ofertas_pasantia.dirigida_a ('estudiantes' | 'graduados' | 'ambos'),
    default 'estudiantes'.

Reemplaza los CHECK que fijaban 20 hs y 6/12/18 meses por límites generales
(las reglas por tipo están en app/services/tipo_puesto.py).

Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS tipo_puesto VARCHAR(20) NOT NULL DEFAULT 'pasantia'",
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS dirigida_a VARCHAR(20) NOT NULL DEFAULT 'estudiantes'",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_horas_ley_pasantias",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_horas_validas",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_horas_validas CHECK (horas_semanales >= 1 AND horas_semanales <= 48)",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_duracion_valida",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_duracion_valida CHECK (duracion_meses IS NULL OR (duracion_meses >= 1 AND duracion_meses <= 60))",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_tipo_puesto_valido",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_tipo_puesto_valido CHECK (tipo_puesto IN ('pasantia', 'part_time', 'full_time'))",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_dirigida_a_valida",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_dirigida_a_valida CHECK (dirigida_a IN ('estudiantes', 'graduados', 'ambos'))",
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 64 (tipo de puesto en las ofertas)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for s in SENTENCIAS:
                print(f"   ➕ {s}")
                conn.execute(text(s))
            filas = conn.execute(text("SELECT tipo_puesto, COUNT(*) FROM ofertas_pasantia GROUP BY tipo_puesto")).all()
            for tipo, cantidad in filas:
                print(f"   ℹ️  Ofertas {tipo}: {cantidad}")
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
