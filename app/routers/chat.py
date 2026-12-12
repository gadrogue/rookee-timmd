import os
from app.almacenamiento import carpeta
import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from app.database import get_db
from app.auth_jwt import get_alumno_actual, get_empresa_actual
from app.models.alumnos import Alumno
from app.models.empresas import Empresa, OfertaPasantia
from app.schemas.chat import (
    IniciarConversacionInput, EnviarMensajeInput, MensajeOutput, ConversacionResumen,
    AlumnoPerfilPublicoOutput, EmpresaPerfilPublicoOutput, ReportarConversacionInput,
    ContactarVariosInput, ReenviarMensajeInput, EditarMensajeInput,
)
from app.services import chat as chat_service
from app.services import matching as matching_service
from app.services import avisos
from app.services import planes, postulaciones
from app.models.chat import Conversacion, MensajeChat
from app.models.carpetas import ShortlistOferta
from app.rate_limit import limitar
from app.models.enums import EstadoBusqueda, EstadoOferta

# Directorio de adjuntos del chat (2026-08-23, "Sugerencias adicionales" del
# roadmap) — mismo patrón que DIRECTORIO_CVS/DIRECTORIO_FOTOS/
# DIRECTORIO_CERTIFICADOS en app/routers/alumnos.py: carpeta en la raíz del
# repo, gitignored (ver .gitignore).
DIRECTORIO_ADJUNTOS_CHAT = carpeta("uploads_mensajes_chat")
TAMANO_MAXIMO_ADJUNTO_BYTES = 5 * 1024 * 1024  # 5 MB, mismo tope que ArchivoCV/ArchivoCertificado (confirmado con Gonzalo vía AskUserQuestion).
EXTENSIONES_ADJUNTO_PERMITIDAS = (".pdf", ".jpg", ".jpeg", ".png")
CONTENT_TYPES_ADJUNTO_PERMITIDOS = {"application/pdf", "image/jpeg", "image/png"}

# Chat entre empresa y alumno — ver claude/diseno-chat-empresa-alumno.md.
#
# A diferencia del resto del proyecto (un router por rol: alumnos.py /
# empresas.py), acá conviene un router propio con endpoints espejados por
# rol: la lógica es la misma de los dos lados (un hilo de mensajes entre
# dos partes) y separarla en dos archivos hubiera duplicado todo. Cada
# endpoint sigue exigiendo el token del rol que corresponde (get_alumno_actual
# / get_empresa_actual, igual que en cualquier otro router), simplemente
# viven juntos acá en vez de mezclados dentro de los dos archivos gigantes
# que ya existen.
router = APIRouter(prefix="/chat", tags=["Chat"])

MENSAJE_CHAT_PREMIUM = "El chat con rookees es de las búsquedas pagas."


def get_empresa_premium(empresa: Empresa = Depends(get_empresa_actual)) -> Empresa:
    """Plan tradicional (2026-10-28, ver app/services/planes.py): la empresa
    no usa el chat — ni conversaciones nuevas ni las que ya tenía. Las
    restringidas por una facultad (premium) siguen usándolo, salvo con los
    estudiantes de esa facultad (ver _chequear_par_premium)."""
    # Ronda 87: premium mientras tenga una búsqueda paga vigente, y 7 días más
    # para seguir con las conversaciones que ya tenía (empezar una nueva exige
    # premium sin gracia, ver iniciar_o_abrir_conversacion y contactar_varios).
    if not planes.cuenta_premium(empresa, con_gracia=True):
        raise HTTPException(status_code=403, detail=MENSAJE_CHAT_PREMIUM)
    return empresa


def _vista(db: Session, empresa: Empresa) -> dict:
    """Cómo ve los mensajes la persona del equipo que mira (Ronda 98)."""
    from app.services.equipo import autoria
    yo = getattr(empresa, "usuario_actual", None)
    return {"autoria": autoria(db, empresa), "yo_id": yo.id if yo else None}


def _chequear_mensaje_propio(empresa: Empresa, mensaje, verbo: str) -> None:
    yo = getattr(empresa, "usuario_actual", None)
    if chat_service.de_otra_persona(mensaje, yo.id if yo else None):
        raise HTTPException(status_code=403, detail=f"Lo mandó {mensaje.autor_nombre}: solo esa persona lo puede {verbo}.")


def _chequear_par_premium(db: Session, conversacion) -> None:
    if not planes.chat_con(db, conversacion.empresa, conversacion.alumno):
        raise HTTPException(status_code=403, detail=MENSAJE_CHAT_PREMIUM)


def _chequear_contacto_nuevo(db: Session, empresa: Empresa, alumno: Alumno, oferta_id: int | None) -> None:
    """Empezar una conversación (2026-11-19): siempre desde una búsqueda propia
    y paga, con un rookee que la empresa ve en ESA búsqueda. Antes alcanzaba
    con que la cuenta fuera premium y se le podía escribir a cualquier rookee
    de la plataforma recorriendo ids. El resto (descartó la búsqueda, no está
    buscando) lo decide postulaciones.motivo_no_contactar."""
    if oferta_id is None:
        raise HTTPException(status_code=400, detail="Escribile desde una de tus búsquedas.")
    oferta = db.query(OfertaPasantia).filter(
        OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa.id,
    ).first()
    if oferta is None:
        raise HTTPException(status_code=404, detail="Búsqueda no encontrada.")
    # Sin gracia: los 7 días después de vencer son solo para seguir lo que ya había.
    if not planes.cuenta_premium(empresa) or not planes.busqueda_premium(oferta):
        raise HTTPException(status_code=403, detail=MENSAJE_CHAT_PREMIUM)
    resultado = planes.candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    item = next(
        (i for i in resultado["aplican"] + resultado.get("no_aplican", []) if i["alumno"].id == alumno.id), None,
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado para esta búsqueda.")
    if not item.get("plan_premium", True):
        raise HTTPException(status_code=403, detail=MENSAJE_CHAT_PREMIUM)
    motivo = postulaciones.motivo_no_contactar(db, empresa.id, alumno.id, oferta.id)
    if motivo:
        raise HTTPException(status_code=403, detail=motivo)


# ---------------------------------------------------------------- empresa --

@router.post("/empresa/con-alumno/{alumno_id}", response_model=ConversacionResumen, status_code=201)
def iniciar_o_abrir_conversacion(
    alumno_id: int, datos: IniciarConversacionInput,
    empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db),
):
    """Backend del botón "Contactar" en el detalle de un candidato. Si ya
    existe una conversación con ese alumno, la reabre (no crea una nueva).
    Abre el chat vacío: no hay mensaje predeterminado (2026-11-11).

    2026-10-28: el contacto directo es del plan premium (ver
    app/services/planes.py). En plan tradicional — o si la facultad del
    estudiante restringió a esta empresa — no se puede abrir una
    conversación nueva; las que ya existían se siguen usando."""
    alumno_destino = db.query(Alumno).filter(Alumno.id == alumno_id, Alumno.eliminada_en.is_(None)).first()
    if alumno_destino is None:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    ya_existe = db.query(Conversacion).filter(
        Conversacion.empresa_id == empresa.id, Conversacion.alumno_id == alumno_id,
    ).first() is not None
    if not ya_existe:
        _chequear_contacto_nuevo(db, empresa, alumno_destino, datos.oferta_id)
    try:
        conversacion, _es_nueva = chat_service.get_o_crear_conversacion(db, empresa, alumno_id, datos.oferta_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")

    return chat_service.resumen_conversacion(db, conversacion, "empresa")


@router.post("/empresa/ofertas/{oferta_id}/contactar-varios")
def contactar_varios(
    oferta_id: int, datos: ContactarVariosInput, request: Request, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db),
):
    """Un mismo mensaje para varios rookees preseleccionados de una búsqueda
    (2026-11-09). "{nombre}" se reemplaza por el nombre de pila de cada uno.
    Si ya había una conversación con ese rookee, el mensaje va ahí (una
    conversación por par, como siempre). Solo rookees preseleccionados en
    esta búsqueda, para que no sirva para escribirle a cualquiera. Cada
    rookee se resuelve por separado: los que no se pueden contactar (par no
    premium, conversación bloqueada o cerrada) vuelven en `no_enviados` con
    el motivo, sin frenar al resto."""
    limitar(request, "chat-contactar-varios", maximo=20, ventana_seg=3600, extra=str(empresa.id))
    oferta = db.query(OfertaPasantia).filter(
        OfertaPasantia.id == oferta_id, OfertaPasantia.empresa_id == empresa.id,
    ).first()
    if oferta is None:
        raise HTTPException(status_code=404, detail="Búsqueda no encontrada.")
    preseleccionados = {
        fila.alumno_id for fila in db.query(ShortlistOferta.alumno_id).filter(
            ShortlistOferta.oferta_id == oferta.id, ShortlistOferta.alumno_id.in_(datos.alumno_ids),
        )
    }
    alumnos = {
        a.id: a for a in db.query(Alumno).filter(Alumno.id.in_(datos.alumno_ids), Alumno.eliminada_en.is_(None))
    }
    # El chat es de las búsquedas pagas: cuenta ESTA búsqueda, no otra de la
    # empresa (2026-11-19). Las conversaciones nuevas, además, sin los 7 días
    # de gracia.
    es_premium = planes.evaluador_premium(db, empresa, oferta)
    puede_empezar = planes.cuenta_premium(empresa)

    enviados, no_enviados = [], []
    for alumno_id in datos.alumno_ids:
        alumno = alumnos.get(alumno_id)
        if alumno is None or alumno_id not in preseleccionados:
            no_enviados.append({"alumno_id": alumno_id, "nombre": None, "motivo": "No está en la preselección de esta búsqueda."})
            continue
        nombre = f"{alumno.nombre} {alumno.apellido}"
        if not es_premium(alumno):
            motivo_plan = (
                "Su facultad no habilita el chat con tu empresa." if planes.busqueda_premium(oferta)
                else "El chat es de las búsquedas pagas."
            )
            no_enviados.append({"alumno_id": alumno_id, "nombre": nombre, "motivo": motivo_plan})
            continue
        ya_existe = db.query(Conversacion.id).filter(
            Conversacion.empresa_id == empresa.id, Conversacion.alumno_id == alumno_id,
        ).first() is not None
        if not ya_existe and not puede_empezar:
            no_enviados.append({"alumno_id": alumno_id, "nombre": nombre, "motivo": "Tu búsqueda paga venció: solo podés seguir las conversaciones que ya tenías."})
            continue
        motivo = None if ya_existe else postulaciones.motivo_no_contactar(db, empresa.id, alumno_id, oferta.id)
        if motivo:
            no_enviados.append({"alumno_id": alumno_id, "nombre": nombre, "motivo": motivo})
            continue
        conversacion, _ = chat_service.get_o_crear_conversacion(db, empresa, alumno_id, oferta.id)
        texto = chat_service.poner_nombre(datos.mensaje, alumno)
        try:
            chat_service.enviar_mensaje(db, conversacion, "empresa", texto)
        except chat_service.ConversacionBloqueadaError:
            no_enviados.append({"alumno_id": alumno_id, "nombre": nombre, "motivo": "La conversación está bloqueada o cerrada."})
            continue
        _avisar_mensaje_al_alumno(db, background_tasks, conversacion, empresa, texto)
        enviados.append({"alumno_id": alumno_id, "nombre": nombre, "conversacion_id": conversacion.id})

    if enviados:
        postulaciones.marcar_actividad(oferta)
        db.commit()
    return {"enviados": enviados, "no_enviados": no_enviados}


@router.get("/empresa/alumno/{alumno_id}/perfil", response_model=AlumnoPerfilPublicoOutput)
def ver_perfil_alumno_desde_chat(alumno_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Perfil completo del alumno — botón "👤 Ver perfil completo" en la
    tarjeta de un candidato ("Mis Ofertas"/"Históricas"), o el nombre del
    alumno dentro de un hilo de chat. Visible si ya existe una conversación
    con esta empresa, O si el alumno es candidato de alguna oferta ACTIVA de
    esta empresa (ver obtener_alumno_visible_para_empresa, 2026-08-15 —
    antes solo dependía del chat).

    Incluye `ofertas_empresa`: las ofertas activas de ESTA empresa a las que
    el alumno aplica hoy, para que la empresa las vea de un vistazo en el
    mismo perfil."""
    alumno = chat_service.obtener_alumno_visible_para_empresa(db, empresa, alumno_id)
    if not alumno:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    datos = AlumnoPerfilPublicoOutput.model_validate(alumno).model_dump()
    # El LinkedIn, solo si ya hubo contacto (ver postulaciones.linkedin_visible).
    if not postulaciones.linkedin_visible(
        alumno.id, postulaciones.alumnos_contactados(db, empresa.id),
        postulaciones.alumnos_con_conversacion(db, empresa.id),
    ):
        datos["linkedin_url"] = None
    ofertas = matching_service.ofertas_activas_que_aplica_en_empresa(db, alumno, empresa.id, para_empresa=True)
    if not planes.es_premium_con(db, empresa, alumno):
        ofertas = [dict(o, matcheabilidad=None) for o in ofertas]
    datos["ofertas_empresa"] = ofertas
    return datos


@router.get("/empresa/no-leidos")
def total_no_leidos_empresa(empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    """Total de mensajes sin leer, para el numerito de "Mensajes" en las
    páginas que no cargan la bandeja completa (detalle de oferta/candidato)."""
    if not planes.cuenta_premium(empresa, con_gracia=True):
        return {"total": 0}
    return {"total": chat_service.total_no_leidos(db, "empresa", empresa.id)}


@router.get("/empresa/conversaciones", response_model=list[ConversacionResumen])
def listar_conversaciones_empresa(empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db)):
    return chat_service.listar_conversaciones_empresa(db, empresa)


@router.get("/empresa/conversaciones/{conversacion_id}/mensajes", response_model=list[MensajeOutput])
def ver_mensajes_empresa(conversacion_id: int, abrir: bool = False, empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    return chat_service.listar_mensajes(db, conversacion, "empresa", abrir=abrir, **_vista(db, empresa))


@router.post("/empresa/conversaciones/{conversacion_id}/mensajes", response_model=MensajeOutput, status_code=201)
def enviar_mensaje_empresa(
    conversacion_id: int, datos: EnviarMensajeInput, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db),
):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    _chequear_par_premium(db, conversacion)
    responde_a_id = _respuesta_valida(db, conversacion, datos.responde_a_id)
    try:
        mensaje = chat_service.enviar_mensaje(db, conversacion, "empresa", datos.contenido, responde_a_id=responde_a_id)
    except chat_service.ConversacionBloqueadaError:
        raise HTTPException(status_code=400, detail="Esta conversación está bloqueada — no se pueden mandar mensajes nuevos.")
    if conversacion.oferta_id:
        oferta = db.get(OfertaPasantia, conversacion.oferta_id)
        if oferta:
            postulaciones.marcar_actividad(oferta)
            db.commit()
    _avisar_mensaje_al_alumno(db, background_tasks, conversacion, empresa, datos.contenido)
    return chat_service.mensaje_a_dict(mensaje, "empresa", **_vista(db, empresa))


def _respuesta_valida(db: Session, conversacion, responde_a_id: int | None) -> int | None:
    try:
        return chat_service.validar_respuesta(db, conversacion, responde_a_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Solo podés responder a un mensaje de esta conversación.")


def _reenviar(db: Session, background_tasks: BackgroundTasks, rol: str, usuario, mensaje_id: int, conversacion_ids: list[int]) -> dict:
    """Reenviar (Ronda 81, 2026-11-09): copia el texto de un mensaje de una
    conversación propia a otras conversaciones propias, marcado como
    reenviado salvo que el original sea propio. Solo texto: un adjunto no se copia. No abre conversaciones
    nuevas. Cada destino se resuelve por separado, como contactar-varios."""
    obtener = chat_service.obtener_conversacion_de_empresa if rol == "empresa" else chat_service.obtener_conversacion_de_alumno
    original = db.query(MensajeChat).filter(MensajeChat.id == mensaje_id).first()
    if original is None or obtener(db, usuario, original.conversacion_id) is None:
        raise HTTPException(status_code=404, detail="Mensaje no encontrado.")
    if original.eliminado or not (original.contenido or "").strip():
        raise HTTPException(status_code=400, detail="Solo se pueden reenviar mensajes con texto.")
    texto = original.contenido
    # Un mensaje propio se reenvía como uno nuevo, sin la marca "Reenviado".
    reenviado = original.remitente_tipo != rol

    enviados, no_enviados = [], []
    for conversacion_id in conversacion_ids:
        conversacion = obtener(db, usuario, conversacion_id)
        if conversacion is None:
            no_enviados.append({"conversacion_id": conversacion_id, "nombre": None, "motivo": "Conversación no encontrada."})
            continue
        if rol == "empresa":
            nombre = f"{conversacion.alumno.nombre} {conversacion.alumno.apellido}"
            premium = planes.chat_con(db, usuario, conversacion.alumno)
        else:
            nombre = conversacion.empresa.nombre_comercial or conversacion.empresa.razon_social
            premium = planes.chat_con(db, conversacion.empresa, usuario)
        if not premium:
            no_enviados.append({"conversacion_id": conversacion_id, "nombre": nombre, "motivo": "El chat no está habilitado en esta conversación."})
            continue
        try:
            chat_service.enviar_mensaje(db, conversacion, rol, texto, reenviado=reenviado)
        except chat_service.ConversacionBloqueadaError:
            no_enviados.append({"conversacion_id": conversacion_id, "nombre": nombre, "motivo": "La conversación está bloqueada o cerrada."})
            continue
        if rol == "empresa":
            _avisar_mensaje_al_alumno(db, background_tasks, conversacion, usuario, texto)
        else:
            _avisar_mensaje_a_la_empresa(db, background_tasks, conversacion, texto)
        enviados.append({"conversacion_id": conversacion_id, "nombre": nombre})
    return {"enviados": enviados, "no_enviados": no_enviados}


@router.post("/empresa/mensajes/{mensaje_id}/reenviar")
def reenviar_mensaje_empresa(
    mensaje_id: int, datos: ReenviarMensajeInput, request: Request, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db),
):
    limitar(request, "chat-reenviar", maximo=60, ventana_seg=3600, extra=f"empresa{empresa.id}")
    return _reenviar(db, background_tasks, "empresa", empresa, mensaje_id, datos.conversacion_ids)


@router.post("/alumno/mensajes/{mensaje_id}/reenviar")
def reenviar_mensaje_alumno(
    mensaje_id: int, datos: ReenviarMensajeInput, request: Request, background_tasks: BackgroundTasks,
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    limitar(request, "chat-reenviar", maximo=60, ventana_seg=3600, extra=f"alumno{alumno.id}")
    return _reenviar(db, background_tasks, "alumno", alumno, mensaje_id, datos.conversacion_ids)


def _primer_sin_leer(db: Session, conversacion, remitente: str) -> bool:
    """Regla anti-spam (2026-09-20): un solo aviso por conversación hasta que
    la otra parte la lea — True si el mensaje recién guardado es el único sin
    leer de ese remitente."""
    return db.query(MensajeChat).filter(
        MensajeChat.conversacion_id == conversacion.id,
        MensajeChat.remitente_tipo == remitente,
        MensajeChat.leido.is_(False),
    ).count() == 1


def _avisar_mensaje_a_la_empresa(db: Session, background_tasks: BackgroundTasks, conversacion, texto: str) -> None:
    """Aviso a la empresa por un mensaje nuevo de un rookee (campanita + mail
    según su preferencia, ver app/services/avisos.py)."""
    if not _primer_sin_leer(db, conversacion, "alumno"):
        return
    a = conversacion.alumno
    avisos.avisar(
        db, background_tasks, "empresa", conversacion.empresa_id, "mensajes",
        f"Nuevo mensaje de {a.nombre} {a.apellido}", f"\"{texto[:200]}\"",
        f"/panel-empresa?tab=mensajes&conversacion={conversacion.id}", boton="Responder",
    )


def _avisar_mensaje_al_alumno(db: Session, background_tasks: BackgroundTasks, conversacion, empresa: Empresa, texto: str) -> None:
    """Aviso al rookee por un mensaje nuevo de la empresa (mismo criterio)."""
    if not _primer_sin_leer(db, conversacion, "empresa"):
        return
    nombre_empresa = empresa.nombre_comercial or empresa.razon_social
    avisos.avisar(
        db, background_tasks, "alumno", conversacion.alumno_id, "mensajes",
        f"Nuevo mensaje de {nombre_empresa}", f"\"{texto[:200]}\"",
        f"/panel-alumno?vista=mensajes&conversacion={conversacion.id}", boton="Responder",
    )


# ----------------------------------------------------------------- alumno --

@router.get("/alumno/empresa/{empresa_id}/perfil", response_model=EmpresaPerfilPublicoOutput)
def ver_perfil_empresa_desde_chat(empresa_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    """Perfil completo de la empresa — al apretar su nombre dentro de un
    hilo de chat, o el nombre de la empresa en cualquier tarjeta de oferta
    ("Ofertas"/"Mis intereses"/"No me interesa"/"Históricas"). Visible si ya
    existe una conversación entre los dos, O si el alumno aplica a alguna
    oferta ACTIVA de esta empresa (ver obtener_empresa_visible_para_alumno,
    2026-08-15 — antes solo dependía del chat, "empresas que ya te
    contactaron").

    Incluye `ofertas_activas`: todas las ofertas activas de esta empresa a
    las que el alumno aplica hoy."""
    empresa = chat_service.obtener_empresa_visible_para_alumno(db, alumno, empresa_id)
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    datos = EmpresaPerfilPublicoOutput.model_validate(empresa).model_dump()
    datos["ofertas_activas"] = matching_service.ofertas_activas_que_aplica_en_empresa(db, alumno, empresa_id)
    datos["plan_premium"] = planes.es_premium_con(db, empresa, alumno)
    datos["ofertas_activas_total"] = db.query(OfertaPasantia).filter(
        OfertaPasantia.empresa_id == empresa_id, OfertaPasantia.estado == EstadoOferta.ACTIVA,
    ).count()
    return datos


@router.get("/alumno/conversaciones", response_model=list[ConversacionResumen])
def listar_conversaciones_alumno(alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    return chat_service.listar_conversaciones_alumno(db, alumno)


@router.get("/alumno/conversaciones/{conversacion_id}/mensajes", response_model=list[MensajeOutput])
def ver_mensajes_alumno(conversacion_id: int, abrir: bool = False, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    return chat_service.listar_mensajes(db, conversacion, "alumno", abrir=abrir)


@router.post("/alumno/conversaciones/{conversacion_id}/mensajes", response_model=MensajeOutput, status_code=201)
def enviar_mensaje_alumno(
    conversacion_id: int, datos: EnviarMensajeInput, background_tasks: BackgroundTasks,
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    # Si la empresa ya no tiene el chat (plan tradicional o restringida por
    # la facultad del estudiante), el mensaje no le llegaría a nadie.
    if not planes.chat_con(db, conversacion.empresa, alumno):
        raise HTTPException(status_code=403, detail="Esta empresa no tiene el chat habilitado por ahora.")
    responde_a_id = _respuesta_valida(db, conversacion, datos.responde_a_id)
    try:
        mensaje = chat_service.enviar_mensaje(db, conversacion, "alumno", datos.contenido, responde_a_id=responde_a_id)
    except chat_service.ConversacionBloqueadaError:
        raise HTTPException(status_code=400, detail="Esta conversación está bloqueada — no se pueden mandar mensajes nuevos.")
    _avisar_mensaje_a_la_empresa(db, background_tasks, conversacion, datos.contenido)
    return chat_service.mensaje_a_dict(mensaje, "alumno")


# ------------------------------------------------------- adjuntos (ambos) --
# 2026-08-23, "Sugerencias adicionales" del roadmap: un archivo por mensaje
# (PDF o imagen JPG/PNG, hasta 5 MB — confirmado con Gonzalo vía
# AskUserQuestion), mismo patrón de validación/storage que
# subir_cv/subir_foto/subir_certificado en app/routers/alumnos.py. El texto
# (`contenido`) es opcional acá — un mensaje puede ser solo el adjunto, sin
# ningún texto, a diferencia de POST .../mensajes (JSON) que sí lo exige.

def _guardar_adjunto_chat(archivo: UploadFile) -> tuple[str, str, str, int]:
    """Valida y guarda el adjunto en disco, devuelve (ruta_archivo,
    nombre_original, tipo_mime, tamaño_bytes). Levanta HTTPException(400) si
    el archivo no pasa la validación."""
    nombre = (archivo.filename or "").lower()
    tipo_mime = archivo.content_type
    if not nombre.endswith(EXTENSIONES_ADJUNTO_PERMITIDAS) and tipo_mime not in CONTENT_TYPES_ADJUNTO_PERMITIDOS:
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF o imágenes (JPG/PNG).")
    contenido = archivo.file.read()
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > TAMANO_MAXIMO_ADJUNTO_BYTES:
        raise HTTPException(status_code=400, detail="El archivo supera el tamaño máximo permitido (5 MB).")

    os.makedirs(DIRECTORIO_ADJUNTOS_CHAT, exist_ok=True)
    if nombre.endswith(".pdf") or tipo_mime == "application/pdf":
        extension, tipo_mime_final = ".pdf", "application/pdf"
    elif nombre.endswith((".jpg", ".jpeg")) or tipo_mime == "image/jpeg":
        extension, tipo_mime_final = ".jpg", "image/jpeg"
    else:
        extension, tipo_mime_final = ".png", "image/png"
    nombre_almacenado = f"{uuid.uuid4().hex}{extension}"
    ruta_archivo = os.path.join(DIRECTORIO_ADJUNTOS_CHAT, nombre_almacenado)
    with open(ruta_archivo, "wb") as f:
        f.write(contenido)
    return ruta_archivo, (archivo.filename or f"adjunto{extension}"), tipo_mime_final, len(contenido)


@router.post("/empresa/conversaciones/{conversacion_id}/mensajes/adjunto", response_model=MensajeOutput, status_code=201)
def enviar_adjunto_empresa(
    conversacion_id: int, background_tasks: BackgroundTasks,
    archivo: UploadFile = File(...), contenido: str = Form(""),
    empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db),
):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    ruta, nombre_original, tipo_mime, tamano = _guardar_adjunto_chat(archivo)
    try:
        mensaje = chat_service.enviar_mensaje(
            db, conversacion, "empresa", (contenido or "").strip(),
            archivo_url=ruta, archivo_nombre_original=nombre_original,
            archivo_tipo_mime=tipo_mime, archivo_tamano_bytes=tamano,
        )
    except chat_service.ConversacionBloqueadaError:
        raise HTTPException(status_code=400, detail="Esta conversación está bloqueada — no se pueden mandar mensajes nuevos.")
    _avisar_mensaje_al_alumno(db, background_tasks, conversacion, empresa, contenido or "📎 Te mandó un archivo adjunto")
    return chat_service.mensaje_a_dict(mensaje, "empresa", **_vista(db, empresa))


@router.post("/alumno/conversaciones/{conversacion_id}/mensajes/adjunto", response_model=MensajeOutput, status_code=201)
def enviar_adjunto_alumno(
    conversacion_id: int, background_tasks: BackgroundTasks,
    archivo: UploadFile = File(...), contenido: str = Form(""),
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    ruta, nombre_original, tipo_mime, tamano = _guardar_adjunto_chat(archivo)
    try:
        mensaje = chat_service.enviar_mensaje(
            db, conversacion, "alumno", (contenido or "").strip(),
            archivo_url=ruta, archivo_nombre_original=nombre_original,
            archivo_tipo_mime=tipo_mime, archivo_tamano_bytes=tamano,
        )
    except chat_service.ConversacionBloqueadaError:
        raise HTTPException(status_code=400, detail="Esta conversación está bloqueada — no se pueden mandar mensajes nuevos.")
    db.commit()
    _avisar_mensaje_a_la_empresa(db, background_tasks, conversacion, contenido or "📎 Te mandó un archivo adjunto")
    return chat_service.mensaje_a_dict(mensaje, "alumno")


def _descargar_adjunto(conversacion, mensaje_id: int, db: Session):
    mensaje = chat_service.obtener_mensaje_de_conversacion(db, conversacion, mensaje_id)
    if not mensaje or not mensaje.archivo_url:
        raise HTTPException(status_code=404, detail="Adjunto no encontrado.")
    if not os.path.exists(mensaje.archivo_url):
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    return FileResponse(mensaje.archivo_url, media_type=mensaje.archivo_tipo_mime, filename=mensaje.archivo_nombre_original)


@router.get("/empresa/conversaciones/{conversacion_id}/mensajes/{mensaje_id}/adjunto")
def descargar_adjunto_empresa(conversacion_id: int, mensaje_id: int, empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    return _descargar_adjunto(conversacion, mensaje_id, db)


@router.get("/alumno/conversaciones/{conversacion_id}/mensajes/{mensaje_id}/adjunto")
def descargar_adjunto_alumno(conversacion_id: int, mensaje_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    return _descargar_adjunto(conversacion, mensaje_id, db)


# ------------------------------------------------ moderación (ambos roles) --
# Bloquear/desbloquear/reportar una conversación, y borrar un mensaje propio
# (2026-08-23, "Sugerencias adicionales" del roadmap, las 3 decisiones de
# alcance confirmadas con Gonzalo vía AskUserQuestion: bloqueo MUTUO, borrado
# "para ambos", reporte con motivo predefinido + detalle libre).

@router.post("/empresa/conversaciones/{conversacion_id}/marcar-no-leida", response_model=ConversacionResumen)
def marcar_no_leida_empresa(conversacion_id: int, empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    conversacion = chat_service.marcar_no_leida(db, conversacion, "empresa")
    return chat_service.resumen_conversacion(db, conversacion, "empresa")


@router.post("/alumno/conversaciones/{conversacion_id}/marcar-no-leida", response_model=ConversacionResumen)
def marcar_no_leida_alumno(conversacion_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    conversacion = chat_service.marcar_no_leida(db, conversacion, "alumno")
    return chat_service.resumen_conversacion(db, conversacion, "alumno")


@router.post("/empresa/conversaciones/{conversacion_id}/bloquear", response_model=ConversacionResumen)
def bloquear_conversacion_empresa(conversacion_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    conversacion = chat_service.bloquear_conversacion(db, conversacion, "empresa")
    return chat_service.resumen_conversacion(db, conversacion, "empresa")


@router.post("/alumno/conversaciones/{conversacion_id}/bloquear", response_model=ConversacionResumen)
def bloquear_conversacion_alumno(conversacion_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    conversacion = chat_service.bloquear_conversacion(db, conversacion, "alumno")
    return chat_service.resumen_conversacion(db, conversacion, "alumno")


@router.post("/empresa/conversaciones/{conversacion_id}/desbloquear", response_model=ConversacionResumen)
def desbloquear_conversacion_empresa(conversacion_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    try:
        conversacion = chat_service.desbloquear_conversacion(db, conversacion, "empresa")
    except chat_service.NoAutorizadoParaDesbloquear:
        raise HTTPException(status_code=403, detail="Solo quien bloqueó la conversación puede desbloquearla.")
    return chat_service.resumen_conversacion(db, conversacion, "empresa")


@router.post("/alumno/conversaciones/{conversacion_id}/desbloquear", response_model=ConversacionResumen)
def desbloquear_conversacion_alumno(conversacion_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    try:
        conversacion = chat_service.desbloquear_conversacion(db, conversacion, "alumno")
    except chat_service.NoAutorizadoParaDesbloquear:
        raise HTTPException(status_code=403, detail="Solo quien bloqueó la conversación puede desbloquearla.")
    return chat_service.resumen_conversacion(db, conversacion, "alumno")


# "Ya no sigo en este proceso" (Ronda 75): desde el 2026-11-23 ya no se puede
# cerrar una conversación (la opción se sacó del chat el 2026-11-09). Las que ya
# estaban cerradas se siguen viendo así, y quien la cerró la puede reabrir.

def _reabrir(db: Session, conversacion, rol: str) -> None:
    if conversacion.cerrada_por != rol:
        raise HTTPException(status_code=403, detail="Solo quien cerró la conversación puede reabrirla.")
    chat_service.reabrir_conversacion(db, conversacion)


@router.post("/empresa/conversaciones/{conversacion_id}/reabrir", response_model=ConversacionResumen)
def reabrir_conversacion_empresa(conversacion_id: int, empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    _reabrir(db, conversacion, "empresa")
    return chat_service.resumen_conversacion(db, conversacion, "empresa")


@router.post("/alumno/conversaciones/{conversacion_id}/reabrir", response_model=ConversacionResumen)
def reabrir_conversacion_alumno(conversacion_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    _reabrir(db, conversacion, "alumno")
    return chat_service.resumen_conversacion(db, conversacion, "alumno")


def _avisar_reporte(db: Session, background_tasks: BackgroundTasks, conversacion, quien: str) -> None:
    empresa = conversacion.empresa.nombre_comercial or conversacion.empresa.razon_social
    rookee = f"{conversacion.alumno.nombre} {conversacion.alumno.apellido}"
    titulo = f"{empresa if quien == 'empresa' else rookee} reportó una conversación"
    avisos.avisar_admins(db, background_tasks, "reportes", titulo, f"Conversación entre {empresa} y {rookee}.",
                         avisos.url_revision_admin("reportes"), boton="Revisar")


@router.post("/empresa/conversaciones/{conversacion_id}/reportar", status_code=201)
def reportar_conversacion_empresa(conversacion_id: int, datos: ReportarConversacionInput, background_tasks: BackgroundTasks, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    chat_service.reportar_conversacion(db, conversacion, "empresa", datos.motivo, datos.detalle)
    _avisar_reporte(db, background_tasks, conversacion, "empresa")
    return {"mensaje": "Reporte enviado. Gracias por avisarnos."}


@router.post("/alumno/conversaciones/{conversacion_id}/reportar", status_code=201)
def reportar_conversacion_alumno(conversacion_id: int, datos: ReportarConversacionInput, background_tasks: BackgroundTasks, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    chat_service.reportar_conversacion(db, conversacion, "alumno", datos.motivo, datos.detalle)
    _avisar_reporte(db, background_tasks, conversacion, "alumno")
    return {"mensaje": "Reporte enviado. Gracias por avisarnos."}


@router.delete("/empresa/conversaciones/{conversacion_id}/mensajes/{mensaje_id}", response_model=MensajeOutput)
def eliminar_mensaje_empresa(conversacion_id: int, mensaje_id: int, empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    mensaje = chat_service.obtener_mensaje_de_conversacion(db, conversacion, mensaje_id)
    if not mensaje:
        raise HTTPException(status_code=404, detail="Mensaje no encontrado.")
    _chequear_mensaje_propio(empresa, mensaje, "eliminar")
    try:
        mensaje = chat_service.eliminar_mensaje(db, mensaje, "empresa")
    except chat_service.NoAutorizadoParaEliminar:
        raise HTTPException(status_code=403, detail="Solo podés eliminar mensajes que vos mandaste.")
    return chat_service.mensaje_a_dict(mensaje, "empresa", **_vista(db, empresa))


@router.delete("/alumno/conversaciones/{conversacion_id}/mensajes/{mensaje_id}", response_model=MensajeOutput)
def eliminar_mensaje_alumno(conversacion_id: int, mensaje_id: int, alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db)):
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    mensaje = chat_service.obtener_mensaje_de_conversacion(db, conversacion, mensaje_id)
    if not mensaje:
        raise HTTPException(status_code=404, detail="Mensaje no encontrado.")
    try:
        mensaje = chat_service.eliminar_mensaje(db, mensaje, "alumno")
    except chat_service.NoAutorizadoParaEliminar:
        raise HTTPException(status_code=403, detail="Solo podés eliminar mensajes que vos mandaste.")
    return chat_service.mensaje_a_dict(mensaje, "alumno")


# ---------------------------------------------------- editar (Ronda 85) --
# Solo el remitente, dentro de los 15 minutos (VENTANA_EDICION). No se vuelve
# a avisar a la otra parte: el aviso del mensaje ya salió (puede mostrar el
# texto de antes, como una notificación del teléfono).

def _editar(db: Session, conversacion, mensaje_id: int, rol: str, contenido: str, empresa: Empresa | None = None) -> dict:
    mensaje = chat_service.obtener_mensaje_de_conversacion(db, conversacion, mensaje_id)
    if not mensaje:
        raise HTTPException(status_code=404, detail="Mensaje no encontrado.")
    if empresa is not None:
        _chequear_mensaje_propio(empresa, mensaje, "editar")
    try:
        mensaje = chat_service.editar_mensaje(db, conversacion, mensaje, rol, contenido)
    except chat_service.NoAutorizadoParaEliminar:
        raise HTTPException(status_code=403, detail="Solo podés editar mensajes que vos mandaste.")
    except chat_service.EdicionNoPermitida as e:
        raise HTTPException(status_code=400, detail=str(e))
    return chat_service.mensaje_a_dict(mensaje, rol, **(_vista(db, empresa) if empresa is not None else {}))


@router.put("/empresa/conversaciones/{conversacion_id}/mensajes/{mensaje_id}", response_model=MensajeOutput)
def editar_mensaje_empresa(
    conversacion_id: int, mensaje_id: int, datos: EditarMensajeInput, request: Request,
    empresa: Empresa = Depends(get_empresa_premium), db: Session = Depends(get_db),
):
    limitar(request, "chat-editar", maximo=120, ventana_seg=3600, extra=f"empresa{empresa.id}")
    conversacion = chat_service.obtener_conversacion_de_empresa(db, empresa, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    _chequear_par_premium(db, conversacion)
    return _editar(db, conversacion, mensaje_id, "empresa", datos.contenido, empresa)


@router.put("/alumno/conversaciones/{conversacion_id}/mensajes/{mensaje_id}", response_model=MensajeOutput)
def editar_mensaje_alumno(
    conversacion_id: int, mensaje_id: int, datos: EditarMensajeInput, request: Request,
    alumno: Alumno = Depends(get_alumno_actual), db: Session = Depends(get_db),
):
    limitar(request, "chat-editar", maximo=120, ventana_seg=3600, extra=f"alumno{alumno.id}")
    conversacion = chat_service.obtener_conversacion_de_alumno(db, alumno, conversacion_id)
    if not conversacion:
        raise HTTPException(status_code=404, detail="Conversación no encontrada.")
    if not planes.chat_con(db, conversacion.empresa, alumno):
        raise HTTPException(status_code=403, detail="Esta empresa no tiene el chat habilitado por ahora.")
    return _editar(db, conversacion, mensaje_id, "alumno", datos.contenido)
