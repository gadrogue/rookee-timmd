"""Sedes de la empresa (Ronda 82, 2026-11-10). Ver SedeEmpresa en
app/models/empresas.py y app/services/geo.py."""
import logging

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.empresas import Empresa, SedeEmpresa
from app.services.geo import geocodificar, normalizar

log = logging.getLogger(__name__)


def _clave(direccion, localidad, provincia) -> tuple:
    return normalizar(direccion), normalizar(localidad), normalizar(provincia)


def guardar_sedes(db: Session, empresa: Empresa, sedes: list) -> None:
    """Reemplaza las sedes de la empresa por `sedes` (lista de SedeInput ya
    validada: al menos una y una sola principal). Conserva las coordenadas de
    las que no cambiaron, así no se vuelve a consultar Georef por ellas, y
    copia la principal a empresa.localidad/provincia. Las nuevas quedan sin
    coordenadas: después del commit hay que correr `ubicar_sedes_bg`."""
    previas = {_clave(s.direccion, s.localidad, s.provincia): s for s in empresa.sedes}
    empresa.sedes.clear()
    db.flush()
    for i, s in enumerate(sedes):
        vieja = previas.get(_clave(s.direccion, s.localidad, s.provincia))
        empresa.sedes.append(SedeEmpresa(
            orden=i, principal=s.principal, direccion=s.direccion,
            localidad=s.localidad, provincia=s.provincia,
            latitud=vieja.latitud if vieja else None,
            longitud=vieja.longitud if vieja else None,
            precision=vieja.precision if vieja else None,
        ))
        if s.principal:
            empresa.localidad, empresa.provincia = s.localidad, s.provincia


def faltan_ubicar(empresa: Empresa) -> bool:
    return any(s.latitud is None for s in empresa.sedes)


def ubicar_sedes(db: Session, sedes: list[SedeEmpresa]) -> int:
    """Busca las coordenadas de las sedes que no las tienen. Devuelve cuántas
    ubicó. Las que Georef no pudo resolver quedan para el próximo intento."""
    ubicadas = 0
    for s in sedes:
        if s.latitud is not None:
            continue
        resultado = geocodificar(s.direccion, s.localidad, s.provincia)
        if resultado:
            s.latitud, s.longitud, s.precision = resultado
            ubicadas += 1
    db.commit()
    return ubicadas


def ubicar_sedes_bg(empresa_id: int) -> None:
    """Para un BackgroundTask: abre su propia sesión (ver el bug de
    DetachedInstanceError en CLAUDE.md)."""
    db = SessionLocal()
    try:
        sedes = db.query(SedeEmpresa).filter(
            SedeEmpresa.empresa_id == empresa_id, SedeEmpresa.latitud.is_(None),
        ).all()
        ubicar_sedes(db, sedes)
    except Exception:  # noqa: BLE001
        log.exception("No se pudieron ubicar las sedes de la empresa %s", empresa_id)
    finally:
        db.close()
