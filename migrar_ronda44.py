"""
Migración no destructiva para la Ronda 44 (2026-08-21): agrega el soporte de
base de datos para las "sugerencias adicionales" que Gonzalo pidió avanzar
sobre carpetas de empresa — reordenarlas a mano y poder eliminarlas con una
papelera de recuperación de 30 días (ver claude/roadmap-pendientes.md,
sección "Sugerencias adicionales", y app/models/carpetas.py para el detalle
de diseño de CarpetaEmpresa.orden/eliminada_en).

Qué hace:
1. Agrega `carpetas_empresa.orden` (INTEGER NOT NULL DEFAULT 0) — posición
   manual dentro de las carpetas activas de la empresa. Todas las carpetas
   ya existentes quedan en orden=0 (sin backfill de valores distintos): no
   hace falta, porque el listado (`listar_carpetas` en
   app/routers/carpetas.py) ya usa `id` como desempate estable cuando el
   orden coincide, así que las carpetas existentes se siguen viendo en el
   mismo orden de siempre (creación) hasta que la empresa las reordene a
   mano por primera vez.
2. Agrega `carpetas_empresa.eliminada_en` (TIMESTAMPTZ, nullable) — NULL =
   activa (todas las carpetas existentes quedan así, ninguna en la
   papelera). Con esto "Eliminar carpeta" pasa de DELETE real a
   soft-delete.
3. Reemplaza las dos UniqueConstraint de tabla completa que existían desde
   la Ronda 14 (uq_carpeta_empresa_nombre, uq_carpeta_empresa_oferta) por
   dos índices únicos PARCIALES, escopeados solo a las carpetas activas
   (`WHERE eliminada_en IS NULL`) — necesario para que una carpeta en la
   papelera no bloquee crear/restaurar otra con el mismo nombre, ni una
   carpeta-shortlist en la papelera bloquee que se cree una nueva para la
   misma oferta. Sin este paso, la app arrancaría igual (SQLAlchemy no
   valida los índices contra la base al arrancar) pero cualquier intento de
   crear/restaurar una carpeta con un nombre que coincide con una eliminada
   fallaría con un IntegrityError inesperado (la constraint vieja, de tabla
   completa, seguiría activa en la base real aunque el modelo en código ya
   no la declare).

Por qué hace falta un script aparte (y no alcanza con `python init_db.py`):
`Base.metadata.create_all(checkfirst=True)` solo crea tablas que todavía no
existen — no agrega columnas nuevas a una tabla ya creada (carpetas_empresa,
desde la Ronda 14) ni toca constraints/índices existentes. Mismo criterio de
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` que migrar_ronda32/33/34/38/42.py
— seguro de correr más de una vez, no borra ni modifica ninguna fila.

Uso:
    python migrar_ronda44.py
"""
from sqlalchemy import text
from app.database import engine

COLUMNAS_NUEVAS = [
    ("carpetas_empresa", "orden", "INTEGER NOT NULL DEFAULT 0"),
    ("carpetas_empresa", "eliminada_en", "TIMESTAMPTZ"),
]

# (nombre de la constraint vieja a tirar, sentencia para crear el índice
# único parcial que la reemplaza)
CONSTRAINTS_A_REEMPLAZAR = [
    (
        "uq_carpeta_empresa_nombre",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_carpeta_empresa_nombre_activa "
        "ON carpetas_empresa (empresa_id, nombre) WHERE eliminada_en IS NULL",
    ),
    (
        "uq_carpeta_empresa_oferta",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_carpeta_empresa_oferta_activa "
        "ON carpetas_empresa (empresa_id, oferta_id) WHERE eliminada_en IS NULL",
    ),
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 44 (carpetas: reordenar + papelera de 30 días)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for tabla, columna, definicion in COLUMNAS_NUEVAS:
                print(f"   ➕ {tabla}.{columna} ({definicion})...")
                conn.execute(text(
                    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} {definicion}"
                ))
            for constraint_vieja, sentencia_indice in CONSTRAINTS_A_REEMPLAZAR:
                print(f"   🔁 Reemplazando constraint {constraint_vieja} por índice único parcial...")
                conn.execute(text(
                    f"ALTER TABLE carpetas_empresa DROP CONSTRAINT IF EXISTS {constraint_vieja}"
                ))
                conn.execute(text(sentencia_indice))
        print("\n✅ Migración completa. No se borró ni modificó ningún dato existente.")
        print("   Todas las carpetas existentes quedan activas (eliminada_en = NULL) y con orden=0")
        print("   (se siguen viendo en el orden de siempre hasta que la empresa las reordene a mano).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
