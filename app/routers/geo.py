"""Ubicaciones para los formularios (Ronda 82, 2026-11-10): las localidades de
una provincia, sacadas de Georef (ver app/services/geo.py). Sin sesión porque
lo usa el registro de empresa; con límite de pedidos."""
from fastapi import APIRouter, HTTPException, Request

from app.rate_limit import limitar
from app.services.geo import localidades_de, provincia_valida

router = APIRouter(prefix="/geo", tags=["Ubicaciones"])


@router.get("/localidades", response_model=list[str])
def listar_localidades(provincia: str, request: Request):
    limitar(request, "geo", maximo=120, ventana_seg=300)
    if not provincia_valida(provincia):
        raise HTTPException(status_code=400, detail="Provincia desconocida.")
    # Vacía si Georef no responde: el formulario deja escribir la localidad.
    return [l["nombre"] for l in localidades_de(provincia)]
