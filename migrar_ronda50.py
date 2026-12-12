"""Migración Ronda 50 — Verificación de estudiante + Google Sign-In
(2026-09-14, pedido de Gonzalo).

Agrega:
  - Tipo enum Postgres 'estadoverificacionestudiante' + columna
    alumnos.estado_verificacion_estudiante.
  - alumnos.google_sub (Google Sign-In, nullable/unique).

La tabla nueva `archivos_constancia` (constancia de alumno regular) NO se
crea acá — la crea `python init_db.py` solo (create_all(checkfirst=True)
alcanza para tablas nuevas, no hace falta ALTER TABLE)."""
import sys
from sqlalchemy import text, Enum as SAEnum
from app.database import engine
from app.models.enums import EstadoVerificacionEstudiante

# Algunas consolas de Windows (cmd.exe/PowerShell sin UTF-8) usan un code
# page (cp1252/437) que no puede imprimir emojis fuera del set básico
# (ej. 🔧) — sin este reconfigure, el script explota con UnicodeEncodeError
# antes de tocar la base, aunque la migración en sí sea válida.
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 50 (verificación de estudiante + Google Sign-In)")
    print("=" * 70)
    enum_type = SAEnum(EstadoVerificacionEstudiante)
    try:
        with engine.begin() as conn:
            print(f"   ➕ Tipo Postgres '{enum_type.name}' (si no existía)...")
            enum_type.create(conn, checkfirst=True)

            print("   ➕ alumnos.estado_verificacion_estudiante...")
            # El DEFAULT va con el NOMBRE del miembro de Python (mismo
            # criterio que 'INDIFERENTE' en migrar_ronda48.py) — SQLAlchemy
            # guarda los enums nativos de Postgres por .name, no por
            # .value (confirmado contra estadocertificado ya en la base:
            # sus labels son PENDIENTE/SOLICITADO/etc., no
            # pendiente/solicitado/etc.).
            conn.execute(text(
                f"ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS "
                f"estado_verificacion_estudiante {enum_type.name} "
                f"NOT NULL DEFAULT 'SIN_VERIFICAR'"
            ))

            print("   ➕ alumnos.google_sub (VARCHAR(255), UNIQUE)...")
            conn.execute(text(
                "ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255)"
            ))
            conn.execute(text(
                "DO $$ BEGIN "
                "IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alumnos_google_sub_key') THEN "
                "ALTER TABLE alumnos ADD CONSTRAINT alumnos_google_sub_key UNIQUE (google_sub); "
                "END IF; END $$;"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
        print("ℹ️  Recordá correr también `python init_db.py` para crear la tabla nueva archivos_constancia.")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
