"""
Migración de la Ronda 82 (2026-11-10) — sedes de las empresas.

La tabla `sedes_empresa` la crea `create_all` (init_db.py / preparar_base.py).
Esto solo arma la sede principal de las empresas que todavía no tienen ninguna,
con la localidad y provincia que ya habían cargado (sin dirección: la completan
la próxima vez que editan el perfil). Las coordenadas se buscan en Georef en el
momento y, si no responde, quedan para la tarea diaria.

No destructivo y se puede correr más de una vez. Además lo corre solo
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401 — registra los modelos
from app.database import Base, engine, SessionLocal
from app.models.empresas import Empresa, SedeEmpresa
from app.services.geo import provincia_valida
from app.services.sedes import ubicar_sedes


def main():
    Base.metadata.create_all(bind=engine, tables=[SedeEmpresa.__table__], checkfirst=True)
    db = SessionLocal()
    try:
        sin_sede = (
            db.query(Empresa)
            .filter(~Empresa.sedes.any(), Empresa.localidad.isnot(None), Empresa.provincia.isnot(None))
            .all()
        )
        nuevas = []
        for e in sin_sede:
            provincia = provincia_valida(e.provincia)
            if not provincia or not (e.localidad or "").strip():
                continue
            sede = SedeEmpresa(empresa_id=e.id, orden=0, principal=True, direccion=None,
                               localidad=e.localidad.strip(), provincia=provincia)
            db.add(sede)
            nuevas.append(sede)
        db.commit()
        ubicadas = ubicar_sedes(db, nuevas) if nuevas else 0
        print(f"[migrar_ronda82] sedes armadas: {len(nuevas)}, ubicadas en el mapa: {ubicadas}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
