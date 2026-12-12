"""Migración Ronda 61 — más avisos por mail configurables (2026-09-28).

Agrega columnas booleanas (default true) a:
  - preferencias_notificacion (estudiante): email_oferta_pausada,
    email_ofertas_nuevas, email_preseleccion, email_verificacion_estudiante
  - preferencias_notificacion_empresa: email_interes_nuevo,
    email_descarte_estudiante, email_verificacion_cuenta, email_moderacion_ofertas

No hay tablas nuevas. Seguro de correr más de una vez."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

COLUMNAS = {
    "preferencias_notificacion": [
        "email_oferta_pausada", "email_ofertas_nuevas", "email_preseleccion", "email_verificacion_estudiante",
    ],
    "preferencias_notificacion_empresa": [
        "email_interes_nuevo", "email_descarte_estudiante", "email_verificacion_cuenta", "email_moderacion_ofertas",
    ],
}

SENTENCIAS = [
    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {col} BOOLEAN NOT NULL DEFAULT TRUE"
    for tabla, cols in COLUMNAS.items() for col in cols
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 61 (más avisos por mail)")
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
