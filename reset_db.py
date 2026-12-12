"""
Reset completo de la base de datos local (SOLO DEV).

Por que hace falta: los tipos ENUM nativos de Postgres (ej. 'modalidadoferta')
quedaron creados con etiquetas en minúscula ('presencial', 'hibrido', ...) de
una versión anterior del proyecto, pero los modelos actuales de SQLAlchemy
mandan el *nombre* del enum de Python en mayúsculas ('PRESENCIAL', 'HIBRIDO').
Como 'Base.metadata.create_all(checkfirst=True)' no modifica tipos/tablas que
ya existen, ese desfasaje se arrastra y rompe los INSERT con:

    psycopg2.errors.InvalidTextRepresentation:
    la sintaxis de entrada no es válida para el enum modalidadoferta: «HIBRIDO»

Este script borra TODAS las tablas y tipos ENUM que administra SQLAlchemy y
los vuelve a crear desde los modelos actuales, así quedan sincronizados.

⚠️ Esto borra todos los datos (alumnos, empresas, ofertas, etc). Solo para
desarrollo local.

Uso:
    python reset_db.py
    python init_db.py       # recrea los usuarios de prueba (ya quedan verificados)
"""
from app.database import Base, engine
from app.models import Alumno, Empresa  # noqa: F401 - aseguran que todos los modelos estén registrados en Base.metadata

def resetear():
    respuesta = input(
        "⚠️  Esto borra TODOS los datos de la base local. ¿Continuar? (escribí 'si' para confirmar): "
    )
    if respuesta.strip().lower() not in ("si", "sí", "s", "yes", "y"):
        print("Cancelado. No se tocó la base.")
        return
    print("🗑️  Borrando todas las tablas y tipos ENUM existentes...")
    Base.metadata.drop_all(bind=engine)
    print("📋 Recreando tablas y tipos ENUM desde los modelos actuales...")
    Base.metadata.create_all(bind=engine)
    print("✅ Esquema reseteado y sincronizado. Ahora corré 'python init_db.py'.")

if __name__ == "__main__":
    resetear()
