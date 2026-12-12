"""Equipo de una empresa (Ronda 97, 2026-11-22). Ver app/services/equipo.py.

- `/empresas/equipo*`: con sesión de empresa. Ver la lista lo puede cualquiera
  del equipo; invitar, reenviar, cambiar el rol y sacar, solo un administrador.
  Cada uno puede editar sus propios datos y salir del equipo.
- `/equipo/invitacion*`: sin sesión, desde el link del mail.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, field_validator
from sqlalchemy.orm import Session

from app.auth_jwt import get_empresa_actual, get_empresa_admin
from app.database import get_db
from app.models.empresas import Empresa, UsuarioEmpresa, ROLES_EQUIPO
from app.rate_limit import limitar
from app.schemas.auth import ROLES_CONTACTO, MfaPendienteOutput
from app.security import hashear_password, validar_fortaleza_password
from app.services import equipo as eq

router = APIRouter(tags=["Equipo de la empresa"])


def _rol(v):
    if v not in ROLES_EQUIPO:
        raise ValueError("Rol inválido.")
    return v


def _puesto(v):
    if v in (None, ""):
        return None
    if v not in ROLES_CONTACTO:
        raise ValueError("Puesto inválido.")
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
        return _puesto(v)

    @field_validator("nombre", "apellido")
    @classmethod
    def _obligatorio(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Completá nombre y apellido.")
        return v[:100]


class AceptarInput(BaseModel):
    token: str
    nombre: str
    apellido: str
    # En una empresa, uno de ROLES_CONTACTO; en una facultad, texto libre (se
    # valida al aceptar, cuando ya se sabe de qué lado es la invitación).
    puesto: str | None = None
    password: str

    @field_validator("nombre", "apellido")
    @classmethod
    def _obligatorio(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Completá nombre y apellido.")
        return v[:100]


def _lista(db: Session, empresa: Empresa) -> dict:
    yo = empresa.usuario_actual
    usuarios = db.query(UsuarioEmpresa).filter(UsuarioEmpresa.empresa_id == empresa.id).order_by(
        UsuarioEmpresa.aceptado_en.is_(None), UsuarioEmpresa.id,
    ).all()
    return {"usuarios": [eq.a_dict(u, yo) for u in usuarios], "soy_admin": yo.es_admin, "yo": yo.id}


def _del_equipo(db: Session, empresa: Empresa, usuario_id: int) -> UsuarioEmpresa:
    u = db.get(UsuarioEmpresa, usuario_id)
    if not u or u.empresa_id != empresa.id:
        raise HTTPException(status_code=404, detail="Esa persona no está en el equipo.")
    return u


_queda_otro_admin = eq.queda_otro_admin
_sacar = eq.sacar


# --------------------------------------------------------- con sesión --

@router.get("/empresas/equipo")
def ver_equipo(empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    return _lista(db, empresa)


@router.post("/empresas/equipo", status_code=201)
def invitar(datos: InvitarInput, request: Request, background_tasks: BackgroundTasks,
            empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    limitar(request, "equipo-invitar", maximo=30, ventana_seg=3600, extra=str(empresa.id))
    motivo = eq.email_ocupado(db, datos.email)
    if motivo:
        raise HTTPException(status_code=409, detail=motivo)
    if db.query(UsuarioEmpresa).filter(UsuarioEmpresa.empresa_id == empresa.id).count() >= eq.MAXIMO_USUARIOS:
        raise HTTPException(status_code=409, detail=f"El equipo puede tener hasta {eq.MAXIMO_USUARIOS} personas.")
    ahora = datetime.now(timezone.utc)
    u = UsuarioEmpresa(
        empresa_id=empresa.id, email=datos.email.strip().lower(), nombre=datos.nombre, apellido=datos.apellido,
        rol=datos.rol, invitado_por_id=empresa.usuario_actual.id, invitado_en=ahora, creado_en=ahora,
    )
    db.add(u)
    db.commit()
    background_tasks.add_task(eq.mandar, *eq.mail_invitacion(u, empresa.usuario_actual))
    return _lista(db, empresa)


@router.post("/empresas/equipo/{usuario_id}/reenviar")
def reenviar(usuario_id: int, request: Request, background_tasks: BackgroundTasks,
             empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    limitar(request, "equipo-invitar", maximo=30, ventana_seg=3600, extra=str(empresa.id))
    u = _del_equipo(db, empresa, usuario_id)
    if not u.pendiente:
        raise HTTPException(status_code=409, detail="Esa persona ya se sumó al equipo.")
    u.invitado_en = datetime.now(timezone.utc)
    db.commit()
    background_tasks.add_task(eq.mandar, *eq.mail_invitacion(u, empresa.usuario_actual))
    return _lista(db, empresa)


@router.put("/empresas/equipo/{usuario_id}/rol")
def cambiar_rol(usuario_id: int, datos: CambiarRolInput,
                empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    u = _del_equipo(db, empresa, usuario_id)
    if u.rol == "administrador" and datos.rol != "administrador" and not _queda_otro_admin(db, empresa.id, u):
        raise HTTPException(status_code=409, detail="Tiene que quedar al menos un administrador en el equipo.")
    u.rol = datos.rol
    db.commit()
    return _lista(db, empresa)


@router.delete("/empresas/equipo/{usuario_id}")
def sacar(usuario_id: int, background_tasks: BackgroundTasks,
          empresa: Empresa = Depends(get_empresa_admin), db: Session = Depends(get_db)):
    u = _del_equipo(db, empresa, usuario_id)
    if u.id == empresa.usuario_actual.id:
        raise HTTPException(status_code=409, detail="Para irte del equipo usá \"Salir del equipo\".")
    if u.es_admin and not _queda_otro_admin(db, empresa.id, u):
        raise HTTPException(status_code=409, detail="Tiene que quedar al menos un administrador en el equipo.")
    email, aviso = u.email, not u.pendiente
    _sacar(db, u, empresa.usuario_actual)
    db.commit()
    if aviso:
        background_tasks.add_task(eq.mandar, *eq.mail_salida(email, empresa))
    return _lista(db, empresa)


@router.put("/empresas/equipo/yo")
def editar_mis_datos(datos: MisDatosInput, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    yo = empresa.usuario_actual
    yo.nombre, yo.apellido, yo.puesto = datos.nombre, datos.apellido, datos.puesto
    db.commit()
    return _lista(db, empresa)


@router.post("/empresas/equipo/yo/salir")
def salir_del_equipo(empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Irse del equipo. El último administrador no puede (tiene que nombrar a
    otro o dar de baja la cuenta). Corta la sesión: el front vuelve al login."""
    yo = empresa.usuario_actual
    if yo.es_admin and not _queda_otro_admin(db, empresa.id, yo):
        raise HTTPException(status_code=409, detail="Sos el único administrador: antes nombrá a otra persona administradora.")
    _sacar(db, yo)
    db.commit()
    return {"ok": True}


# --------------------------------------------------------- sin sesión --

INVITACION_VENCIDA = "Esta invitación ya no vale: puede que haya vencido, que te hayan mandado una nueva o que ya te hayas sumado."


def _invitacion(db: Session, token: str):
    """(tipo, persona invitada, nombre de la cuenta) o 410. El link es el mismo
    para empresas y facultades (Ronda 101): lo distingue el token."""
    from app.services import equipo_facultad as eq_fac
    u = eq.de_invitacion(db, token)
    if u:
        return "empresa", u, eq.nombre_empresa(u.empresa)
    u = eq_fac.de_invitacion(db, token)
    if u:
        return "facultad", u, u.facultad.nombre
    raise HTTPException(status_code=410, detail=INVITACION_VENCIDA)


@router.get("/equipo/invitacion")
def ver_invitacion(t: str, request: Request, db: Session = Depends(get_db)):
    limitar(request, "equipo-invitacion", maximo=30, ventana_seg=600)
    tipo, u, cuenta = _invitacion(db, t)
    quien = db.get(type(u), u.invitado_por_id) if u.invitado_por_id else None
    return {
        "tipo": tipo, "cuenta": cuenta, "empresa": cuenta, "email": u.email, "rol": u.rol,
        "nombre": u.nombre, "apellido": u.apellido,
        "invito": quien.nombre_completo if quien else None,
    }


@router.post("/equipo/invitacion/aceptar", response_model=MfaPendienteOutput)
def aceptar_invitacion(datos: AceptarInput, request: Request, db: Session = Depends(get_db)):
    """Elige su contraseña y entra (pasa por el MFA como cualquiera de la cuenta)."""
    limitar(request, "equipo-invitacion", maximo=30, ventana_seg=600)
    tipo, u, cuenta = _invitacion(db, datos.token)
    nombre, apellido = _obligatorio(datos.nombre), _obligatorio(datos.apellido)
    if tipo == "empresa":
        try:
            puesto = _puesto(datos.puesto)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
    else:
        puesto = _texto(datos.puesto)
    ok, mensaje = validar_fortaleza_password(datos.password)
    if not ok:
        raise HTTPException(status_code=400, detail=mensaje)
    u.nombre, u.apellido, u.puesto = nombre, apellido, puesto
    u.password_hash = hashear_password(datos.password)
    u.aceptado_en = datetime.now(timezone.utc)
    db.commit()
    from app.routers.auth import _mfa_pendiente
    return _mfa_pendiente(db, tipo, u.id, cuenta, email=u.email)


def _obligatorio(v):
    v = (v or "").strip()
    if not v:
        raise HTTPException(status_code=400, detail="Completá nombre y apellido.")
    return v[:100]
