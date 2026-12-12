"""API de las guías de primera vez (2026-11-15): qué guías ya vio el usuario.
Común a todos los roles; el tipo sale del token, como en los avisos."""
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.guias import GuiaVista
from app.routers.avisos import Usuario, usuario_actual

router = APIRouter(prefix="/guias", tags=["Guías"])

_CLAVE = re.compile(r"^[a-z0-9-]{1,40}$")


def _de(db: Session, u: Usuario):
    return db.query(GuiaVista).filter(GuiaVista.usuario_tipo == u.tipo, GuiaVista.usuario_id == u.id)


@router.get("")
def listar(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return {"vistas": [g.clave for g in _de(db, u).all()]}


@router.post("/{clave}/vista")
def marcar_vista(clave: str, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if not _CLAVE.match(clave):
        raise HTTPException(status_code=400, detail="Guía inválida.")
    if not _de(db, u).filter(GuiaVista.clave == clave).first():
        db.add(GuiaVista(usuario_tipo=u.tipo, usuario_id=u.id, clave=clave))
        try:
            db.commit()
        except IntegrityError:  # dos pestañas marcándola a la vez
            db.rollback()
    return {"ok": True}


@router.delete("")
def reiniciar(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Vuelve a mostrar todas las guías (botón "?" de la barra superior)."""
    _de(db, u).delete()
    db.commit()
    return {"ok": True}
