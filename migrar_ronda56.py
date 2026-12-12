"""Migración Ronda 56 — "Actual" en Otras experiencias (2026-09-18, pedido
de Gonzalo: "otras experiencias... con una cajita que diga actual, la cual
en caso de seleccionarla desaparece la fecha de fin").

Agrega:
  - otras_experiencias_alumno.actualmente (NOT NULL DEFAULT false).

La tabla nueva de esta misma ronda (hobbies_alumno, ver HobbyAlumno en
app/models/alumnos.py) no necesita migración manual — alcanza con correr
`python init_db.py` (create_all(checkfirst=True) la crea sola)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 56 (actual en otras experiencias)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ otras_experiencias_alumno.actualmente (BOOLEAN NOT NULL DEFAULT false)...")
            conn.execute(text(
                "ALTER TABLE otras_experiencias_alumno ADD COLUMN IF NOT EXISTS actualmente BOOLEAN NOT NULL DEFAULT false"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
        print("   Recordá correr también `python init_db.py` para crear la tabla nueva hobbies_alumno.")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
