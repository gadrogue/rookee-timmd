"""Programa de pasantías (Ronda 89, boceto https://claude.ai/artifact/WL94djNJEsHw7rxGAzzcJL).

Un programa es una búsqueda (`OfertaPasantia.es_programa`) que los rookees ven
y a la que aplican una sola vez. Adentro tiene perfiles: cada uno es otra
OfertaPasantia con `programa_id`, sus propios requisitos y su "qué buscás".
La empresa revisa cada perfil como una búsqueda más (lista, preselección,
descartes, cierre), con las mismas pantallas y endpoints.

Cómo se conectan:
- El rookee ve el programa si cumple los requisitos de al menos un perfil
  vivo; su matcheabilidad es la del perfil donde más matchea, y en el detalle
  ve todos los perfiles (`perfiles` en la respuesta).
- Lo que el rookee hace sobre el programa (aplicar, descartar, la carta, las
  encuestas) se copia a cada perfil para el que cumple (`_copiar_interacciones`,
  antes de cada flush), así la empresa lo ve en cada perfil sin tocar nada de
  su lado. Un perfil nunca aparece en las listas del rookee ni de la facultad.
- Pausar o reanudar vale para todo el programa; cubrir o cerrar, para un
  perfil (cuando no queda ninguno abierto, el programa se cierra solo). El plan
  (paga, vencimiento) vive en el programa y se copia a los perfiles.
"""
from __future__ import annotations

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models.empresas import OfertaPasantia
from app.models.enums import EstadoInteraccion, EstadoOferta
from app.models.interacciones import InteraccionMatch

ABIERTOS = (EstadoOferta.ACTIVA, EstadoOferta.PAUSADA)

# Lo que el rookee hizo sobre el programa y la empresa tiene que ver en cada perfil.
CAMPOS_INTERACCION = (
    "estado", "fecha_ultima_accion", "carta_presentacion", "motivo_interes", "como_conocio_empresa",
    "motivo_descarte", "comentario_descarte", "comentario_reconsideracion",
    "estado_mediacion", "mediacion_facultad_id", "mediacion_fecha", "fecha_aplicacion", "respuestas_preguntas",
)
NO_NULOS = ("estado", "fecha_ultima_accion")

# Lo que es del programa y no de cada perfil: si se edita desde un perfil, se
# copia al programa y a los demás perfiles.
# El área es de cada perfil desde la Ronda 91 (un programa suele buscar para
# varias áreas o rotar entre ellas).
CAMPOS_COMUNES = (
    "descripcion", "tipo_puesto", "dirigida_a", "horas_semanales", "horas_diarias",
    "franja_horaria_trabajo", "modalidad", "esquema_hibrido", "localidad_trabajo", "provincia_trabajo",
    "remuneracion_mensual", "remuneracion_maxima", "duracion_meses", "fecha_inicio_estimada", "beneficios",
    "carta_presentacion_modo", "filtro_duro_franja_horaria", "filtro_duro_modalidad", "mostrar_avance",
    "preguntas_aplicar",
)


# Área de un perfil cuyos rookees rotan entre áreas (Ronda 91): cuenta como
# cualquier área en los filtros del rookee y en el interés automático.
AREA_ROTATIVA = "Rota entre áreas"


def areas_de_oferta(oferta: OfertaPasantia) -> list[str]:
    """Las áreas que cuentan para filtrar: las de sus perfiles abiertos en un
    programa, la propia en cualquier otra búsqueda."""
    if oferta.es_programa:
        return sorted({p.area for p in perfiles_abiertos(oferta) if p.area})
    return [oferta.area] if oferta.area else []


def acepta_area(lista, oferta: OfertaPasantia) -> bool:
    """`lista`: las áreas elegidas por el rookee (con "*" = todas)."""
    areas = areas_de_oferta(oferta)
    return bool(lista) and ("*" in lista or AREA_ROTATIVA in areas or any(a in lista for a in areas))


def perfiles_abiertos(programa: OfertaPasantia) -> list[OfertaPasantia]:
    return [p for p in programa.perfiles if p.estado in ABIERTOS]


def perfiles_compatibles(db: Session, alumno, programa: OfertaPasantia) -> list[OfertaPasantia]:
    from app.services.matching import alumno_cumple_requisitos_oferta
    return [p for p in perfiles_abiertos(programa) if alumno_cumple_requisitos_oferta(db, alumno, p)]


def _requisitos(perfil: OfertaPasantia) -> dict:
    return {
        "carreras": sorted(c.carrera for c in perfil.carreras),
        "universidades": sorted(u.universidad for u in perfil.universidades),
        "promedio_minimo": perfil.promedio_minimo,
        "porcentaje_minimo_materias": perfil.porcentaje_minimo_materias,
        "anio_carrera_minimo": perfil.anio_carrera_minimo,
        "prompt_perfil_buscado": perfil.prompt_perfil_buscado,
        "habilidades_deseadas": perfil.habilidades_deseadas,
        "cupo": perfil.vacantes_disponibles,
        "area": perfil.area,
        "tareas": perfil.tareas_perfil,
    }


def matcheabilidad_programa(db: Session, alumno, programa: OfertaPasantia) -> dict:
    """La del perfil donde más matchea (puntaje, explicación y desglose) más
    `perfiles`: todos los perfiles abiertos, con sus requisitos y, en los que
    cumple, su matcheabilidad."""
    from app.services.matcheabilidad import SIN_MATCHEABILIDAD, calcular_matcheabilidad
    from app.services.matching import alumno_cumple_requisitos_oferta
    mejor = dict(SIN_MATCHEABILIDAD)
    perfiles = []
    for p in perfiles_abiertos(programa):
        cumple = alumno_cumple_requisitos_oferta(db, alumno, p)
        r = calcular_matcheabilidad(db, alumno, p) if cumple else dict(SIN_MATCHEABILIDAD)
        perfiles.append({
            "id": p.id, "nombre": p.nombre_perfil, "compatible": cumple,
            "matcheabilidad": r["score"], "matcheabilidad_explicacion": r["explicacion"],
            "matcheabilidad_detalle": r["detalle"], **_requisitos(p),
        })
        if cumple and (mejor["score"] is None or (r["score"] is not None and r["score"] > mejor["score"])):
            mejor = r
    return {**mejor, "perfiles": perfiles}


def candidatos_programa(db: Session, programa: OfertaPasantia, **kwargs) -> dict:
    """get_candidatos_para_oferta del programa: los de todos sus perfiles, una
    vez cada uno, con la matcheabilidad del perfil donde más matchea. Lo usan
    los avisos de oferta nueva, el precálculo y la facultad."""
    from app.services.matching import get_candidatos_para_oferta
    por_alumno: dict[int, dict] = {}
    for p in perfiles_abiertos(programa):
        for item in get_candidatos_para_oferta(db, p, **kwargs)["aplican"]:
            previo = por_alumno.get(item["alumno"].id)
            if previo is None or (item.get("matcheabilidad") or -1) > (previo.get("matcheabilidad") or -1):
                por_alumno[item["alumno"].id] = item
    return {"aplican": list(por_alumno.values()), "no_aplican": []}


def sincronizar_plan(programa: OfertaPasantia) -> None:
    for p in programa.perfiles:
        p.plan_busqueda = programa.plan_busqueda
        p.vence_el = programa.vence_el


def titulo_perfil(titulo_programa: str, nombre: str) -> str:
    return f"{titulo_programa} · {nombre}"


# ------------------------------------------------------------ estados ------

def _estado_silencioso(perfil: OfertaPasantia, nuevo: EstadoOferta, momento, por_vencimiento: bool) -> None:
    """Cambia el estado de un perfil sin avisar a nadie: el aviso ya lo mandó
    el programa (o lo manda el perfil que se cerró)."""
    anterior = perfil.estado
    perfil.estado = nuevo
    perfil.fecha_ultimo_cambio_estado = momento
    perfil.pausada_por_vencimiento = por_vencimiento and nuevo == EstadoOferta.PAUSADA
    if anterior == EstadoOferta.ACTIVA:
        perfil.fecha_cierre = momento
    elif nuevo == EstadoOferta.ACTIVA:
        perfil.fecha_cierre = None


def cascada_desde_programa(programa: OfertaPasantia, anterior: EstadoOferta, nuevo: EstadoOferta,
                           por_vencimiento: bool, cambio_anterior=None) -> None:
    """Después de cambiar el estado del programa, lo copia a sus perfiles.
    `cambio_anterior`: cuándo había cambiado el programa antes (al reabrir un
    programa cerrado, vuelven los perfiles que se cerraron junto con él, no los
    que la empresa cerró o cubrió antes)."""
    momento = programa.fecha_ultimo_cambio_estado
    for p in programa.perfiles:
        if nuevo in ABIERTOS:
            revivir = (
                anterior not in ABIERTOS and p.estado == EstadoOferta.CERRADA and cambio_anterior is not None
                and p.fecha_ultimo_cambio_estado is not None
                and abs((p.fecha_ultimo_cambio_estado - cambio_anterior).total_seconds()) < 2
            )
            if p.estado in ABIERTOS or revivir:
                _estado_silencioso(p, nuevo, momento, por_vencimiento)
        elif p.estado in ABIERTOS:
            _estado_silencioso(p, EstadoOferta.CERRADA, momento, por_vencimiento)


def cerrar_si_no_queda_ninguno(perfil: OfertaPasantia) -> None:
    """Después de cubrir o cerrar un perfil: si era el último abierto, el
    programa termina (cubierto si se cubrió algún perfil)."""
    programa = perfil.programa
    if programa is None or programa.estado not in ABIERTOS or perfiles_abiertos(programa):
        return
    cubierto = any(p.estado == EstadoOferta.CUBIERTA for p in programa.perfiles)
    _estado_silencioso(programa, EstadoOferta.CUBIERTA if cubierto else EstadoOferta.CERRADA, perfil.fecha_ultimo_cambio_estado, False)


# ------------------------------------------------ aplicaciones copiadas ------

def _copiar_interacciones(session: Session, flush_context, instances) -> None:
    pendientes = [
        obj for obj in list(session.new) + list(session.dirty)
        if isinstance(obj, InteraccionMatch) and obj.oferta_id is not None
    ]
    if not pendientes:
        return
    with session.no_autoflush:
        for inter in pendientes:
            programa = session.get(OfertaPasantia, inter.oferta_id)
            if programa is None or not programa.es_programa:
                continue
            from app.models.alumnos import Alumno
            alumno = inter.alumno or session.get(Alumno, inter.alumno_id)
            if alumno is None:
                continue
            compatibles = {p.id for p in perfiles_compatibles(session, alumno, programa)}
            existentes = {
                i.oferta_id: i for i in session.query(InteraccionMatch).filter(
                    InteraccionMatch.alumno_id == alumno.id,
                    InteraccionMatch.oferta_id.in_([p.id for p in programa.perfiles] or [-1]),
                )
            }
            for p in programa.perfiles:
                copia = existentes.get(p.id)
                if copia is None:
                    if p.id not in compatibles:
                        continue
                    copia = InteraccionMatch(alumno_id=alumno.id, oferta_id=p.id)
                    session.add(copia)
                for campo in CAMPOS_INTERACCION:
                    valor = getattr(inter, campo)
                    if valor is not None or campo not in NO_NULOS:
                        setattr(copia, campo, valor)


event.listen(Session, "before_flush", _copiar_interacciones)


def copiar_a_perfil_nuevo(db: Session, perfil: OfertaPasantia) -> None:
    """Un perfil que se suma a un programa publicado: le copia las
    aplicaciones del programa de los rookees que cumplen sus requisitos."""
    from app.services.matching import alumno_cumple_requisitos_oferta
    programa = perfil.programa
    for inter in db.query(InteraccionMatch).filter(InteraccionMatch.oferta_id == programa.id):
        if inter.estado != EstadoInteraccion.INTERESADO or not alumno_cumple_requisitos_oferta(db, inter.alumno, perfil):
            continue
        copia = InteraccionMatch(alumno_id=inter.alumno_id, oferta_id=perfil.id)
        for campo in CAMPOS_INTERACCION:
            setattr(copia, campo, getattr(inter, campo))
        db.add(copia)
    db.flush()
