"""Migración puntual de la ronda 32 (2026-08-14): agrega la columna
`carpetas_empresa.oferta_id` (y su UniqueConstraint) a una base que ya
tenía la tabla `carpetas_empresa` creada desde la ronda 31 — `init_db.py`
(que solo hace `create_all(checkfirst=True)`) no toca tablas que ya
existen, así que hace falta este script una sola vez.

Uso:  python migrar_ronda32.py

Es seguro correrlo más de una vez (usa "IF NOT EXISTS"/chequea el
constraint antes de crearlo) y no borra ningún dato — solo agrega la
columna nueva, que queda NULL para las carpetas que ya existían (son
carpetas comunes, así corresponde: NULL = "no es una carpeta-shortlist
de ninguna oferta").
"""
from app.database import engine
from sqlalchemy import text

def migrar():
    print("\n🔧 Conectando a la base de datos...")
    with engine.begin() as conn:
        print("✅ Conexión exitosa.\n")

        print("📋 Agregando columna carpetas_empresa.oferta_id (si no existe)...")
        conn.execute(text(
            "ALTER TABLE carpetas_empresa "
            "ADD COLUMN IF NOT EXISTS oferta_id INTEGER "
            "REFERENCES ofertas_pasantia(id) ON DELETE SET NULL"
        ))

        print("📋 Agregando UniqueConstraint uq_carpeta_empresa_oferta (si no existe)...")
        conn.execute(text("""
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_constraint WHERE conname = 'uq_carpeta_empresa_oferta'
                ) THEN
                    ALTER TABLE carpetas_empresa
                    ADD CONSTRAINT uq_carpeta_empresa_oferta UNIQUE (empresa_id, oferta_id);
                END IF;
            END $$;
        """))

    print("\n✨ Listo — carpetas_empresa.oferta_id ya está aplicada.")
    print("   (Si esta es la primera vez que corrés algo de la ronda 31/32,")
    print("    también corré 'python init_db.py' para crear el resto de las")
    print("    tablas nuevas si todavía no lo hiciste.)")

if __name__ == "__main__":
    try:
        migrar()
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("\n⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")
        raise
