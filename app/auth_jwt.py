import os
from datetime import datetime, timedelta, timezone
from typing import Literal
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.alumnos import Alumno
from app.models.empresas import Empresa, UsuarioEmpresa
from app.models.enums import EstadoBusqueda
from app.models.mfa import Administrador
from app.models.facultades import Facultad, UsuarioFacultad

load_dotenv()
SECRET_KEY = os.getenv("SECRET_KEY", "").strip()
# Auditoría 2026-09-25: antes había un default hardcodeado y el .env local traía
# un placeholder — cualquiera que lo conociera podía firmar tokens válidos.
# Ahora el backend no arranca sin una clave real.
if len(SECRET_KEY) < 32 or "REEMPLAZA" in SECRET_KEY.upper() or "insegura" in SECRET_KEY.lower():
    raise RuntimeError(
        "SECRET_KEY ausente, corta (<32 caracteres) o es un placeholder. Generá una con: "
        "python -c \"import secrets; print(secrets.token_hex(32))\""
    )
# El algoritmo no se toma del entorno: evita degradarlo a "none"/otro por error.
ALGORITHM  = "HS256"
EXPIRE_MIN = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

oauth2_alumno  = OAuth2PasswordBearer(tokenUrl="/auth/login/alumno")
oauth2_empresa = OAuth2PasswordBearer(tokenUrl="/auth/login/empresa")

def crear_token(user_id, user_type, email, uid=None):
    """Token de sesión completa. Solo se emite DESPUÉS de superar el MFA
    (claim `mfa: True`); los tokens viejos sin ese claim se rechazan.
    En una empresa o facultad `user_id` es la cuenta y `uid` la persona
    (UsuarioEmpresa, Ronda 97; UsuarioFacultad, Ronda 101)."""
    expiracion = datetime.now(timezone.utc) + timedelta(minutes=EXPIRE_MIN)
    datos = {"sub": str(user_id), "tipo": user_type, "email": email, "mfa": True, "exp": expiracion}
    if uid is not None:
        datos["uid"] = str(uid)
    return jwt.encode(datos, SECRET_KEY, algorithm=ALGORITHM)

MFA_TOKEN_MIN = 10

def crear_token_confianza(user_id, user_type):
    """"Dispositivo de confianza": tras superar el MFA, el navegador guarda
    este token y, mientras siga vigente, un nuevo login con contraseña/Google
    de ESA misma cuenta no vuelve a pedir el código. Vence a la hora de la
    última interacción (se renueva junto con la sesión, ver main.py)."""
    expiracion = datetime.now(timezone.utc) + timedelta(minutes=EXPIRE_MIN)
    return jwt.encode({"sub": str(user_id), "tipo": "mfa_confianza", "para": user_type, "exp": expiracion}, SECRET_KEY, algorithm=ALGORITHM)

def confianza_valida(token, user_type, user_id) -> bool:
    if not token:
        return False
    try:
        p = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return False
    return p.get("tipo") == "mfa_confianza" and p.get("para") == user_type and p.get("sub") == str(user_id)

def renovar_sesion(token):
    """Si `token` es una sesión completa vigente, devuelve (token_sesion_nuevo,
    token_confianza_nuevo) con vencimiento a una hora desde ahora; si no, None."""
    try:
        p = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    if p.get("mfa") is not True or p.get("tipo") not in ("alumno", "empresa", "admin", "facultad"):
        return None
    sub = int(p["sub"])
    uid = int(p["uid"]) if p.get("uid") else None
    nuevo = crear_token(sub, p["tipo"], p.get("email"), uid=uid)
    # Los admins no tienen "dispositivo de confianza": siempre piden MFA al loguear.
    # En una empresa el MFA (y la confianza) es de la persona, no de la cuenta.
    conf = crear_token_confianza(uid if uid is not None else sub, p["tipo"]) if p["tipo"] != "admin" else None
    return nuevo, conf

def crear_token_mfa(user_id, user_type):
    """Token intermedio tras validar contraseña/Google: solo sirve para los
    endpoints /auth/mfa/*. `tipo` distinto a alumno/empresa/admin, así que
    los get_*_actual lo rechazan con 403 en cualquier otro endpoint."""
    expiracion = datetime.now(timezone.utc) + timedelta(minutes=MFA_TOKEN_MIN)
    return jwt.encode({"sub": str(user_id), "tipo": "mfa_pendiente", "para": user_type, "exp": expiracion}, SECRET_KEY, algorithm=ALGORITHM)

def decodificar_token_mfa(token: str):
    """Devuelve (user_type, user_id) o levanta 401."""
    payload = _decodificar_token(token, exigir_mfa=False)
    if payload.get("tipo") != "mfa_pendiente" or payload.get("para") not in ("alumno", "empresa", "admin", "facultad"):
        raise HTTPException(status_code=401, detail="Sesión de verificación inválida o vencida. Iniciá sesión de nuevo.")
    return payload["para"], int(payload["sub"])

CONFIRMAR_EMAIL_MIN = 60

def crear_token_confirmar_email(alumno_id, reemplazar_password=False):
    """Token intermedio de un rookee que todavía no confirmó su email
    (2026-12-02): solo sirve para /auth/email/confirmar y /reenviar. Sin
    sesión hasta confirmar el código. `reemplazar_password` = viene de
    "Continuar ese registro" en el alta: al confirmar, la contraseña que
    acaba de elegir reemplaza a la vieja (confirmar el código prueba que el
    email es suyo, igual que recuperar la contraseña)."""
    expiracion = datetime.now(timezone.utc) + timedelta(minutes=CONFIRMAR_EMAIL_MIN)
    return jwt.encode(
        {"sub": str(alumno_id), "tipo": "confirmar_email", "clave": bool(reemplazar_password), "exp": expiracion},
        SECRET_KEY, algorithm=ALGORITHM,
    )

def decodificar_token_confirmar_email(token: str):
    """Devuelve (alumno_id, reemplazar_password) o levanta 401."""
    payload = _decodificar_token(token, exigir_mfa=False)
    if payload.get("tipo") != "confirmar_email":
        raise HTTPException(status_code=401, detail="El tiempo para confirmar tu email venció. Iniciá sesión de nuevo.")
    return int(payload["sub"]), bool(payload.get("clave"))

def _decodificar_token(token, exigir_mfa=True):
    err = HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido o expirado.", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("sub") is None: raise err
        if exigir_mfa and payload.get("tipo") != "mfa_pendiente" and payload.get("mfa") is not True: raise err
        return payload
    except JWTError:
        raise err

def _registrar_actividad_alumno(db: Session, alumno: Alumno) -> None:
    """Anti-ghosting (Ronda 75): cuándo usó la plataforma por última vez, de a una
    vez por hora para no escribir en cada pedido. Si la tarea diaria le había
    pausado la búsqueda por inactividad, volver a entrar la reactiva."""
    ahora = datetime.now(timezone.utc)
    ultima = alumno.ultima_actividad
    if ultima is not None and ultima.tzinfo is None:
        ultima = ultima.replace(tzinfo=timezone.utc)
    if ultima is not None and ahora - ultima < timedelta(hours=1) and not alumno.busqueda_pausada_auto:
        return
    alumno.ultima_actividad = ahora
    if alumno.busqueda_pausada_auto:
        alumno.busqueda_pausada_auto = False
        alumno.estado_busqueda = EstadoBusqueda.ACTIVO
    db.commit()


def get_alumno_actual(token: str = Depends(oauth2_alumno), db: Session = Depends(get_db)):
    payload = _decodificar_token(token)
    if payload.get("tipo") != "alumno":
        raise HTTPException(status_code=403, detail="Acción exclusiva para estudiantes.")
    alumno = db.query(Alumno).filter(Alumno.id == int(payload["sub"])).first()
    if not alumno: raise HTTPException(status_code=404, detail="Estudiante no encontrado.")
    if alumno.suspendido: raise HTTPException(status_code=401, detail="Tu cuenta está suspendida.")
    if alumno.eliminada_en: raise HTTPException(status_code=401, detail="Tu cuenta está en la papelera.")
    # Sin email confirmado no hay sesión (2026-12-02): el login lo manda a
    # la pantalla del código. Corta también una sesión de antes de esa regla.
    if not alumno.email_verificado:
        raise HTTPException(status_code=401, detail="Confirmá tu email para entrar.")
    _registrar_actividad_alumno(db, alumno)
    return alumno

def get_empresa_actual(token: str = Depends(oauth2_empresa), db: Session = Depends(get_db)):
    payload = _decodificar_token(token)
    if payload.get("tipo") != "empresa":
        raise HTTPException(status_code=403, detail="Acción exclusiva para empresas.")
    empresa = db.query(Empresa).filter(Empresa.id == int(payload["sub"])).first()
    if not empresa: raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    if empresa.suspendido: raise HTTPException(status_code=401, detail="Tu cuenta está suspendida.")
    if empresa.eliminada_en: raise HTTPException(status_code=401, detail="Tu cuenta está en la papelera.")
    # Quién de la empresa está usando la cuenta (Ronda 97). Una sesión de antes
    # de los usuarios (sin `uid`) o de alguien a quien sacaron del equipo deja
    # de valer: 401 y vuelve al login.
    uid = payload.get("uid")
    usuario = db.get(UsuarioEmpresa, int(uid)) if uid else None
    if not usuario or usuario.empresa_id != empresa.id or usuario.aceptado_en is None:
        raise HTTPException(status_code=401, detail="Tu sesión venció. Volvé a iniciar sesión.")
    _anotar_ingreso(db, usuario)
    empresa.usuario_actual = usuario
    return empresa


def _anotar_ingreso(db: Session, usuario) -> None:
    """Último ingreso de una persona del equipo, de a una vez por hora."""
    ahora = datetime.now(timezone.utc)
    ultimo = usuario.ultimo_ingreso
    if ultimo is not None and ultimo.tzinfo is None:
        ultimo = ultimo.replace(tzinfo=timezone.utc)
    if ultimo is None or ahora - ultimo > timedelta(hours=1):
        usuario.ultimo_ingreso = ahora
        db.commit()


MENSAJE_SOLO_ADMIN_EMPRESA = "Solo un administrador de la cuenta puede hacer esto."


def get_empresa_admin(empresa: Empresa = Depends(get_empresa_actual)):
    """Como get_empresa_actual, pero solo para los administradores del equipo:
    invitar y sacar gente, editar el perfil, pedir búsquedas pagas y dar de baja."""
    if not empresa.usuario_actual.es_admin:
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_ADMIN_EMPRESA)
    return empresa

oauth2_facultad = OAuth2PasswordBearer(tokenUrl="/auth/login/facultad")

def get_facultad_actual(token: str = Depends(oauth2_facultad), db: Session = Depends(get_db)):
    payload = _decodificar_token(token)
    if payload.get("tipo") != "facultad":
        raise HTTPException(status_code=403, detail="Acción exclusiva para facultades.")
    facultad = db.query(Facultad).filter(Facultad.id == int(payload["sub"])).first()
    if not facultad: raise HTTPException(status_code=404, detail="Facultad no encontrada.")
    if facultad.suspendido: raise HTTPException(status_code=401, detail="Tu cuenta está suspendida.")
    if facultad.eliminada_en: raise HTTPException(status_code=401, detail="Tu cuenta está en la papelera.")
    # Quién del equipo está usando la cuenta (Ronda 101, como en empresa).
    uid = payload.get("uid")
    usuario = db.get(UsuarioFacultad, int(uid)) if uid else None
    if not usuario or usuario.facultad_id != facultad.id or usuario.aceptado_en is None:
        raise HTTPException(status_code=401, detail="Tu sesión venció. Volvé a iniciar sesión.")
    _anotar_ingreso(db, usuario)
    facultad.usuario_actual = usuario
    return facultad


MENSAJE_SOLO_ADMIN_FACULTAD = "Solo un administrador del equipo de la facultad puede hacer esto."


def get_facultad_admin(facultad: Facultad = Depends(get_facultad_actual)):
    """Para lo que es de los administradores del equipo: editar el perfil,
    invitar y sacar gente, la revisión de postulaciones, limitar el acceso de
    una empresa y dar de baja la cuenta."""
    if not facultad.usuario_actual.es_admin:
        raise HTTPException(status_code=403, detail=MENSAJE_SOLO_ADMIN_FACULTAD)
    return facultad

oauth2_admin = OAuth2PasswordBearer(tokenUrl="/admin/login")

def get_admin_actual(token: str = Depends(oauth2_admin), db: Session = Depends(get_db)):
    payload = _decodificar_token(token)
    if payload.get("tipo") != "admin":
        raise HTTPException(status_code=403, detail="Acción exclusiva para administradores.")
    admin = db.query(Administrador).filter(Administrador.id == int(payload["sub"]), Administrador.activo == True).first()
    if not admin: raise HTTPException(status_code=401, detail="Administrador no encontrado o inactivo.")
    return admin
