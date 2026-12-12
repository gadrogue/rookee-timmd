"""Seguimiento de aplicaciones para la facultad (2026-11-19, boceto aprobado
https://claude.ai/artifact/3aaYK6EnrwNg61FnisaLHE).

Decisión de Gonzalo: la facultad ve de cada aplicación SOLO lo que sabe el
rookee. Por eso parte de `postulaciones.estado_postulacion` (el chip del
rookee: respeta `mostrar_avance` y nunca deja ver un descarte sin comunicar)
y le suma:
  - "escribieron": la empresa le escribió por el chat desde esa búsqueda (el
    rookee recibió el mensaje). La conversación es por par, pero se cuenta en
    la búsqueda desde la que empezó (`Conversacion.oferta_id`).
  - lo que decidió la facultad cuando es ella la que tiene la aplicación en
    revisión ("revision_pendiente" / "revision_rechazada"), que el rookee
    también ve en su chip.
Nunca: preselección sin avance visible, descartes sin comunicar, notas ni
matcheabilidad.

Todo en lote (unas pocas consultas para cualquier cantidad de aplicaciones).
"""
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.carpetas import DescarteCandidato, ShortlistOferta
from app.models.chat import Conversacion, MensajeChat
from app.models.enums import EstadoInteraccion
from app.models.interacciones import InteraccionMatch
from app.models.postulaciones import ContactoPedido, Contratacion
from app.services import planes
from app.services.postulaciones import DatosPostulacion, estado_postulacion

ESCRIBIERON = "escribieron"
REVISION_PENDIENTE = "revision_pendiente"
REVISION_RECHAZADA = "revision_rechazada"
CERRADA = "cerrada"

# Estados de "todavía en curso" que un mensaje de la empresa supera.
_SUPERABLES_POR_CHAT = ("enviada", "vista", "en_evaluacion", "contacto_pedido")


def seguimiento(db: Session, interacciones: list[InteraccionMatch]) -> dict[int, dict]:
    """Por cada aplicación ("Me interesa"), {interaccion_id: {"que_paso", "fecha"}}.
    `fecha` es un datetime o None. Las interacciones que no son aplicaciones
    no vienen en el resultado."""
    aplicaciones = [i for i in interacciones if i.estado == EstadoInteraccion.INTERESADO]
    if not aplicaciones:
        return {}
    oferta_ids = {i.oferta_id for i in aplicaciones}
    alumno_ids = {i.alumno_id for i in aplicaciones}

    def pares(modelo, con_fecha=False):
        columnas = [modelo.oferta_id, modelo.alumno_id] + ([modelo.fecha] if con_fecha else [])
        filas = db.query(*columnas).filter(modelo.oferta_id.in_(oferta_ids), modelo.alumno_id.in_(alumno_ids)).all()
        return {(f[0], f[1]): (f[2] if con_fecha else True) for f in filas}

    preseleccionados, descartados = pares(ShortlistOferta), pares(DescarteCandidato)
    contactos, contrataciones = pares(ContactoPedido, True), pares(Contratacion, True)
    entrevistas = {
        (oid, aid): fecha for oid, aid, fecha in db.query(
            ShortlistOferta.oferta_id, ShortlistOferta.alumno_id, ShortlistOferta.entrevista_en,
        ).filter(
            ShortlistOferta.oferta_id.in_(oferta_ids), ShortlistOferta.alumno_id.in_(alumno_ids),
            ShortlistOferta.entrevista_en.isnot(None),
        )
    }

    # Conversaciones empezadas desde estas búsquedas que ya tienen un mensaje
    # (la primera siempre la escribe la empresa), con la fecha del primero.
    primer_mensaje = (
        db.query(MensajeChat.conversacion_id, func.min(MensajeChat.fecha_envio).label("primero"))
        .group_by(MensajeChat.conversacion_id).subquery()
    )
    escribieron = {
        (oid, aid): fecha
        for oid, aid, fecha in db.query(Conversacion.oferta_id, Conversacion.alumno_id, primer_mensaje.c.primero)
        .join(primer_mensaje, primer_mensaje.c.conversacion_id == Conversacion.id)
        .filter(Conversacion.oferta_id.in_(oferta_ids), Conversacion.alumno_id.in_(alumno_ids))
        .all()
    }

    salida = {}
    for i in aplicaciones:
        o = i.oferta
        clave = (i.oferta_id, i.alumno_id)
        if i.estado_mediacion == planes.MEDIACION_PENDIENTE:
            salida[i.id] = {"que_paso": REVISION_PENDIENTE, "fecha": i.fecha_ultima_accion}
            continue
        if i.estado_mediacion == planes.MEDIACION_RECHAZADA:
            salida[i.id] = {"que_paso": REVISION_RECHAZADA, "fecha": i.mediacion_fecha}
            continue
        uno = lambda conjunto: {o.id} if clave in conjunto else set()  # noqa: E731
        datos = DatosPostulacion(uno(preseleccionados), uno(descartados), uno(contactos), uno(contrataciones), uno(entrevistas))
        estado = estado_postulacion(i, o, datos)
        if estado in _SUPERABLES_POR_CHAT and clave in escribieron:
            salida[i.id] = {"que_paso": ESCRIBIERON, "fecha": escribieron[clave]}
            continue
        fecha = {
            "seleccionado": contrataciones.get(clave),
            "no_avanzo": i.descarte_comunicado_en,
            "eligieron_otra": o.fecha_cierre,
            "en_entrevista": entrevistas.get(clave),
            "contacto_pedido": contactos.get(clave),
            "vista": i.fecha_vista_empresa,
            "enviada": i.fecha_ultima_accion,
        }.get(estado)
        if estado is None:
            # Búsqueda cerrada sin más datos: el rookee solo ve que se cerró.
            salida[i.id] = {"que_paso": CERRADA, "fecha": o.fecha_cierre}
        else:
            salida[i.id] = {"que_paso": estado, "fecha": fecha}
    return salida
