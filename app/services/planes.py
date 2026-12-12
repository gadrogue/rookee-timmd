"""Planes de empresa y control de las facultades (2026-10-28).

- Plan premium (`Empresa.plan == "premium"`): todo lo que ya existía —
  matcheabilidad, lista instantánea de candidatos compatibles, filtros por
  matcheabilidad, rescate de filtros duros y contacto directo por chat.
- Plan tradicional (gratis, default de las cuentas nuevas): publica igual,
  pero no configura ni ve la matcheabilidad, no tiene lista de candidatos
  compatibles ni chat; solo ve a un estudiante cuando ese estudiante marcó
  "Me interesa" en su oferta (y, si su facultad tiene la mediación activada,
  recién cuando la facultad lo aprueba).

El plan se evalúa POR PAR empresa-estudiante: una facultad puede restringir a
una empresa (FacultadEmpresaRestringida) y entonces, con los estudiantes de
esa facultad, la empresa funciona como tradicional aunque sea premium. Una
misma oferta puede mezclar candidatos de los dos casos.

Pertenencia a una facultad: el mismo criterio de texto exacto que el panel de
facultades (`_alumnos_de` en app/routers/facultades.py) — misma universidad
y carrera dentro de las suyas (o `todas_las_carreras`). Solo cuentan las
facultades aprobadas y no suspendidas."""
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.alumnos import Alumno
from app.models.creditos import LoteCreditos, RegaloPrimeraBusqueda
from app.models.empresas import Empresa
from app.models.enums import EstadoInteraccion, EstadoOferta
from app.models.facultades import Facultad, FacultadEmpresaRestringida

PLAN_TRADICIONAL = "tradicional"
PLAN_PREMIUM = "premium"

# Búsqueda paga (Ronda 87, 2026-11-15). Cada búsqueda es gratis o paga y dura
# 60 días desde que se publica (o se activa), pase lo que pase: aunque se pause.
# Al vencer deja de verse (se pausa) y a los 7 días se cierra sola si la
# empresa no la cubrió ni la renovó. La cuenta es premium (chat, estadísticas,
# perfil personalizado) mientras tenga una búsqueda paga vigente, y el chat
# sigue abierto 7 días más para las conversaciones que ya tenía. Las funciones
# de cada búsqueda (lista de compatibles, matcheabilidad, comparador, pesos)
# dependen de que ESA búsqueda sea paga. `Empresa.plan == "premium"` es el
# premium que pone a mano la administración: vale para todo, como antes.
BUSQUEDA_GRATIS = "gratis"
BUSQUEDA_PAGA = "paga"
BUSQUEDA_PENDIENTE = "pendiente"
DIAS_BUSQUEDA = 60
DIAS_RENOVACION_CORTA = 30
DIAS_AVISO_VENCIMIENTO = 7      # también: desde cuándo se puede renovar
DIAS_CIERRE_TRAS_VENCER = 7
DIAS_GRACIA_CHAT = 7
DIAS_ENTRE_GRATIS = 182         # una búsqueda gratis cada 6 meses
DIAS_VIGENCIA_CREDITOS = 365
MAX_CARRERAS_GRATIS = 5
CANTIDADES_CREDITOS = (1, 3, 6, 10)
HORA_AR = timezone(timedelta(hours=-3))

MEDIACION_PENDIENTE = "pendiente"
MEDIACION_APROBADA = "aprobada"
MEDIACION_RECHAZADA = "rechazada"
MEDIACION_OCULTA = (MEDIACION_PENDIENTE, MEDIACION_RECHAZADA)


def facultad_cubre(f: Facultad, alumno: Alumno) -> bool:
    return alumno.universidad == f.universidad and (f.todas_las_carreras or alumno.carrera in f.nombres_carreras)


def _activas(q):
    return q.filter(Facultad.aprobada == True, Facultad.suspendido == False, Facultad.eliminada_en.is_(None))  # noqa: E712


def facultades_del_alumno(db: Session, alumno: Alumno) -> list[Facultad]:
    from app.services.demo import es_demo, mismo_mundo
    candidatas = _activas(db.query(Facultad).filter(
        Facultad.universidad == alumno.universidad, mismo_mundo(Facultad.email, es_demo(alumno.email)),
    )).all()
    return [f for f in candidatas if facultad_cubre(f, alumno)]


def facultades_que_restringen(db: Session, empresa: Empresa) -> list[Facultad]:
    return _activas(
        db.query(Facultad).join(FacultadEmpresaRestringida, FacultadEmpresaRestringida.facultad_id == Facultad.id)
        .filter(FacultadEmpresaRestringida.empresa_id == empresa.id)
    ).all()


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _utc(dt: datetime | None) -> datetime | None:
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def fecha_ar(dt: datetime) -> str:
    return _utc(dt).astimezone(HORA_AR).strftime("%d/%m/%Y")


def premium_manual(empresa: Empresa) -> bool:
    return empresa.plan == PLAN_PREMIUM


def busqueda_premium(oferta) -> bool:
    """Las funciones pagas de una búsqueda: es paga (vigente o vencida, así
    después de vencer la empresa sigue viendo lo que tenía) o la empresa tiene
    premium manual. Las búsquedas de antes de la Ronda 87 siguen a la empresa."""
    return premium_manual(oferta.empresa) or oferta.plan_busqueda == BUSQUEDA_PAGA


def fin_busquedas_pagas(empresa: Empresa) -> datetime | None:
    """Hasta cuándo dura la búsqueda paga que vence último (None si nunca tuvo)."""
    fines = [_utc(o.vence_el) for o in empresa.ofertas if o.plan_busqueda == BUSQUEDA_PAGA and o.vence_el]
    return max(fines) if fines else None


def cuenta_premium(empresa: Empresa, con_gracia: bool = False) -> bool:
    """Chat, estadísticas y perfil personalizado. `con_gracia`: los 7 días en
    que el chat sigue abierto después de que vence la última búsqueda paga."""
    if premium_manual(empresa):
        return True
    fin = fin_busquedas_pagas(empresa)
    if fin is None:
        return False
    if con_gracia:
        fin += timedelta(days=DIAS_GRACIA_CHAT)
    return fin > _ahora()


def evaluador_premium(db: Session, empresa: Empresa, oferta=None, con_gracia: bool = False):
    """Devuelve una función alumno -> bool (premium con ese estudiante). Con
    `oferta`, lo que cuenta es esa búsqueda; sin ella, la cuenta. Hace a lo
    sumo una consulta; pensado para recorrer listas de candidatos."""
    base = busqueda_premium(oferta) if oferta is not None else cuenta_premium(empresa, con_gracia)
    if not base:
        return lambda alumno: False
    restringen = facultades_que_restringen(db, empresa)
    return lambda alumno: not any(facultad_cubre(f, alumno) for f in restringen)


def es_premium_con(db: Session, empresa: Empresa, alumno: Alumno, oferta=None, con_gracia: bool = False) -> bool:
    return evaluador_premium(db, empresa, oferta, con_gracia)(alumno)


def chat_con(db: Session, empresa: Empresa, alumno: Alumno) -> bool:
    """Si una conversación que ya existe se puede seguir usando (incluye los 7
    días de gracia). Empezar una nueva exige es_premium_con, sin gracia."""
    return es_premium_con(db, empresa, alumno, con_gracia=True)


# --- Créditos, gratis y vencimientos (Ronda 87) ------------------------------

def lotes_vigentes(empresa: Empresa) -> list[LoteCreditos]:
    """Los que se pueden usar, en el orden en que se usan: primero el regalo
    (así la primera búsqueda paga es la de regalo) y después el que vence antes."""
    ahora = _ahora()
    return sorted(
        (l for l in empresa.lotes_creditos if l.usados < l.cantidad and _utc(l.vence_el) > ahora),
        key=lambda l: (not l.es_regalo, _utc(l.vence_el)),
    )


def creditos_disponibles(empresa: Empresa) -> int:
    return sum(l.cantidad - l.usados for l in lotes_vigentes(empresa))


def usar_credito(empresa: Empresa) -> LoteCreditos | None:
    """Usa un crédito (ver el orden en lotes_vigentes) y devuelve su lote, o
    None si no quedan. Usar el de regalo hace contar los 6 meses de la gratis
    (el regalo reemplaza a la gratis del primer semestre), salvo que ya haya
    usado una gratis: ahí sigue contando desde esa. No hace commit."""
    lotes = lotes_vigentes(empresa)
    if not lotes:
        return None
    lote = lotes[0]
    lote.usados += 1
    if lote.es_regalo and empresa.ultima_gratis_en is None:
        empresa.ultima_gratis_en = _ahora()
    return lote


def sumar_creditos(db: Session, empresa: Empresa, cantidad: int, nota: str | None = None) -> LoteCreditos:
    lote = LoteCreditos(cantidad=cantidad, usados=0, vence_el=_ahora() + timedelta(days=DIAS_VIGENCIA_CREDITOS), nota=nota)
    empresa.lotes_creditos.append(lote)
    db.add(lote)
    return lote


# --- Primera búsqueda paga de regalo (Ronda 100, 2026-11-24) -----------------
# Boceto: https://claude.ai/artifact/VVycrYrQuuy9LfvpAmERWc. Una por CUIT, se
# da al verificarse la empresa si nunca compró nada (puede haber publicado
# gratis). Es un crédito más (sirve para un perfil de programa o para renovar)
# que se usa antes que los comprados, pero vale 90 días y no 12 meses: es para
# probar la paga ahora. Se avisa 7 días antes de que venza; si vence sin usarse,
# se pierde y vuelve la gratis. Mientras no lo use no hay búsqueda gratis.

NOTA_REGALO = "Primera búsqueda paga de regalo"
DIAS_VIGENCIA_REGALO = 90


def _cuit_digitos(cuit) -> str:
    return "".join(c for c in (cuit or "") if c.isdigit())


def lote_regalo(empresa: Empresa) -> LoteCreditos | None:
    """El regalo sin usar y vigente, si lo tiene."""
    return next((l for l in lotes_vigentes(empresa) if l.es_regalo), None)


def regalo_pendiente(empresa: Empresa) -> bool:
    return lote_regalo(empresa) is not None


def compro_algo(db: Session, empresa: Empresa) -> bool:
    """Si alguna vez pagó o pidió pagar: búsquedas compradas, un pedido que no
    se rechazó o una búsqueda paga (también las de antes de los planes que
    quedaron pagas con la Ronda 88)."""
    from app.models.empresas import OfertaPasantia
    if any(not l.es_regalo for l in empresa.lotes_creditos):
        return True
    if any(p.estado != "rechazado" for p in empresa.pedidos_plan):
        return True
    return db.query(OfertaPasantia.id).filter(
        OfertaPasantia.empresa_id == empresa.id,
        OfertaPasantia.plan_busqueda.in_((BUSQUEDA_PAGA, BUSQUEDA_PENDIENTE)),
        OfertaPasantia.de_regalo.is_(False),
    ).first() is not None


def puede_recibir_regalo(db: Session, empresa: Empresa) -> bool:
    """Si le corresponde el regalo cuando se verifique (o ahora, si ya está
    verificada): CUIT que nunca lo recibió, que nunca compró nada y sin
    premium manual."""
    cuit = _cuit_digitos(empresa.cuit)
    if len(cuit) != 11 or premium_manual(empresa):
        return False
    if db.get(RegaloPrimeraBusqueda, cuit) is not None:
        return False
    return not compro_algo(db, empresa)


def otorgar_regalo(db: Session, empresa: Empresa) -> bool:
    """Le da la búsqueda de regalo si está verificada y le corresponde. Devuelve
    si se la dio. No hace commit."""
    if not empresa.verificada or not puede_recibir_regalo(db, empresa):
        return False
    lote = sumar_creditos(db, empresa, 1, nota=NOTA_REGALO)
    lote.es_regalo = True
    lote.vence_el = _ahora() + timedelta(days=DIAS_VIGENCIA_REGALO)
    db.add(RegaloPrimeraBusqueda(cuit=_cuit_digitos(empresa.cuit), empresa_id=empresa.id))
    return True


def gratis_disponible_el(empresa: Empresa) -> datetime | None:
    """None si puede publicar gratis hoy; si no, desde cuándo."""
    if empresa.ultima_gratis_en is None:
        return None
    proxima = _utc(empresa.ultima_gratis_en) + timedelta(days=DIAS_ENTRE_GRATIS)
    return proxima if proxima > _ahora() else None


def vencida(oferta) -> bool:
    return oferta.vence_el is not None and _utc(oferta.vence_el) <= _ahora()


def paga_vigente(oferta) -> bool:
    """Búsqueda paga con sus días corriendo. No se pausa por falta de actividad
    antes de vencer: la empresa pagó esos días (revisión legal 2026-11-24, H5)."""
    return oferta.plan_busqueda == BUSQUEDA_PAGA and oferta.vence_el is not None and not vencida(oferta)


def motivo_no_renovable(oferta) -> str | None:
    """Por qué todavía no se puede renovar o pasar a paga (None = se puede).
    Una gratis se pasa a paga cuando quiera; una paga, desde 7 días antes de
    vencer (o ya vencida, mientras no se haya cubierto)."""
    if oferta.plan_busqueda == BUSQUEDA_PENDIENTE:
        return "Esta búsqueda todavía espera que la activemos."
    if oferta.estado == EstadoOferta.CUBIERTA:
        return "La búsqueda ya está cubierta."
    if oferta.estado == EstadoOferta.CERRADA and not vencida(oferta):
        return "La búsqueda está cerrada: reactivala antes de renovarla."
    if oferta.plan_busqueda == BUSQUEDA_PAGA and oferta.vence_el is not None:
        desde = _utc(oferta.vence_el) - timedelta(days=DIAS_AVISO_VENCIMIENTO)
        if desde > _ahora():
            return f"Podés renovarla desde el {fecha_ar(desde)}."
    return None


def activar_paga(db: Session, oferta, dias: int = DIAS_BUSQUEDA) -> list:
    """Deja la búsqueda paga por `dias` más: desde su vencimiento si ya era
    paga y no venció, si no desde hoy. Si estaba esperando activación o vencida,
    vuelve a publicarse. No hace commit; devuelve los mails a los rookees."""
    from app.services import postulaciones
    ahora = _ahora()
    vence = _utc(oferta.vence_el)
    estaba_vencida = vence is not None and vence <= ahora
    era_pendiente = oferta.plan_busqueda == BUSQUEDA_PENDIENTE
    if oferta.plan_busqueda == BUSQUEDA_PAGA and vence is not None and vence > ahora:
        oferta.vence_el = vence + timedelta(days=dias)
    else:
        oferta.vence_el = ahora + timedelta(days=dias)
    oferta.plan_busqueda = BUSQUEDA_PAGA
    if era_pendiente:
        oferta.fecha_publicacion = ahora
    if (era_pendiente or estaba_vencida) and oferta.estado in (EstadoOferta.PAUSADA, EstadoOferta.CERRADA):
        return postulaciones.cambiar_estado(db, oferta, EstadoOferta.ACTIVA)
    return []


def _regalo_al_verificar(empresa: Empresa) -> bool:
    from sqlalchemy.orm import object_session
    db = object_session(empresa)
    return bool(db is not None and not empresa.verificada and puede_recibir_regalo(db, empresa))


def estado_plan(empresa: Empresa) -> dict:
    """Lo que el panel de la empresa necesita para elegir cómo publicar y para
    los carteles de vencimiento y del chat."""
    ahora = _ahora()
    lotes = lotes_vigentes(empresa)
    fin = fin_busquedas_pagas(empresa)
    fin_chat = fin + timedelta(days=DIAS_GRACIA_CHAT) if fin else None
    manual = premium_manual(empresa)
    yo = getattr(empresa, "usuario_actual", None)
    return {
        "premium_manual": manual,
        # Pedir una búsqueda paga, una renovación o un pack es de un
        # administrador del equipo (Ronda 97); usar las compradas, de cualquiera.
        "puede_pedir": yo is None or yo.es_admin,
        "premium_hasta": fin if (fin and fin > ahora and not manual) else None,
        "chat_hasta": fin_chat if (not manual and fin and fin <= ahora < fin_chat) else None,
        "creditos": sum(l.cantidad - l.usados for l in lotes),
        "creditos_vencen_el": _utc(lotes[0].vence_el) if lotes else None,
        "gratis_disponible_el": gratis_disponible_el(empresa),
        "regalo_disponible": regalo_pendiente(empresa),
        "regalo_vence_el": _utc(lote_regalo(empresa).vence_el) if regalo_pendiente(empresa) else None,
        # Para el Inicio de una cuenta que todavía se está verificando.
        "regalo_al_verificar": _regalo_al_verificar(empresa),
        "max_carreras_gratis": MAX_CARRERAS_GRATIS,
        "pedidos_pendientes": [
            {"id": p.id, "tipo": p.tipo, "cantidad": p.cantidad, "dias": p.dias, "oferta_id": p.oferta_id}
            for p in empresa.pedidos_plan if p.estado == "pendiente"
        ],
    }


def interes_visible(interaccion) -> bool:
    """Si en plan tradicional la empresa ya puede ver a este estudiante por
    esta interacción: marcó "Me interesa" y la facultad no lo tiene en
    revisión ni lo rechazó."""
    return (
        interaccion is not None and interaccion.estado == EstadoInteraccion.INTERESADO
        and interaccion.estado_mediacion not in MEDIACION_OCULTA
    )


def empresa_ve_interaccion(db: Session, empresa: Empresa, alumno: Alumno, interaccion, oferta=None) -> bool:
    oferta = oferta if oferta is not None else getattr(interaccion, "oferta", None)
    return es_premium_con(db, empresa, alumno, oferta=oferta) or interes_visible(interaccion)


def aplicar_mediacion(db: Session, empresa: Empresa, alumno: Alumno, interaccion, oferta=None) -> None:
    """Se llama al marcar "Me interesa". Si con este estudiante la empresa
    funciona como tradicional y alguna facultad suya tiene la mediación
    activada, el interés queda pendiente de revisión. Si ya hubo una decisión
    de la facultad (aprobada/rechazada) se respeta: volver a marcar interés
    no la saltea ni la vuelve a pedir."""
    if interaccion.estado_mediacion in (MEDIACION_APROBADA, MEDIACION_RECHAZADA):
        return
    oferta = oferta if oferta is not None else interaccion.oferta
    if not es_premium_con(db, empresa, alumno, oferta=oferta):
        mediadora = next((f for f in facultades_del_alumno(db, alumno) if f.mediacion_activada), None)
        if mediadora:
            interaccion.estado_mediacion = MEDIACION_PENDIENTE
            interaccion.mediacion_facultad_id = mediadora.id
            interaccion.mediacion_fecha = None
            return
    interaccion.estado_mediacion = None
    interaccion.mediacion_facultad_id = None


def candidatos_para_empresa(db: Session, empresa: Empresa, oferta, incluir_no_aplican: bool = False, con_matcheabilidad: bool = True):
    """get_candidatos_para_oferta filtrado por el plan: es lo que tiene que
    usar cualquier endpoint de empresa que muestre o autorice ver a un
    candidato (lista, detalle, CV, certificados, preselección, descarte)."""
    from app.services.matching import get_candidatos_para_oferta
    return get_candidatos_para_oferta(
        db, oferta, incluir_no_aplican=incluir_no_aplican, premium_con=evaluador_premium(db, empresa, oferta),
        con_matcheabilidad=con_matcheabilidad,
    )
