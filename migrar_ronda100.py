"""
Migración de la Ronda 100 (2026-11-24) — primera búsqueda paga de regalo
(ver app/services/planes.py, "Primera búsqueda paga de regalo").

- `lotes_creditos.es_regalo`: el lote de 1 que se regala al verificarse.
- `ofertas_pasantia.de_regalo`: la búsqueda que se publicó con ese regalo.
- La tabla `regalos_primera_busqueda` (por CUIT) la crea `init_db.py` /
  `preparar_base.py` con `create_all`.

`main()` agrega las columnas: no destructiva, se puede correr más de una vez.
`una_vez()` le da el regalo a las empresas que ya están verificadas y nunca
compraron nada (aunque hayan publicado gratis), con un aviso en la campanita
(sin mail); la corre `preparar_base.py` una sola vez por base (marca
`migrar_ronda100` en `tareas_programadas`). A mano:

    python migrar_ronda100.py            # agrega las columnas y muestra a cuántas les daría el regalo
    python migrar_ronda100.py --aplicar  # además se lo da (sin mirar la marca)
"""
import argparse
import sys
from datetime import datetime, timezone

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

MARCA = "migrar_ronda100"


def main():
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE lotes_creditos ADD COLUMN IF NOT EXISTS es_regalo BOOLEAN NOT NULL DEFAULT false"))
        conn.execute(text("ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS de_regalo BOOLEAN NOT NULL DEFAULT false"))
    print("[migrar_ronda100] columnas del regalo listas")


def regalar(db) -> int:
    """Da el regalo en la sesión, sin commit. Devuelve a cuántas empresas."""
    import app.models  # noqa: F401 — registra los modelos
    from app.models.empresas import Empresa
    from app.services import avisos, planes
    dados = 0
    for empresa in db.query(Empresa).filter(Empresa.verificada.is_(True), Empresa.eliminada_en.is_(None)).all():
        if planes.otorgar_regalo(db, empresa):
            db.flush()  # el CUIT queda anotado antes de mirar la empresa siguiente
            # Solo la campanita (mail=False): no le llega un mail a nadie.
            avisos.notificar(
                db, "empresa", empresa.id, "plan_busqueda", "Tu primera búsqueda paga va de regalo",
                "Vas a ver a todos los rookees compatibles y vas a poder escribirles por el chat. Tenés 90 días para usarla.",
                "/panel-empresa?tab=crear", boton="Publicar mi búsqueda de regalo", mail=False, commit=False,
            )
            dados += 1
    return dados


def una_vez():
    """Para preparar_base.py: aplica solo si esta base nunca la corrió."""
    from app.database import SessionLocal
    from app.models.avisos import TareaProgramada
    db = SessionLocal()
    try:
        if db.get(TareaProgramada, MARCA):
            return
        dados = regalar(db)
        db.add(TareaProgramada(clave=MARCA, ultima_ejecucion=datetime.now(timezone.utc)))
        db.commit()
        print(f"[migrar_ronda100] regalo dado a {dados} empresas")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--aplicar", action="store_true")
    args = parser.parse_args()
    main()
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        dados = regalar(db)
        if args.aplicar:
            db.commit()
            print(f"[migrar_ronda100] regalo dado a {dados} empresas")
        else:
            db.rollback()
            print(f"[migrar_ronda100] se lo daría a {dados} empresas (con --aplicar lo da)")
    finally:
        db.close()
