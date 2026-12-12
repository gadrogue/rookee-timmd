"""Equipo de una facultad (Ronda 101, 2026-12-02). Ver app/services/equipo_facultad.py.

`/facultades/equipo*`, con sesión de facultad. Ver la lista lo puede cualquiera
del equipo (también con la cuenta pendiente de aprobación); invitar, reenviar,
cambiar el rol y sacar, solo un administrador. Cada uno edita sus datos y puede
irse. La invitación sin sesión (`/equipo/invitacion*`) es la misma que la de
empresa: vive en app/routers/equipo.py y distingue por el token.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, field_validator
from sqlalchemy.orm import Session

from app.auth_jwt import get_facultad_actual, get_facultad_admin
from app.database import get_db
from app.models.facultades import Facultad, UsuarioFacultad, ROLES_EQUIPO_FACULTAD
from app.rate_limit import limitar
from app.services import equipo_facultad as eq

router = APIRouter(prefix="/facultades/equipo", tags=["Equipo de la facultad"])


def _rol(v):
    if v not in ROLES_EQUIPO_FACULTAD:
        raise ValueError("Rol inválido.")
    return v


def _texto(v):
    v = (v or "").strip()
    return v[:100] or None


class InvitarInput(BaseModel):
    email: EmailStr
    nombre: str | None = None
    apellido: str | None = None
    rol: str = "miembro"

    @field_validator("rol")
    @classmethod
    def _v_rol(cls, v):
        return _rol(v)

    @field_validator("nombre", "apellido")
    @classmethod
    def _v_nombre(cls, v):
        return _texto(v)


class CambiarRolInput(BaseModel):
    rol: str

    @field_validator("rol")
    @classmethod
    def _v_rol(cls, v):
        return _rol(v)


class MisDatosInput(BaseModel):
    nombre: str
    apellido: str
    puesto: str | None = None

    @field_validator("puesto")
    @classmethod
    def _v_puesto(cls, v):
        return _texto(v)

    @field_validator("nombre", "apellido")
    @classmethod
    def _obligatorio(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Completá nombre y apellido.")
        return v[:100]


def _lista(db: Session, f: Facultad) -> dict:
    yo = f.usuario_actual
    usuarios = db.query(UsuarioFacultad).filter(UsuarioFacultad.facultad_id == f.id).order_by(
        UsuarioFacultad.aceptado_en.is_(None), UsuarioFacultad.id,
    ).all()
    return {"usuarios": [eq.a_dict(u, yo) for u in usuarios], "soy_admin": yo.es_admin, "yo": yo.id}


def _del_equipo(db: Session, f: Facultad, usuario_id: int) -> UsuarioFacultad:
    u = db.get(UsuarioFacultad, usuario_id)
    if not u or u.facultad_id != f.id:
        raise HTTPException(status_code=404, detail="Esa persona no está en el equipo.")
    return u


@router.get("")
def ver_equipo(f: Facultad = Depends(get_facultad_actual), db: Session = Depends(get_db)):
    return _lista(db, f)


@router.post("", status_code=201)
def invitar(datos: InvitarInput, request: Request, background_tasks: BackgroundTasks,
            f: Facultad = Depends(get_facultad_admin), db: Session = Depends(get_db)):
    limitar(request, "equipo-invitar", maximo=30, ventana_seg=3600, extra=f"fac{f.id}")
    motivo = eq.email_ocupado(db, datos.email)
    if motivo:
        raise HTTPException(status_code=409, detail=motivo)
    if db.query(UsuarioFacultad).filter(UsuarioFacultad.facultad_id == f.id).count() >= eq.MAXIMO_USUARIOS:
        raise HTTPException(status_code=409, detail=f"El equipo puede tener hasta {eq.MAXIMO_USUARIOS} personas.")
    ahora = datetime.now(timezone.utc)
    u = UsuarioFacultad(
        facultad_id=f.id, email=datos.email.strip().lower(), nombre=datos.nombre, apellido=datos.apellido,
        rol=datos.rol, invitado_por_id=f.usuario_actual.id, invitado_en=ahora, creado_en=ahora,
    )
    db.add(u)
    db.commit()
    background_tasks.add_task(eq.mandar, *eq.mail_invitacion(u, f.usuario_actual))
    return _lista(db, f)


@router.put("/yo")
def editar_mis_datos(datos: MisDatosInput, f: Facultad = Depends(get_facultad_actual), db: Session = Depends(get_db)):
    yo = f.usuario_actual
    yo.nombre, yo.apellido, yo.puesto = datos.nombre, datos.apellido, datos.puesto
    db.commit()
    return _lista(db, f)


@router.post("/yo/salir")
def salir_del_equipo(f: Facultad = Depends(get_facultad_actual), db: Session = Depends(get_db)):
    yo = f.usuario_actual
    if yo.es_admin and not eq.queda_otro_admin(db, f.id, yo):
        raise HTTPException(status_code=409, detail="Sos el único administrador: antes nombrá a otra persona administradora.")
    eq.sacar(db, yo)
    db.commit()
    return {"ok": True}


@router.post("/{usuario_id}/reenviar")
def reenviar(usuario_id: int, request: Request, background_tasks: BackgroundTasks,
             f: Facultad = Depends(get_facultad_admin), db: Session = Depends(get_db)):
    limitar(request, "equipo-invitar", maximo=30, ventana_seg=3600, extra=f"fac{f.id}")
    u = _del_equipo(db, f, usuario_id)
    if not u.pendiente:
        raise HTTPException(status_code=409, detail="Esa persona ya se sumó al equipo.")
    u.invitado_en = datetime.now(timezone.utc)
    db.commit()
    background_tasks.add_task(eq.mandar, *eq.mail_invitacion(u, f.usuario_actual))
    return _lista(db, f)


@router.put("/{usuario_id}/rol")
def cambiar_rol(usuario_id: int, datos: CambiarRolInput,
                f: Facultad = Depends(get_facultad_admin), db: Session = Depends(get_db)):
    u = _del_equipo(db, f, usuario_id)
    if u.rol == "administrador" and datos.rol != "administrador" and not eq.queda_otro_admin(db, f.id, u):
        raise HTTPException(status_code=409, detail="Tiene que quedar al menos un administrador en el equipo.")
    u.rol = datos.rol
    db.commit()
    return _lista(db, f)


@router.delete("/{usuario_id}")
def sacar(usuario_id: int, background_tasks: BackgroundTasks,
          f: Facultad = Depends(get_facultad_admin), db: Session = Depends(get_db)):
    u = _del_equipo(db, f, usuario_id)
    if u.id == f.usuario_actual.id:
        raise HTTPException(status_code=409, detail="Para irte del equipo usá \"Irme del equipo\".")
    if u.es_admin and not eq.queda_otro_admin(db, f.id, u):
        raise HTTPException(status_code=409, detail="Tiene que quedar al menos un administrador en el equipo.")
    email, aviso = u.email, not u.pendiente
    eq.sacar(db, u)
    db.commit()
    if aviso:
        background_tasks.add_task(eq.mandar, *eq.mail_salida(email, f))
    return _lista(db, f)
