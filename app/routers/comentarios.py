"""Botón flotante de comentarios (2026-11-27): rookees, empresas y facultades
cargan un error o una sugerencia, con hasta 3 capturas de pantalla, desde
cualquier pantalla de su panel (`BotonComentarios.js`). Le llega un aviso al
admin (categoría `comentarios`), que los revisa en la sección "Comentarios"
del panel admin (`ComentariosAdmin.js`). Ver app/models/comentarios.py."""
import os
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.admin_auth import verificar_admin
from app.almacenamiento import carpeta
from app.database import get_db
from app.models.comentarios import CapturaComentario, ComentarioUsuario
from app.rate_limit import limitar
from app.routers.avisos import Usuario, usuario_actual
from app.services import avisos

router = APIRouter(tags=["Comentarios"])

DIRECTORIO_CAPTURAS = carpeta("uploads_comentarios")
os.makedirs(DIRECTORIO_CAPTURAS, exist_ok=True)

TIPOS = {"error": "Error", "sugerencia": "Sugerencia", "otro": "Otro"}
ESTADOS = ("nuevo", "visto", "resuelto")
ROLES = {"alumno": "Rookee", "empresa": "Empresa", "facultad": "Facultad"}
MAX_CAPTURAS = 3
TAMANO_MAXIMO_CAPTURA = 6 * 1024 * 1024
POR_PAGINA = 25


def _formato_imagen(contenido: bytes) -> tuple[str, str] | None:
    """(content type, extensión) mirando los primeros bytes, no lo que dice el navegador."""
    if contenido.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if contenido.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if contenido[:4] == b"RIFF" and contenido[8:12] == b"WEBP":
        return "image/webp", ".webp"
    return None


def _quien(db: Session, u: Usuario) -> str:
    if u.tipo == "alumno":
        from app.models.alumnos import Alumno
        a = db.get(Alumno, u.id)
        return " ".join(p for p in (a.nombre, a.apellido) if p) if a else ""
    if u.tipo == "empresa":
        from app.models.empresas import UsuarioEmpresa
        p = db.get(UsuarioEmpresa, u.id)
        if not p:
            return ""
        persona = " ".join(x for x in (p.nombre, p.apellido) if x)
        empresa = p.empresa.nombre_comercial or p.empresa.razon_social
        return f"{persona} ({empresa})" if persona else empresa
    from app.models.facultades import UsuarioFacultad
    p = db.get(UsuarioFacultad, u.id)
    if not p:
        return ""
    persona = " ".join(x for x in (p.nombre, p.apellido) if x)
    return f"{persona} ({p.facultad.nombre})" if persona else p.facultad.nombre


@router.post("/comentarios", status_code=201)
def crear_comentario(
    request: Request,
    background_tasks: BackgroundTasks,
    tipo: str = Form(...),
    texto: str = Form(..., max_length=4000),
    pantalla: str | None = Form(None, max_length=500),
    tamano_pantalla: str | None = Form(None, max_length=30),
    capturas: list[UploadFile] = File(default=[]),
    u: Usuario = Depends(usuario_actual),
    db: Session = Depends(get_db),
):
    if u.tipo not in ROLES:
        raise HTTPException(status_code=403, detail="Esta función es para rookees, empresas y facultades.")
    limitar(request, "comentarios", maximo=20, ventana_seg=3600, extra=f"{u.tipo}:{u.id}")
    if tipo not in TIPOS:
        raise HTTPException(status_code=400, detail="Elegí si es un error, una sugerencia u otra cosa.")
    texto = texto.strip()
    if not texto:
        raise HTTPException(status_code=400, detail="Contanos qué pasó o qué cambiarías.")
    capturas = [c for c in capturas if c and c.filename]
    if len(capturas) > MAX_CAPTURAS:
        raise HTTPException(status_code=400, detail=f"Podés sumar hasta {MAX_CAPTURAS} capturas.")

    archivos = []
    for c in capturas:
        contenido = c.file.read()
        if len(contenido) > TAMANO_MAXIMO_CAPTURA:
            raise HTTPException(status_code=400, detail="Cada captura puede pesar hasta 6 MB.")
        formato = _formato_imagen(contenido)
        if not formato:
            raise HTTPException(status_code=400, detail="Las capturas tienen que ser imágenes PNG, JPG o WEBP.")
        archivos.append((contenido, *formato))

    comentario = ComentarioUsuario(
        cuenta_tipo=u.tipo, cuenta_id=u.cuenta_id or u.id,
        persona_id=u.id if u.tipo in ("empresa", "facultad") else None,
        nombre=_quien(db, u)[:200] or None, email=u.email,
        tipo=tipo, texto=texto, pantalla=(pantalla or "").strip()[:500] or None,
        navegador=(request.headers.get("user-agent") or "")[:300] or None,
        tamano_pantalla=(tamano_pantalla or "").strip()[:30] or None,
    )
    db.add(comentario)
    guardados = []
    try:
        for contenido, content_type, extension in archivos:
            ruta = os.path.join(DIRECTORIO_CAPTURAS, f"{uuid.uuid4().hex}{extension}")
            with open(ruta, "wb") as f:
                f.write(contenido)
            guardados.append(ruta)
            comentario.capturas.append(CapturaComentario(ruta_archivo=ruta, tipo_contenido=content_type))
        db.commit()
    except Exception:
        db.rollback()
        for ruta in guardados:
            try:
                os.remove(ruta)
            except OSError:
                pass
        raise

    resumen = texto if len(texto) <= 140 else texto[:137].rstrip() + "…"
    avisos.avisar_admins(
        db, background_tasks, "comentarios",
        f"{TIPOS[tipo]} de {comentario.nombre or ROLES[u.tipo].lower()}", resumen,
        f"/panel-admin?seccion=comentarios&ver={comentario.id}",
    )
    return {"id": comentario.id}


def rutas_de_cuenta(db: Session, tipo: str, cuenta_id: int) -> list[str]:
    """Para `eliminar_cuenta`: borra los comentarios de la cuenta y devuelve
    las rutas de sus capturas, que se borran del disco después del commit."""
    comentarios = db.query(ComentarioUsuario).filter(
        ComentarioUsuario.cuenta_tipo == tipo, ComentarioUsuario.cuenta_id == cuenta_id,
    ).all()
    rutas = [c.ruta_archivo for com in comentarios for c in com.capturas]
    for com in comentarios:
        db.delete(com)
    return rutas


# --------------------------------------------------------------- admin --

admin_router = APIRouter(prefix="/admin/comentarios", tags=["Admin — Comentarios"],
                         dependencies=[Depends(verificar_admin)])


def _iso(d):
    return d.isoformat() if d else None


def _fila(c: ComentarioUsuario) -> dict:
    return {
        "id": c.id, "cuenta_tipo": c.cuenta_tipo, "cuenta_id": c.cuenta_id, "nombre": c.nombre, "email": c.email,
        "tipo": c.tipo, "texto": c.texto, "pantalla": c.pantalla, "navegador": c.navegador,
        "tamano_pantalla": c.tamano_pantalla, "estado": c.estado, "nota_admin": c.nota_admin,
        "creado_en": _iso(c.creado_en), "resuelto_en": _iso(c.resuelto_en),
        "capturas": [k.id for k in c.capturas],
    }


@admin_router.get("")
def listar(estado: str = "", tipo: str = "", rol: str = "", pagina: int = Query(1, ge=1),
           db: Session = Depends(get_db)):
    q = db.query(ComentarioUsuario)
    if estado == "pendientes":
        q = q.filter(ComentarioUsuario.estado != "resuelto")
    elif estado in ESTADOS:
        q = q.filter(ComentarioUsuario.estado == estado)
    if tipo in TIPOS:
        q = q.filter(ComentarioUsuario.tipo == tipo)
    if rol in ROLES:
        q = q.filter(ComentarioUsuario.cuenta_tipo == rol)
    total = q.count()
    filas = q.order_by(ComentarioUsuario.id.desc()).offset((pagina - 1) * POR_PAGINA).limit(POR_PAGINA).all()
    nuevos = db.query(ComentarioUsuario.id).filter(ComentarioUsuario.estado == "nuevo").count()
    return {"total": total, "por_pagina": POR_PAGINA, "nuevos": nuevos, "items": [_fila(c) for c in filas]}


@admin_router.get("/{comentario_id}")
def ver(comentario_id: int, db: Session = Depends(get_db)):
    c = db.get(ComentarioUsuario, comentario_id)
    if not c:
        raise HTTPException(status_code=404, detail="Comentario no encontrado.")
    return _fila(c)


class CambioComentario(BaseModel):
    estado: str | None = None
    nota_admin: str | None = Field(None, max_length=1000)


@admin_router.put("/{comentario_id}")
def cambiar(comentario_id: int, datos: CambioComentario, db: Session = Depends(get_db)):
    c = db.get(ComentarioUsuario, comentario_id)
    if not c:
        raise HTTPException(status_code=404, detail="Comentario no encontrado.")
    if datos.estado is not None:
        if datos.estado not in ESTADOS:
            raise HTTPException(status_code=400, detail="Estado inválido.")
        c.estado = datos.estado
        c.resuelto_en = datetime.now(timezone.utc) if datos.estado == "resuelto" else None
    if datos.nota_admin is not None:
        c.nota_admin = datos.nota_admin.strip() or None
    db.commit()
    return _fila(c)


@admin_router.delete("/{comentario_id}", status_code=204)
def borrar(comentario_id: int, db: Session = Depends(get_db)):
    from app.services.cuenta import _borrar_archivos
    c = db.get(ComentarioUsuario, comentario_id)
    if not c:
        raise HTTPException(status_code=404, detail="Comentario no encontrado.")
    rutas = [k.ruta_archivo for k in c.capturas]
    db.delete(c)
    db.commit()
    _borrar_archivos(rutas)


@admin_router.get("/capturas/{captura_id}")
def ver_captura(captura_id: int, db: Session = Depends(get_db)):
    k = db.get(CapturaComentario, captura_id)
    if not k or not os.path.exists(k.ruta_archivo):
        raise HTTPException(status_code=404, detail="Captura no encontrada.")
    return FileResponse(k.ruta_archivo, media_type=k.tipo_contenido)
