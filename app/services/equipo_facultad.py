"""Equipo de una facultad (Ronda 101, 2026-12-02): varias personas en la misma
cuenta, cada una con su email, contraseña y MFA (ver UsuarioFacultad). Es el
mismo esquema que el equipo de empresa (app/services/equipo.py).

Roles: 'administrador' (invita y saca gente, edita el perfil, prende o apaga la
revisión de postulaciones, limita el acceso de empresas, da de baja la cuenta)
y 'miembro' (revisa postulaciones y documentos, ve rookees, ofertas y
empresas). Siempre tiene que quedar al menos un administrador.

Invitar: link `/unirse-equipo?t=` (la misma página que el de empresa: el token
dice de qué lado es), vale DIAS_INVITACION días; reenviar invalida el anterior.
"""
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.facultades import Facultad, UsuarioFacultad
from app.services.email import url_frontend
from app.services.equipo import DIAS_INVITACION, MAXIMO_USUARIOS, mandar  # noqa: F401 (se reexportan)

TIPO_TOKEN = "invitacion_equipo_fac"


def crear_admin_inicial(db: Session, facultad: Facultad, nombre=None, apellido=None) -> UsuarioFacultad:
    """El primer administrador de una facultad nueva, con el email y la
    contraseña con que se creó. No hace commit."""
    ahora = datetime.now(timezone.utc)
    u = UsuarioFacultad(
        facultad_id=facultad.id, email=facultad.email, password_hash=facultad.password_hash,
        google_sub=facultad.google_sub, nombre=nombre, apellido=apellido,
        rol="administrador", aceptado_en=ahora, creado_en=ahora,
    )
    db.add(u)
    db.flush()
    return u


def por_email(db: Session, email: str):
    return db.query(UsuarioFacultad).filter(func.lower(UsuarioFacultad.email) == (email or "").strip().lower()).first()


def email_ocupado(db: Session, email: str) -> str | None:
    e = (email or "").strip().lower()
    if por_email(db, e):
        return "Ese email ya está en este equipo o en el de otra facultad."
    if db.query(Facultad.id).filter(func.lower(Facultad.email) == e).first():
        return "Ese email ya es de otra cuenta de facultad."
    return None


def borrar_lo_personal(db: Session, usuario_ids: list[int]) -> None:
    """Avisos, preferencias y guías vistas de personas del equipo
    (destinatario "facultad" + UsuarioFacultad.id)."""
    from app.models.avisos import Aviso, PreferenciaAviso
    from app.models.guias import GuiaVista
    if not usuario_ids:
        return
    db.query(Aviso).filter(Aviso.destinatario_tipo == "facultad", Aviso.destinatario_id.in_(usuario_ids)).delete(synchronize_session=False)
    db.query(PreferenciaAviso).filter(
        PreferenciaAviso.destinatario_tipo == "facultad", PreferenciaAviso.destinatario_id.in_(usuario_ids),
    ).delete(synchronize_session=False)
    db.query(GuiaVista).filter(GuiaVista.usuario_tipo == "facultad", GuiaVista.usuario_id.in_(usuario_ids)).delete(synchronize_session=False)


def queda_otro_admin(db: Session, facultad_id: int, sin: UsuarioFacultad) -> bool:
    return db.query(UsuarioFacultad.id).filter(
        UsuarioFacultad.facultad_id == facultad_id, UsuarioFacultad.rol == "administrador",
        UsuarioFacultad.aceptado_en.isnot(None), UsuarioFacultad.id != sin.id,
    ).first() is not None


def sacar(db: Session, u: UsuarioFacultad) -> None:
    """Borra a la persona, su MFA y lo personal. Su sesión deja de valer en el
    próximo pedido. Lo que decidió queda con su nombre."""
    from app.models.mfa import MfaUsuario
    db.flush()
    db.query(MfaUsuario).filter(MfaUsuario.tipo == "facultad", MfaUsuario.user_id == u.id).delete()
    borrar_lo_personal(db, [u.id])
    db.query(UsuarioFacultad).filter(UsuarioFacultad.invitado_por_id == u.id).update({"invitado_por_id": None})
    db.delete(u)


def firma(u: UsuarioFacultad | None) -> tuple[int | None, str | None]:
    if u is None:
        return None, None
    return u.id, (u.nombre_completo or u.email)[:120]


def cantidad(db: Session, facultad_id: int) -> int:
    return db.query(func.count(UsuarioFacultad.id)).filter(
        UsuarioFacultad.facultad_id == facultad_id, UsuarioFacultad.aceptado_en.isnot(None),
    ).scalar() or 0


def autoria(db: Session, facultad: Facultad):
    """Función (usuario_id, nombre) -> {"nombre", "soy_yo"} | None. Con una
    sola persona en el equipo no se muestra nada, salvo que el autor ya se
    haya ido."""
    yo = getattr(facultad, "usuario_actual", None)
    varios = cantidad(db, facultad.id) > 1

    def autor(usuario_id, nombre):
        if not nombre:
            return None
        soy_yo = yo is not None and usuario_id == yo.id
        # Una sola persona: solo si quien decidió ya no está en el equipo.
        if not varios and (soy_yo or usuario_id is None or db.get(UsuarioFacultad, usuario_id) is not None):
            return None
        return {"nombre": nombre, "soy_yo": soy_yo}
    return autor


def a_dict(u: UsuarioFacultad, yo: UsuarioFacultad | None = None) -> dict:
    def iso(d):
        return d.isoformat() if d else None
    return {
        "id": u.id, "email": u.email, "nombre": u.nombre, "apellido": u.apellido,
        "nombre_completo": u.nombre_completo, "puesto": u.puesto, "rol": u.rol,
        "pendiente": u.pendiente, "invitado_en": iso(u.invitado_en), "aceptado_en": iso(u.aceptado_en),
        "ultimo_ingreso": iso(u.ultimo_ingreso), "con_google": bool(u.google_sub),
        "invitado_por": u.invitado_por_id,
        "soy_yo": yo is not None and u.id == yo.id,
    }


# ------------------------------------------------------------ invitación --

def _marca(u: UsuarioFacultad) -> str:
    return u.invitado_en.isoformat() if u.invitado_en else ""


def token_invitacion(u: UsuarioFacultad) -> str:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    return jwt.encode({
        "tipo": TIPO_TOKEN, "i": u.id, "m": _marca(u),
        "exp": datetime.now(timezone.utc) + timedelta(days=DIAS_INVITACION),
    }, SECRET_KEY, algorithm=ALGORITHM)


def de_invitacion(db: Session, token: str) -> UsuarioFacultad | None:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        p = jwt.decode(token or "", SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    if p.get("tipo") != TIPO_TOKEN:
        return None
    u = db.get(UsuarioFacultad, p.get("i"))
    if not u or u.aceptado_en is not None or _marca(u) != p.get("m"):
        return None
    if u.facultad.suspendido or u.facultad.eliminada_en:
        return None
    return u


def mail_invitacion(u: UsuarioFacultad, quien: UsuarioFacultad) -> tuple:
    facultad = u.facultad.nombre
    rol = "administrador" if u.es_admin else "miembro"
    cuerpo = (
        f"{quien.nombre_completo} te invitó a sumarte a la cuenta de {facultad} en Rookee como {rol}.\n\n"
        "Desde ahí vas a poder ver a los estudiantes y jóvenes profesionales de tu facultad, revisar sus "
        "postulaciones y documentos, y ver las ofertas dirigidas a sus carreras.\n\n"
        f"El link vale por {DIAS_INVITACION} días. Si no esperabas esta invitación, ignorá este mail."
    )
    return (u.email, f"Te invitaron a la cuenta de {facultad} en Rookee", cuerpo,
            ("Sumarme al equipo", url_frontend(f"/unirse-equipo?t={token_invitacion(u)}")))


def mail_salida(u_email: str, facultad: Facultad) -> tuple:
    return (u_email, f"Ya no estás en la cuenta de {facultad.nombre} en Rookee",
            f"Te sacaron de la cuenta de {facultad.nombre} en Rookee. Ya no vas a poder entrar con este email.\n\n"
            "Si creés que es un error, hablalo con quien administra la cuenta en tu facultad.")
