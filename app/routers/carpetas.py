"""
Preselección, entrevista y descarte de rookees en una búsqueda.

El archivo conserva el nombre de cuando acá vivían también las carpetas de la
empresa (2026-08): esas carpetas y la "carpeta de preselección" que se armaba
sola quedaron sin pantalla y se borraron el 2026-11-22 (limpieza del panel de
empresa). Las tablas `carpetas_empresa` y `carpetas_alumnos` siguen en la base
con lo que ya tenían, sin uso. La preselección de una búsqueda es
`ShortlistOferta` y se ve en el bloque Preseleccionados de la lista de rookees.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.auth_jwt import get_empresa_actual
from app.models.empresas import Empresa
from app.models.carpetas import ShortlistOferta, DescarteCandidato
from app.models.enums import EstadoInteraccion
from app.models.interacciones import InteraccionMatch
from app.services.planes import candidatos_para_empresa
from app.services import avisos, equipo, postulaciones
from app.routers.empresas import _oferta_de_empresa, _candidato_por_id

router = APIRouter(prefix="/empresas", tags=["Preselección"])


@router.post("/ofertas/{oferta_id}/shortlist/{alumno_id}", status_code=201)
def agregar_a_shortlist(
    oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Solo se puede shortlistear a un alumno que efectivamente aparece como
    candidato de esta oferta (aplique o no algún filtro duro) — mismo
    criterio de autorización que ya usa crear_excepcion_filtro_duro en
    app/routers/empresas.py. Un alumno completamente ajeno a la oferta (de
    otra carrera, por ejemplo) no tiene por qué entrar en su shortlist.

    Preseleccionar a alguien descartado le saca el descarte (es
    reconsiderarlo). Al revés no: desde 2026-11-05 un rookee puede estar
    preseleccionado y descartado a la vez (ver agregar_a_descarte)."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    item, _aplica = _candidato_por_id(resultado, alumno_id)
    if item is None:
        raise HTTPException(status_code=400, detail="Este rookee no aplica a esta búsqueda.")
    postulaciones.marcar_actividad(oferta)
    ya_existe = db.query(ShortlistOferta).filter(
        ShortlistOferta.oferta_id == oferta_id, ShortlistOferta.alumno_id == alumno_id,
    ).first()
    if not ya_existe:
        por_id, por_nombre = equipo.firma(empresa.usuario_actual)
        db.add(ShortlistOferta(oferta_id=oferta_id, alumno_id=alumno_id,
                               preseleccionado_por_id=por_id, preseleccionado_por_nombre=por_nombre))
        db.commit()
        # Solo si la empresa eligió avisarles (Ronda 70, ajuste de la
        # empresa en Notificaciones; por default no).
        if avisos.ajuste_activo(db, "empresa", empresa.id, "avisar_preseleccion"):
            nombre_empresa = empresa.nombre_comercial or empresa.razon_social
            avisos.avisar(
                db, background_tasks, "alumno", alumno_id, "preseleccion",
                f"{nombre_empresa} te preseleccionó para \"{oferta.titulo}\"",
                "Quedaste entre los perfiles que está mirando con más atención. Todavía no es una decisión final.",
                avisos.url_oferta_alumno(oferta.id), boton="Ver la oferta",
            )
    fila_descarte = db.query(DescarteCandidato).filter(
        DescarteCandidato.oferta_id == oferta_id, DescarteCandidato.alumno_id == alumno_id,
    ).first()
    if fila_descarte:
        db.delete(fila_descarte)
        avisos.programar(background_tasks, postulaciones.revertir_descarte_comunicado(db, oferta, alumno_id))
    db.commit()
    if ya_existe:
        return {"mensaje": "El rookee ya estaba en la shortlist de esta búsqueda."}
    return {"mensaje": "Rookee agregado a la shortlist."}

@router.delete("/ofertas/{oferta_id}/shortlist/{alumno_id}")
def sacar_de_shortlist(
    oferta_id: int, alumno_id: int,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    fila = db.query(ShortlistOferta).filter(
        ShortlistOferta.oferta_id == oferta.id, ShortlistOferta.alumno_id == alumno_id,
    ).first()
    if not fila:
        raise HTTPException(status_code=404, detail="Ese rookee no está en la shortlist de esta búsqueda.")
    db.delete(fila)
    postulaciones.marcar_actividad(oferta)
    db.commit()
    return {"mensaje": "Rookee sacado de la shortlist."}


# Etapa "Entrevista" (Ronda 95, decisiones de Gonzalo 2026-11-21): una marca
# sobre un preseleccionado, sin fecha (la entrevista se coordina por el chat o
# por mail). El rookee la ve en su chip y recibe un aviso la primera vez.
def _fila_preseleccion(db, oferta_id, alumno_id):
    fila = db.query(ShortlistOferta).filter(
        ShortlistOferta.oferta_id == oferta_id, ShortlistOferta.alumno_id == alumno_id,
    ).first()
    if not fila:
        raise HTTPException(status_code=409, detail="Primero preseleccioná al rookee.")
    return fila


@router.post("/ofertas/{oferta_id}/entrevista/{alumno_id}")
def pasar_a_entrevista(
    oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    fila = _fila_preseleccion(db, oferta.id, alumno_id)
    interaccion = db.query(InteraccionMatch).filter(
        InteraccionMatch.oferta_id == oferta.id, InteraccionMatch.alumno_id == alumno_id,
    ).first()
    if interaccion and interaccion.estado == EstadoInteraccion.DESCARTADO:
        raise HTTPException(status_code=409, detail="Este rookee dijo que no le interesa la búsqueda.")
    postulaciones.marcar_actividad(oferta)
    if fila.entrevista_en is None:
        fila.entrevista_en = datetime.now(timezone.utc)
        fila.entrevista_por_id, fila.entrevista_por_nombre = equipo.firma(empresa.usuario_actual)
        db.commit()
        nombre_empresa = empresa.nombre_comercial or empresa.razon_social
        destino = oferta.programa_id or oferta.id
        avisos.avisar(
            db, background_tasks, "alumno", alumno_id, "entrevista",
            f"{nombre_empresa} te quiere entrevistar para \"{oferta.titulo}\"",
            "Si todavía no coordinaron la entrevista, se va a comunicar con vos.",
            avisos.url_oferta_alumno(destino), boton="Ver la oferta",
        )
    else:
        db.commit()
    return {"mensaje": "Rookee en entrevista.", "entrevista_en": fila.entrevista_en}


@router.delete("/ofertas/{oferta_id}/entrevista/{alumno_id}")
def sacar_de_entrevista(
    oferta_id: int, alumno_id: int,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    """Vuelve a quedar solo preseleccionado. No se le avisa al rookee: su chip
    vuelve al estado anterior."""
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    fila = _fila_preseleccion(db, oferta.id, alumno_id)
    fila.entrevista_en = None
    fila.entrevista_por_id = fila.entrevista_por_nombre = None
    postulaciones.marcar_actividad(oferta)
    db.commit()
    return {"mensaje": "Rookee sacado de entrevista."}

# ============================================================================
# Descarte de candidatos por oferta (Ronda 54, 2026-09-17, pedido de
# Gonzalo: botón "Descartar" al lado de "Agregar a preselección", con un
# filtro para ver todos/descartados/preseleccionados). Mismo criterio de
# autorización que la shortlist de arriba (_oferta_de_empresa +
# get_candidatos_para_oferta para validar que el alumno efectivamente
# aparece como candidato), pero sin carpeta autogenerada — acá no hace
# falta un lugar navegable aparte, el filtro de "Ver candidatos" ya
# alcanza. Descartar y preseleccionar son mutuamente excluyentes: agregar
# a uno saca del otro si estaba, para no dejar un alumno en los dos
# estados contradictorios a la vez.
# ============================================================================

@router.post("/ofertas/{oferta_id}/descarte/{alumno_id}", status_code=201)
def agregar_a_descarte(
    oferta_id: int, alumno_id: int,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    resultado = candidatos_para_empresa(db, empresa, oferta, incluir_no_aplican=True, con_matcheabilidad=False)
    item, _aplica = _candidato_por_id(resultado, alumno_id)
    if item is None:
        raise HTTPException(status_code=400, detail="Este rookee no aplica a esta búsqueda.")
    ya_existe = db.query(DescarteCandidato).filter(
        DescarteCandidato.oferta_id == oferta_id, DescarteCandidato.alumno_id == alumno_id,
    ).first()
    postulaciones.marcar_actividad(oferta)
    if not ya_existe:
        por_id, por_nombre = equipo.firma(empresa.usuario_actual)
        db.add(DescarteCandidato(oferta_id=oferta_id, alumno_id=alumno_id,
                                 descartado_por_id=por_id, descartado_por_nombre=por_nombre))
    db.commit()
    # No toca la preselección (2026-11-05, pedido de Gonzalo): un rookee puede
    # estar preseleccionado y descartado a la vez; salir de la preselección es
    # una acción aparte.
    if ya_existe:
        return {"mensaje": "El rookee ya estaba descartado para esta búsqueda."}
    return {"mensaje": "Rookee descartado."}

@router.delete("/ofertas/{oferta_id}/descarte/{alumno_id}")
def sacar_de_descarte(
    oferta_id: int, alumno_id: int, background_tasks: BackgroundTasks,
    empresa: Empresa = Depends(get_empresa_actual), db: Session = Depends(get_db),
):
    oferta = _oferta_de_empresa(db, oferta_id, empresa.id)
    fila = db.query(DescarteCandidato).filter(
        DescarteCandidato.oferta_id == oferta.id, DescarteCandidato.alumno_id == alumno_id,
    ).first()
    if not fila:
        raise HTTPException(status_code=404, detail="Ese rookee no está descartado para esta búsqueda.")
    db.delete(fila)
    mails = postulaciones.revertir_descarte_comunicado(db, oferta, alumno_id)
    postulaciones.marcar_actividad(oferta)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {"mensaje": "Rookee sacado de descartados."}
