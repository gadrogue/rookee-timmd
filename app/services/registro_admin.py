"""Registro de lo que hace la administración con cada cuenta (2026-11-06)."""
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.registro_admin import RegistroAdmin

# Volver a abrir el mismo perfil enseguida no agrega una fila más.
MINUTOS_ENTRE_VISTAS = 10
MAXIMO_HISTORIAL = 50


def registrar(db: Session, admin, tipo: str, cuenta_id: int, accion: str, **campos) -> None:
    """Agrega la fila sin hacer commit."""
    db.add(RegistroAdmin(admin_id=admin.id, admin_email=admin.email, cuenta_tipo=tipo, cuenta_id=cuenta_id, accion=accion, **campos))


def registrar_vista(db: Session, admin, tipo: str, cuenta_id: int) -> None:
    limite = datetime.now(timezone.utc) - timedelta(minutes=MINUTOS_ENTRE_VISTAS)
    reciente = db.query(RegistroAdmin.id).filter(
        RegistroAdmin.admin_id == admin.id, RegistroAdmin.cuenta_tipo == tipo, RegistroAdmin.cuenta_id == cuenta_id,
        RegistroAdmin.accion == "ver", RegistroAdmin.fecha >= limite,
    ).first()
    if not reciente:
        registrar(db, admin, tipo, cuenta_id, "ver")
        db.commit()


def historial(db: Session, tipo: str, cuenta_id: int) -> list[dict]:
    filas = db.query(RegistroAdmin).filter(
        RegistroAdmin.cuenta_tipo == tipo, RegistroAdmin.cuenta_id == cuenta_id,
    ).order_by(RegistroAdmin.fecha.desc(), RegistroAdmin.id.desc()).limit(MAXIMO_HISTORIAL).all()
    return [
        {
            "id": r.id, "accion": r.accion, "admin": r.admin_email, "fecha": r.fecha.isoformat(),
            "detalle": r.detalle, "motivo": r.motivo, "cambios": r.cambios or [],
        }
        for r in filas
    ]
