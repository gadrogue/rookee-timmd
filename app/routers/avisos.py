"""API del centro de notificaciones (Ronda 70, 2026-11-04), común a los
cuatro roles: el tipo de usuario sale del token de sesión. Ver
app/services/avisos.py."""
from datetime import datetime, timezone
from html import escape

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth_jwt import _decodificar_token
from app.database import get_db
from app.models.avisos import Aviso
from app.services import avisos as av
from app.services.email import url_frontend

router = APIRouter(prefix="/avisos", tags=["Notificaciones"])

_oauth2 = OAuth2PasswordBearer(tokenUrl="/auth/login/alumno")


class Usuario(BaseModel):
    """`id` es dueño de los avisos, las preferencias y las guías: en una
    empresa o facultad, la PERSONA del equipo (Rondas 98 y 101); `cuenta_id`
    es la empresa o la facultad."""
    tipo: str
    id: int
    email: str | None = None
    cuenta_id: int | None = None
    admin: bool = True  # en una empresa o facultad, si la persona es administradora


def usuario_actual(token: str = Depends(_oauth2), db: Session = Depends(get_db)) -> Usuario:
    payload = _decodificar_token(token)
    tipo = payload.get("tipo")
    if tipo not in av.CATALOGO:
        raise HTTPException(status_code=403, detail="Sesión inválida.")
    id_ = int(payload["sub"])
    cuenta_id, admin = id_, True
    if tipo == "empresa":
        from app.models.empresas import UsuarioEmpresa
        uid = int(payload["uid"]) if payload.get("uid") else None
        u = db.get(UsuarioEmpresa, uid) if uid else None
        if not u or u.empresa_id != id_ or u.aceptado_en is None:
            raise HTTPException(status_code=401, detail="Tu sesión venció. Volvé a iniciar sesión.")
        id_, admin = u.id, u.es_admin
    elif tipo == "facultad":
        from app.models.facultades import UsuarioFacultad
        uid = int(payload["uid"]) if payload.get("uid") else None
        u = db.get(UsuarioFacultad, uid) if uid else None
        if not u or u.facultad_id != id_ or u.aceptado_en is None:
            raise HTTPException(status_code=401, detail="Tu sesión venció. Volvé a iniciar sesión.")
        id_, admin = u.id, u.es_admin
    d = av._destinatarios(db, tipo, [id_]).get(id_)
    if not d or not d.activo:
        raise HTTPException(status_code=401, detail="Tu cuenta está suspendida o no existe.")
    # Email al que llegan los mails (el del alumno solo si está verificado).
    return Usuario(tipo=tipo, id=id_, email=d.email, cuenta_id=cuenta_id, admin=admin)


def _prefs(db: Session, u: Usuario) -> dict:
    en_equipo = True
    if u.tipo == "empresa":
        en_equipo = len(av.personas_de_empresas(db, [u.cuenta_id])) > 1
    return {"email": u.email, **av.preferencias(db, u.tipo, u.id, cuenta_id=u.cuenta_id, puede_ajustes=u.admin,
                                                en_equipo=en_equipo)}


def _fila(a: Aviso) -> dict:
    return {
        "id": a.id, "categoria": a.categoria, "titulo": a.titulo, "texto": a.texto, "url": a.url,
        "leido": a.leido, "fecha": a.fecha_creacion.isoformat() if a.fecha_creacion else None,
    }


def _de(db: Session, u: Usuario):
    return db.query(Aviso).filter(Aviso.destinatario_tipo == u.tipo, Aviso.destinatario_id == u.id)


@router.get("")
def listar(antes_de: int | None = None, limite: int = Query(20, ge=1, le=50),
           u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    q = _de(db, u)
    if antes_de:
        q = q.filter(Aviso.id < antes_de)
    filas = q.order_by(Aviso.id.desc()).limit(limite + 1).all()
    return {
        "items": [_fila(a) for a in filas[:limite]],
        "hay_mas": len(filas) > limite,
        "no_leidos": _de(db, u).filter(Aviso.leido == False).count(),  # noqa: E712
    }


@router.get("/no-leidos")
def no_leidos(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return {"no_leidos": _de(db, u).filter(Aviso.leido == False).count()}  # noqa: E712


@router.post("/{aviso_id}/leer")
def leer(aviso_id: int, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    a = _de(db, u).filter(Aviso.id == aviso_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Aviso no encontrado.")
    if not a.leido:
        a.leido, a.fecha_lectura = True, datetime.now(timezone.utc)
        db.commit()
    return _fila(a)


@router.post("/leer-todos")
def leer_todos(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    n = _de(db, u).filter(Aviso.leido == False).update(  # noqa: E712
        {"leido": True, "fecha_lectura": datetime.now(timezone.utc)}, synchronize_session=False,
    )
    db.commit()
    return {"marcados": n}


@router.get("/preferencias")
def ver_preferencias(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return _prefs(db, u)


class CambioPreferencia(BaseModel):
    clave: str
    valor: str | bool


@router.put("/preferencias")
def cambiar_preferencia(datos: CambioPreferencia, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if av._ajuste(u.tipo, datos.clave) and not u.admin:
        raise HTTPException(status_code=403, detail="Este ajuste es de toda la empresa: lo cambia un administrador.")
    try:
        av.guardar_preferencia(db, u.tipo, u.id, datos.clave, datos.valor, cuenta_id=u.cuenta_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return _prefs(db, u)


# --- Baja con un click desde el mail (sin iniciar sesión) -------------------
# GET muestra una confirmación (los antivirus de correo abren los links, así
# que un GET no puede dar de baja solo); POST aplica — es también el que usa
# Gmail/Outlook con la cabecera List-Unsubscribe-Post.

def _pagina(titulo: str, texto: str, form_token: str | None = None, tipo: str | None = None) -> HTMLResponse:
    form = ""
    if form_token:
        form = (
            f'<form method="post" action="?t={escape(form_token, quote=True)}">'
            '<button type="submit" style="margin-top:18px;padding:12px 26px;border:0;border-radius:999px;'
            'background:#1f4e8c;color:#fff;font-size:15px;font-weight:bold;cursor:pointer">Dejar de recibirlo</button></form>'
        )
    ajustes = ""
    if tipo:
        ajustes = (f'<p style="margin-top:22px;font-size:14px"><a href="{escape(url_frontend(av.RUTA_AJUSTES[tipo]), quote=True)}" '
                   'style="color:#1f4e8c">Configurar todas mis notificaciones</a></p>')
    return HTMLResponse(
        '<!doctype html><html lang="es"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>rookee</title></head>'
        '<body style="margin:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif;color:#1a2233">'
        '<div style="max-width:480px;margin:60px auto;padding:32px 28px;background:#fff;border:1px solid #e3e8ee;border-radius:14px">'
        f'<img src="{escape(url_frontend("/rookee-logo-mail.png"), quote=True)}" alt="rookee" width="140" style="display:block;margin-bottom:22px">'
        f'<h1 style="font-size:20px;margin:0 0 10px">{escape(titulo)}</h1><p style="margin:0;line-height:1.5">{escape(texto)}</p>'
        f"{form}{ajustes}</div></body></html>"
    )


@router.get("/baja", response_class=HTMLResponse, include_in_schema=False)
def baja_confirmar(t: str = ""):
    datos = av.leer_token_baja(t)
    if not datos:
        return _pagina("El link no es válido", "Podés cambiar tus notificaciones desde rookee.")
    tipo, _id, clave = datos
    cat = av.categoria(tipo, clave)
    return _pagina("¿Dejar de recibir este aviso?", f"No te vamos a mandar más mails de \"{cat.titulo}\". "
                   "Lo vas a seguir viendo en la campanita de rookee.", form_token=t, tipo=tipo)


@router.post("/baja", response_class=HTMLResponse, include_in_schema=False)
def baja_aplicar(t: str = "", db: Session = Depends(get_db)):
    datos = av.leer_token_baja(t)
    if not datos:
        return _pagina("El link no es válido", "Podés cambiar tus notificaciones desde rookee.")
    tipo, id_, clave = datos
    cat = av.categoria(tipo, clave)
    if not cat.fija:
        av.guardar_preferencia(db, tipo, id_, clave, av.NUNCA)
    return _pagina("Listo", f"Ya no vas a recibir mails de \"{cat.titulo}\".", tipo=tipo)
