"""
Migración no destructiva — agrega a la base real las columnas nuevas de
"Experiencia laboral previa deseada" por oferta (auditoría 2026-08-27,
pedido de Gonzalo — ver el comentario junto a
OfertaPasantia.experiencia_laboral_deseada_modo en app/models/empresas.py):

- ofertas_pasantia.experiencia_laboral_deseada_modo — enum nuevo
  (ExperienciaLaboralDeseadaModo: indiferente/si/no), default INDIFERENTE
  para no cambiar el comportamiento de ninguna oferta ya publicada.
- ofertas_pasantia.experiencia_laboral_deseada_detalle — texto libre,
  solo se usa cuando el modo es 'si'.

Por qué hacía falta este script (2026-08-27, diagnosticado a partir del
cartel "Error de conexión" en "Mis Ofertas"/"Históricas" del panel de
empresa): el campo se agregó al modelo (y al schema/endpoint) pero, como
documenta CLAUDE.md, `python init_db.py` (`create_all(checkfirst=True)`)
NO agrega columnas nuevas a una tabla que ya existe — hacía falta este
ALTER TABLE manual. Sin él, cualquier SELECT de OfertaPasantia (GET
/empresas/ofertas, que alimenta tanto "Mis Ofertas" como "Históricas")
rompía con un error de "columna no existe" apenas SQLAlchemy armaba la
consulta, ANTES de que la respuesta llegara a tener headers CORS — por
eso el frontend lo mostraba como error de conexión / servidor caído, no
como un error HTTP normal. Otras pestañas (Carpetas, Mensajes, Perfil,
Crear oferta) no seleccionan filas de OfertaPasantia existentes de la
misma forma y por eso no se veían afectadas.

A diferencia de las columnas de texto/número de migraciones anteriores,
acá además hace falta crear el TIPO enum en Postgres (CREATE TYPE) antes
del ALTER TABLE. Se usa el propio objeto Enum de SQLAlchemy
(`.create(conn, checkfirst=True)`) para que el nombre del tipo en Postgres
quede exactamente igual al que el modelo espera, en vez de escribirlo a
mano — mismo criterio de "seguro de correr más de una vez, no borra nada"
que migrar_ronda32/33/34/38/42.py (ADD COLUMN IF NOT EXISTS).

Uso:
    python migrar_ronda48.py
"""
from sqlalchemy import text, Enum as SAEnum
from app.database import engine
from app.models.enums import ExperienciaLaboralDeseadaModo

COLUMNAS_TEXTO_NUEVAS = [
    ("ofertas_pasantia", "experiencia_laboral_deseada_detalle", "TEXT"),
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 48 (experiencia laboral previa deseada por oferta)")
    print("=" * 70)
    enum_type = SAEnum(ExperienciaLaboralDeseadaModo)
    try:
        with engine.begin() as conn:
            print(f"   ➕ Tipo Postgres '{enum_type.name}' (si no existía)...")
            enum_type.create(conn, checkfirst=True)

            print("   ➕ ofertas_pasantia.experiencia_laboral_deseada_modo...")
            conn.execute(text(
                f"ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS "
                f"experiencia_laboral_deseada_modo {enum_type.name} "
                f"NOT NULL DEFAULT 'INDIFERENTE'"
            ))

            for tabla, columna, definicion in COLUMNAS_TEXTO_NUEVAS:
                print(f"   ➕ {tabla}.{columna} ({definicion})...")
                conn.execute(text(
                    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} {definicion}"
                ))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
