"""
Compartir una preselección (Ronda 96, 2026-11-21, decisiones de Gonzalo).

La empresa arma un link de solo lectura a la preselección de una búsqueda paga
para alguien de adentro sin cuenta (el jefe de área). El link vence a los 30
días; la empresa no lo ve ni lo administra (2026-11-22, pedido de Gonzalo): el
cartel solo tiene "Copiar enlace" y "Descargar PDF", y quien abre uno vencido ve
"Este enlace venció" y le pide que lo vuelva a compartir. Muestra el perfil y el CV de cada preseleccionado tal
como lo ve la empresa, y las notas de la empresa si eligió incluirlas. Quien lo
abre puede dejar una opinión corta ("Me gusta" / "No me convence" + comentario)
que la empresa ve como una nota firmada con el nombre que puso. El PDF
(2026-11-22) se arma en el backend (`app/services/preseleccion_pdf.py`) y se
descarga directo, desde el cartel de la empresa o desde el link (sin los CV,
que son archivos aparte).

Lo que se ve respeta lo mismo que el detalle del rookee para la empresa: nada
de email, fecha de nacimiento ni nacionalidad, y el LinkedIn solo si hubo
contacto. Un rookee que dijo "No me interesa", que la empresa descartó o que ya
no aparece entre sus rookees (papelera, facultad que limitó el acceso) no sale.
"""
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth_jwt import get_empresa_actual
from app.database import get_db
from app.models.alumnos import ArchivoCV
from app.models.carpetas import DescarteCandidato, ShortlistOferta
from app.models.empresas import Empresa, OfertaPasantia
from app.models.enums import EstadoInteraccion
from app.models.notas import NotaCandidato, PreseleccionCompartida
from app.rate_limit import limitar
from app.routers.empresas import (
    _anotar_postulacion, _candidato_por_id, _contexto_postulacion, _detalle_candidato,
    _nota_visible_en_oferta, _oferta_de_empresa, _perfil_completo_candidato, _sumar_matcheabilidad,
)
from app.services import planes, preseleccion_pdf
from app.services.planes import candidatos_para_empresa
from app.services.sistema import registrar_error

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Compartir preselección"])

DIAS_VIGENCIA = 30
OPINIONES = {"favor": "Me gusta", "contra": "No me convence"}

# Lo que ve quien abre el link: lo del detalle del rookee para la empresa,
# sin datos de contacto ni lo que `ocultarSensibles` saca en el front.
CAMPOS_PERFIL = (
    "alumno_id", "nombre", "apellido", "foto_url", "edad", "carrera", "universidad", "situacion",
    "anio_carrera", "anio_ingreso", "porcentaje_materias_aprobadas", "promedio", "fecha_egreso_estimada",
    "presentacion_personal", "educaciones", "experiencias_laborales", "habilidades_lista", "idiomas_lista",
    "otras_experiencias_lista", "hobbies_lista", "intereses", "proyectos_destacados", "referencias",
    "portfolio_url", "linkedin_url", "linkedin_bloqueado", "linkedin_bloqueo_motivo", "cv", "cv_bloqueado",
    "certificados", "pretension_salarial", "franjas_disponibles", "modalidades_disponibles", "localidad",
    "provincia", "disponible_desde", "trabaja_actualmente", "tipos_puesto_preferidos", "matcheabilidad",
    "matcheabilidad_detalle", "carta_presentacion", "respuestas_preguntas", "en_entrevista",
)


class CompartirInput(BaseModel):
    incluir_notas: bool = False


class OpinionInput(BaseModel):
    nombre: str = Field(min_length=1, max_length=80)
    tipo: str
    comentario: str | None = Field(default=None, max_length=1000)


def _vigente(c: PreseleccionCompartida) -> bool:
    return c.cortado_en is None and c.vence_el > datetime.now(timezone.utc)


def _salida_link(c: PreseleccionCompartida) -> dict:
    return {"id": c.id, "token": c.token, "incluir_notas": c.incluir_notas}


# --------------------------------------------------------------- empresa --

def _oferta_compartible(db: Session, oferta_id: int, empresa: Empresa) -> OfertaPasantia:
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    if not planes.busqueda_premium(oferta):
        raise HTTPException(status_code=403, detail="Compartir la preselección es de las búsquedas pagas.")
    if not db.query(ShortlistOferta).filter(ShortlistOferta.oferta_id == oferta.id).first():
        raise HTTPException(status_code=409, detail="Todavía no preseleccionaste a nadie en esta búsqueda.")
    return oferta


@router.post("/empresas/ofertas/{oferta_id}/compartir", status_code=201)
def compartir_preseleccion(
    oferta_id: int, datos: CompartirInput,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    oferta = _oferta_compartible(db, oferta_id, empresa)
    # Copiar y descargar varias veces el mismo día usa el mismo link (así las
    # opiniones quedan juntas); pasado un día se arma otro con 30 días enteros.
    ahora = datetime.now(timezone.utc)
    reciente = db.query(PreseleccionCompartida).filter(
        PreseleccionCompartida.oferta_id == oferta.id,
        PreseleccionCompartida.incluir_notas == datos.incluir_notas,
        PreseleccionCompartida.cortado_en.is_(None),
        PreseleccionCompartida.creado_en > ahora - timedelta(days=1),
    ).order_by(PreseleccionCompartida.creado_en.desc()).first()
    if reciente:
        return _salida_link(reciente)
    c = PreseleccionCompartida(
        empresa_id=empresa.id, oferta_id=oferta.id, token=secrets.token_urlsafe(24),
        incluir_notas=datos.incluir_notas,
        vence_el=ahora + timedelta(days=DIAS_VIGENCIA),
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return _salida_link(c)


# --------------------------------------------------------------- público --

def _link(db: Session, token: str, request: Request) -> tuple[PreseleccionCompartida, OfertaPasantia, Empresa]:
    limitar(request, "compartido", maximo=120, ventana_seg=300)
    c = db.query(PreseleccionCompartida).filter(PreseleccionCompartida.token == token).first()
    if not c:
        raise HTTPException(status_code=404, detail="Revisá que el enlace esté completo.")
    if not _vigente(c):
        raise HTTPException(status_code=410, detail="Pedile a quien te lo mandó que vuelva a compartir la preselección.")
    oferta = db.query(OfertaPasantia).filter(OfertaPasantia.id == c.oferta_id).first()
    empresa = db.query(Empresa).filter(Empresa.id == c.empresa_id, Empresa.eliminada_en.is_(None)).first()
    if not oferta or not empresa:
        raise HTTPException(status_code=410, detail="Pedile a quien te lo mandó que vuelva a compartir la preselección.")
    return c, oferta, empresa


def _preseleccionados(db: Session, oferta: OfertaPasantia, empresa: Empresa):
    """Los items de candidatos de los preseleccionados que se pueden mostrar."""
    ids = [aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(ShortlistOferta.oferta_id == oferta.id)
           .order_by(ShortlistOferta.entrevista_en.is_(None), ShortlistOferta.fecha_agregado)]
    if not ids:
        return [], {}
    descartados = {aid for (aid,) in db.query(DescarteCandidato.alumno_id).filter(DescarteCandidato.oferta_id == oferta.id)}
    entrevistas = {aid for (aid,) in db.query(ShortlistOferta.alumno_id).filter(
        ShortlistOferta.oferta_id == oferta.id, ShortlistOferta.entrevista_en.isnot(None),
    )}
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    items = {}
    for aid in ids:
        if aid in descartados:
            continue
        item, aplica = _candidato_por_id(resultado, aid)
        if item is None or item["estado_interaccion"] == EstadoInteraccion.DESCARTADO.value:
            continue
        item["en_shortlist"] = True
        item["en_entrevista"] = aid in entrevistas
        items[aid] = (item, aplica)
    return ids, items


def _datos_oferta(oferta: OfertaPasantia) -> dict:
    modalidad = getattr(oferta.modalidad, "value", oferta.modalidad)
    return {
        "titulo": oferta.titulo, "tipo_puesto": oferta.tipo_puesto, "horas_semanales": oferta.horas_semanales,
        "horas_diarias": oferta.horas_diarias, "modalidad": modalidad, "esquema_hibrido": oferta.esquema_hibrido,
        "remuneracion_mensual": oferta.remuneracion_mensual, "remuneracion_maxima": oferta.remuneracion_maxima,
        "duracion_meses": oferta.duracion_meses, "vacantes_disponibles": oferta.vacantes_disponibles,
        "descripcion": oferta.descripcion,
    }


def _armar(db: Session, oferta: OfertaPasantia, empresa: Empresa, incluir_notas: bool,
           compartido: PreseleccionCompartida | None = None) -> tuple[dict, dict]:
    """Lo que muestran el link y el PDF. Con `compartido` (el link), las
    opiniones son las de ese link; sin él (el PDF que baja la empresa), van
    todas las opiniones de la búsqueda junto con las notas, si las pidió.
    Devuelve además la ruta de la foto de cada rookee, para el PDF."""
    ids, items = _preseleccionados(db, oferta, empresa)
    contexto = _contexto_postulacion(db, empresa, oferta.id)
    filtro_opiniones = None
    if compartido is not None:
        filtro_opiniones = NotaCandidato.compartido_id == compartido.id
    elif incluir_notas:
        filtro_opiniones = (NotaCandidato.oferta_id == oferta.id) & NotaCandidato.autor_externo.isnot(None)
    opiniones_por_rookee = {}
    if filtro_opiniones is not None:
        for n in db.query(NotaCandidato).filter(NotaCandidato.empresa_id == empresa.id, filtro_opiniones).order_by(NotaCandidato.fecha_creacion):
            opiniones_por_rookee.setdefault(n.alumno_id, []).append(
                {"nombre": n.autor_externo, "tipo": n.tipo, "comentario": n.texto if n.texto not in OPINIONES.values() else None,
                 "fecha": n.fecha_edicion or n.fecha_creacion},
            )
    notas_por_rookee = {}
    if incluir_notas and items:
        for n in db.query(NotaCandidato).filter(
            NotaCandidato.empresa_id == empresa.id, NotaCandidato.alumno_id.in_(list(items)),
            NotaCandidato.autor_externo.is_(None), _nota_visible_en_oferta(oferta.id),
        ).order_by(NotaCandidato.fecha_creacion):
            notas_por_rookee.setdefault(n.alumno_id, []).append({"tipo": n.tipo, "cita": n.cita, "texto": n.texto})
    rookees, fotos = [], {}
    for orden, aid in enumerate(ids):
        if aid not in items:
            continue
        item, aplica = items[aid]
        _sumar_matcheabilidad(db, item, aplica, oferta)
        detalle = _anotar_postulacion(_detalle_candidato(item, oferta), item, contexto)
        detalle.update(_perfil_completo_candidato(item["alumno"]))
        perfil = {k: detalle.get(k) for k in CAMPOS_PERFIL}
        perfil["opiniones"] = opiniones_por_rookee.get(aid, [])
        if incluir_notas:
            perfil["notas"] = notas_por_rookee.get(aid, [])
        perfil["_orden"] = orden
        foto = item["alumno"].foto_activa
        if foto:
            fotos[aid] = foto.ruta_archivo
        rookees.append(perfil)
    # Primero los que están en entrevista y después por matcheabilidad: es lo
    # que más ayuda a quien opina sin conocer la búsqueda.
    rookees.sort(key=lambda r: (not r["en_entrevista"], -(r["matcheabilidad"] if r["matcheabilidad"] is not None else -1), r["_orden"]))
    for r in rookees:
        r.pop("_orden")
    datos = {
        "busqueda": oferta.titulo,
        "oferta": _datos_oferta(oferta),
        "empresa": empresa.nombre_comercial or empresa.razon_social,
        "logo_url": empresa.logo_url,
        "incluir_notas": incluir_notas,
        "vence_el": compartido.vence_el if compartido is not None else None,
        "rookees": rookees,
    }
    return datos, fotos


def _pdf(datos: dict, fotos: dict, empresa: Empresa) -> Response:
    logo = empresa.logo_activo
    try:
        contenido = preseleccion_pdf.generar(datos, logo.ruta_archivo if logo else None, fotos)
    except Exception as e:  # noqa: BLE001
        # Un 500 sin manejar sale sin cabeceras CORS y el navegador lo muestra
        # como "error de conexión": mejor un mensaje claro y el detalle en
        # "Estado del sistema" del panel admin.
        logger.exception("No se pudo armar el PDF de la preselección")
        registrar_error("pdf", f"Preselección de la búsqueda {datos['oferta'].get('titulo')}: {e!r}"[:500])
        raise HTTPException(status_code=503, detail="No pudimos armar el PDF. Probá de nuevo en un rato.")
    nombre = f"Preselección - {datos['busqueda']}.pdf".replace("/", "-")
    return Response(contenido, media_type="application/pdf", headers={
        "Content-Disposition": f"attachment; filename=\"preseleccion.pdf\"; filename*=UTF-8''{quote(nombre)}",
    })


@router.get("/empresas/ofertas/{oferta_id}/preseleccion.pdf")
def pdf_preseleccion(
    oferta_id: int, request: Request, incluir_notas: bool = False,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """El PDF que baja la empresa desde "Compartir": se descarga directo, sin
    armar ningún link."""
    limitar(request, "preseleccion-pdf", maximo=20, ventana_seg=300)
    oferta = _oferta_compartible(db, oferta_id, empresa)
    datos, fotos = _armar(db, oferta, empresa, incluir_notas)
    return _pdf(datos, fotos, empresa)


@router.get("/compartido/{token}")
def ver_compartido(token: str, request: Request, db: Session = Depends(get_db)):
    c, oferta, empresa = _link(db, token, request)
    datos, _ = _armar(db, oferta, empresa, c.incluir_notas, c)
    return datos


@router.get("/compartido/{token}/pdf")
def pdf_compartido(token: str, request: Request, db: Session = Depends(get_db)):
    c, oferta, empresa = _link(db, token, request)
    limitar(request, "preseleccion-pdf", maximo=20, ventana_seg=300)
    datos, fotos = _armar(db, oferta, empresa, c.incluir_notas, c)
    return _pdf(datos, fotos, empresa)


def _rookee_del_link(db, c, oferta, empresa, alumno_id):
    _, items = _preseleccionados(db, oferta, empresa)
    if alumno_id not in items:
        raise HTTPException(status_code=404, detail="Este rookee ya no está en la preselección.")
    return items[alumno_id]


@router.get("/compartido/{token}/rookees/{alumno_id}/cv")
def cv_compartido(token: str, alumno_id: int, request: Request, db: Session = Depends(get_db)):
    c, oferta, empresa = _link(db, token, request)
    item, _ = _rookee_del_link(db, c, oferta, empresa, alumno_id)
    contexto = _contexto_postulacion(db, empresa, oferta.id)
    detalle = _anotar_postulacion({"cv": True}, item, contexto)
    if detalle.get("cv_bloqueado"):
        raise HTTPException(status_code=403, detail="El CV de este rookee todavía no está disponible.")
    cv = db.query(ArchivoCV).filter(ArchivoCV.alumno_id == alumno_id, ArchivoCV.es_activo == True).first()  # noqa: E712
    if not cv or not os.path.exists(cv.ruta_archivo):
        raise HTTPException(status_code=404, detail="Este rookee no cargó ningún CV.")
    return FileResponse(cv.ruta_archivo, media_type="application/pdf", filename=cv.nombre_original,
                        content_disposition_type="inline")


@router.post("/compartido/{token}/rookees/{alumno_id}/opinion")
def opinar(token: str, alumno_id: int, datos: OpinionInput, request: Request, db: Session = Depends(get_db)):
    c, oferta, empresa = _link(db, token, request)
    limitar(request, "compartido-opinion", maximo=60, ventana_seg=3600)
    if datos.tipo not in OPINIONES:
        raise HTTPException(status_code=422, detail="Elegí Me gusta o No me convence.")
    _rookee_del_link(db, c, oferta, empresa, alumno_id)
    nombre = datos.nombre.strip()
    if not nombre:
        raise HTTPException(status_code=422, detail="Poné tu nombre para que la empresa sepa quién opina.")
    texto = (datos.comentario or "").strip() or OPINIONES[datos.tipo]
    # Una opinión por persona y rookee en cada link: volver a opinar la cambia.
    nota = db.query(NotaCandidato).filter(
        NotaCandidato.compartido_id == c.id, NotaCandidato.alumno_id == alumno_id,
        NotaCandidato.autor_externo == nombre,
    ).first()
    ahora = datetime.now(timezone.utc)
    if nota:
        nota.tipo, nota.texto, nota.fecha_edicion = datos.tipo, texto, ahora
    else:
        db.add(NotaCandidato(
            empresa_id=empresa.id, alumno_id=alumno_id, oferta_id=oferta.id, solo_oferta=True,
            seccion="general", tipo=datos.tipo, texto=texto, autor_externo=nombre, compartido_id=c.id,
        ))
    db.commit()
    return {"mensaje": "¡Gracias! La empresa ya puede ver tu opinión."}
