"""
Migración no destructiva para la Ronda 42 (2026-08-20): agrega la columna
nueva `cv_generado.orden_secciones` (orden/columna de los 8 bloques
reordenables del CV — ver claude/diseno-cv-reorden-vista-en-vivo.md en el
Project de Cowork) y recalcula el contenido de las secciones de entradas
(Experiencia laboral/Otras experiencias/Educación complementaria) de
cualquier CV ya generado, porque el FORMATO del texto guardado cambió:

- Antes: cada entrada era una sola línea "encabezado: descripción" (todas
  las entradas de la sección juntas, separadas por un salto de línea simple).
- Ahora: cada entrada es un BLOQUE de 2 o más líneas — el encabezado en su
  propia línea, la descripción en las siguientes — separado del resto por
  una línea en blanco. Esto es lo que le permite a cv_render.py mostrar la
  descripción de cada entrada como bullets debajo de su encabezado (pedido
  de Gonzalo: "que cada experiencia tenga: 'título del puesto - fecha' y
  abajo un campo donde separe en bullet points... las tareas").

Sin este backfill, cualquier CV generado ANTES de la Ronda 42 se vería mal
apenas se despliegue el código nuevo: el render nuevo interpretaría todo el
texto viejo (una sola línea con "encabezado: descripción" repetida por cada
entrada, sin líneas en blanco) como si fuera UNA sola entrada gigante.

Por qué hace falta un script aparte (y no alcanza con `python init_db.py`):
`Base.metadata.create_all(checkfirst=True)` solo crea tablas que todavía no
existen — no agrega columnas nuevas a una tabla ya creada, ni recalcula
contenido. Mismo criterio que migrar_ronda32/33/34/38.py para la columna
(`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, seguro de correr más de una
vez, no borra nada); el backfill de contenido reusa
`_regenerar_secciones(..., forzar=True)` de app/services/cv_generador.py —
la misma función que usa `descargar_pdf_cv()` para garantizar que el PDF
descargado siempre esté al día — así que no duplica ninguna lógica de
armado de texto.

Nota: si alguna sección tiene el toggle "que la redacte la IA" en True, el
recálculo SÍ vuelve a llamar a la IA para esa sección (para que la
descripción reformateada también quede pulida) — con IA_API_KEY configurada
esto puede tardar unos segundos por CV; sin la key configurada, degrada con
gracia (usa el texto crudo) como en el resto del proyecto.

Uso:
    python migrar_ronda42.py
"""
from sqlalchemy import text
from app.database import engine, SessionLocal
from app.models.cv_generado import CVGenerado
from app.models.alumnos import Alumno
from app.services.cv_generador import _regenerar_secciones

COLUMNAS_NUEVAS = [
    ("cv_generado", "orden_secciones", "TEXT"),
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 42 (secciones reordenables + bullets anidados)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            for tabla, columna, definicion in COLUMNAS_NUEVAS:
                print(f"   ➕ {tabla}.{columna} ({definicion})...")
                conn.execute(text(
                    f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {columna} {definicion}"
                ))
        print("   ✅ Columna agregada (o ya existía).")
    except Exception as e:
        print(f"\n❌ ERROR agregando la columna: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")
        return

    print("\n🔄 Recalculando el contenido de los CV ya generados (nuevo formato de entradas)...")
    db = SessionLocal()
    try:
        cvs = db.query(CVGenerado).all()
        if not cvs:
            print("   (no había ningún CV generado todavía — nada que recalcular)")
        for cv in cvs:
            alumno = db.query(Alumno).filter(Alumno.id == cv.alumno_id).first()
            if alumno is None:
                print(f"   ⚠️  CVGenerado id={cv.id} no tiene alumno asociado (alumno_id={cv.alumno_id}) — se salta.")
                continue
            toggles_actuales = {s.clave_seccion: s.usa_redaccion_ia for s in cv.secciones}
            _regenerar_secciones(db, cv, alumno, toggles_actuales, forzar=True)
            db.commit()
            print(f"   ↻ CVGenerado id={cv.id} (alumno_id={cv.alumno_id}) recalculado.")
        print(f"\n✅ Migración completa. {len(cvs)} CV(s) recalculado(s), ninguna otra fila tocada.")
    except Exception as e:
        db.rollback()
        print(f"\n❌ ERROR recalculando contenido: {e}")
    finally:
        db.close()


if __name__ == "__main__":
    migrar()
