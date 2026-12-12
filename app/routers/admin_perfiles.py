"""Perfiles en el panel de administración (2026-11-06): ver y corregir datos de
rookees, empresas y facultades.

Cada edición exige un motivo, guarda el valor anterior y el nuevo, y le avisa al
usuario con un aviso que no se puede desactivar. Solo se editan los campos de
EDITABLES. Quedan afuera a propósito el email y las contraseñas (cambiarlos
permitiría tomar la cuenta) y, en el rookee, lo que lo presenta ante una empresa
y no tiene que escribir otra persona: promedio, avance, experiencia, habilidades
y pretensión salarial. Este panel tampoco muestra el género, las notas privadas
de las empresas ni los chats (esos solo desde un reporte)."""
import os

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, ValidationError, field_validator
from sqlalchemy.orm import Session

from app.admin_auth import verificar_admin
from app.database import get_db
from app.models.alumnos import Alumno, ArchivoCertificado
from app.models.empresas import Empresa, SedeEmpresa
from app.services.sedes import ubicar_sedes_bg
from app.services.cv_render import _ubicacion
from app.models.enums import EstadoVerificacionEmpresa
from app.models.facultades import Facultad, aplicar_datos_facultad
from app.routers.alumnos import _CAMPOS_ALUMNO_QUE_DISPARAN_RECALCULO
from app.routers.facultades import _perfil_estudiante
from app.schemas.alumnos import ActualizarAlumnoInput
from app.schemas.auth import DatosFacultadInput
from app.schemas.empresas import EditarEmpresaInput
from app.services import avisos
from app.services.matching import precalcular_matcheabilidad_alumno_bg
from app.services.registro_admin import historial, registrar, registrar_vista
from app.services.verificacion_empresa import recalcular_verificacion_empresa, verificar_cuit_facultad_bg, razon_social_coincide_universidad
from app.services.verificacion_dominio import es_dominio_institucional
from app.services import planes
from app.models.chat import Conversacion, ReporteConversacion
from app.models.creditos import PedidoPlan
from app.models.empresas import OfertaPasantia
from app.models.enums import EstadoInteraccion, EstadoOferta
from app.models.interacciones import InteraccionMatch
from sqlalchemy import func

router = APIRouter(prefix="/admin", tags=["Admin — Perfiles"], dependencies=[Depends(verificar_admin)])

MOTIVO_MINIMO, MOTIVO_MAXIMO = 5, 500
LARGO_MAXIMO_EN_AVISO = 80
CONTACTO = "contactorookee@gmail.com"

# campo -> (rótulo, tipo de control en PerfilCuentaAdmin.js)
EDITABLES = {
    "alumno": {
        "nombre": ("Nombre", "texto"), "apellido": ("Apellido", "texto"),
        "universidad": ("Universidad", "universidad"), "carrera": ("Carrera", "carrera"),
        "nacionalidad": ("Nacionalidad", "nacionalidad"),
        "provincia": ("Provincia", "provincia"), "localidad": ("Localidad", "texto"),
        "linkedin_url": ("LinkedIn", "texto"), "portfolio_url": ("Portfolio", "texto"),
        "presentacion_personal": ("Presentación personal", "largo"),
        "proyectos_destacados": ("Proyectos destacados", "largo"),
        "intereses": ("Intereses", "largo"), "referencias": ("Referencias", "largo"),
    },
    "empresa": {
        "razon_social": ("Razón social", "texto"), "cuit": ("CUIT", "texto"),
        "nombre_comercial": ("Nombre comercial", "texto"), "industria": ("Industria", "industria"),
        "telefono": ("Teléfono", "texto"), "sitio_web": ("Sitio web", "texto"),
        "provincia": ("Provincia", "provincia"), "localidad": ("Localidad", "texto"),
        "anio_fundacion": ("Año de fundación", "numero"), "cantidad_empleados": ("Cantidad de empleados", "texto"),
        "tipo_empresa": ("Tipo de empresa", "texto"), "descripcion": ("Descripción", "largo"),
    },
    "facultad": {
        "nombre": ("Nombre", "texto"), "sigla": ("Sigla", "texto"),
        "universidad": ("Universidad", "universidad"),
        "todas_las_carreras": ("Cubre todas las carreras", "booleano"), "carreras": ("Carreras", "carreras"),
        "cuit": ("CUIT de la universidad", "texto"), "telefono": ("Teléfono", "texto"),
        "sitio_web": ("Sitio web", "texto"), "provincia": ("Provincia", "provincia"),
        "localidad": ("Localidad", "texto"), "direccion": ("Dirección", "texto"),
    },
}
OBLIGATORIOS = {
    "alumno": {"nombre", "apellido", "universidad", "carrera"},
    "empresa": {"razon_social", "cuit"},
    "facultad": set(),  # los exige DatosFacultadInput
}
RUTA_PERFIL = {"alumno": "/panel-alumno?vista=perfil", "empresa": "/panel-empresa?tab=perfil", "facultad": "/panel-facultad?seccion=cuenta"}


class EdicionPerfilInput(BaseModel):
    motivo: str
    cambios: dict

    @field_validator("motivo")
    @classmethod
    def val_motivo(cls, v):
        v = v.strip()
        if not MOTIVO_MINIMO <= len(v) <= MOTIVO_MAXIMO:
            raise ValueError(f"Escribí el motivo del cambio (entre {MOTIVO_MINIMO} y {MOTIVO_MAXIMO} caracteres).")
        return v


def _o_404(db: Session, modelo, id_: int, mensaje: str):
    cuenta = db.query(modelo).filter(modelo.id == id_).first()
    if not cuenta:
        raise HTTPException(status_code=404, detail=mensaje)
    return cuenta


def _alumno(db, id_) -> Alumno:
    return _o_404(db, Alumno, id_, "Rookee no encontrado.")


def _empresa(db, id_) -> Empresa:
    return _o_404(db, Empresa, id_, "Empresa no encontrada.")


def _facultad(db, id_) -> Facultad:
    return _o_404(db, Facultad, id_, "Facultad no encontrada.")


def _valores_actuales(tipo: str, cuenta) -> dict:
    return {
        campo: (list(cuenta.nombres_carreras) if campo == "carreras" else getattr(cuenta, campo))
        for campo in EDITABLES[tipo]
    }


def _editables(tipo: str, cuenta) -> list[dict]:
    valores = _valores_actuales(tipo, cuenta)
    return [
        {"campo": campo, "rotulo": rotulo, "tipo": control, "valor": valores[campo]}
        for campo, (rotulo, control) in EDITABLES[tipo].items()
    ]


def _validar(esquema, datos: dict):
    try:
        return esquema(**datos)
    except ValidationError as e:
        mensajes = [err["msg"].removeprefix("Value error, ") for err in e.errors()]
        raise HTTPException(status_code=422, detail=" ".join(mensajes))


def _preparar(tipo: str, modelo, cuenta, cambios: dict) -> dict:
    """Valida lo común a los tres roles y devuelve los valores normalizados."""
    if cuenta.eliminada_en is not None:
        raise HTTPException(status_code=409, detail="Esta cuenta está en la papelera: no se puede editar.")
    desconocidos = set(cambios) - set(EDITABLES[tipo])
    if desconocidos:
        raise HTTPException(status_code=422, detail=f"Estos campos no se editan desde el panel: {', '.join(sorted(desconocidos))}.")
    valores = {}
    for campo, valor in cambios.items():
        if isinstance(valor, str):
            valor = valor.strip() or None
        rotulo = EDITABLES[tipo][campo][0]
        if valor is None and campo in OBLIGATORIOS[tipo]:
            raise HTTPException(status_code=422, detail=f"{rotulo} no puede quedar vacío.")
        columna = modelo.__table__.c.get(campo)
        largo = getattr(columna.type, "length", None) if columna is not None else None
        if isinstance(valor, str) and largo and len(valor) > largo:
            raise HTTPException(status_code=422, detail=f"{rotulo} supera el máximo de {largo} caracteres.")
        valores[campo] = valor
    return valores


def _mostrar(valor) -> str:
    if valor is None or valor == "" or valor == []:
        return "vacío"
    if isinstance(valor, bool):
        return "sí" if valor else "no"
    if isinstance(valor, list):
        return ", ".join(valor)
    return str(valor)


def _texto_aviso(cambios: list[dict], motivo: str, extra: str | None) -> str:
    lineas = []
    for c in cambios:
        antes, despues = _mostrar(c["antes"]), _mostrar(c["despues"])
        if max(len(antes), len(despues)) > LARGO_MAXIMO_EN_AVISO:
            lineas.append(f"• {c['rotulo']}")
        else:
            lineas.append(f"• {c['rotulo']}: de \"{antes}\" a \"{despues}\"")
    partes = ["Estos son los datos que cambiamos:\n" + "\n".join(lineas), f"Motivo: {motivo}"]
    if extra:
        partes.append(extra)
    partes.append(f"Si algo no está bien, escribinos a {CONTACTO}.")
    return "\n\n".join(partes)


def _cerrar_edicion(db, background_tasks, admin, tipo: str, cuenta, antes: dict, motivo: str, extra: str | None = None) -> list[dict]:
    """Registra la edición y avisa al usuario. Devuelve los cambios."""
    despues = _valores_actuales(tipo, cuenta)
    cambios = [
        {"campo": campo, "rotulo": EDITABLES[tipo][campo][0], "antes": antes[campo], "despues": despues[campo]}
        for campo in EDITABLES[tipo] if antes[campo] != despues[campo]
    ]
    registrar(db, admin, tipo, cuenta.id, "editar", motivo=motivo, cambios=cambios)
    db.commit()
    avisos.avisar(
        db, background_tasks, tipo, cuenta.id, "cuenta", "Rookee actualizó datos de tu perfil",
        _texto_aviso(cambios, motivo, extra), RUTA_PERFIL[tipo], boton="Ver mi perfil",
    )
    return cambios


def _exigir_cambios(tipo: str, antes: dict, nuevos: dict) -> None:
    """Se chequea antes de tocar la cuenta: una edición sin cambios no cuenta
    como edición ni vuelve a disparar verificaciones o avisos."""
    if all(antes[campo] == valor for campo, valor in nuevos.items()):
        raise HTTPException(status_code=409, detail="No hay cambios para guardar.")


# --- Contexto de cada cuenta (2026-11-19) ---------------------------------
# El perfil del admin pasó a ser el lugar donde se atiende una cuenta: además de
# los datos trae lo que hizo en la plataforma (aplicaciones, búsquedas, pagos,
# reportes), para no tener que buscarla en cada sección.

MAXIMO_FILAS = 50


def _iso(d):
    return d.isoformat() if d else None


def _reportes(db, filtro) -> list[dict]:
    from app.routers.admin_panel import _reporte_fila
    filas = (
        db.query(ReporteConversacion).join(Conversacion, Conversacion.id == ReporteConversacion.conversacion_id)
        .filter(filtro).order_by(ReporteConversacion.fecha_creacion.desc()).limit(MAXIMO_FILAS).all()
    )
    return [_reporte_fila(r) for r in filas]


def _aplicaciones(db, a: Alumno) -> list[dict]:
    """Las búsquedas que respondió, sin los perfiles de un programa (el rookee
    responde al programa y la respuesta se copia a cada perfil)."""
    filas = (
        db.query(InteraccionMatch, OfertaPasantia, Empresa)
        .join(OfertaPasantia, OfertaPasantia.id == InteraccionMatch.oferta_id)
        .join(Empresa, Empresa.id == OfertaPasantia.empresa_id)
        .filter(InteraccionMatch.alumno_id == a.id, OfertaPasantia.programa_id.is_(None))
        .order_by(InteraccionMatch.fecha_ultima_accion.desc()).limit(MAXIMO_FILAS).all()
    )
    return [
        {
            "oferta_id": o.id, "titulo": o.titulo, "empresa_id": e.id, "empresa": e.nombre_comercial or e.razon_social,
            "aplico": i.estado == EstadoInteraccion.INTERESADO, "fecha": _iso(i.fecha_ultima_accion),
            "estado_oferta": o.estado.value, "estado_mediacion": i.estado_mediacion,
        }
        for i, o, e in filas
    ]


def _busquedas(db, e: Empresa) -> list[dict]:
    from app.routers.admin_panel import motivo_no_reactivable
    ofertas = (
        db.query(OfertaPasantia).filter(OfertaPasantia.empresa_id == e.id, OfertaPasantia.programa_id.is_(None))
        .order_by(OfertaPasantia.fecha_publicacion.desc()).limit(MAXIMO_FILAS).all()
    )
    aplicaciones = dict(
        db.query(InteraccionMatch.oferta_id, func.count(InteraccionMatch.id))
        .filter(InteraccionMatch.oferta_id.in_([o.id for o in ofertas] or [0]), InteraccionMatch.estado == EstadoInteraccion.INTERESADO)
        .group_by(InteraccionMatch.oferta_id).all()
    )
    return [
        {
            "id": o.id, "titulo": o.titulo, "empresa": e.nombre_comercial or e.razon_social, "estado": o.estado.value,
            "es_programa": bool(o.es_programa), "plan_busqueda": o.plan_busqueda, "vence_el": _iso(o.vence_el),
            "vencida": planes.vencida(o), "fecha_publicacion": _iso(o.fecha_publicacion),
            "aplicaciones": aplicaciones.get(o.id, 0), "no_reactivable": motivo_no_reactivable(o),
        }
        for o in ofertas
    ]


def _plan(db, e: Empresa) -> dict:
    pedidos = (
        db.query(PedidoPlan).filter(PedidoPlan.empresa_id == e.id)
        .order_by(PedidoPlan.creado_en.desc()).limit(MAXIMO_FILAS).all()
    )
    return {
        "premium_manual": planes.premium_manual(e),
        "con_busquedas_pagas": planes.cuenta_premium(e) and not planes.premium_manual(e),
        "creditos": planes.creditos_disponibles(e),
        "lotes": [
            {"id": l.id, "cantidad": l.cantidad, "usados": l.usados, "vence_el": _iso(l.vence_el),
             "creado_en": _iso(l.creado_en), "nota": l.nota, "vencido": planes.vencida(l)}
            for l in sorted(e.lotes_creditos, key=lambda l: l.creado_en, reverse=True)
        ],
        "pedidos": [
            {"id": x.id, "tipo": x.tipo, "cantidad": x.cantidad, "dias": x.dias, "estado": x.estado,
             "creado_en": _iso(x.creado_en), "resuelto_en": _iso(x.resuelto_en),
             "oferta": x.oferta.titulo if x.oferta else None, "empresa": e.nombre_comercial or e.razon_social}
            for x in pedidos
        ],
    }


# Espejo de ROLES_CONTACTO de frontend/src/data/empresas.js.
ROL_CONTACTO = {"rrhh": "Recursos humanos", "dueno": "Dueño o socio", "lider": "Líder de equipo", "otro": "Otro"}


def _texto_plan(e: Empresa) -> str:
    if planes.premium_manual(e):
        return "Premium de cortesía (todo incluido)"
    if planes.cuenta_premium(e):
        return "Con búsquedas pagas vigentes"
    return "Solo búsquedas gratis"


# --- Rookees -------------------------------------------------------------

def _detalle_alumno(db, a: Alumno) -> dict:
    return {
        "perfil": _perfil_estudiante(a), "suspendido": a.suspendido, "en_papelera": a.eliminada_en is not None,
        "editables": _editables("alumno", a), "historial": historial(db, "alumno", a.id),
        "cuenta": {
            "fecha_registro": _iso(a.fecha_registro), "ultima_actividad": _iso(a.ultima_actividad),
            "email_verificado": a.email_verificado,
            "estado_busqueda": a.estado_busqueda.value if a.estado_busqueda else None,
            "conversaciones": db.query(func.count(Conversacion.id)).filter(Conversacion.alumno_id == a.id).scalar() or 0,
        },
        "aplicaciones": _aplicaciones(db, a),
        "reportes": _reportes(db, Conversacion.alumno_id == a.id),
    }


@router.get("/estudiantes/{alumno_id}")
def ver_rookee(alumno_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    a = _alumno(db, alumno_id)
    registrar_vista(db, admin, "alumno", a.id)
    return _detalle_alumno(db, a)


@router.put("/estudiantes/{alumno_id}")
def editar_rookee(alumno_id: int, datos: EdicionPerfilInput, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    a = _alumno(db, alumno_id)
    valores = _preparar("alumno", Alumno, a, datos.cambios)
    antes = _valores_actuales("alumno", a)
    a_validar = {c: v for c, v in valores.items() if c not in ("nombre", "apellido")}
    nuevos = {**valores, **_validar(ActualizarAlumnoInput, a_validar).model_dump(exclude_unset=True)}
    _exigir_cambios("alumno", antes, nuevos)
    for campo, valor in nuevos.items():
        setattr(a, campo, valor)
    cambios = _cerrar_edicion(db, background_tasks, admin, "alumno", a, antes, datos.motivo)
    if _CAMPOS_ALUMNO_QUE_DISPARAN_RECALCULO & {c["campo"] for c in cambios}:
        background_tasks.add_task(precalcular_matcheabilidad_alumno_bg, a.id)
    return _detalle_alumno(db, a)


def _abrir_archivo(db, admin, alumno_id: int, archivo, mensaje: str):
    if not archivo or not os.path.exists(archivo.ruta_archivo):
        raise HTTPException(status_code=404, detail=mensaje)
    registrar(db, admin, "alumno", alumno_id, "ver_archivo", detalle=(archivo.nombre_original or "")[:255])
    db.commit()
    return FileResponse(archivo.ruta_archivo, media_type="application/pdf", filename=archivo.nombre_original)


@router.get("/estudiantes/{alumno_id}/cv")
def ver_cv_rookee(alumno_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    return _abrir_archivo(db, admin, alumno_id, _alumno(db, alumno_id).cv_activo, "Este rookee no cargó ningún CV.")


@router.get("/estudiantes/{alumno_id}/certificados/{certificado_id}")
def ver_certificado_rookee(alumno_id: int, certificado_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    certificado = db.query(ArchivoCertificado).filter(
        ArchivoCertificado.id == certificado_id, ArchivoCertificado.alumno_id == alumno_id,
    ).first()
    return _abrir_archivo(db, admin, alumno_id, certificado, "Certificado no encontrado.")


# --- Empresas ------------------------------------------------------------

def _detalle_empresa(db, e: Empresa) -> dict:
    return {
        "nombre": e.nombre_comercial or e.razon_social, "logo_url": e.logo_url, "suspendido": e.suspendido,
        "en_papelera": e.eliminada_en is not None, "editables": _editables("empresa", e),
        "solo_lectura": [
            {"rotulo": "Email", "valor": e.email},
            {"rotulo": "Contacto principal", "valor": " ".join(x for x in (e.contacto_nombre, e.contacto_apellido) if x)
                + (f" ({ROL_CONTACTO.get(e.contacto_rol, e.contacto_rol)})" if e.contacto_rol else "") or None},
            {"rotulo": "Plan", "valor": _texto_plan(e)},
            {"rotulo": "Sedes", "valor": [
                # "CABA" y sin repetir localidad y provincia (2026-11-24).
                ", ".join(x for x in (s_.direccion, _ubicacion(s_.localidad, s_.provincia)) if x) + (" (principal)" if s_.principal else "")
                for s_ in e.sedes
            ]},
            {"rotulo": "Alta", "valor": e.fecha_registro.strftime("%d/%m/%Y") if e.fecha_registro else None},
        ],
        "verificada": e.verificada,
        "verificacion": {
            "estado": e.estado_verificacion_empresa.value if e.estado_verificacion_empresa else None,
            "cuit_valido": e.verificacion_cuit_valido, "razon_social_afip": e.verificacion_cuit_razon_social_afip,
            "razon_social_coincide": e.verificacion_cuit_razon_social_coincide,
            "dominio_coincide": e.verificacion_dominio_email_coincide, "motivo": e.verificacion_motivo,
            # Ronda 103.
            "email_dominio": e.verificacion_email_dominio,
            "documento": ({"id": e.documento_verificacion.id, "nombre": e.documento_verificacion.nombre_original,
                           "fecha": e.documento_verificacion.fecha_subida.isoformat()} if e.documento_verificacion else None),
        },
        "busquedas": _busquedas(db, e),
        "equipo": _equipo(db, e),
        "plan": _plan(db, e),
        "reportes": _reportes(db, Conversacion.empresa_id == e.id),
        "historial": historial(db, "empresa", e.id),
    }


def _equipo(db, e, tipo: str = "empresa") -> list[dict]:
    """Las personas que entran a la cuenta de una empresa (Ronda 98) o una
    facultad (Ronda 101)."""
    from app.models.mfa import MfaUsuario
    usuarios = sorted(e.usuarios, key=lambda u: (u.aceptado_en is None, u.id))
    con_mfa = {i for (i,) in db.query(MfaUsuario.user_id).filter(
        MfaUsuario.tipo == tipo, MfaUsuario.user_id.in_([u.id for u in usuarios]),
        MfaUsuario.confirmado.is_(True),
    )} if usuarios else set()
    return [{
        "id": u.id, "email": u.email, "nombre": u.nombre_completo if u.aceptado_en else None,
        "rol": u.rol, "pendiente": u.aceptado_en is None, "puesto": ROL_CONTACTO.get(u.puesto, u.puesto) if u.puesto else None,
        "invitado_en": _iso(u.invitado_en), "aceptado_en": _iso(u.aceptado_en), "ultimo_ingreso": _iso(u.ultimo_ingreso),
        "con_mfa": u.id in con_mfa,
    } for u in usuarios]


def _persona_de(db, e: Empresa, usuario_id: int):
    from app.models.empresas import UsuarioEmpresa
    u = db.get(UsuarioEmpresa, usuario_id)
    if not u or u.empresa_id != e.id:
        raise HTTPException(status_code=404, detail="Esa persona no está en el equipo de la empresa.")
    return u


class MotivoInput(BaseModel):
    motivo: str


def _motivo(datos: MotivoInput, mensaje: str) -> str:
    motivo = (datos.motivo or "").strip()[:MOTIVO_MAXIMO]
    if len(motivo) < MOTIVO_MINIMO:
        raise HTTPException(status_code=422, detail=mensaje)
    return motivo


@router.post("/empresas/{empresa_id}/equipo/{usuario_id}/sacar")
def sacar_del_equipo(empresa_id: int, usuario_id: int, datos: MotivoInput, background_tasks: BackgroundTasks,
                     db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Saca a una persona del equipo de una empresa (Ronda 98). Siempre queda
    al menos un administrador: para cortar a la cuenta entera está Suspender."""
    from app.services import equipo
    motivo = _motivo(datos, "Escribí el motivo: queda en el registro.")
    e = _empresa(db, empresa_id)
    u = _persona_de(db, e, usuario_id)
    if u.es_admin and not equipo.queda_otro_admin(db, e.id, u):
        raise HTTPException(status_code=409, detail="Es el único administrador de la empresa. Para cortarle el acceso a la cuenta, suspendela.")
    email, aviso = u.email, not u.pendiente
    registrar(db, admin, "empresa", e.id, "sacar_usuario", detalle=email[:255], motivo=motivo)
    equipo.sacar(db, u)
    db.commit()
    if aviso:
        background_tasks.add_task(equipo.mandar, *equipo.mail_salida(email, e))
    return _detalle_empresa(db, e)


@router.post("/empresas/{empresa_id}/equipo/{usuario_id}/reiniciar-mfa")
def reiniciar_mfa(empresa_id: int, usuario_id: int, datos: MotivoInput,
                  db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Borra el MFA de una persona (perdió el teléfono): en el próximo ingreso
    lo vuelve a configurar con su contraseña. Antes era solo a mano en la base."""
    from app.models.mfa import MfaUsuario
    motivo = _motivo(datos, "Escribí el motivo: queda en el registro.")
    e = _empresa(db, empresa_id)
    u = _persona_de(db, e, usuario_id)
    db.query(MfaUsuario).filter(MfaUsuario.tipo == "empresa", MfaUsuario.user_id == u.id).delete()
    registrar(db, admin, "empresa", e.id, "reiniciar_mfa", detalle=u.email[:255], motivo=motivo)
    db.commit()
    return _detalle_empresa(db, e)



@router.get("/empresas/{empresa_id}")
def ver_empresa(empresa_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    e = _empresa(db, empresa_id)
    registrar_vista(db, admin, "empresa", e.id)
    return _detalle_empresa(db, e)


@router.put("/empresas/{empresa_id}")
def editar_empresa(empresa_id: int, datos: EdicionPerfilInput, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    e = _empresa(db, empresa_id)
    valores = _preparar("empresa", Empresa, e, datos.cambios)
    antes = _valores_actuales("empresa", e)
    a_validar = {c: v for c, v in valores.items() if c in EditarEmpresaInput.model_fields}
    nuevos = {**valores, **_validar(EditarEmpresaInput, a_validar).model_dump(exclude_unset=True)}
    if "cuit" in nuevos:
        try:
            nuevos["cuit"] = DatosFacultadInput.val_cuit_facultad(nuevos["cuit"])
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error))
        if db.query(Empresa.id).filter(Empresa.cuit == nuevos["cuit"], Empresa.id != e.id).first():
            raise HTTPException(status_code=409, detail="Ya existe otra empresa con ese CUIT.")
    _exigir_cambios("empresa", antes, nuevos)
    for campo, valor in nuevos.items():
        setattr(e, campo, valor)
    # Localidad y provincia son las de la sede principal (Ronda 82): se
    # cambian ahí también y se vuelve a ubicar en el mapa.
    if (e.localidad, e.provincia) != (antes.get("localidad"), antes.get("provincia")) and e.localidad and e.provincia:
        principal = next((s for s in e.sedes if s.principal), None)
        if principal is None:
            principal = SedeEmpresa(orden=0, principal=True)
            e.sedes.insert(0, principal)
        principal.localidad, principal.provincia = e.localidad, e.provincia
        principal.latitud = principal.longitud = principal.precision = None
        background_tasks.add_task(ubicar_sedes_bg, e.id)
    # Razón social y CUIT son lo que se verificó: si cambian, se revisa de nuevo,
    # aunque la verificación anterior haya sido manual.
    extra = None
    if e.razon_social != antes["razon_social"] or e.cuit != antes["cuit"]:
        e.estado_verificacion_empresa = EstadoVerificacionEmpresa.SIN_VERIFICAR
        e.verificada = False
        e.verificacion_cuit_valido = None
        e.verificacion_cuit_razon_social_afip = None
        e.verificacion_cuit_razon_social_coincide = None
        recalcular_verificacion_empresa(e, forzar_afip=True)
        extra = "Como cambió la razón social o el CUIT, volvimos a revisar la verificación de tu cuenta."
    elif e.sitio_web != antes["sitio_web"]:
        recalcular_verificacion_empresa(e, forzar_afip=False)
    _cerrar_edicion(db, background_tasks, admin, "empresa", e, antes, datos.motivo, extra)
    return _detalle_empresa(db, e)


class PlanManualInput(BaseModel):
    premium: bool
    motivo: str


@router.post("/empresas/{empresa_id}/plan")
def cambiar_plan_manual(empresa_id: int, datos: PlanManualInput, background_tasks: BackgroundTasks,
                        db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Premium de cortesía (Ronda 87: `Empresa.plan == "premium"`): vale para
    todo y sin vencimiento. Antes se cambiaba a mano en la base."""
    motivo = (datos.motivo or "").strip()[:MOTIVO_MAXIMO]
    if len(motivo) < MOTIVO_MINIMO:
        raise HTTPException(status_code=422, detail="Escribí el motivo: se lo mandamos a la empresa.")
    e = _empresa(db, empresa_id)
    nuevo = planes.PLAN_PREMIUM if datos.premium else planes.PLAN_TRADICIONAL
    if e.plan == nuevo:
        raise HTTPException(status_code=409, detail="La empresa ya tiene ese plan.")
    e.plan = nuevo
    registrar(db, admin, "empresa", e.id, "plan", detalle="Dio premium de cortesía" if datos.premium else "Sacó premium de cortesía", motivo=motivo)
    db.commit()
    if datos.premium:
        avisos.avisar(db, background_tasks, "empresa", e.id, "cuenta", "Te activamos el plan premium",
                      f"{motivo.rstrip('.')}. Tenés todas las funciones premium en todas tus búsquedas.", "/panel-empresa", boton="Ir a rookee")
    else:
        avisos.avisar(db, background_tasks, "empresa", e.id, "cuenta", "Terminó tu plan premium de cortesía",
                      f"{motivo.rstrip('.')}. Tus búsquedas pagas siguen funcionando hasta que venzan.", "/panel-empresa", boton="Ir a rookee")
    return _detalle_empresa(db, e)


# --- Facultades ----------------------------------------------------------

def _detalle_facultad(db, f: Facultad) -> dict:
    return {
        "nombre": f.nombre, "logo_url": f.logo_url, "suspendido": f.suspendido, "aprobada": f.aprobada,
        "en_papelera": f.eliminada_en is not None, "editables": _editables("facultad", f),
        "solo_lectura": [
            {"rotulo": "Email de la bolsa", "valor": f.email + (" (institucional)" if es_dominio_institucional(f.email) else " (no institucional)")},
            {"rotulo": "CUIT en AFIP", "valor": (
                "Sin consultar" if f.cuit_afip_valido is None
                else (f.cuit_motivo or "Inválido") if f.cuit_afip_valido is False
                else f"{f.cuit_razon_social_afip or 'Activo'}"
                + ("" if razon_social_coincide_universidad(f.universidad, f.cuit_razon_social_afip) else " — no coincide con la universidad")
            ) if f.cuit else None},
            {"rotulo": "Rookees que cubre", "valor": _rookees_de_facultad(db, f)},
            {"rotulo": "Alta", "valor": f.fecha_registro.strftime("%d/%m/%Y") if f.fecha_registro else None},
        ],
        "equipo": _equipo(db, f, "facultad"),
        "historial": historial(db, "facultad", f.id),
    }


def _persona_de_facultad(db, f: Facultad, usuario_id: int):
    from app.models.facultades import UsuarioFacultad
    u = db.get(UsuarioFacultad, usuario_id)
    if not u or u.facultad_id != f.id:
        raise HTTPException(status_code=404, detail="Esa persona no está en el equipo de la facultad.")
    return u


@router.post("/facultades/{facultad_id}/equipo/{usuario_id}/sacar")
def sacar_del_equipo_facultad(facultad_id: int, usuario_id: int, datos: MotivoInput, background_tasks: BackgroundTasks,
                              db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Como el de empresa (Ronda 101): siempre queda al menos un administrador."""
    from app.services import equipo_facultad as equipo
    motivo = _motivo(datos, "Escribí el motivo: queda en el registro.")
    f = _facultad(db, facultad_id)
    u = _persona_de_facultad(db, f, usuario_id)
    if u.es_admin and not equipo.queda_otro_admin(db, f.id, u):
        raise HTTPException(status_code=409, detail="Es el único administrador de la facultad. Para cortarle el acceso a la cuenta, suspendela.")
    email, aviso = u.email, not u.pendiente
    registrar(db, admin, "facultad", f.id, "sacar_usuario", detalle=email[:255], motivo=motivo)
    equipo.sacar(db, u)
    db.commit()
    if aviso:
        background_tasks.add_task(equipo.mandar, *equipo.mail_salida(email, f))
    return _detalle_facultad(db, f)


@router.post("/facultades/{facultad_id}/equipo/{usuario_id}/reiniciar-mfa")
def reiniciar_mfa_facultad(facultad_id: int, usuario_id: int, datos: MotivoInput,
                           db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    from app.models.mfa import MfaUsuario
    motivo = _motivo(datos, "Escribí el motivo: queda en el registro.")
    f = _facultad(db, facultad_id)
    u = _persona_de_facultad(db, f, usuario_id)
    db.query(MfaUsuario).filter(MfaUsuario.tipo == "facultad", MfaUsuario.user_id == u.id).delete()
    registrar(db, admin, "facultad", f.id, "reiniciar_mfa", detalle=u.email[:255], motivo=motivo)
    db.commit()
    return _detalle_facultad(db, f)


def _rookees_de_facultad(db, f: Facultad) -> int:
    from app.routers.facultades import _alumnos_de
    return _alumnos_de(db, f).count()


@router.get("/facultades/{facultad_id}")
def ver_facultad(facultad_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    f = _facultad(db, facultad_id)
    registrar_vista(db, admin, "facultad", f.id)
    return _detalle_facultad(db, f)


@router.put("/facultades/{facultad_id}")
def editar_facultad(facultad_id: int, datos: EdicionPerfilInput, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    f = _facultad(db, facultad_id)
    valores = _preparar("facultad", Facultad, f, datos.cambios)
    antes = _valores_actuales("facultad", f)
    entrada = _validar(DatosFacultadInput, {**antes, **valores})
    if not entrada.todas_las_carreras and not entrada.carreras:
        raise HTTPException(status_code=422, detail="Elegí al menos una carrera, o indicá que cubre todas.")
    normalizados = {c: getattr(entrada, c) for c in EDITABLES["facultad"]}
    if entrada.todas_las_carreras:
        normalizados["carreras"] = []
    else:
        normalizados["carreras"] = sorted(set(entrada.carreras))
    _exigir_cambios("facultad", antes, normalizados)
    cambio_cuit = entrada.cuit != f.cuit
    extra = None
    # Universidad y carreras definen qué rookees ve: vuelve a aprobación.
    if aplicar_datos_facultad(f, entrada):
        f.aprobada = False
        extra = "Como cambió la universidad o las carreras que cubre, tu facultad volvió a quedar pendiente de aprobación."
    if cambio_cuit:
        f.cuit_afip_valido = f.cuit_razon_social_afip = f.cuit_motivo = None
    db.flush()
    _cerrar_edicion(db, background_tasks, admin, "facultad", f, antes, datos.motivo, extra)
    if cambio_cuit:
        background_tasks.add_task(verificar_cuit_facultad_bg, f.id)
    return _detalle_facultad(db, f)
