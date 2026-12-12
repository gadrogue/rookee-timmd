"""
Migración no destructiva — agrega a la base real la columna nueva de
"¿Cómo conociste a la empresa?" (2026-09-13, pedido de Gonzalo): una
pantalla nueva, análoga a "¿Por qué no te interesa?", que aparece tanto
cuando el alumno marca "Me interesa" por primera vez en una oferta como al
reconsiderar un descarte previo ("Me interesa después de todo").

- interacciones_match.como_conocio_empresa — texto corto, opcional (una de
  las opciones fijas de COMO_CONOCIO_OPCIONES en PanelAlumno.js, mismo
  criterio que motivo_descarte: el frontend arma el valor, la columna es un
  String libre sin enum de Postgres). Se pregunta tanto en un "Me interesa"
  nuevo como al reconsiderar un descarte ("Me interesa después de todo").

Uso:
    python migrar_ronda49.py
"""
from sqlalchemy import text
from app.database import engine


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 49 (cómo conociste a la empresa)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ interacciones_match.como_conocio_empresa (VARCHAR(50))...")
            conn.execute(text(
                "ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS "
                "como_conocio_empresa VARCHAR(50)"
            ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
