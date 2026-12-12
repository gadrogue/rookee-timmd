"""Centro de notificaciones de los cuatro roles (Ronda 70, 2026-11-04).

Reemplaza a `notificaciones_email.py`. Todo aviso pasa por `notificar` /
`notificar_varios`, que:

1. guarda un `Aviso` (lo que se ve en la campanita de la barra superior);
2. según la preferencia del usuario para esa categoría decide el mail:
   al instante, en el resumen diario o semanal, o ninguno;
3. devuelve los mails a mandar ya armados (`Mail`), para que el request los
   pase a un BackgroundTask con `programar` — el background task solo los
   manda, nunca toca la sesión de DB (patrón del CLAUDE.md).

Los resúmenes y los recordatorios los arma `app/services/avisos_programados.py`
una vez por día.

Para sumar un aviso: una `Categoria` en `CATALOGO` (sin migración: las
preferencias son clave/valor) y un `notificar(...)` donde pasa el evento.
"""
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Callable, Iterable

from fastapi import BackgroundTasks
from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.avisos import Aviso, PreferenciaAviso
from app.services.email import enviar_email, url_frontend

INSTANTE, DIARIO, SEMANAL, NUNCA = "instante", "diario", "semanal", "nunca"
ETIQUETAS_FRECUENCIA = {INSTANTE: "Al instante", DIARIO: "Resumen diario", SEMANAL: "Resumen semanal", NUNCA: "No"}
TODAS = (INSTANTE, DIARIO, SEMANAL, NUNCA)
SIN_SEMANAL = (INSTANTE, DIARIO, NUNCA)
SI_NO = (INSTANTE, NUNCA)  # recordatorios: los arma la tarea diaria, así que "al instante" = ese día

# Tope de mails "al instante" por usuario y por día: los que pasan van al
# resumen del día siguiente.
TOPE_MAILS_DIA = 15

CLAVE_PAUSA = "pausar_mails"

# Varios usuarios por empresa (Ronda 98, 2026-11-22). Los avisos de empresa son
# de cada PERSONA del equipo: en `avisos` y `preferencias_aviso`,
# destinatario_tipo "empresa" + destinatario_id = UsuarioEmpresa.id (el primer
# administrador de cada empresa vieja tiene el mismo id que la empresa, así lo
# de antes quedó a su nombre). Quien llama a notificar sigue pasando ids de
# EMPRESA: notificar_varios los reparte entre las personas (los fijos, solo a
# los administradores). Los ajustes de la empresa (avisar_preseleccion) son de
# la cuenta, no de una persona: se guardan como CUENTA_EMPRESA + empresa.id.
CUENTA_EMPRESA = "cuenta_emp"


@dataclass(frozen=True)
class Categoria:
    clave: str
    grupo: str
    titulo: str
    detalle: str
    default: str = INSTANTE
    opciones: tuple = SIN_SEMANAL
    fija: bool = False                 # aviso de servicio: siempre por mail, no se configura
    etiquetas: dict = field(default_factory=dict)  # textos propios de las opciones (ej. recordatorios)


@dataclass(frozen=True)
class Ajuste:
    clave: str
    grupo: str
    titulo: str
    detalle: str
    default: bool = False


_SI_NO_TXT = {INSTANTE: "Por mail", NUNCA: "No"}

GRUPO_EQUIPO = "Tu equipo"

CATALOGO: dict[str, list[Categoria]] = {
    "alumno": [
        Categoria("mensajes", "Mensajes", "Mensajes nuevos de empresas",
                  "Cuando una empresa te escribe. Si te manda varios seguidos, te llega un solo aviso hasta que leas la conversación."),
        Categoria("recordatorio_mensajes", "Mensajes", "Mensajes que esperan tu respuesta",
                  "Un recordatorio si una empresa te escribió hace más de 2 días y todavía no le contestaste, y otro a los 7.",
                  opciones=SI_NO, etiquetas=_SI_NO_TXT),
        Categoria("ofertas_nuevas", "Ofertas", "Ofertas nuevas para vos",
                  "Ofertas recién publicadas compatibles con vos (cumplís con la carrera, la universidad y los requisitos).",
                  default=DIARIO, opciones=TODAS),
        Categoria("preseleccion", "Ofertas", "Te preseleccionaron",
                  "Cuando una empresa te suma a su preselección para una oferta. Solo te llega si la empresa eligió avisarte."),
        Categoria("entrevista", "Ofertas", "Te quieren entrevistar",
                  "Cuando una empresa te pasa a entrevista en una oferta a la que aplicaste."),
        Categoria("cambios_oferta", "Ofertas", "Cambios en ofertas a las que aplicaste",
                  "Cuando una empresa pausa, reactiva, cierra o cubre una oferta a la que aplicaste o en la que estás en contacto."),
        Categoria("contacto_empresa", "Ofertas", "Una empresa pidió tu contacto",
                  "Cuando una empresa te quiere contactar por una oferta a la que aplicaste y le compartimos tu email."),
        Categoria("resultado_postulacion", "Ofertas", "Resultado de tus aplicaciones",
                  "Cuando una empresa te elige o te comunica que no va a avanzar.", fija=True),
        Categoria("postulacion_facultad", "Tu facultad", "Decisiones de tu facultad",
                  "Cuando tu facultad aprueba o no aprueba una de tus aplicaciones antes de que la vea la empresa."),
        Categoria("seguis_buscando", "Tu cuenta", "¿Seguís buscando?",
                  "Te preguntamos si seguís buscando cuando hace mucho que no entrás, para que las empresas sepan si pueden contar con vos.",
                  fija=True),
        Categoria("cuenta", "Tu cuenta", "Verificación y cambios en tu perfil",
                  "El resultado de la revisión de tu constancia o tu título, y los cambios que haga la administración en tu perfil.", fija=True),
    ],
    "empresa": [
        Categoria("mensajes", "Mensajes", "Mensajes nuevos de rookees",
                  "Cuando un rookee te responde. Si te manda varios seguidos, te llega un solo aviso hasta que leas la conversación."),
        Categoria("recordatorio_mensajes", "Mensajes", "Rookees que esperan tu respuesta",
                  "Un recordatorio si un rookee te escribió hace más de 2 días y todavía no le contestaste, y otro a los 7.",
                  opciones=SI_NO, etiquetas=_SI_NO_TXT),
        Categoria("interes_nuevo", "Rookees", "Aplicaciones nuevas",
                  "Cuando un rookee aplica a una de tus búsquedas.",
                  default=DIARIO, opciones=TODAS),
        Categoria("descarte_preseleccionado", "Rookees", "Un preseleccionado marcó \"No me interesa\"",
                  "Solo de rookees que tenías en la preselección de esa búsqueda. El resto de los \"No me interesa\" los ves en las estadísticas."),
        Categoria("interesados_sin_revisar", "Rookees", "Aplicaciones sin revisar",
                  "Un recordatorio si un rookee aplicó a una búsqueda a tu cargo hace más de 10 días y todavía no lo revisaste.",
                  opciones=SI_NO, etiquetas=_SI_NO_TXT),
        Categoria("vigencia_busqueda", "Tus búsquedas", "¿Tu búsqueda sigue vigente?",
                  "Te preguntamos si una búsqueda a tu cargo sin actividad sigue vigente, antes de pausarla o cerrarla.", fija=True),
        Categoria("plan_busqueda", "Tus búsquedas", "Vencimiento de tus búsquedas",
                  "Cuando una búsqueda está por vencer o venció, y cuando activamos una búsqueda paga o las búsquedas que compraste.",
                  fija=True),
        Categoria("ofertas_sin_movimiento", "Tus búsquedas", "Búsquedas sin movimiento",
                  "Un aviso por semana si una búsqueda activa a tu cargo no recibió ninguna aplicación en los últimos 7 días.",
                  opciones=SI_NO, etiquetas=_SI_NO_TXT),
        # Solo se muestran si hay más de una persona en el equipo (GRUPO_EQUIPO).
        Categoria("mencion", GRUPO_EQUIPO, "Te mencionaron en una nota",
                  "Cuando alguien de tu equipo te menciona con @ en una nota sobre un rookee."),
        Categoria("responsable", GRUPO_EQUIPO, "Te dejaron a cargo de una búsqueda",
                  "Cuando alguien de tu equipo te pone como responsable de una búsqueda. Desde ahí, sus recordatorios te llegan a vos."),
        Categoria("cuenta", "Tu cuenta", "Tu cuenta y tus búsquedas",
                  "Verificación de la cuenta, cambios que hace la administración en tu perfil y tus búsquedas, y cuando una facultad limita tu acceso.",
                  fija=True),
    ],
    "facultad": [
        Categoria("postulaciones_pendientes", "Para revisar", "Postulaciones para revisar",
                  "Cuando un rookee de tu bolsa aplica y la aplicación espera tu aprobación.",
                  default=DIARIO, opciones=TODAS),
        Categoria("constancias_pendientes", "Para revisar", "Constancias y títulos para revisar",
                  "Cuando un rookee de tu bolsa sube un documento que la revisión automática no pudo aprobar.",
                  default=DIARIO, opciones=TODAS),
        Categoria("ofertas_nuevas_facultad", "Ofertas", "Ofertas nuevas para tu bolsa",
                  "Ofertas recién publicadas dirigidas a tus carreras.", default=SEMANAL, opciones=TODAS),
        Categoria("cuenta", "Tu cuenta", "Tu cuenta",
                  "Cuando la administración de rookee aprueba tu facultad o cambia sus datos.", fija=True),
    ],
    "admin": [
        Categoria("facultades_por_aprobar", "Para revisar", "Facultades por aprobar",
                  "Cuando se registra una facultad o cambia su universidad o sus carreras."),
        Categoria("reportes", "Para revisar", "Reportes de conversaciones",
                  "Cuando un rookee o una empresa reporta una conversación."),
        Categoria("pedidos_plan", "Para revisar", "Pedidos de búsquedas pagas",
                  "Cuando una empresa pide una búsqueda paga, una renovación o comprar búsquedas."),
        Categoria("verificaciones", "Para revisar", "Verificaciones pendientes",
                  "Empresas que quedaron pendientes de revisión y documentos de rookees que la IA no pudo aprobar.",
                  default=DIARIO, opciones=TODAS),
        Categoria("comentarios", "Para revisar", "Errores y sugerencias",
                  "Cuando un rookee, una empresa o una facultad carga un comentario con el botón flotante."),
    ],
}

AJUSTES: dict[str, list[Ajuste]] = {
    "empresa": [
        Ajuste("avisar_preseleccion", "Lo que les llega a tus rookees", "Avisarles a los rookees cuando los preseleccionás",
               "Si lo activás, el rookee recibe un aviso cuando lo sumás a la preselección de una búsqueda."),
    ],
}

RUTA_AJUSTES = {
    "alumno": "/panel-alumno?vista=notificaciones",
    "empresa": "/panel-empresa?tab=notificaciones",
    "facultad": "/panel-facultad?seccion=notificaciones",
    "admin": "/panel-admin?seccion=notificaciones",
}
RUTA_PANEL = {"alumno": "/panel-alumno", "empresa": "/panel-empresa", "facultad": "/panel-facultad", "admin": "/panel-admin"}


def categoria(tipo: str, clave: str) -> Categoria:
    for c in CATALOGO[tipo]:
        if c.clave == clave:
            return c
    raise KeyError(f"Categoría de aviso desconocida: {tipo}/{clave}")


def _ajuste(tipo: str, clave: str) -> Ajuste | None:
    return next((a for a in AJUSTES.get(tipo, []) if a.clave == clave), None)


# ---------------------------------------------------------- destinatarios --

@dataclass
class Destinatario:
    tipo: str
    id: int
    email: str | None   # None = no se le manda mail (sin verificar, suspendido...)
    nombre: str
    activo: bool        # False = ni siquiera se guarda el aviso


def _destinatarios(db: Session, tipo: str, ids: Iterable[int]) -> dict[int, Destinatario]:
    ids = list(dict.fromkeys(ids))
    if not ids:
        return {}
    if tipo == "alumno":
        from app.models.alumnos import Alumno
        return {
            a.id: Destinatario(tipo, a.id, a.email if (a.email and a.email_verificado) else None, a.nombre, not a.suspendido and not a.eliminada_en)
            for a in db.query(Alumno).filter(Alumno.id.in_(ids))
        }
    if tipo == "empresa":
        # ids de PERSONAS del equipo (UsuarioEmpresa), ver CUENTA_EMPRESA.
        from app.models.empresas import UsuarioEmpresa
        return {
            u.id: Destinatario(
                tipo, u.id, u.email, u.nombre or "",
                u.aceptado_en is not None and not u.empresa.suspendido and not u.empresa.eliminada_en,
            )
            for u in db.query(UsuarioEmpresa).filter(UsuarioEmpresa.id.in_(ids))
        }
    if tipo == "facultad":
        # ids de PERSONAS del equipo (UsuarioFacultad, Ronda 101), como en empresa.
        from app.models.facultades import UsuarioFacultad
        return {
            u.id: Destinatario(
                tipo, u.id, u.email, u.nombre or "",
                u.aceptado_en is not None and not u.facultad.suspendido and not u.facultad.eliminada_en,
            )
            for u in db.query(UsuarioFacultad).filter(UsuarioFacultad.id.in_(ids))
        }
    if tipo == "admin":
        from app.models.mfa import Administrador
        return {
            a.id: Destinatario(tipo, a.id, a.email, "", bool(a.activo))
            for a in db.query(Administrador).filter(Administrador.id.in_(ids))
        }
    raise ValueError(tipo)


def personas_de_empresas(db: Session, empresa_ids: Iterable[int], solo_admins: bool = False) -> dict[int, int]:
    """{usuario_id: empresa_id} de las personas que ya se sumaron."""
    from app.models.empresas import UsuarioEmpresa
    empresa_ids = list(dict.fromkeys(empresa_ids))
    if not empresa_ids:
        return {}
    q = db.query(UsuarioEmpresa.id, UsuarioEmpresa.empresa_id).filter(
        UsuarioEmpresa.empresa_id.in_(empresa_ids), UsuarioEmpresa.aceptado_en.isnot(None),
    )
    if solo_admins:
        q = q.filter(UsuarioEmpresa.rol == "administrador")
    return dict(q.all())


def personas_de_facultades(db: Session, facultad_ids: Iterable[int], solo_admins: bool = False) -> dict[int, int]:
    """{usuario_id: facultad_id} de las personas que ya se sumaron (Ronda 101)."""
    from app.models.facultades import UsuarioFacultad
    facultad_ids = list(dict.fromkeys(facultad_ids))
    if not facultad_ids:
        return {}
    q = db.query(UsuarioFacultad.id, UsuarioFacultad.facultad_id).filter(
        UsuarioFacultad.facultad_id.in_(facultad_ids), UsuarioFacultad.aceptado_en.isnot(None),
    )
    if solo_admins:
        q = q.filter(UsuarioFacultad.rol == "administrador")
    return dict(q.all())


def personas_por_id(db: Session, usuario_ids: Iterable[int]) -> dict[int, int]:
    """{usuario_id: empresa_id} de esas personas, si ya se sumaron."""
    from app.models.empresas import UsuarioEmpresa
    usuario_ids = list(dict.fromkeys(usuario_ids))
    if not usuario_ids:
        return {}
    return dict(db.query(UsuarioEmpresa.id, UsuarioEmpresa.empresa_id).filter(
        UsuarioEmpresa.id.in_(usuario_ids), UsuarioEmpresa.aceptado_en.isnot(None),
    ).all())


def personas_de_busqueda(db: Session, oferta) -> list[int] | None:
    """A quién le llegan los recordatorios de una búsqueda (Ronda 99): su
    responsable, si sigue en el equipo; si no, None = a todo el equipo."""
    rid = getattr(oferta, "responsable_id", None)
    if rid and personas_por_id(db, [rid]).get(rid) == oferta.empresa_id:
        return [rid]
    return None


def notificar_busqueda(db: Session, oferta, clave: str, titulo: str, texto: str | None = None,
                       url: str | None = None, **kw) -> list["Mail"]:
    """Un recordatorio de una búsqueda: a su responsable o, sin uno, a todos."""
    return notificar_varios(db, "empresa", [oferta.empresa_id], clave, titulo, texto, url,
                            personas=personas_de_busqueda(db, oferta), **kw)


def ids_admins(db: Session) -> list[int]:
    from app.models.mfa import Administrador
    return [i for (i,) in db.query(Administrador.id).filter(Administrador.activo == True)]  # noqa: E712


# ------------------------------------------------------------ preferencias --

def _valores_guardados(db: Session, tipo: str, ids: list[int]) -> dict[int, dict[str, str]]:
    out: dict[int, dict[str, str]] = {}
    if not ids:
        return out
    for p in db.query(PreferenciaAviso).filter(
        PreferenciaAviso.destinatario_tipo == tipo, PreferenciaAviso.destinatario_id.in_(ids),
    ):
        out.setdefault(p.destinatario_id, {})[p.clave] = p.valor
    return out


def frecuencia_de(guardados: dict[str, str], cat: Categoria) -> str:
    if cat.fija:
        return INSTANTE
    if guardados.get(CLAVE_PAUSA) == "si":
        return NUNCA
    valor = guardados.get(cat.clave, cat.default)
    return valor if valor in cat.opciones else cat.default


def _dueno_ajuste(tipo: str) -> str:
    return CUENTA_EMPRESA if tipo == "empresa" else tipo


def ajuste_activo(db: Session, tipo: str, id_: int, clave: str) -> bool:
    """`id_` es el de la cuenta (en una empresa, empresa.id)."""
    a = _ajuste(tipo, clave)
    guardado = _valores_guardados(db, _dueno_ajuste(tipo), [id_]).get(id_, {}).get(clave)
    return (guardado == "si") if guardado is not None else bool(a and a.default)


def preferencias(db: Session, tipo: str, id_: int, cuenta_id: int | None = None, puede_ajustes: bool = True,
                 en_equipo: bool = True) -> dict:
    """Lo que muestra la página de ajustes: el catálogo con el valor actual.
    En una empresa `id_` es la persona y `cuenta_id` la empresa (los ajustes
    son de la cuenta y solo los cambia un administrador, `puede_ajustes`)."""
    guardados = _valores_guardados(db, tipo, [id_]).get(id_, {})
    cuenta = cuenta_id if cuenta_id is not None else id_
    de_cuenta = _valores_guardados(db, _dueno_ajuste(tipo), [cuenta]).get(cuenta, {}) if tipo == "empresa" else guardados
    grupos: list[dict] = []
    for c in CATALOGO[tipo]:
        if tipo in ("empresa", "facultad") and c.fija and not puede_ajustes:
            continue  # los fijos de la empresa o facultad les llegan solo a los administradores
        if c.grupo == GRUPO_EQUIPO and not en_equipo:
            continue  # solo en la cuenta: nadie lo puede mencionar ni pasarle una búsqueda
        g = next((x for x in grupos if x["titulo"] == c.grupo), None)
        if g is None:
            g = {"titulo": c.grupo, "categorias": []}
            grupos.append(g)
        g["categorias"].append({
            "clave": c.clave, "titulo": c.titulo, "detalle": c.detalle, "fija": c.fija,
            "valor": INSTANTE if c.fija else (guardados.get(c.clave) if guardados.get(c.clave) in c.opciones else c.default),
            "opciones": [{"valor": o, "texto": c.etiquetas.get(o, ETIQUETAS_FRECUENCIA[o])} for o in c.opciones],
        })
    ajustes = [
        {"clave": a.clave, "grupo": a.grupo, "titulo": a.titulo, "detalle": a.detalle,
         "valor": (de_cuenta[a.clave] == "si") if a.clave in de_cuenta else a.default,
         "editable": puede_ajustes}
        for a in AJUSTES.get(tipo, [])
    ]
    return {"pausado": guardados.get(CLAVE_PAUSA) == "si", "grupos": grupos, "ajustes": ajustes}


def guardar_preferencia(db: Session, tipo: str, id_: int, clave: str, valor, cuenta_id: int | None = None) -> None:
    """`valor`: una frecuencia para una categoría; bool para un ajuste o para
    la pausa general. Levanta ValueError si no es válido. Un ajuste de empresa
    se guarda en la cuenta (`cuenta_id`), no en la persona."""
    if _ajuste(tipo, clave) and tipo == "empresa":
        if cuenta_id is None:
            raise ValueError("Aviso desconocido.")
        tipo, id_ = CUENTA_EMPRESA, cuenta_id
        if not isinstance(valor, bool):
            raise ValueError("Valor inválido.")
        texto = "si" if valor else "no"
    elif clave == CLAVE_PAUSA or _ajuste(tipo, clave):
        if not isinstance(valor, bool):
            raise ValueError("Valor inválido.")
        texto = "si" if valor else "no"
    else:
        try:
            cat = categoria(tipo, clave)
        except KeyError:
            raise ValueError("Aviso desconocido.")
        if cat.fija or valor not in cat.opciones:
            raise ValueError("Valor inválido.")
        texto = valor
    fila = db.query(PreferenciaAviso).filter(
        PreferenciaAviso.destinatario_tipo == tipo, PreferenciaAviso.destinatario_id == id_,
        PreferenciaAviso.clave == clave,
    ).first()
    if fila:
        fila.valor = texto
    else:
        db.add(PreferenciaAviso(destinatario_tipo=tipo, destinatario_id=id_, clave=clave, valor=texto))
    db.commit()


# ------------------------------------------------------------- baja (mail) --

def token_baja(tipo: str, id_: int, clave: str) -> str:
    from app.auth_jwt import SECRET_KEY, ALGORITHM
    return jwt.encode({"tipo": "baja_aviso", "d": tipo, "i": id_, "c": clave}, SECRET_KEY, algorithm=ALGORITHM)


def leer_token_baja(token: str) -> tuple[str, int, str] | None:
    from app.auth_jwt import SECRET_KEY, ALGORITHM
    try:
        p = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None
    if p.get("tipo") != "baja_aviso" or p.get("d") not in CATALOGO:
        return None
    try:
        categoria(p["d"], p["c"])
    except KeyError:
        return None
    return p["d"], int(p["i"]), p["c"]


def url_baja(tipo: str, id_: int, clave: str) -> str:
    from app.services.email import url_api
    return f"{url_api()}/avisos/baja?t={token_baja(tipo, id_, clave)}"


# ------------------------------------------------------------------- mails --

@dataclass
class Mail:
    destino: str
    asunto: str
    cuerpo: str
    opciones: dict


def enviar_mails(mails: list[Mail]) -> None:
    """Punto de entrada para BackgroundTasks: recibe mails ya armados."""
    for m in mails:
        try:
            enviar_email(m.destino, m.asunto, m.cuerpo, **m.opciones)
        except Exception as e:  # noqa: BLE001 — un mail que falla no frena a los demás
            print(f"[avisos] no se pudo enviar a {m.destino}: {e}")


def programar(background_tasks: BackgroundTasks | None, mails: list[Mail]) -> None:
    if not mails:
        return
    if background_tasks is None:
        enviar_mails(mails)
    else:
        background_tasks.add_task(enviar_mails, mails)


def _saludo(d: Destinatario) -> str:
    return f"Hola {d.nombre}," if d.nombre else "Hola,"


def armar_mail_aviso(d: Destinatario, cat: Categoria, titulo: str, texto: str | None, url: str | None,
                     boton: str) -> Mail:
    cuerpo = f"{_saludo(d)}\n\n{titulo}" + (f"\n\n{texto}" if texto else "")
    links = [("Configurar notificaciones", url_frontend(RUTA_AJUSTES[d.tipo]))]
    # En el HTML el título va grande arriba y abajo el saludo con el texto.
    opciones: dict = {
        "boton": (boton, url_frontend(url or RUTA_PANEL[d.tipo])),
        "titulo": titulo, "cuerpo_html": _saludo(d) + (f"\n\n{texto}" if texto else ""),
        "preheader": texto or None,
    }
    # Sin frase de "por qué te llega" (2026-12-02, pedido de Gonzalo): alcanzan
    # los links de configurar y de baja.
    if not cat.fija:
        baja = url_baja(d.tipo, d.id, cat.clave)
        links.append(("Dejar de recibir este aviso", baja))
        opciones["baja_url"] = baja
    opciones["links_pie"] = links
    return Mail(d.email, titulo, cuerpo, opciones)


def _inicio_dia_utc() -> datetime:
    # Día calendario de Argentina (UTC-3, sin horario de verano).
    ahora_ar = datetime.now(timezone.utc) - timedelta(hours=3)
    return datetime(ahora_ar.year, ahora_ar.month, ahora_ar.day, tzinfo=timezone.utc) + timedelta(hours=3)


def _mails_hoy(db: Session, tipo: str, ids: list[int]) -> dict[int, int]:
    if not ids:
        return {}
    return dict(
        db.query(Aviso.destinatario_id, func.count(Aviso.id)).filter(
            Aviso.destinatario_tipo == tipo, Aviso.destinatario_id.in_(ids),
            Aviso.email_estado == "enviado", Aviso.fecha_email >= _inicio_dia_utc(),
        ).group_by(Aviso.destinatario_id).all()
    )


Texto = str | Callable[[int], str] | None


def notificar_varios(
    db: Session, tipo: str, ids: Iterable[int], clave: str, titulo: str | Callable[[int], str],
    texto: Texto = None, url: str | Callable[[int], str] | None = None, *,
    ref: str | None = None, mail: bool = True, boton: str = "Ver en rookee", commit: bool = True,
    personas: Iterable[int] | None = None,
) -> list[Mail]:
    """Guarda un aviso por destinatario y devuelve los mails "al instante".
    `titulo`/`texto`/`url` pueden ser funciones id -> str. `mail=False` deja
    solo el aviso en la plataforma. Empresa: con `personas` (ids de
    UsuarioEmpresa) el aviso va solo a esas personas y `ids` no se usa."""
    cat = categoria(tipo, clave)
    # Empresa: `ids` son empresas; el aviso va a cada persona del equipo (los
    # fijos, solo a los administradores). Los textos se arman con la empresa.
    cuenta_de: dict[int, int] = {}
    if tipo == "empresa" and personas is not None:
        cuenta_de = personas_por_id(db, personas)
        ids = list(cuenta_de)
    elif tipo == "empresa":
        cuenta_de = personas_de_empresas(db, ids, solo_admins=cat.fija)
        ids = list(cuenta_de)
    elif tipo == "facultad":
        # Igual que en empresa (Ronda 101): `ids` son facultades.
        cuenta_de = personas_de_facultades(db, ids, solo_admins=cat.fija)
        ids = list(cuenta_de)
    destinatarios = {i: d for i, d in _destinatarios(db, tipo, ids).items() if d.activo}
    if not destinatarios:
        return []
    lista = list(destinatarios)
    guardados = _valores_guardados(db, tipo, lista)
    enviados_hoy = _mails_hoy(db, tipo, lista) if mail else {}
    ahora = datetime.now(timezone.utc)
    mails: list[Mail] = []
    resolver = lambda v, i: v(cuenta_de.get(i, i)) if callable(v) else v  # noqa: E731
    for i, d in destinatarios.items():
        t, x, u = resolver(titulo, i), resolver(texto, i), resolver(url, i)
        frecuencia = frecuencia_de(guardados.get(i, {}), cat) if (mail and d.email) else NUNCA
        if frecuencia == INSTANTE and not cat.fija and enviados_hoy.get(i, 0) >= TOPE_MAILS_DIA:
            frecuencia = DIARIO
        aviso = Aviso(destinatario_tipo=tipo, destinatario_id=i, categoria=clave, titulo=t[:250], texto=x,
                      url=u, ref=ref, email_estado="no" if frecuencia == NUNCA else frecuencia)
        if frecuencia == INSTANTE:
            aviso.email_estado, aviso.fecha_email = "enviado", ahora
            enviados_hoy[i] = enviados_hoy.get(i, 0) + 1
            mails.append(armar_mail_aviso(d, cat, t, x, u, boton))
        db.add(aviso)
    if commit:
        db.commit()
    return mails


def notificar(db: Session, tipo: str, id_: int, clave: str, titulo: str, texto: str | None = None,
              url: str | None = None, **kw) -> list[Mail]:
    return notificar_varios(db, tipo, [id_], clave, titulo, texto, url, **kw)


def avisar(db: Session, background_tasks: BackgroundTasks | None, tipo: str, id_: int, clave: str,
           titulo: str, texto: str | None = None, url: str | None = None, **kw) -> None:
    """notificar + programar el envío, para los casos simples."""
    programar(background_tasks, notificar(db, tipo, id_, clave, titulo, texto, url, **kw))


def avisar_admins(db: Session, background_tasks: BackgroundTasks | None, clave: str, titulo: str,
                  texto: str | None = None, url: str | None = None, **kw) -> None:
    programar(background_tasks, notificar_varios(db, "admin", ids_admins(db), clave, titulo, texto, url, **kw))


# ---------------------------------------------------------- avisos armados --
# Los que se disparan desde más de un lugar.

def _nombre_empresa(e) -> str:
    return e.nombre_comercial or e.razon_social


def _sin_punto(texto: str) -> str:
    """Un motivo escrito por el admin, para meterlo en una frase sin "..". """
    return texto.strip().rstrip(".")


def url_revision_admin(tipo: str) -> str:
    """Los avisos al admin llevan al modo revisión de su cola (2026-11-21;
    antes, a la lista de la sección). `tipo` = reportes | pedidos |
    facultades | documentos | empresas, las colas de ModoRevisionAdmin.js.
    Con la cola vacía, esa pantalla dice que no queda nada."""
    return f"/panel-admin?seccion=revisar&tipo={tipo}"


def url_oferta_alumno(oferta_id: int) -> str:
    return f"/panel-alumno?oferta={oferta_id}"


def url_candidato(oferta_id: int, alumno_id: int) -> str:
    return f"/panel-empresa/ofertas/{oferta_id}/candidatos/{alumno_id}"


def verificacion_estudiante(db: Session, alumno, aprobada: bool, commit: bool = True, motivo: str | None = None) -> list[Mail]:
    graduado = alumno.situacion == "graduado"
    documento = "tu título" if graduado else "tu constancia de alumno regular"
    if aprobada:
        titulo = "Verificamos tu título" if graduado else "Verificamos tu condición de estudiante"
        texto = f"Revisamos {documento} y tu perfil ya muestra \"{'Profesional verificado' if graduado else 'Estudiante verificado'}\"."
    else:
        titulo = "No pudimos verificar tu documento"
        texto = f"Revisamos {documento} y no pudimos validarlo."
        if motivo:
            texto += f" Motivo: {_sin_punto(motivo)}."
        texto += " Podés subir uno nuevo desde Mi Perfil."
    return notificar(db, "alumno", alumno.id, "cuenta", titulo, texto, "/panel-alumno?vista=perfil",
                     boton="Ir a Mi Perfil", commit=commit)


def interes_nuevo(db: Session, oferta, alumno, reconsideracion: bool = False, commit: bool = True) -> list[Mail]:
    nombre = f"{alumno.nombre} {alumno.apellido}"
    detalle = " Antes había marcado \"No me interesa\" y cambió de opinión." if reconsideracion else ""
    return notificar(
        db, "empresa", oferta.empresa_id, "interes_nuevo",
        f"{nombre} aplicó a \"{oferta.titulo}\"",
        f"{alumno.carrera} · {alumno.universidad}.{detalle}",
        url_candidato(oferta.id, alumno.id), boton="Ver su perfil", commit=commit,
    )


def postulacion_decidida(db: Session, interaccion, facultad, aprobada: bool, commit: bool = True) -> list[Mail]:
    o = interaccion.oferta
    nombre_f = facultad.sigla or facultad.nombre
    if aprobada:
        titulo = f"{nombre_f} aprobó tu aplicación a \"{o.titulo}\""
        texto = f"{_nombre_empresa(o.empresa)} ya puede ver tu perfil."
    else:
        titulo = f"{nombre_f} no aprobó tu aplicación a \"{o.titulo}\""
        texto = f"{_nombre_empresa(o.empresa)} no va a ver tu perfil para esta oferta. Si tenés dudas, consultá con tu facultad."
    return notificar(db, "alumno", interaccion.alumno_id, "postulacion_facultad", titulo, texto,
                     url_oferta_alumno(o.id), boton="Ver la oferta", commit=commit)


def documento_para_revisar(db: Session, alumno, commit: bool = True) -> list[Mail]:
    """Un documento de verificación quedó pendiente de revisión manual: avisa
    a las facultades del rookee y a los admins."""
    from app.services import planes
    nombre = f"{alumno.nombre} {alumno.apellido}"
    doc = "un título" if alumno.situacion == "graduado" else "una constancia"
    mails = notificar_varios(
        db, "facultad", [f.id for f in planes.facultades_del_alumno(db, alumno)], "constancias_pendientes",
        f"{nombre} subió {doc} para revisar", f"{alumno.carrera}.",
        "/panel-facultad?seccion=revisar&tipo=documentos", boton="Revisar", commit=False,
    )
    mails += notificar_varios(
        db, "admin", ids_admins(db), "verificaciones", f"{nombre} subió {doc} para revisar",
        f"{alumno.carrera} · {alumno.universidad}.", url_revision_admin("documentos"), boton="Revisar", commit=False,
    )
    if commit:
        db.commit()
    return mails


def avisar_oferta_nueva_bg(oferta_id: int) -> None:
    """Oferta recién publicada: aviso a los rookees que aplican (mismo criterio
    que "Ver candidatos") y a las facultades a cuyas carreras apunta.
    BackgroundTask con su propia sesión (patrón de
    precalcular_matcheabilidad_oferta_bg); agendado después de ese precálculo,
    así el aviso ya lleva la matcheabilidad."""
    from app.database import SessionLocal
    from app.models.empresas import OfertaPasantia
    from app.models.enums import EstadoBusqueda, EstadoOferta
    from app.models.facultades import Facultad
    from app.services.matching import get_candidatos_para_oferta
    db = SessionLocal()
    try:
        oferta = db.get(OfertaPasantia, oferta_id)
        if oferta is None or oferta.estado != EstadoOferta.ACTIVA:
            return
        nombre_empresa = _nombre_empresa(oferta.empresa)
        aplican = get_candidatos_para_oferta(db, oferta)["aplican"]
        # Quien dijo que no está buscando no recibe ofertas nuevas (Ronda 75).
        score = {i["alumno"].id: i["matcheabilidad"] for i in aplican if i["alumno"].estado_busqueda == EstadoBusqueda.ACTIVO}

        def texto(alumno_id: int) -> str:
            t = f"{nombre_empresa} la publicó y tu perfil cumple con los requisitos."
            if score.get(alumno_id) is not None:
                t += f" Tu matcheabilidad es {score[alumno_id]}%."
            return t

        mails = notificar_varios(
            db, "alumno", list(score), "ofertas_nuevas", f"Nueva oferta para vos: \"{oferta.titulo}\"",
            texto, url_oferta_alumno(oferta.id), boton="Ver la oferta",
        )
        # Facultades: las mismas que la verían en su sección "Ofertas".
        from app.routers.facultades import _ofertas_de
        facultades = db.query(Facultad).filter(Facultad.aprobada == True, Facultad.suspendido == False, Facultad.eliminada_en.is_(None)).all()  # noqa: E712
        ids_fac = [f.id for f in facultades if _ofertas_de(db, f).filter(OfertaPasantia.id == oferta.id).first()]
        mails += notificar_varios(
            db, "facultad", ids_fac, "ofertas_nuevas_facultad",
            f"{nombre_empresa} publicó \"{oferta.titulo}\"", "Una oferta nueva dirigida a tus carreras.",
            f"/panel-facultad?seccion=ofertas&ver={oferta.id}", boton="Ver la oferta",
        )
        enviar_mails(mails)
    except Exception as e:  # noqa: BLE001
        print(f"[ERROR] avisar_oferta_nueva_bg falló para oferta {oferta_id}: {e}")
    finally:
        db.close()


def verificacion_empresa(db: Session, empresa, verificada_antes: bool, estado_antes) -> list[Mail]:
    """Solo si el resultado cambió: verificada, rechazada o (para los admins)
    pendiente de revisión. No hace commit (lo llama recalcular_verificacion_empresa,
    que deja el commit al llamador)."""
    from app.models.enums import EstadoVerificacionEmpresa as EVE
    estado = empresa.estado_verificacion_empresa
    if empresa.verificada and not verificada_antes:
        from app.services import planes
        if planes.regalo_pendiente(empresa):
            return notificar(db, "empresa", empresa.id, "cuenta", "Tu cuenta está verificada",
                             "Ya podés publicar búsquedas, y la primera búsqueda paga va de regalo. Tenés 90 días para usarla.",
                             "/panel-empresa?tab=crear", boton="Publicar mi búsqueda de regalo", commit=False)
        return notificar(db, "empresa", empresa.id, "cuenta", "Tu cuenta está verificada",
                         "Ya podés publicar búsquedas.", "/panel-empresa?tab=crear", boton="Publicar una búsqueda", commit=False)
    if estado == EVE.RECHAZADO and estado_antes != EVE.RECHAZADO:
        return notificar(
            db, "empresa", empresa.id, "cuenta", "No pudimos verificar tu cuenta",
            f"Motivo: {_sin_punto(empresa.verificacion_motivo or 'sin detalle')}. Desde tu perfil podés corregir los datos o mandarnos lo que falta.",
            "/panel-empresa?tab=perfil", boton="Revisar mi perfil", commit=False,
        )
    if estado == EVE.PENDIENTE_REVISION and estado_antes != EVE.PENDIENTE_REVISION:
        return notificar_varios(
            db, "admin", ids_admins(db), "verificaciones", f"{_nombre_empresa(empresa)} quedó pendiente de revisión",
            empresa.verificacion_motivo or None, url_revision_admin("empresas"), boton="Revisar", commit=False,
        )
    return []


VERBO_ESTADO_OFERTA = {"activa": "reactivó", "pausada": "pausó", "cerrada": "cerró", "cubierta": "marcó como cubierta"}


def moderacion_oferta(db: Session, oferta, nuevo_estado, motivo: str | None = None) -> list[Mail]:
    verbo = VERBO_ESTADO_OFERTA.get(nuevo_estado.value, f"cambió a {nuevo_estado.value}")
    texto = f"Motivo: {_sin_punto(motivo)}." if motivo else "Podés verla en Mis Búsquedas."
    return notificar(
        db, "empresa", oferta.empresa_id, "cuenta", f"La administración {verbo} tu búsqueda \"{oferta.titulo}\"",
        texto, f"/panel-empresa/ofertas/{oferta.id}", boton="Ver la búsqueda",
    )


def suspension_cuenta(db: Session, tipo: str, id_: int, suspendida: bool, motivo: str | None, contacto: str) -> list[Mail]:
    """Aviso fijo de suspensión o reactivación por la administración. Al
    suspender hay que llamarlo ANTES de marcar la cuenta: una cuenta suspendida
    no recibe avisos (`_destinatarios`)."""
    if suspendida:
        texto = (f"Motivo: {_sin_punto(motivo)}. " if motivo else "") + f"Mientras tanto no vas a poder iniciar sesión. Si creés que es un error, escribinos a {contacto}."
        return notificar(db, tipo, id_, "cuenta", "Suspendimos tu cuenta de rookee", texto, None)
    texto = (f"{_sin_punto(motivo)}. " if motivo else "") + "Ya podés volver a iniciar sesión."
    return notificar(db, tipo, id_, "cuenta", "Tu cuenta de rookee está activa de nuevo", texto, RUTA_PANEL[tipo], boton="Ir a rookee")
