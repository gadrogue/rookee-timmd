"""Aceptación de los documentos legales, recuperar contraseña y baja de cuentas (2026-11-05).

Dar de baja una cuenta la manda a la papelera por `DIAS_PAPELERA` días: nadie
la ve, y volver a iniciar sesión la recupera tal como estaba. El mail de aviso
trae un link para borrarla antes; si no, la borra la tarea diaria.

`eliminar_cuenta` es el único camino para borrar una cuenta de verdad, lo use
el usuario, la tarea diaria o un administrador: además de la fila, limpia lo que
los ON DELETE CASCADE no alcanzan (tablas sin FK y archivos en disco)."""
import hashlib
import os
import secrets
import threading
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.almacenamiento import DIRECTORIO_BASE
from app.models.alumnos import Alumno, ArchivoCertificado, ArchivoConstancia, ArchivoCV, ArchivoFoto
from app.models.avisos import Aviso, PreferenciaAviso
from app.models.guias import GuiaVista
from app.models.chat import Conversacion, MensajeChat
from app.models.cv_generado import CVGenerado
from app.models.empresas import ArchivoLogo, Empresa, ImagenEmpresa, UsuarioEmpresa
from app.models.enums import EstadoOferta
from app.models.facultades import ArchivoLogoFacultad, Facultad, UsuarioFacultad
from app.models.interacciones import InteraccionMatch
from app.models.legal import AceptacionLegal, BajaCuenta
from app.models.mfa import MfaUsuario
from app.models.registro_admin import RegistroAdmin
from app.security import hashear_password
from app.services import avisos, planes
from app.services.email import enviar_email, url_frontend

# Subir la versión al publicar un texto nuevo: es lo que queda registrado en
# cada aceptación. "pendiente" = todavía no hay texto revisado por un abogado
# (ver DocumentoLegal.js). Antes de abrir la plataforma al público hay que
# publicar los textos y cambiar estas dos constantes.
VERSION_TERMINOS = "pendiente"
VERSION_DATOS = "pendiente"

DIAS_PAPELERA = 30
MODELOS = {"alumno": Alumno, "empresa": Empresa, "facultad": Facultad}


def registrar_aceptaciones(db: Session, tipo: str, usuario_id: int, analisis_cv: bool = False) -> None:
    """Guarda las aceptaciones del registro. `analisis_cv`: el rookee aceptó que
    la IA leyera su CV antes de crear la cuenta ("Completar con mi CV").
    No hace commit."""
    db.add(AceptacionLegal(usuario_tipo=tipo, usuario_id=usuario_id, documento="terminos", version=VERSION_TERMINOS))
    db.add(AceptacionLegal(usuario_tipo=tipo, usuario_id=usuario_id, documento="datos", version=VERSION_DATOS))
    if analisis_cv:
        db.add(AceptacionLegal(usuario_tipo=tipo, usuario_id=usuario_id, documento="analisis_cv", version=VERSION_DATOS))


# ------------------------------------------------------ recuperar contraseña --

ROTULO_CUENTA = {"alumno": "de rookee", "empresa": "de empresa", "facultad": "de facultad"}
MINUTOS_LINK_CONTRASENA = 60


def _huella(password_hash: str | None) -> str:
    """Va en el token: al cambiar la contraseña, el link deja de valer. Por eso
    se puede usar una sola vez, sin guardar nada en la base. (Una persona de
    una empresa que solo entra con Google no tiene contraseña todavía.)"""
    return hashlib.sha256((password_hash or "sin-contrasena").encode()).hexdigest()[:16]


def token_contrasena(tipo: str, usuario) -> str:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    return jwt.encode({
        "tipo": "recuperar_contrasena", "d": tipo, "i": usuario.id, "h": _huella(usuario.password_hash),
        "exp": datetime.now(timezone.utc) + timedelta(minutes=MINUTOS_LINK_CONTRASENA),
    }, SECRET_KEY, algorithm=ALGORITHM)


# Quién tiene la contraseña: en una empresa o facultad, cada persona del
# equipo (Rondas 97 y 101).
MODELOS_CONTRASENA = {"alumno": Alumno, "empresa": UsuarioEmpresa, "facultad": UsuarioFacultad}


def _suspendida(tipo: str, usuario) -> bool:
    if tipo in ("empresa", "facultad"):
        return bool(usuario.cuenta.suspendido) or usuario.aceptado_en is None or not usuario.password_hash and not usuario.google_sub
    return bool(usuario.suspendido)


def mails_recuperar_contrasena(db: Session, email: str) -> list[tuple]:
    """Argumentos de `_mandar`, uno por cuenta con ese email (el mismo email puede
    tener cuenta en más de un rol). Una cuenta en la papelera también puede
    recuperar la contraseña: es lo que le permite volver a entrar."""
    mails = []
    for tipo, modelo in MODELOS_CONTRASENA.items():
        usuario = db.query(modelo).filter(func.lower(modelo.email) == email.lower()).first()
        if usuario and not _suspendida(tipo, usuario):
            mails.append((
                usuario.email, "Recuperá tu contraseña de rookee",
                f"Pediste cambiar la contraseña de tu cuenta {ROTULO_CUENTA[tipo]}. "
                f"El link vale por {MINUTOS_LINK_CONTRASENA} minutos y se puede usar una sola vez.\n\n"
                "Si no lo pediste, ignorá este mail: tu contraseña no cambia.",
                ("Elegir una contraseña nueva", url_frontend(f"/nueva-contrasena?t={token_contrasena(tipo, usuario)}")),
            ))
    return mails


def cambiar_contrasena(db: Session, token: str, password: str):
    """Devuelve el email de la cuenta, o None si el link no vale."""
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        p = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    modelo = MODELOS_CONTRASENA.get(p.get("d"))
    if p.get("tipo") != "recuperar_contrasena" or not modelo:
        return None
    usuario = db.query(modelo).filter(modelo.id == p.get("i")).first()
    if not usuario or _suspendida(p.get("d"), usuario) or _huella(usuario.password_hash) != p.get("h"):
        return None
    usuario.password_hash = hashear_password(password)
    db.commit()
    return usuario.email


# ---------------------------------------------------------------- papelera --

def fecha_borrado(eliminada_en: datetime) -> datetime:
    if eliminada_en.tzinfo is None:
        eliminada_en = eliminada_en.replace(tzinfo=timezone.utc)
    return eliminada_en + timedelta(days=DIAS_PAPELERA)


def fecha_borrado_texto(eliminada_en: datetime) -> str:
    return (fecha_borrado(eliminada_en) - timedelta(hours=3)).strftime("%d/%m/%Y")


def token_borrado(tipo: str, usuario) -> str:
    """Link del mail. Sirve solo para esta estadía en la papelera: si la cuenta
    se recupera y se vuelve a dar de baja, el link anterior deja de valer."""
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    return jwt.encode({
        "tipo": "borrado_cuenta", "d": tipo, "i": usuario.id, "e": usuario.eliminada_en.isoformat(),
        "exp": fecha_borrado(usuario.eliminada_en) + timedelta(days=1),
    }, SECRET_KEY, algorithm=ALGORITHM)


def cuenta_de_token(db: Session, token: str):
    """(tipo, usuario) si el token vale y la cuenta sigue en la papelera."""
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        p = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    modelo = MODELOS.get(p.get("d"))
    if p.get("tipo") != "borrado_cuenta" or not modelo:
        return None
    usuario = db.query(modelo).filter(modelo.id == p.get("i")).first()
    if not usuario or not usuario.eliminada_en or usuario.eliminada_en.isoformat() != p.get("e"):
        return None
    return p["d"], usuario


def _liberar_postulaciones(db: Session, facultad: Facultad) -> list:
    """Una facultad en la papelera no puede resolver postulaciones: se aprueban
    las pendientes, igual que al apagar la mediación, para no dejar a sus
    rookees esperando (ver configurar_mediacion en app/routers/facultades.py)."""
    pendientes = db.query(InteraccionMatch).filter(
        InteraccionMatch.mediacion_facultad_id == facultad.id,
        InteraccionMatch.estado_mediacion == planes.MEDIACION_PENDIENTE,
    ).all()
    ahora = datetime.now(timezone.utc)
    for i in pendientes:
        i.estado_mediacion = planes.MEDIACION_APROBADA
        i.mediacion_fecha = ahora
    mails = []
    for i in pendientes:
        mails += avisos.interes_nuevo(db, i.oferta, i.alumno, commit=False)
        mails += avisos.postulacion_decidida(db, i, facultad, aprobada=True, commit=False)
    return mails


def mover_a_papelera(db: Session, tipo: str, usuario) -> tuple[str, list]:
    """Devuelve el código de la baja y los avisos a mandar a otros usuarios."""
    ahora = datetime.now(timezone.utc)
    usuario.eliminada_en = ahora
    mails = []
    if tipo == "empresa":
        activas = [o for o in usuario.ofertas if o.estado == EstadoOferta.ACTIVA]
        for o in activas:
            o.estado = EstadoOferta.PAUSADA
            o.fecha_ultimo_cambio_estado = ahora
        usuario.ofertas_pausadas_papelera = ",".join(str(o.id) for o in activas) or None
    elif tipo == "facultad":
        mails = _liberar_postulaciones(db, usuario)
    codigo = "BAJA-" + secrets.token_hex(4).upper()
    db.add(BajaCuenta(codigo=codigo, usuario_tipo=tipo, usuario_id=usuario.id))
    db.commit()
    db.refresh(usuario)
    return codigo, mails


def _mandar(email: str, asunto: str, cuerpo: str, boton=None) -> None:
    try:
        enviar_email(email, asunto, cuerpo, boton=boton)
    except Exception as e:
        print(f"[baja de cuenta] no se pudo mandar el mail \"{asunto}\": {e}")


def avisar_papelera(tipo: str, usuario, codigo: str) -> tuple:
    """Argumentos de `_mandar`, para que el router lo mande en background."""
    hasta = fecha_borrado_texto(usuario.eliminada_en)
    return (
        usuario.email, "Tu cuenta de rookee se va a eliminar",
        f"Recibimos tu pedido y tu cuenta quedó en la papelera. Nadie puede verla, y se va a borrar el {hasta}.\n\n"
        f"Si te arrepentiste, iniciá sesión antes de esa fecha en {url_frontend('/ingresar')} y la recuperás tal como estaba.\n\n"
        "Si querés borrarla ahora, sin esperar, usá el botón de abajo.\n\n"
        f"Código de la baja: {codigo}\n\nSi no pediste esta baja, iniciá sesión y cambiá tu contraseña.",
        ("Eliminar mi cuenta definitivamente", url_frontend(f"/eliminar-cuenta?t={token_borrado(tipo, usuario)}")),
    )


def restaurar_si_en_papelera(db: Session, tipo: str, user_id: int) -> None:
    """Se llama recién cuando se entrega una sesión (después del MFA, si lo hay)."""
    modelo = MODELOS.get(tipo)
    if not modelo:
        return
    usuario = db.query(modelo).filter(modelo.id == user_id, modelo.eliminada_en.isnot(None)).first()
    if not usuario:
        return
    usuario.eliminada_en = None
    if tipo == "empresa":
        ids = [int(i) for i in (usuario.ofertas_pausadas_papelera or "").split(",") if i]
        ahora = datetime.now(timezone.utc)
        for o in usuario.ofertas:
            if o.id in ids and o.estado == EstadoOferta.PAUSADA:
                o.estado = EstadoOferta.ACTIVA
                o.fecha_ultimo_cambio_estado = ahora
        usuario.ofertas_pausadas_papelera = None
    db.commit()
    threading.Thread(target=_mandar, daemon=True, args=(
        usuario.email, "Recuperaste tu cuenta de rookee",
        "Iniciaste sesión, así que tu cuenta salió de la papelera y ya no se va a eliminar. "
        "Si no fuiste vos, cambiá tu contraseña.",
    )).start()


def purgar_papelera(db: Session) -> int:
    """Tarea diaria: borra las cuentas que cumplieron el plazo."""
    limite = datetime.now(timezone.utc) - timedelta(days=DIAS_PAPELERA)
    borradas = 0
    for tipo, modelo in MODELOS.items():
        for usuario in db.query(modelo).filter(modelo.eliminada_en.isnot(None), modelo.eliminada_en <= limite).all():
            email = usuario.email
            try:
                eliminar_cuenta(db, tipo, usuario)
            except Exception as e:
                db.rollback()
                print(f"[papelera] no se pudo borrar {tipo} {usuario.id}: {e}")
                continue
            borradas += 1
            avisar_borrado(email)
    return borradas


# Altas de rookees que nunca confirmaron el email (2026-12-02): no tienen
# sesión ni las ven empresas ni facultades, y a los 30 días se borran. Las de
# antes de esa regla cuentan desde el día que empezó, no desde su registro.
DIAS_ALTA_SIN_CONFIRMAR = 30
INICIO_REGLA_CONFIRMAR = datetime(2026, 12, 2, tzinfo=timezone.utc)


def purgar_altas_sin_confirmar(db: Session) -> int:
    """Tarea diaria. Sin mail: el email nunca se confirmó (puede no ser suyo)."""
    from app.models.alumnos import Alumno
    limite = datetime.now(timezone.utc) - timedelta(days=DIAS_ALTA_SIN_CONFIRMAR)
    if limite < INICIO_REGLA_CONFIRMAR:
        return 0
    borradas = 0
    for alumno in db.query(Alumno).filter(Alumno.email_verificado.is_(False), Alumno.fecha_registro <= limite).all():
        try:
            eliminar_cuenta(db, "alumno", alumno)
        except Exception as e:
            db.rollback()
            print(f"[altas sin confirmar] no se pudo borrar el rookee {alumno.id}: {e}")
            continue
        borradas += 1
    return borradas


def avisar_borrado(email: str) -> None:
    _mandar(email, "Tu cuenta de rookee fue eliminada", "Tu cuenta y sus datos ya se borraron definitivamente.")


# ----------------------------------------------------------- borrado real --

def _rutas_de_archivos(db: Session, tipo: str, usuario_id: int) -> list[str]:
    rutas: list[str | None] = []
    if tipo == "alumno":
        for modelo in (ArchivoCV, ArchivoFoto, ArchivoCertificado, ArchivoConstancia):
            rutas += [r for (r,) in db.query(modelo.ruta_archivo).filter(modelo.alumno_id == usuario_id)]
        rutas += [r for (r,) in db.query(CVGenerado.ruta_pdf).filter(CVGenerado.alumno_id == usuario_id)]
    elif tipo == "empresa":
        rutas += [r for (r,) in db.query(ArchivoLogo.ruta_archivo).filter(ArchivoLogo.empresa_id == usuario_id)]
        rutas += [r for (r,) in db.query(ImagenEmpresa.ruta_archivo).filter(ImagenEmpresa.empresa_id == usuario_id)]
        from app.models.empresas import DocumentoVerificacionEmpresa
        rutas += [r for (r,) in db.query(DocumentoVerificacionEmpresa.ruta_archivo).filter(DocumentoVerificacionEmpresa.empresa_id == usuario_id)]
    elif tipo == "facultad":
        rutas += [r for (r,) in db.query(ArchivoLogoFacultad.ruta_archivo).filter(ArchivoLogoFacultad.facultad_id == usuario_id)]
    # Los adjuntos de sus conversaciones se van junto con ellas (CASCADE).
    if tipo in ("alumno", "empresa"):
        columna = Conversacion.alumno_id if tipo == "alumno" else Conversacion.empresa_id
        rutas += [
            r for (r,) in db.query(MensajeChat.archivo_url)
            .join(Conversacion, Conversacion.id == MensajeChat.conversacion_id)
            .filter(columna == usuario_id, MensajeChat.archivo_url.isnot(None))
        ]
    return [r for r in rutas if r]


def _borrar_archivos(rutas: list[str]) -> None:
    """Borra del disco solo lo que esté dentro de una carpeta `uploads_*`. Un
    archivo que no se pudo borrar no deshace la baja, pero queda en el log."""
    base = os.path.realpath(DIRECTORIO_BASE)
    for ruta in rutas:
        real = os.path.realpath(ruta if os.path.isabs(ruta) else os.path.join(base, ruta))
        if not real.startswith(base + os.sep) or not os.path.basename(os.path.dirname(real)).startswith("uploads_"):
            print(f"[baja de cuenta] ruta fuera de las carpetas de archivos, no se borra: {real}")
            continue
        try:
            os.remove(real)
        except FileNotFoundError:
            pass
        except OSError as e:
            print(f"[baja de cuenta] no se pudo borrar {real}: {e}")


def eliminar_cuenta(db: Session, tipo: str, usuario) -> None:
    """Borra la cuenta y todo lo que cuelga de ella (irreversible).
    `AceptacionLegal` y `BajaCuenta` quedan a propósito (ver los modelos)."""
    usuario_id = usuario.id
    rutas = _rutas_de_archivos(db, tipo, usuario_id)
    if tipo not in ("empresa", "facultad"):
        # En las cuentas con equipo el MFA es de cada persona (abajo): borrar
        # por el id de la cuenta podía llevarse el de otra persona con ese id.
        db.query(MfaUsuario).filter(MfaUsuario.tipo == tipo, MfaUsuario.user_id == usuario_id).delete()
    if tipo in ("empresa", "facultad"):
        # En una empresa o facultad el MFA es de cada persona del equipo
        # (Rondas 97 y 101). Avisos, preferencias y guías también son de cada
        # persona; los ajustes de la empresa van con CUENTA_EMPRESA + empresa.id.
        from app.services.avisos import CUENTA_EMPRESA
        if tipo == "empresa":
            from app.services.equipo import borrar_lo_personal
        else:
            from app.services.equipo_facultad import borrar_lo_personal
        ids = [u.id for u in usuario.usuarios]
        if ids:
            db.query(MfaUsuario).filter(MfaUsuario.tipo == tipo, MfaUsuario.user_id.in_(ids)).delete(synchronize_session=False)
            borrar_lo_personal(db, ids)
        if tipo == "empresa":
            db.query(PreferenciaAviso).filter(
                PreferenciaAviso.destinatario_tipo == CUENTA_EMPRESA, PreferenciaAviso.destinatario_id == usuario_id,
            ).delete()
    else:
        db.query(Aviso).filter(Aviso.destinatario_tipo == tipo, Aviso.destinatario_id == usuario_id).delete()
        db.query(PreferenciaAviso).filter(
            PreferenciaAviso.destinatario_tipo == tipo, PreferenciaAviso.destinatario_id == usuario_id,
        ).delete()
        db.query(GuiaVista).filter(GuiaVista.usuario_tipo == tipo, GuiaVista.usuario_id == usuario_id).delete()
    db.query(RegistroAdmin).filter(RegistroAdmin.cuenta_tipo == tipo, RegistroAdmin.cuenta_id == usuario_id).delete()
    from app.routers.comentarios import rutas_de_cuenta
    rutas += rutas_de_cuenta(db, tipo, usuario_id)
    db.delete(usuario)
    db.commit()
    _borrar_archivos(rutas)
