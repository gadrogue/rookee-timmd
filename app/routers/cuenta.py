"""Recuperar la contraseña y dar de baja la cuenta (2026-11-05), común a
estudiantes, empresas y facultades. En la baja, el tipo de usuario sale del
token de sesión. Ver app/services/cuenta.py."""
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.database import get_db
from app.rate_limit import limitar
from app.routers.avisos import Usuario, usuario_actual
from app.security import validar_fortaleza_password, verificar_password
from app.services import avisos, cuenta

router = APIRouter(prefix="/cuenta", tags=["Cuenta"])


class BajaInput(BaseModel):
    password: str


class BorradoInput(BaseModel):
    token: str


class RecuperarInput(BaseModel):
    email: EmailStr


class NuevaContrasenaInput(BaseModel):
    token: str
    password: str


@router.post("/recuperar-contrasena")
def recuperar_contrasena(datos: RecuperarInput, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    """Responde siempre lo mismo y manda el mail en background, para no revelar
    si el email tiene cuenta."""
    limitar(request, "recuperar-contrasena", maximo=5, ventana_seg=3600, extra=datos.email)
    limitar(request, "recuperar-contrasena-ip", maximo=20, ventana_seg=3600)
    for mail in cuenta.mails_recuperar_contrasena(db, datos.email):
        background_tasks.add_task(cuenta._mandar, *mail)
    return {"ok": True}


@router.post("/nueva-contrasena")
def nueva_contrasena(datos: NuevaContrasenaInput, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    limitar(request, "nueva-contrasena", maximo=10, ventana_seg=3600)
    ok, mensaje = validar_fortaleza_password(datos.password)
    if not ok:
        raise HTTPException(status_code=400, detail=mensaje)
    email = cuenta.cambiar_contrasena(db, datos.token, datos.password)
    if not email:
        raise HTTPException(status_code=400, detail="Este link venció o ya se usó. Pedí uno nuevo.")
    background_tasks.add_task(
        cuenta._mandar, email, "Cambiaste tu contraseña de rookee",
        "Tu contraseña se cambió recién. Si no fuiste vos, volvé a recuperarla y escribinos cuanto antes.",
    )
    return {"ok": True}


@router.post("/baja")
def dar_de_baja(
    datos: BajaInput, background_tasks: BackgroundTasks, request: Request,
    u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db),
):
    """Manda la cuenta a la papelera. Contraseña incorrecta = 400 y no 401: un
    401 con sesión cerraría el panel (sessionGuard.js)."""
    limitar(request, "baja-cuenta", maximo=5, ventana_seg=3600, extra=f"{u.tipo}:{u.id}")
    modelo = cuenta.MODELOS.get(u.tipo)
    if not modelo:
        raise HTTPException(status_code=403, detail="Este tipo de cuenta no se puede dar de baja desde acá.")
    # En una empresa o facultad `u.id` es la persona y `u.cuenta_id` la cuenta.
    usuario = db.query(modelo).filter(modelo.id == u.cuenta_id).first()
    if not usuario:
        raise HTTPException(status_code=404, detail="Cuenta no encontrada.")
    titular = usuario
    if u.tipo in ("empresa", "facultad"):
        # Solo un administrador da de baja la cuenta, con SU contraseña (Rondas 97 y 101).
        from app.models.empresas import UsuarioEmpresa
        from app.models.facultades import UsuarioFacultad
        from app.auth_jwt import MENSAJE_SOLO_ADMIN_EMPRESA, MENSAJE_SOLO_ADMIN_FACULTAD
        titular = db.get(UsuarioEmpresa if u.tipo == "empresa" else UsuarioFacultad, u.id)
        if not titular or not titular.es_admin:
            raise HTTPException(status_code=403, detail=MENSAJE_SOLO_ADMIN_EMPRESA if u.tipo == "empresa" else MENSAJE_SOLO_ADMIN_FACULTAD)
        if not titular.password_hash:
            raise HTTPException(status_code=400, detail="Entrás con Google y no tenés contraseña. Elegí una desde \"¿Olvidaste tu contraseña?\" en el ingreso y volvé a intentarlo.")
    if not verificar_password(datos.password, titular.password_hash):
        raise HTTPException(status_code=400, detail="La contraseña no es correcta.")
    codigo, mails = cuenta.mover_a_papelera(db, u.tipo, usuario)
    avisos.programar(background_tasks, mails)
    background_tasks.add_task(cuenta._mandar, *cuenta.avisar_papelera(u.tipo, usuario, codigo))
    return {"codigo": codigo, "hasta": cuenta.fecha_borrado_texto(usuario.eliminada_en)}


@router.post("/eliminar-definitiva")
def eliminar_definitiva(datos: BorradoInput, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    """Desde el link del mail, sin sesión. El link abre una página que pide
    confirmar: un GET no puede borrar, porque los filtros de correo abren los
    links solos."""
    limitar(request, "borrado-cuenta", maximo=10, ventana_seg=3600)
    encontrada = cuenta.cuenta_de_token(db, datos.token)
    if not encontrada:
        raise HTTPException(status_code=400, detail="Este link ya no es válido. Puede que la cuenta se haya recuperado o que ya esté eliminada.")
    tipo, usuario = encontrada
    email = usuario.email
    cuenta.eliminar_cuenta(db, tipo, usuario)
    background_tasks.add_task(cuenta.avisar_borrado, email)
    return {"ok": True}
