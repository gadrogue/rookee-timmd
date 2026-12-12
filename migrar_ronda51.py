"""Migración Ronda 51 — Verificación automática de cuenta de empresa
(2026-09-15, pedido de Gonzalo — ver app/services/verificacion_empresa.py).

Agrega:
  - Tipo enum Postgres 'estadoverificacionempresa' + columna
    empresas.estado_verificacion_empresa.
  - empresas.verificacion_cuit_valido (BOOLEAN, nullable).
  - empresas.verificacion_cuit_razon_social_afip (VARCHAR(300), nullable).
  - empresas.verificacion_cuit_razon_social_coincide (BOOLEAN, nullable).
  - empresas.verificacion_dominio_email_coincide (BOOLEAN, nullable).
  - empresas.verificacion_motivo (TEXT, nullable).
  - empresas.verificacion_fecha (TIMESTAMPTZ, nullable)."""
import sys
from sqlalchemy import text, Enum as SAEnum
from app.database import engine
from app.models.enums import EstadoVerificacionEmpresa

# Algunas consolas de Windows (cmd.exe/PowerShell sin UTF-8) usan un code
# page (cp1252/437) que no puede imprimir emojis fuera del set básico
# (ej. 🔧) — sin este reconfigure, el script explota con UnicodeEncodeError
# antes de tocar la base, aunque la migración en sí sea válida.
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 51 (verificación automática de empresa)")
    print("=" * 70)
    enum_type = SAEnum(EstadoVerificacionEmpresa)
    try:
        with engine.begin() as conn:
            print(f"   ➕ Tipo Postgres '{enum_type.name}' (si no existía)...")
            enum_type.create(conn, checkfirst=True)

            print("   ➕ empresas.estado_verificacion_empresa...")
            # El DEFAULT va con el NOMBRE del miembro de Python (mismo
            # criterio que migrar_ronda50.py) — SQLAlchemy guarda los enums
            # nativos de Postgres por .name, no por .value.
            conn.execute(text(
                f"ALTER TABLE empresas ADD COLUMN IF NOT EXISTS "
                f"estado_verificacion_empresa {enum_type.name} "
                f"NOT NULL DEFAULT 'SIN_VERIFICAR'"
            ))

            print("   ➕ empresas.verificacion_cuit_valido (BOOLEAN)...")
            conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS verificacion_cuit_valido BOOLEAN"))

            print("   ➕ empresas.verificacion_cuit_razon_social_afip (VARCHAR(300))...")
            conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS verificacion_cuit_razon_social_afip VARCHAR(300)"))

            print("   ➕ empresas.verificacion_cuit_razon_social_coincide (BOOLEAN)...")
            conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS verificacion_cuit_razon_social_coincide BOOLEAN"))

            print("   ➕ empresas.verificacion_dominio_email_coincide (BOOLEAN)...")
            conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS verificacion_dominio_email_coincide BOOLEAN"))

            print("   ➕ empresas.verificacion_motivo (TEXT)...")
            conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS verificacion_motivo TEXT"))

            print("   ➕ empresas.verificacion_fecha (TIMESTAMPTZ)...")
            conn.execute(text("ALTER TABLE empresas ADD COLUMN IF NOT EXISTS verificacion_fecha TIMESTAMPTZ"))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
