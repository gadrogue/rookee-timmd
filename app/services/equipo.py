"""Equipo de una empresa (Ronda 97, 2026-11-22): varias personas en la misma
cuenta, cada una con su email, contraseña y MFA (ver UsuarioEmpresa).

Roles: 'administrador' (invita y saca gente, edita el perfil, pide búsquedas
pagas, da de baja la cuenta) y 'miembro' (todo lo demás). Siempre tiene que
quedar al menos un administrador.

Invitar: el administrador carga el email y el rol; se crea el usuario sin
contraseña y le llega un mail con un link (`/unirse-equipo?t=`, vale
DIAS_INVITACION días). Ahí elige su contraseña (o entra con Google con ese
mismo email) y pasa por el MFA como cualquiera. Reenviar cambia `invitado_en`,
que va dentro del token: el link anterior deja de valer.
"""
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.empresas import Empresa, UsuarioEmpresa
from app.services.email import enviar_email, url_frontend

DIAS_INVITACION = 7
MAXIMO_USUARIOS = 50  # tope de seguridad, no de plan: todos los planes suman gente sin cobro


def crear_admin_inicial(db: Session, empresa: Empresa, nombre=None, apellido=None, puesto=None) -> UsuarioEmpresa:
    """El primer administrador de una empresa nueva, con el email y la
    contraseña con que se creó. No hace commit. Lo usan el registro y los
    scripts de demo."""
    ahora = datetime.now(timezone.utc)
    u = UsuarioEmpresa(
        empresa_id=empresa.id, email=empresa.email, password_hash=empresa.password_hash,
        google_sub=empresa.google_sub,
        nombre=nombre if nombre is not None else empresa.contacto_nombre,
        apellido=apellido if apellido is not None else empresa.contacto_apellido,
        puesto=puesto if puesto is not None else empresa.contacto_rol,
        rol="administrador", aceptado_en=ahora, creado_en=ahora,
    )
    db.add(u)
    db.flush()
    return u


def por_email(db: Session, email: str):
    return db.query(UsuarioEmpresa).filter(func.lower(UsuarioEmpresa.email) == (email or "").strip().lower()).first()


def email_ocupado(db: Session, email: str) -> str | None:
    """Motivo por el que no se puede invitar a ese email, o None."""
    e = (email or "").strip().lower()
    u = por_email(db, e)
    if u:
        return "Ese email ya está en este equipo o en el de otra empresa."
    if db.query(Empresa.id).filter(func.lower(Empresa.email) == e).first():
        return "Ese email ya es de otra cuenta de empresa."
    return None


def borrar_lo_personal(db: Session, usuario_ids: list[int]) -> None:
    """Avisos, preferencias y guías vistas de personas del equipo (Ronda 98:
    son de cada persona, destinatario "empresa" + UsuarioEmpresa.id)."""
    from app.models.avisos import Aviso, PreferenciaAviso
    from app.models.guias import GuiaVista
    if not usuario_ids:
        return
    db.query(Aviso).filter(Aviso.destinatario_tipo == "empresa", Aviso.destinatario_id.in_(usuario_ids)).delete(synchronize_session=False)
    db.query(PreferenciaAviso).filter(
        PreferenciaAviso.destinatario_tipo == "empresa", PreferenciaAviso.destinatario_id.in_(usuario_ids),
    ).delete(synchronize_session=False)
    db.query(GuiaVista).filter(GuiaVista.usuario_tipo == "empresa", GuiaVista.usuario_id.in_(usuario_ids)).delete(synchronize_session=False)


def queda_otro_admin(db: Session, empresa_id: int, sin: UsuarioEmpresa) -> bool:
    return db.query(UsuarioEmpresa.id).filter(
        UsuarioEmpresa.empresa_id == empresa_id, UsuarioEmpresa.rol == "administrador",
        UsuarioEmpresa.aceptado_en.isnot(None), UsuarioEmpresa.id != sin.id,
    ).first() is not None


def sacar(db: Session, u: UsuarioEmpresa, a_quien: UsuarioEmpresa | None = None) -> None:
    """Borra a la persona del equipo, su MFA y lo personal (avisos,
    preferencias, guías). Su sesión abierta deja de valer en el próximo pedido
    (get_empresa_actual no la encuentra). Lo que hizo queda con su nombre.
    Las búsquedas a su cargo pasan a `a_quien` (quien la sacó) o, si se fue
    sola, al primer administrador que queda (Ronda 99)."""
    from app.models.empresas import OfertaPasantia
    from app.models.mfa import MfaUsuario
    db.flush()  # el update de abajo va directo a la base
    if a_quien is None or a_quien.id == u.id:
        a_quien = db.query(UsuarioEmpresa).filter(
            UsuarioEmpresa.empresa_id == u.empresa_id, UsuarioEmpresa.rol == "administrador",
            UsuarioEmpresa.aceptado_en.isnot(None), UsuarioEmpresa.id != u.id,
        ).order_by(UsuarioEmpresa.id).first()
    db.query(OfertaPasantia).filter(
        OfertaPasantia.empresa_id == u.empresa_id, OfertaPasantia.responsable_id == u.id,
    ).update({"responsable_id": a_quien.id if a_quien else None}, synchronize_session=False)
    db.query(MfaUsuario).filter(MfaUsuario.tipo == "empresa", MfaUsuario.user_id == u.id).delete()
    borrar_lo_personal(db, [u.id])
    db.query(UsuarioEmpresa).filter(UsuarioEmpresa.invitado_por_id == u.id).update({"invitado_por_id": None})
    db.delete(u)


def firma(u: UsuarioEmpresa | None) -> tuple[int | None, str | None]:
    """(id, nombre) para guardar quién hizo algo (Ronda 98)."""
    if u is None:
        return None, None
    return u.id, (u.nombre_completo or u.email)[:120]


def autoria(db: Session, empresa: Empresa):
    """Función (usuario_id, nombre) -> {"nombre", "soy_yo"} | None para
    mostrar quién de la empresa hizo algo (Ronda 98). Con una sola persona en
    el equipo no se muestra nada (sería siempre la misma), salvo que el autor
    sea alguien que ya se fue."""
    yo = getattr(empresa, "usuario_actual", None)
    varios = db.query(func.count(UsuarioEmpresa.id)).filter(
        UsuarioEmpresa.empresa_id == empresa.id, UsuarioEmpresa.aceptado_en.isnot(None),
    ).scalar() > 1

    def autor(usuario_id, nombre):
        if not nombre:
            return None
        soy_yo = yo is not None and usuario_id == yo.id
        if not varios and (soy_yo or usuario_id is None):
            return None
        return {"nombre": nombre, "soy_yo": soy_yo}
    return autor


def administradores(db: Session, empresa_id: int) -> int:
    return db.query(UsuarioEmpresa).filter(
        UsuarioEmpresa.empresa_id == empresa_id, UsuarioEmpresa.rol == "administrador",
        UsuarioEmpresa.aceptado_en.isnot(None),
    ).count()


def a_dict(u: UsuarioEmpresa, yo: UsuarioEmpresa | None = None) -> dict:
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

def _marca(u: UsuarioEmpresa) -> str:
    return u.invitado_en.isoformat() if u.invitado_en else ""


def token_invitacion(u: UsuarioEmpresa) -> str:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    return jwt.encode({
        "tipo": "invitacion_equipo", "i": u.id, "m": _marca(u),
        "exp": datetime.now(timezone.utc) + timedelta(days=DIAS_INVITACION),
    }, SECRET_KEY, algorithm=ALGORITHM)


def de_invitacion(db: Session, token: str) -> UsuarioEmpresa | None:
    """El usuario invitado si el link vale: no venció, no se reenvió otro, no
    lo sacaron del equipo y todavía no entró."""
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        p = jwt.decode(token or "", SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    if p.get("tipo") != "invitacion_equipo":
        return None
    u = db.get(UsuarioEmpresa, p.get("i"))
    if not u or u.aceptado_en is not None or _marca(u) != p.get("m"):
        return None
    if u.empresa.suspendido or u.empresa.eliminada_en:
        return None
    return u


def nombre_empresa(e: Empresa) -> str:
    return e.nombre_comercial or e.razon_social


def mail_invitacion(u: UsuarioEmpresa, quien: UsuarioEmpresa) -> tuple:
    empresa = nombre_empresa(u.empresa)
    rol = "administrador" if u.es_admin else "miembro"
    cuerpo = (
        f"{quien.nombre_completo} te invitó a sumarte a la cuenta de {empresa} en Rookee como {rol}.\n\n"
        "Desde ahí vas a poder ver las búsquedas de la empresa, revisar a los rookees que aplicaron y hablar con ellos.\n\n"
        f"El link vale por {DIAS_INVITACION} días. Si no esperabas esta invitación, ignorá este mail."
    )
    return (u.email, f"Te invitaron a la cuenta de {empresa} en Rookee", cuerpo,
            ("Sumarme al equipo", url_frontend(f"/unirse-equipo?t={token_invitacion(u)}")))


def mandar(email: str, asunto: str, cuerpo: str, boton=None) -> None:
    try:
        enviar_email(email, asunto, cuerpo, boton=boton)
    except Exception as e:  # noqa: BLE001 — ya queda en "Estado del sistema"
        print(f"[equipo] no se pudo mandar el mail \"{asunto}\" a {email}: {e}")


def mail_salida(u_email: str, empresa: Empresa) -> tuple:
    return (u_email, f"Ya no estás en la cuenta de {nombre_empresa(empresa)} en Rookee",
            f"Te sacaron de la cuenta de {nombre_empresa(empresa)} en Rookee. Ya no vas a poder entrar con este email.\n\n"
            "Si creés que es un error, hablalo con quien administra la cuenta en tu empresa.")
