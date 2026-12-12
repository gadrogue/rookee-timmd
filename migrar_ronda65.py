"""Migración Ronda 65 — graduados recientes + ajustes de tipo de puesto (2026-11-03).

Agrega:
  - alumnos.situacion ('estudiante' | 'graduado'), default 'estudiante'.
  - archivos_constancia.tipo_documento (default 'constancia_alumno_regular')
    y revision_ia_estado / revision_ia_detalle / revision_ia_fecha (pre-revisión
    con IA, ver app/services/revision_documentos.py).
  - ofertas_pasantia.horas_diarias (part-time/full-time se publican por día)
    y ofertas_pasantia.esquema_hibrido ('4x1' | '3x2' | '2x3' | '1x4').
  - ofertas_pasantia.horas_semanales pasa a aceptar NULL (solo lo usan las
    pasantías).

Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SENTENCIAS = [
    "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS situacion VARCHAR(20) NOT NULL DEFAULT 'estudiante'",
    "CREATE INDEX IF NOT EXISTS ix_alumnos_situacion ON alumnos (situacion)",
    "ALTER TABLE archivos_constancia ADD COLUMN IF NOT EXISTS tipo_documento VARCHAR(40) NOT NULL DEFAULT 'constancia_alumno_regular'",
    "ALTER TABLE archivos_constancia ADD COLUMN IF NOT EXISTS revision_ia_estado VARCHAR(20)",
    "ALTER TABLE archivos_constancia ADD COLUMN IF NOT EXISTS revision_ia_detalle TEXT",
    "ALTER TABLE archivos_constancia ADD COLUMN IF NOT EXISTS revision_ia_fecha TIMESTAMP WITH TIME ZONE",
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS horas_diarias INTEGER",
    "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS esquema_hibrido VARCHAR(5)",
    "ALTER TABLE ofertas_pasantia ALTER COLUMN horas_semanales DROP NOT NULL",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_horas_validas",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_horas_validas CHECK (horas_semanales IS NULL OR (horas_semanales >= 1 AND horas_semanales <= 48))",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_horas_diarias_validas",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_horas_diarias_validas CHECK (horas_diarias IS NULL OR (horas_diarias >= 1 AND horas_diarias <= 12))",
    "ALTER TABLE ofertas_pasantia DROP CONSTRAINT IF EXISTS ck_oferta_esquema_hibrido_valido",
    "ALTER TABLE ofertas_pasantia ADD CONSTRAINT ck_oferta_esquema_hibrido_valido CHECK (esquema_hibrido IS NULL OR esquema_hibrido IN ('4x1', '3x2', '2x3', '1x4'))",
    # Ofertas part-time/full-time publicadas entre la Ronda 64 y esta (con
    # horas semanales): se pasan a horas por día sobre 5 días.
    "UPDATE ofertas_pasantia SET horas_diarias = LEAST(GREATEST(ROUND(horas_semanales / 5.0), 1), 9), horas_semanales = NULL "
    "WHERE tipo_puesto <> 'pasantia' AND horas_diarias IS NULL AND horas_semanales IS NOT NULL",
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 65 (graduados recientes + horas por día + esquema híbrido)")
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
