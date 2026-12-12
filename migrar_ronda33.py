"""
Migración no destructiva para la Ronda 33 (2026-08-14): agrega las columnas
nuevas de `Empresa` (perfil de empresa más completo) y `Alumno` (educación +
proyectos destacados) a las tablas EXISTENTES.

Por qué hace falta un script aparte (y no alcanza con `python init_db.py`):
`Base.metadata.create_all(checkfirst=True)` solo crea tablas que todavía no
existen — no agrega columnas nuevas a una tabla que ya está creada. Como
`empresas` y `alumnos` ya existen en tu base, las 7 columnas nuevas de
Empresa y las 2 columnas nuevas de Alumno no aparecerían solas.

A diferencia de `reset_db.py`, este script NO borra nada: usa
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`, así que es seguro correrlo
más de una vez (las columnas que ya existan se ignoran) y no toca ninguna
fila existente — los alumnos/empresas ya cargados simplemente quedan con
estas columnas nuevas en NULL hasta que las completen.

Uso:
    python migrar_ronda33.py
"""
from sqlalchemy import text
from app.database import engine

# (tabla, columna, definición SQL)
COLUMNAS_NUEVAS = [
    ("empresas", "localidad", "VARCHAR(100)"),
    ("empresas", "provincia", "VARCHAR(100)"),
    ("empresas", "anio_fundacion", "INTEGER"),
    ("empresas", "cantidad_empleados", "VARCHAR(50)"),
    ("empresas", "tipo_empresa", "VARCHAR(50)"),
    ("empresas", "linkedin_url", "VARCHAR(300)"),
    ("empresas", "beneficios", "TEXT"),
    ("alumnos", "educacion", "TEXT"),
    ("alumnos", "proyectos_destacados", "TEXT"),
]

def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 33 (perfil de empresa + educación/proyectos del alumno)")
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
