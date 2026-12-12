"""
Migración no destructiva para la Ronda 34 (2026-08-15): agrega las columnas
nuevas de `OfertaPasantia` (beneficios movidos desde el perfil de la empresa
+ prompt de perfil de alumno buscado + su peso de matcheabilidad) y de
`MatchScoreIA` (cache del tercer score de IA) a las tablas EXISTENTES.

Por qué hace falta un script aparte (y no alcanza con `python init_db.py`):
`Base.metadata.create_all(checkfirst=True)` solo crea tablas que todavía no
existen — no agrega columnas nuevas a una tabla que ya está creada. Como
`ofertas_pasantia` y `match_scores_ia` ya existen en tu base, las columnas
nuevas no aparecerían solas.

A diferencia de `reset_db.py`, este script NO borra nada: usa
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`, así que es seguro correrlo
más de una vez y no toca ninguna fila existente.

Nota sobre `empresas.beneficios`: esa columna vieja NO se borra acá (`Empresa`
ya no la lee ni la escribe desde este cambio — ver app/models/empresas.py —
pero dropear una columna es una operación más destructiva que agregar una, y
no hacía falta para que el proyecto siga funcionando). Si en algún momento
querés migrar a mano los beneficios que ya habían cargado las empresas hacia
sus ofertas activas, es un UPDATE aparte — este script no lo hace solo,
porque no hay una única oferta "correcta" a la que copiarle el texto.

Fix agregado (2026-08-17, Cowork): la Ronda 35 (2026-08-16) sacó
`peso_disponibilidad` del modelo `OfertaPasantia` sin ajustar la base — esa
columna había quedado NOT NULL desde que se implementó la matcheabilidad
(rondas 11-18), y como el modelo dejó de escribirla, cualquier INSERT nuevo
en `ofertas_pasantia` rompía con `NotNullViolation`. Este script ahora
también la vuelve nullable (`DROP NOT NULL`, no se dropea la columna en sí,
mismo criterio no-destructivo que el resto del archivo). Es seguro correrlo
de nuevo aunque ya hayas corrido una versión anterior de este script — un
`DROP NOT NULL` sobre una columna que ya es nullable no hace nada raro.

Uso:
    python migrar_ronda34.py
"""
from sqlalchemy import text
from app.database import engine

# (tabla, columna, definición SQL)
COLUMNAS_NUEVAS = [
    ("ofertas_pasantia", "beneficios", "TEXT"),
    ("ofertas_pasantia", "prompt_perfil_buscado", "TEXT"),
    ("ofertas_pasantia", "peso_perfil_buscado", "INTEGER NOT NULL DEFAULT 15"),
    ("match_scores_ia", "score_perfil_buscado", "INTEGER"),
    ("match_scores_ia", "explicacion_perfil_buscado", "TEXT"),
]

def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 34 (beneficios + perfil buscado en la oferta)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for tabla, columna, definicion in COLUMNAS_NUEVAS:
                print(f"   ➕ {tabla}.{columna} ({definicion})...")
                conn.execute(text(
                    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} {definicion}"
                ))
            existe_columna_vieja = conn.execute(text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_name = 'ofertas_pasantia' AND column_name = 'peso_disponibilidad'"
            )).first()
            if existe_columna_vieja:
                print("   🔧 ofertas_pasantia.peso_disponibilidad -> permitir NULL (columna en desuso desde la Ronda 35)...")
                conn.execute(text(
                    "ALTER TABLE ofertas_pasantia ALTER COLUMN peso_disponibilidad DROP NOT NULL"
                ))
            else:
                print("   (ofertas_pasantia.peso_disponibilidad no existe en esta base — nada que ajustar)")
        print("\n✅ Migración completa. No se borró ni modificó ningún dato existente.")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")

if __name__ == "__main__":
    migrar()
