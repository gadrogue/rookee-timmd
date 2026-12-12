"""
Migración de la Ronda 104 (2026-12-03) — la verificación a mano también vence:

- `alumnos.verificacion_manual_vence_el`: hasta cuándo vale una verificación
  que hizo una facultad o el admin sin un documento vigente (12 meses). `main()`
  la agrega; no es destructiva y se puede correr más de una vez.
- `una_vez()`: a los estudiantes que ya estaban verificados a mano sin un
  documento vigente les pone 12 meses desde hoy (no se sabe cuándo los
  verificaron). Los profesionales no vencen.

Las dos las corre `preparar_base.py` (`una_vez()` una sola vez por base, con la
marca en `tareas_programadas`).
"""
import sys
from datetime import datetime, timezone

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

MARCA = "migrar_ronda104"


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE alumnos ADD COLUMN IF NOT EXISTS verificacion_manual_vence_el DATE"))
    print("[migrar_ronda104] alumnos.verificacion_manual_vence_el lista")


def una_vez():
    """Para preparar_base.py: aplica solo si esta base nunca la corrió."""
    with engine.begin() as conn:
        if conn.execute(text("SELECT 1 FROM tareas_programadas WHERE clave = :c"), {"c": MARCA}).first():
            return
        n = conn.execute(text("""
            UPDATE alumnos
               SET verificacion_manual_vence_el = (CURRENT_DATE + INTERVAL '365 days')::date
             WHERE estado_verificacion_estudiante = 'VERIFICADO_MANUAL'
               AND COALESCE(situacion, 'estudiante') <> 'graduado'
               AND verificacion_manual_vence_el IS NULL
               AND NOT EXISTS (SELECT 1 FROM archivos_constancia c
                                WHERE c.alumno_id = alumnos.id AND c.vence_el > CURRENT_DATE)
        """)).rowcount
        conn.execute(
            text("INSERT INTO tareas_programadas (clave, ultima_ejecucion) VALUES (:c, :f)"),
            {"c": MARCA, "f": datetime.now(timezone.utc)},
        )
    print(f"[migrar_ronda104] verificados a mano sin documento vigente: {n} vencen en 12 meses")


if __name__ == "__main__":
    main()
    una_vez()
