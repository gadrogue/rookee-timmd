"""
Migración de la Ronda 92 (2026-11-20) — fecha en que el rookee aplicó.

Agrega `interacciones_match.fecha_aplicacion`: cuándo marcó "Aplicar" (la
última vez, si volvió a aplicar después de un descarte). Hasta ahora solo
estaba `fecha_ultima_accion`, que se mueve con cada cambio, y las
estadísticas del admin no podían contar las aplicaciones de un período.

Las aplicaciones que ya existían se completan con `fecha_ultima_accion` (lo
más cercano que hay): las cuentas de antes de hoy son aproximadas.

No destructiva y se puede correr más de una vez. La corre sola
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE interacciones_match ADD COLUMN IF NOT EXISTS fecha_aplicacion TIMESTAMPTZ"))
        conn.execute(text(
            "UPDATE interacciones_match SET fecha_aplicacion = fecha_ultima_accion "
            "WHERE fecha_aplicacion IS NULL AND estado = 'INTERESADO'"
        ))
    print("[migrar_ronda92] fecha de aplicación lista")


if __name__ == "__main__":
    main()
