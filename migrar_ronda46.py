"""
Migración no destructiva para la Ronda 46 (2026-08-23): agrega el soporte de
base de datos para las 4 mejoras del chat empresa-alumno que estaban
anotadas en "Sugerencias adicionales" de claude/roadmap-pendientes.md:
mensaje predeterminado configurable por oferta, adjuntos en los mensajes,
bloqueo mutuo de una conversación, y borrado "para ambos" de un mensaje
propio (el reporte de una conversación no necesita ALTER — es una tabla
nueva, ver el punto 2 de abajo).

Qué hace:
1. Agrega `ofertas_pasantia.mensaje_predeterminado_chat` (TEXT, nullable) —
   mensaje predeterminado propio de esta oferta, con fallback al de la
   empresa si no se configura (ver armar_mensaje_sugerido en
   app/services/chat.py). Todas las ofertas existentes quedan en NULL (usan
   el fallback, comportamiento idéntico al de antes de esta ronda).
2. Agrega a `conversaciones`: `bloqueada_por` (VARCHAR(10), nullable —
   "alumno"/"empresa"/NULL) y `bloqueada_en` (TIMESTAMPTZ, nullable). NULL =
   sin bloquear (todas las conversaciones existentes quedan así).
3. Agrega a `mensajes_chat`: 4 columnas de adjunto (`archivo_url`,
   `archivo_nombre_original`, `archivo_tipo_mime`, `archivo_tamano_bytes`,
   todas nullable — NULL = sin adjunto, que es el caso de TODOS los
   mensajes existentes) y 3 columnas del tombstone de borrado
   (`eliminado` BOOLEAN NOT NULL DEFAULT FALSE, `eliminado_por` VARCHAR(10)
   nullable, `eliminado_en` TIMESTAMPTZ nullable — ningún mensaje existente
   queda marcado como eliminado).

Por qué hace falta un script aparte (y no alcanza con `python init_db.py`):
`Base.metadata.create_all(checkfirst=True)` solo crea tablas que todavía no
existen — no agrega columnas nuevas a una tabla ya creada. Mismo criterio de
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` que migrar_ronda32/33/34/38/42/44.py
— seguro de correr más de una vez, no borra ni modifica ninguna fila.

Nota sobre `reportes_conversacion` (la tabla del reporte de conversaciones,
ver ReporteConversacion en app/models/chat.py): es una tabla COMPLETAMENTE
NUEVA, no una columna sobre una tabla existente — para esa alcanza con
`python init_db.py` de toda la vida (create_all sí crea tablas nuevas), no
hace falta tocarla acá.

Uso:
    python migrar_ronda46.py
    python init_db.py   # crea reportes_conversacion (tabla nueva)
"""
from sqlalchemy import text
from app.database import engine

COLUMNAS_NUEVAS = [
    ("ofertas_pasantia", "mensaje_predeterminado_chat", "TEXT"),
    ("conversaciones", "bloqueada_por", "VARCHAR(10)"),
    ("conversaciones", "bloqueada_en", "TIMESTAMPTZ"),
    ("mensajes_chat", "archivo_url", "VARCHAR(500)"),
    ("mensajes_chat", "archivo_nombre_original", "VARCHAR(255)"),
    ("mensajes_chat", "archivo_tipo_mime", "VARCHAR(100)"),
    ("mensajes_chat", "archivo_tamano_bytes", "INTEGER"),
    ("mensajes_chat", "eliminado", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("mensajes_chat", "eliminado_por", "VARCHAR(10)"),
    ("mensajes_chat", "eliminado_en", "TIMESTAMPTZ"),
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 46 (chat: mensaje por oferta, adjuntos, bloqueo, borrado)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for tabla, columna, definicion in COLUMNAS_NUEVAS:
                print(f"   ➕ {tabla}.{columna} ({definicion})...")
                conn.execute(text(
                    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} {definicion}"
                ))
        print("\n✅ Migración completa. No se borró ni modificó ningún dato existente.")
        print("   Todas las ofertas/conversaciones/mensajes existentes quedan sin mensaje propio,")
        print("   sin bloquear y sin adjunto/eliminar — exactamente el comportamiento de antes.")
        print("\n   Recordatorio: corré también `python init_db.py` para crear la tabla nueva")
        print("   `reportes_conversacion` (no la toca este script, no hace falta para las 3 mejoras")
        print("   de arriba, pero sí para poder reportar una conversación).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
