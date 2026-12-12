"""Formularios de la landing (2026-11-12): consultas, ideas, pedidos de plan
premium y facultades que quieren saber más. No guarda nada en la base: cada
mensaje sale por mail a `EMAIL_CONTACTO` (default contactorookee@gmail.com),
con "Responder" apuntando al email de quien escribió. Sin sesión, con límite
de pedidos y un campo trampa (`sitio`) contra bots."""
import os
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.legal import TramiteConsumidor
from app.rate_limit import limitar
from app.services.email import enviar_email

router = APIRouter(prefix="/contacto", tags=["Contacto"])

EMAIL_CONTACTO = os.getenv("EMAIL_CONTACTO", "").strip() or "contactorookee@gmail.com"

TIPOS = {
    "consulta": "Consulta",
    "sugerencia": "Idea o sugerencia",
    "premium": "Plan premium",
    "facultad": "Facultad o bolsa de trabajo",
}


class ContactoInput(BaseModel):
    tipo: str
    email: EmailStr | None = None
    mensaje: str | None = Field(None, max_length=3000)
    institucion: str | None = Field(None, max_length=200)
    # Campo trampa: el formulario lo esconde; si viene completo, es un bot.
    sitio: str | None = None


@router.post("", status_code=202)
def enviar_contacto(datos: ContactoInput, request: Request):
    limitar(request, "contacto", maximo=10, ventana_seg=3600)
    if datos.sitio:
        return {"ok": True}
    if datos.tipo not in TIPOS:
        raise HTTPException(status_code=400, detail="Elegí sobre qué nos escribís.")
    mensaje = (datos.mensaje or "").strip()
    institucion = (datos.institucion or "").strip()
    if datos.tipo == "facultad" and (not institucion or not datos.email):
        raise HTTPException(status_code=400, detail="Completá el nombre de la institución y tu email.")
    if datos.tipo == "premium" and not datos.email:
        raise HTTPException(status_code=400, detail="Dejanos tu email para escribirte sobre las búsquedas pagas.")
    if datos.tipo in ("consulta", "sugerencia") and not mensaje:
        raise HTTPException(status_code=400, detail="Escribí tu mensaje.")

    tipo = TIPOS[datos.tipo]
    lineas = [f"Tipo: {tipo}"]
    if institucion:
        lineas.append(f"Institución: {institucion}")
    lineas.append(f"Email: {datos.email or 'no lo dejó'}")
    if mensaje:
        lineas.append(f"\nMensaje:\n{mensaje}")
    cuerpo = "Llegó un mensaje desde la landing de rookee.\n\n" + "\n".join(lineas)
    asunto = f"[Landing] {tipo}" + (f" · {institucion}" if institucion else "")
    try:
        enviar_email(EMAIL_CONTACTO, asunto, cuerpo, responder_a=str(datos.email) if datos.email else None)
    except Exception as e:  # noqa: BLE001 — el mensaje queda en los logs para no perderlo
        print(f"[CONTACTO] No se pudo mandar el mail ({e}).\n{asunto}\n{cuerpo}\n")
        raise HTTPException(
            status_code=503,
            detail=f"No pudimos enviar tu mensaje. Probá de nuevo más tarde o escribinos a {EMAIL_CONTACTO}.",
        )
    return {"ok": True}


# ---------------------------------------- botones de arrepentimiento y baja --
# Disp. 954/2025: un link visible desde la página de inicio, sin registro
# previo ni trámites de más, y un código del pedido dentro de las 24 horas
# (acá sale en el momento, en pantalla y por mail). Lo atiende una persona:
# deshacer una compra o dar de baja un pack se hace hoy a mano, igual que se
# activan los pedidos de búsquedas pagas.

TIPOS_TRAMITE = {
    "arrepentimiento": ("ARR", "Arrepentimiento de una compra"),
    "baja": ("BAJ", "Baja de un servicio"),
}


class TramiteInput(BaseModel):
    tipo: str
    nombre: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    empresa: str | None = Field(None, max_length=200)
    detalle: str | None = Field(None, max_length=2000)
    sitio: str | None = None  # campo trampa


@router.post("/tramite", status_code=201)
def pedir_tramite(datos: TramiteInput, request: Request, db: Session = Depends(get_db)):
    limitar(request, "tramite", maximo=10, ventana_seg=3600)
    if datos.tipo not in TIPOS_TRAMITE:
        raise HTTPException(status_code=400, detail="Elegí qué querés pedir.")
    prefijo, titulo = TIPOS_TRAMITE[datos.tipo]
    if datos.sitio:
        return {"codigo": f"{prefijo}-{secrets.token_hex(3).upper()}"}
    codigo = f"{prefijo}-{secrets.token_hex(4).upper()}"
    tramite = TramiteConsumidor(
        codigo=codigo, tipo=datos.tipo, nombre=datos.nombre.strip(), email=str(datos.email),
        empresa=(datos.empresa or "").strip() or None, detalle=(datos.detalle or "").strip() or None,
    )
    db.add(tramite)
    db.commit()

    lineas = [f"Código: {codigo}", f"Nombre: {tramite.nombre}", f"Email: {tramite.email}"]
    if tramite.empresa:
        lineas.append(f"Empresa: {tramite.empresa}")
    if tramite.detalle:
        lineas.append(f"\nDetalle:\n{tramite.detalle}")
    try:
        enviar_email(EMAIL_CONTACTO, f"[{titulo}] {codigo}",
                     "Llegó un pedido desde rookee.ar. Hay que responderlo.\n\n" + "\n".join(lineas),
                     responder_a=tramite.email)
        enviar_email(
            tramite.email, f"Recibimos tu pedido · {codigo}",
            f"Hola, {tramite.nombre}:\n\nRecibimos tu pedido de {titulo.lower()}. Tu código es {codigo}. "
            "Te escribimos a este email para confirmarlo y, si corresponde, para devolverte lo que pagaste.",
        )
    except Exception as e:  # noqa: BLE001 — el pedido ya quedó guardado con su código
        print(f"[TRAMITE] No se pudo mandar el mail de {codigo} ({e}).")
    return {"codigo": codigo}
