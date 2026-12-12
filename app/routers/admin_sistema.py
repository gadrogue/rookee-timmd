"""Panel admin (2026-11-21): "Estado del sistema" e invitaciones a facultades.

Estado del sistema: cómo terminó la tarea diaria, mails enviados y fallidos,
consultas a AfipSDK contra el tope del plan, últimos errores y avisos de
configuración. Los datos los guardan app/services/sistema.py (contadores y
errores) y `_anotar_fin` de app/services/avisos_programados.py.

Invitaciones: el admin le manda a una facultad el link de registro
(`/registro-facultad?email=…`, que llega con el email cargado) y la lista
muestra cuáles se registraron."""
import json
import os
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, EmailStr, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session
from urllib.parse import quote

from app.admin_auth import verificar_admin
from app.database import get_db
from app.models.avisos import TareaProgramada
from app.models.facultades import Facultad
from app.models.sistema import ContadorDiario, ErrorSistema, InvitacionFacultad
from app.services import sistema
from app.services.avisos_programados import CLAVE_TAREA, HORA_LOCAL
from app.services.email import enviar_email, url_frontend

router = APIRouter(prefix="/admin", tags=["Admin — Sistema"], dependencies=[Depends(verificar_admin)])

TOPE_AFIPSDK = 1000  # plan Free de AfipSDK: consultas por mes
DIAS_MAILS = 7
ERRORES_MOSTRADOS = 20


def _iso(d):
    return d.isoformat() if d else None


def _variable(nombre: str) -> str:
    return os.getenv(nombre, "").strip()


def _lista(nombre: str) -> list[str]:
    return [e.strip() for e in _variable(nombre).split(",") if e.strip()]


def _configuracion() -> list[dict]:
    """Lo que conviene mirar antes de publicar (ver el checklist de
    prelanzamiento): claves que faltan y variables de demostración cargadas."""
    avisos = []
    if not _variable("RESEND_API_KEY"):
        avisos.append({"nivel": "error", "texto": "Falta RESEND_API_KEY: los mails no salen, se imprimen en la consola."})
    if not _variable("AFIPSDK_ACCESS_TOKEN"):
        avisos.append({"nivel": "error", "texto": "Falta AFIPSDK_ACCESS_TOKEN: las empresas no se verifican solas contra AFIP."})
    elif (os.getenv("AFIPSDK_ENVIRONMENT", "prod").strip() or "prod") == "prod" and not (
        _variable("AFIPSDK_CERT") and _variable("AFIPSDK_KEY")
    ):
        avisos.append({"nivel": "error", "texto": "Faltan AFIPSDK_CERT y AFIPSDK_KEY: en producción AFIP pide el certificado y las empresas no se verifican solas."})
    elif os.getenv("AFIPSDK_ENVIRONMENT", "").strip() == "dev":
        avisos.append({"nivel": "error", "texto": "AFIPSDK_ENVIRONMENT=dev: los CUIT se consultan en homologación, no en el padrón real."})
    if os.getenv("AVISOS_PROGRAMADOS", "true").lower() in ("false", "0", "no"):
        avisos.append({"nivel": "error", "texto": "AVISOS_PROGRAMADOS está apagada: la tarea diaria no corre en este servidor."})
    for nombre, que in (
        ("MFA_EMAILS_EXENTOS", "entran sin segundo factor"),
        ("PEDIDOS_SIN_COBRO_EMAILS", "se les aprueban los pedidos sin cobrar"),
    ):
        emails = _lista(nombre)
        if emails:
            avisos.append({
                "nivel": "aviso",
                "texto": f"{nombre} tiene {len(emails)} {'cuenta' if len(emails) == 1 else 'cuentas'} que {que}. Al publicar, vaciala.",
            })
    if _variable("VERIFICAR_EMAIL_AUTOMATICO").lower() == "true":
        avisos.append({"nivel": "aviso", "texto": "VERIFICAR_EMAIL_AUTOMATICO está prendida: los rookees se registran sin confirmar el email. Solo para el entorno de prueba."})
    return avisos


@router.get("/sistema")
def estado_sistema(db: Session = Depends(get_db)):
    ahora = datetime.now(timezone.utc)
    hoy = sistema.hoy_ar()

    fila = db.get(TareaProgramada, CLAVE_TAREA)
    resultado = None
    if fila and fila.resultado:
        try:
            resultado = json.loads(fila.resultado)
        except ValueError:
            resultado = None
    hora_ar = ahora.astimezone(sistema.HUSO_AR)
    ultima_ar = fila.ultima_ejecucion.astimezone(sistema.HUSO_AR).date() if fila and fila.ultima_ejecucion else None
    tarea = {
        "arranco": _iso(fila.ultima_ejecucion) if fila else None,
        "termino": _iso(fila.terminada_en) if fila else None,
        "resultado": resultado,
        "error": fila.error if fila else None,
        "hora": HORA_LOCAL,
        "corrio_hoy": ultima_ar == hoy,
        # Pasada la hora (con una de margen) y sin corrida de hoy: algo anda mal.
        "atrasada": hora_ar.hour >= HORA_LOCAL + 1 and ultima_ar != hoy,
    }

    desde = hoy - timedelta(days=DIAS_MAILS - 1)
    cuentas = {}
    for dia, clave, n in db.query(ContadorDiario.dia, ContadorDiario.clave, ContadorDiario.cantidad).filter(ContadorDiario.dia >= desde):
        cuentas[(dia, clave)] = n
    dias = [desde + timedelta(days=i) for i in range(DIAS_MAILS)]
    mails = {
        "dias": [d.isoformat() for d in dias],
        "enviados": [cuentas.get((d, "mail_enviado"), 0) for d in dias],
        "fallidos": [cuentas.get((d, "mail_fallido"), 0) for d in dias],
        "configurado": bool(_variable("RESEND_API_KEY")),
    }

    inicio_mes = hoy.replace(day=1)
    afip = {
        "mes": db.query(func.coalesce(func.sum(ContadorDiario.cantidad), 0)).filter(
            ContadorDiario.clave == "afip_consulta", ContadorDiario.dia >= inicio_mes,
        ).scalar() or 0,
        "tope": TOPE_AFIPSDK,
        "configurado": bool(_variable("AFIPSDK_ACCESS_TOKEN")),
    }

    errores = db.query(ErrorSistema).order_by(ErrorSistema.fecha.desc()).limit(ERRORES_MOSTRADOS).all()
    return {
        "tarea": tarea,
        "mails": mails,
        "afip": afip,
        "errores": [{"id": e.id, "fecha": _iso(e.fecha), "origen": e.origen, "detalle": e.detalle} for e in errores],
        "configuracion": _configuracion(),
    }


# --- Invitaciones a facultades -------------------------------------------

class InvitarFacultadInput(BaseModel):
    email: EmailStr
    nombre: str | None = None

    @field_validator("nombre")
    @classmethod
    def _nombre(cls, v):
        v = (v or "").strip()
        return v[:200] or None


def _link_registro(email: str) -> str:
    return url_frontend(f"/registro-facultad?email={quote(email)}")


def _mail_invitacion(inv: InvitacionFacultad):
    saludo = f"Hola, equipo de {inv.nombre}:" if inv.nombre else "Hola:"
    cuerpo = (
        f"{saludo}\n\n"
        "Te invitamos a sumar tu facultad a Rookee, la plataforma que conecta a estudiantes y jóvenes "
        "profesionales con empresas que buscan pasantes y primeros empleos.\n\n"
        "Con la cuenta de la facultad podés ver qué ofertas llegan a tus estudiantes, cómo les va con sus "
        "aplicaciones y verificar quién es alumno regular.\n\n"
        "Para empezar, completá el registro desde el botón. Lo revisamos y te avisamos cuando la cuenta esté aprobada."
    )
    return (inv.email, "Te invitamos a sumar tu facultad a Rookee", cuerpo, ("Registrar la facultad", _link_registro(inv.email)))


def _enviar_invitacion(email: str, asunto: str, cuerpo: str, boton: tuple[str, str]) -> None:
    try:
        enviar_email(email, asunto, cuerpo, boton=boton)
    except Exception as e:  # noqa: BLE001 — ya quedó en "Estado del sistema"
        print(f"[admin] no se pudo mandar la invitación a {email}: {e}")


def _registradas(db: Session, emails: list[str]) -> dict[str, Facultad]:
    if not emails:
        return {}
    filas = db.query(Facultad).filter(func.lower(Facultad.email).in_([e.lower() for e in emails])).all()
    return {f.email.lower(): f for f in filas}


@router.get("/invitaciones")
def listar_invitaciones(db: Session = Depends(get_db)):
    invitaciones = db.query(InvitacionFacultad).order_by(InvitacionFacultad.enviada_en.desc()).all()
    registradas = _registradas(db, [i.email for i in invitaciones])
    salida = []
    for i in invitaciones:
        f = registradas.get(i.email.lower())
        salida.append({
            "id": i.id, "email": i.email, "nombre": i.nombre, "admin": i.admin_email,
            "creada_en": _iso(i.creada_en), "enviada_en": _iso(i.enviada_en), "envios": i.envios,
            "facultad": {"id": f.id, "nombre": f.nombre, "aprobada": bool(f.aprobada)} if f else None,
        })
    return salida


@router.post("/invitaciones")
def invitar_facultad(datos: InvitarFacultadInput, background_tasks: BackgroundTasks,
                     admin=Depends(verificar_admin), db: Session = Depends(get_db)):
    email = str(datos.email).strip().lower()
    if _registradas(db, [email]):
        raise HTTPException(status_code=409, detail="Ya hay una facultad registrada con ese email.")
    inv = db.query(InvitacionFacultad).filter(func.lower(InvitacionFacultad.email) == email).first()
    if inv:
        raise HTTPException(status_code=409, detail="Ya invitaste a ese email: podés reenviarle la invitación desde la lista.")
    inv = InvitacionFacultad(email=email, nombre=datos.nombre, admin_email=admin.email)
    db.add(inv)
    db.commit()
    background_tasks.add_task(_enviar_invitacion, *_mail_invitacion(inv))
    return {"mensaje": f"Le mandamos la invitación a {email}."}


@router.post("/invitaciones/{invitacion_id}/reenviar")
def reenviar_invitacion(invitacion_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    inv = db.get(InvitacionFacultad, invitacion_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invitación no encontrada.")
    if _registradas(db, [inv.email]):
        raise HTTPException(status_code=409, detail="Esa facultad ya se registró.")
    inv.enviada_en = datetime.now(timezone.utc)
    inv.envios = (inv.envios or 0) + 1
    db.commit()
    background_tasks.add_task(_enviar_invitacion, *_mail_invitacion(inv))
    return {"mensaje": f"Le volvimos a mandar la invitación a {inv.email}."}


@router.delete("/invitaciones/{invitacion_id}")
def borrar_invitacion(invitacion_id: int, db: Session = Depends(get_db)):
    inv = db.get(InvitacionFacultad, invitacion_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invitación no encontrada.")
    db.delete(inv)
    db.commit()
    return {"mensaje": "Invitación borrada."}
