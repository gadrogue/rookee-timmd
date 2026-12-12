"""
Migración de la Ronda 90 (2026-11-19) — interés automático sin "Cualquiera" en
los campos de opciones.

Hasta hoy un campo de opciones vacío (tipo de puesto, modalidad, horario, área,
ubicación, rubro, tipo de empresa) valía como "cualquiera". Desde ahora vacío
quiere decir "ninguna" (app/services/interes_automatico.py). Para que quien ya
lo tenía configurado siga viendo lo mismo, esto completa con "Todas" (`*`) los
campos vacíos de todo rookee que lo tenga prendido o que ya haya guardado
condiciones. A quien nunca lo configuró no se le toca nada.

Solo datos. La corre `preparar_base.py` UNA sola vez por base (`una_vez`, con la
marca `migrar_ronda90` en `tareas_programadas`): si corriera en cada arranque,
volvería a llenar un campo que alguien dejó vacío a propósito. A mano:

    python migrar_ronda90.py            # muestra cuántos cambiaría
    python migrar_ronda90.py --aplicar  # lo aplica (sin mirar la marca)
"""
import argparse
import sys
from datetime import datetime, timezone

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401 — registra los modelos
from sqlalchemy import or_
from sqlalchemy.orm.attributes import flag_modified
from app.database import SessionLocal
from app.models.alumnos import Alumno
from app.models.avisos import TareaProgramada
from app.services.interes_automatico import CAMPOS_DE_OPCIONES, TODAS

MARCA = "migrar_ronda90"


def migrar(db) -> int:
    """Hace los cambios en la sesión, sin commit. Devuelve cuántos rookees cambió."""
    cambios = 0
    alumnos = db.query(Alumno).filter(
        or_(Alumno.interes_auto_activo.is_(True), Alumno.interes_auto_filtros.isnot(None))
    ).all()
    for a in alumnos:
        filtros = dict(a.interes_auto_filtros or {})
        vacios = [c for c in CAMPOS_DE_OPCIONES if not filtros.get(c)]
        if not vacios:
            continue
        for c in vacios:
            filtros[c] = [TODAS]
        a.interes_auto_filtros = filtros
        flag_modified(a, "interes_auto_filtros")
        cambios += 1
    return cambios


def una_vez():
    """Para preparar_base.py: aplica solo si esta base nunca la corrió."""
    db = SessionLocal()
    try:
        if db.get(TareaProgramada, MARCA):
            print("[migrar_ronda90] ya corrida")
            return
        cambios = migrar(db)
        db.add(TareaProgramada(clave=MARCA, ultima_ejecucion=datetime.now(timezone.utc)))
        db.commit()
        print(f"[migrar_ronda90] interés automático completado con 'Todas': {cambios} rookees")
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--aplicar", action="store_true", help="aplica los cambios (sin esto solo los muestra)")
    args = parser.parse_args()
    db = SessionLocal()
    try:
        cambios = migrar(db)
        if args.aplicar:
            db.commit()
            print(f"[migrar_ronda90] aplicado: {cambios} rookees")
        else:
            db.rollback()
            print(f"[migrar_ronda90] cambiaría {cambios} rookees (usá --aplicar)")
    finally:
        db.close()


if __name__ == "__main__":
    main()
