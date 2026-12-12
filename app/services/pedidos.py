"""Aprobar un pedido de búsqueda paga (Ronda 87): búsqueda suelta, renovación,
compra de búsquedas o programa de pasantías.

Lo usa el panel admin después de cobrar por fuera (`/admin/pedidos-plan/{id}/aprobar`)
y, para las cuentas de demostración, el momento mismo del pedido: las cuentas
cuyo email está en `PEDIDOS_SIN_COBRO_EMAILS` (separados por comas, como
`MFA_EMAILS_EXENTOS`) no esperan que se confirme el pago. Al publicar rookee,
dejarla vacía (ver checklist de prelanzamiento).
"""
from __future__ import annotations

import os
from datetime import datetime, timezone

from fastapi import BackgroundTasks, HTTPException
from sqlalchemy.orm import Session

from app.models.creditos import PedidoPlan
from app.services import avisos, planes


def _emails_sin_cobro() -> set[str]:
    return {e.strip().lower() for e in os.getenv("PEDIDOS_SIN_COBRO_EMAILS", "").split(",") if e.strip()}


def sin_cobro(empresa) -> bool:
    return (empresa.email or "").lower() in _emails_sin_cobro()


def aprobar(db: Session, p: PedidoPlan, background_tasks: BackgroundTasks) -> None:
    """Aprobar = ya se cobró. Una búsqueda pedida se publica; una renovación
    suma sus días; una compra suma los créditos (valen 12 meses). Hace commit."""
    from app.services.matching import precalcular_matcheabilidad_oferta_bg
    e = p.empresa
    mails = []
    publicar = False
    if p.tipo == "creditos":
        planes.sumar_creditos(db, e, p.cantidad, nota=f"Pedido {p.id}")
        titulo = f"Ya tenés {p.cantidad} búsqueda{'s' if p.cantidad > 1 else ''} para usar"
        texto = "Las usás cuando quieras durante los próximos 12 meses, al publicar o al renovar una búsqueda."
        url = "/panel-empresa?tab=crear"
    else:
        o = p.oferta
        if o is None:
            raise HTTPException(status_code=409, detail="La búsqueda de este pedido ya no existe: rechazalo.")
        publicar = o.plan_busqueda != planes.BUSQUEDA_PAGA
        if p.tipo == "programa":
            # Programa de pasantías (Ronda 89): los perfiles que tenía cubiertos
            # con sus búsquedas usan ahora esas búsquedas; `cantidad` = las sueltas cobradas.
            for _ in range(max(0, len(o.perfiles) - p.cantidad)):
                planes.usar_credito(e)
        mails = planes.activar_paga(db, o, p.dias or planes.DIAS_BUSQUEDA)
        if o.es_programa:
            from app.services import programa as programa_service
            programa_service.sincronizar_plan(o)
        if p.tipo in ("busqueda", "programa"):
            titulo = f"Publicamos \"{o.titulo}\""
        else:
            titulo = f"Renovamos \"{o.titulo}\""
        texto = f"Es una búsqueda paga hasta el {planes.fecha_ar(o.vence_el)}."
        url = f"/panel-empresa/ofertas/{o.id}"
    p.estado, p.resuelto_en = "aprobado", datetime.now(timezone.utc)
    db.commit()
    avisos.programar(background_tasks, mails)
    if publicar:
        background_tasks.add_task(precalcular_matcheabilidad_oferta_bg, p.oferta_id)
        if p.tipo in ("busqueda", "programa"):
            background_tasks.add_task(avisos.avisar_oferta_nueva_bg, p.oferta_id)
    avisos.avisar(db, background_tasks, "empresa", e.id, "plan_busqueda", titulo, texto, url, boton="Ir a rookee")


def aprobar_si_sin_cobro(db: Session, p: PedidoPlan, background_tasks: BackgroundTasks) -> bool:
    """Cuenta de demostración: aprueba el pedido en el momento."""
    if not sin_cobro(p.empresa):
        return False
    aprobar(db, p, background_tasks)
    return True


def aprobar_pendientes_sin_cobro(db: Session, empresa, background_tasks: BackgroundTasks) -> None:
    """Los pedidos que una cuenta de demostración dejó antes de entrar en la lista."""
    if not sin_cobro(empresa):
        return
    for p in [p for p in empresa.pedidos_plan if p.estado == "pendiente"]:
        try:
            aprobar(db, p, background_tasks)
        except HTTPException:
            db.rollback()
