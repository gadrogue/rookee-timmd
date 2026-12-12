"""
Migración de la Ronda 102 (2026-12-02) — verificación del rookee solo con el
documento:

- `archivos_constancia.vence_el`: hasta cuándo vale el documento (la
  constancia de alumno regular y la de título en trámite valen 12 meses desde
  que se emitieron; el título y el analítico no vencen). `main()` la agrega y la
  completa en los documentos que ya existían con la fecha de subida + 12 meses.
- `una_vez()`: el email académico ya no verifica. Los rookees que estaban
  "verificados" solo por el email pasan a "Sin certificado" (o a "en revisión"
  si habían subido un documento que nunca se revisó, porque estaban
  verificados y entonces no se revisaba). Los que verificó a mano una facultad
  o el admin, o con un documento aprobado, quedan como están.

`main()` no es destructiva y se puede correr más de una vez. Las dos las corre
`preparar_base.py` (`una_vez()` una sola vez por base, con la marca en
`tareas_programadas`).
"""
import sys
from datetime import datetime, timezone

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

MARCA = "migrar_ronda102"


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE archivos_constancia ADD COLUMN IF NOT EXISTS vence_el DATE"))
        conn.execute(text("""
            UPDATE archivos_constancia
               SET vence_el = (fecha_subida + INTERVAL '365 days')::date
             WHERE vence_el IS NULL
               AND tipo_documento IN ('constancia_alumno_regular', 'titulo_en_tramite')
        """))
    print("[migrar_ronda102] archivos_constancia.vence_el lista")


def sacar_verificacion_por_email(conn) -> tuple[int, int]:
    """(a revisión, sin certificado) entre los verificados automáticos que
    no tienen un documento aprobado por la IA."""
    sin_aprobado = """
        estado_verificacion_estudiante = 'VERIFICADO_AUTOMATICO'
        AND NOT EXISTS (SELECT 1 FROM archivos_constancia c
                         WHERE c.alumno_id = alumnos.id AND c.revision_ia_estado = 'aprobado')
    """
    a_revision = conn.execute(text(f"""
        UPDATE alumnos SET estado_verificacion_estudiante = 'PENDIENTE_REVISION'
         WHERE {sin_aprobado}
           AND EXISTS (SELECT 1 FROM archivos_constancia c WHERE c.alumno_id = alumnos.id)
    """)).rowcount
    sin_certificado = conn.execute(text(f"""
        UPDATE alumnos SET estado_verificacion_estudiante = 'SIN_VERIFICAR'
         WHERE {sin_aprobado}
    """)).rowcount
    return a_revision, sin_certificado


def una_vez():
    """Para preparar_base.py: aplica solo si esta base nunca la corrió."""
    with engine.begin() as conn:
        if conn.execute(text("SELECT 1 FROM tareas_programadas WHERE clave = :c"), {"c": MARCA}).first():
            return
        a_revision, sin_certificado = sacar_verificacion_por_email(conn)
        conn.execute(
            text("INSERT INTO tareas_programadas (clave, ultima_ejecucion) VALUES (:c, :f)"),
            {"c": MARCA, "f": datetime.now(timezone.utc)},
        )
    print(f"[migrar_ronda102] verificados por email: {sin_certificado} sin certificado, {a_revision} a revisión")


if __name__ == "__main__":
    main()
    una_vez()
