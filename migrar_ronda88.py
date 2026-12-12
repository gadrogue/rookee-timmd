"""
Migración de la Ronda 88 (2026-11-15) — sin premium manual para las empresas
que ya existían.

Hasta la Ronda 87 las empresas de antes quedaron con `plan = 'premium'`
(premium manual: todo habilitado, sin elegir cómo publicar). Esto las pasa a
funcionar como una empresa nueva, sin que pierdan lo que tienen hoy:

- Las búsquedas de antes (`plan_busqueda` NULL) de una empresa premium pasan a
  **paga**; las de una empresa tradicional, a **gratis**.
- Las activas o pausadas vencen a los 60 días desde hoy (el mismo plazo que una
  búsqueda nueva). Las cerradas o cubiertas quedan vencidas en su fecha de
  cierre (conservan la lista y la preselección, como una paga vencida).
- Si se pasó alguna a gratis, la empresa usó su búsqueda gratis en la fecha de
  la más reciente (`ultima_gratis_en`), como si la hubiera publicado hoy.
- `empresas.plan` = 'premium' pasa a 'tradicional'.

Solo datos. La corre `preparar_base.py` UNA sola vez por base (`una_vez`,
que deja la marca `migrar_ronda88` en `tareas_programadas`): si corriera en
cada arranque, le sacaría el premium a una cortesía que se dé después.
A mano:

    python migrar_ronda88.py            # muestra qué cambiaría, sin tocar nada
    python migrar_ronda88.py --aplicar  # lo aplica (sin mirar la marca)
"""
import argparse
import sys
from datetime import datetime, timedelta, timezone

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401 — registra los modelos
from app.database import SessionLocal
from app.models.avisos import TareaProgramada
from app.models.empresas import Empresa, OfertaPasantia
from app.models.enums import EstadoOferta
from app.services import planes


def _utc(fecha):
    if fecha is not None and fecha.tzinfo is None:
        return fecha.replace(tzinfo=timezone.utc)
    return fecha


MARCA = "migrar_ronda88"


def migrar(db) -> int:
    """Hace los cambios en la sesión, sin commit. Devuelve cuántas empresas cambió."""
    ahora = datetime.now(timezone.utc)
    vence_nuevas = ahora + timedelta(days=planes.DIAS_BUSQUEDA)
    empresas = db.query(Empresa).order_by(Empresa.id).all()
    cambios = 0
    for e in empresas:
        legado = [o for o in e.ofertas if o.plan_busqueda is None]
        premium = e.plan == planes.PLAN_PREMIUM
        if not legado and not premium:
            continue
        plan_nuevo = planes.BUSQUEDA_PAGA if premium else planes.BUSQUEDA_GRATIS
        abiertas = 0
        for o in legado:
            o.plan_busqueda = plan_nuevo
            if o.estado in (EstadoOferta.ACTIVA, EstadoOferta.PAUSADA):
                o.vence_el = vence_nuevas
                abiertas += 1
            else:
                o.vence_el = _utc(o.fecha_cierre) or ahora
        if plan_nuevo == planes.BUSQUEDA_GRATIS and legado and e.ultima_gratis_en is None:
            e.ultima_gratis_en = max(_utc(o.fecha_publicacion) for o in legado)
        if premium:
            e.plan = planes.PLAN_TRADICIONAL
        cambios += 1
        print(
            f"#{e.id} {e.email}: {'premium → tradicional; ' if premium else ''}"
            f"{len(legado)} búsquedas a {plan_nuevo} ({abiertas} abiertas, vencen el {planes.fecha_ar(vence_nuevas)})"
        )
    return cambios


def una_vez():
    """Para preparar_base.py: aplica solo si esta base nunca la corrió."""
    db = SessionLocal()
    try:
        if db.get(TareaProgramada, MARCA):
            print("[migrar_ronda88] ya corrida")
            return
        cambios = migrar(db)
        db.add(TareaProgramada(clave=MARCA, ultima_ejecucion=datetime.now(timezone.utc)))
        db.commit()
        print(f"[migrar_ronda88] sin premium manual: {cambios} empresas")
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--aplicar", action="store_true", help="aplica los cambios (sin esto solo los muestra)")
    args = parser.parse_args()
    db = SessionLocal()
    try:
        cambios = migrar(db)
        if not cambios:
            print("[migrar_ronda88] no había nada para cambiar")
            return
        if args.aplicar:
            db.commit()
            print(f"[migrar_ronda88] listo: {cambios} empresas")
        else:
            db.rollback()
            print(f"[migrar_ronda88] {cambios} empresas cambiarían. Para aplicarlo: python migrar_ronda88.py --aplicar")
    finally:
        db.close()


if __name__ == "__main__":
    main()
