"""
Migración no destructiva para la Ronda 38 (2026-08-17): agrega la columna
nueva `cv_generado.color_fondo` (color de fondo personalizable de la banda
oscura de las plantillas sidebar/corporativo — segunda vuelta de la Fase B2
del CV automático, ver claude/diseno-cv-automatico.md §2.6).

Por qué hace falta un script aparte (y no alcanza con `python init_db.py`):
`Base.metadata.create_all(checkfirst=True)` solo crea tablas que todavía no
existen — no agrega columnas nuevas a una tabla (`cv_generado`) que ya está
creada desde la Fase B1. Mismo criterio que migrar_ronda32.py/33.py/34.py:
usa `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, así que es seguro correrlo
más de una vez y no toca ninguna fila existente (los CVs ya generados
simplemente quedan con color_fondo = NULL, que el backend interpreta como
"usar el default de la plantilla" — igual que color_acento/fuente_id).

Uso:
    python migrar_ronda38.py
"""
from sqlalchemy import text
from app.database import engine

# (tabla, columna, definición SQL)
COLUMNAS_NUEVAS = [
    ("cv_generado", "color_fondo", "VARCHAR(7)"),
]

def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 38 (color de fondo personalizable del CV)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for tabla, columna, definicion in COLUMNAS_NUEVAS:
                print(f"   ➕ {tabla}.{columna} ({definicion})...")
                conn.execute(text(
                    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} {definicion}"
                ))
        print("\n✅ Migración completa. No se borró ni modificó ningún dato existente.")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")

if __name__ == "__main__":
    migrar()
