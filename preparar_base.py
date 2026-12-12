"""
Prepara la base al arrancar el backend en Railway (lo corre el CMD del
Dockerfile antes de uvicorn). Seguro de correr en cada deploy:

1. Crea las tablas que falten (lo mismo que `init_db.py`, sin usuarios de
   prueba). NO agrega columnas nuevas a tablas existentes: para eso siguen
   haciendo falta los `migrar_rondaNN.py` a mano.
2. Agrega las columnas nuevas de las migraciones que se registraron acá
   (desde la Ronda 71, `migrar_ronda71.py`): son `ADD COLUMN IF NOT EXISTS`,
   seguras de correr en cada arranque. Las migraciones anteriores siguen
   siendo a mano.
3. Si `plantillas_cv` está vacía (base nueva), carga las plantillas y
   tipografías del CV con `migrar_ronda69.py`. Si ya tiene filas no la toca,
   para no pisar cambios hechos desde el panel de administración.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401 — registra los modelos
from app.database import Base, engine, SessionLocal
from app.models.cv_biblioteca import PlantillaCV


def main():
    Base.metadata.create_all(bind=engine, checkfirst=True)
    print("[preparar_base] tablas al día")

    import migrar_ronda71
    migrar_ronda71.main()
    import migrar_ronda72
    migrar_ronda72.main()
    import migrar_ronda73
    migrar_ronda73.main()
    import migrar_ronda74
    migrar_ronda74.main()
    import migrar_ronda75
    migrar_ronda75.main()
    import migrar_ronda77
    migrar_ronda77.main()
    import migrar_ronda78
    migrar_ronda78.main()
    import migrar_ronda79
    migrar_ronda79.main()
    import migrar_ronda80
    migrar_ronda80.main()
    import migrar_ronda81
    migrar_ronda81.main()
    import migrar_ronda83
    migrar_ronda83.main()
    import migrar_ronda84
    migrar_ronda84.main()
    import migrar_ronda85
    migrar_ronda85.main()
    import migrar_ronda86
    migrar_ronda86.main()
    import migrar_ronda87
    migrar_ronda87.main()
    import migrar_ronda89
    migrar_ronda89.main()
    import migrar_ronda91
    migrar_ronda91.main()
    import migrar_ronda92
    migrar_ronda92.main()
    import migrar_ronda93
    migrar_ronda93.main()
    import migrar_ronda94
    migrar_ronda94.main()
    import migrar_ronda95
    migrar_ronda95.main()
    import migrar_ronda96
    migrar_ronda96.main()
    import migrar_ronda97
    migrar_ronda97.main()
    import migrar_ronda98
    migrar_ronda98.main()
    import migrar_ronda99
    migrar_ronda99.main()
    import migrar_ronda100
    migrar_ronda100.main()
    import migrar_ronda101
    migrar_ronda101.main()
    import migrar_ronda102
    migrar_ronda102.main()
    import migrar_ronda103
    migrar_ronda103.main()
    import migrar_ronda104
    migrar_ronda104.main()
    # Las migraciones que usan los modelos (consultas con el ORM) van al final,
    # después de TODAS las que agregan columnas: el modelo ya trae las columnas
    # nuevas y, si todavía no existen en la base, la consulta falla y el
    # backend no arranca (pasó el 2026-11-12: la 82 consultaba Empresa antes de
    # que la 84 agregara contacto_nombre). Una migración nueva de columnas va
    # arriba de este bloque.
    import migrar_ronda82
    migrar_ronda82.main()
    # Solo datos y una sola vez por base (marca en tareas_programadas).
    import migrar_ronda88
    migrar_ronda88.una_vez()
    import migrar_ronda90
    migrar_ronda90.una_vez()
    import migrar_ronda100
    migrar_ronda100.una_vez()
    import migrar_ronda102
    migrar_ronda102.una_vez()
    migrar_ronda104.una_vez()

    db = SessionLocal()
    try:
        hay_plantillas = db.query(PlantillaCV.id).first() is not None
    finally:
        db.close()
    if hay_plantillas:
        print("[preparar_base] plantillas del CV ya cargadas")
        return

    import migrar_ronda69
    migrar_ronda69.main()
    print("[preparar_base] plantillas y tipografías del CV cargadas")


if __name__ == "__main__":
    main()
