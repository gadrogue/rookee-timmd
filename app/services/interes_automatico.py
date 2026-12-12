"""Interés automático del rookee (Ronda 78, 2026-11-09).

El rookee lo activa y, si quiere, pone condiciones. Las búsquedas que coinciden
se le muestran con la marca "Interés automático" y la empresa ve el chip "Marcó interés"
para saber que ya le puede escribir. No es una aplicación: no crea ninguna
InteraccionMatch, así que para aplicar sigue haciendo falta la encuesta.

No se guarda nada por búsqueda: se evalúa al armar cada lista, así siempre
refleja las condiciones actuales. Quien llama ya sabe que el rookee cumple los
filtros duros, y solo debe llamar con pares premium (app/services/planes.py).
"""
from app.models.enums import EstadoBusqueda, EstadoInteraccion, ModalidadOferta
from app.services import programa


# Desde el 2026-11-19 (pedido de Gonzalo) "Cualquiera" vale solo para los
# sliders (duración, cantidad de empleados, matcheabilidad) y el sueldo: en los
# campos de opciones hay que marcar lo que sirve, y uno vacío no deja pasar
# ninguna búsqueda. TODAS es la opción "Todas" de las listas largas (área,
# ubicación, rubro) y también la usa migrar_ronda90.py para los que ya lo
# tenían configurado con campos vacíos.
TODAS = "*"
CAMPOS_DE_OPCIONES = ("tipos_puesto", "modalidades", "franjas", "areas", "provincias", "industrias", "tipos_empresa")


def _acepta(lista, valor) -> bool:
    return bool(lista) and (TODAS in lista or valor in lista)


def _acepta_rango(lista, valor) -> bool:
    """Cantidad de empleados es un slider: vacío = cualquiera."""
    return not lista or valor in lista


def _cumple_filtros(filtros, oferta) -> bool:
    if not filtros:
        return False
    empresa = oferta.empresa
    duracion = oferta.duracion_meses
    duracion_minima = filtros.get("duracion_minima")
    duracion_maxima = filtros.get("duracion_maxima")
    return (
        _acepta(filtros.get("tipos_puesto"), oferta.tipo_puesto)
        and _acepta(filtros.get("modalidades"), oferta.modalidad.value)
        and _acepta(filtros.get("franjas"), oferta.franja_horaria_trabajo.value)
        # Un programa tiene las áreas de sus perfiles; "Rota entre áreas" vale
        # para cualquiera (Ronda 91).
        and programa.acepta_area(filtros.get("areas"), oferta)
        # Un puesto remoto no tiene provincia que comparar, igual que en el filtro duro.
        and (oferta.modalidad == ModalidadOferta.REMOTO or _acepta(filtros.get("provincias"), oferta.provincia_trabajo))
        and _acepta(filtros.get("industrias"), empresa.industria)
        and _acepta(filtros.get("tipos_empresa"), empresa.tipo_empresa)
        and _acepta_rango(filtros.get("tamanos_empresa"), empresa.cantidad_empleados)
        # Sin duración cargada es por tiempo indeterminado: cumple cualquier
        # mínimo y no entra en ningún máximo.
        and (duracion_minima is None or duracion is None or duracion >= duracion_minima)
        and (duracion_maxima is None or (duracion is not None and duracion <= duracion_maxima))
    )


def coincide(alumno, oferta, estado_interaccion, matcheabilidad) -> bool:
    """Para la empresa ("Marcó interés"): solo cuenta mientras el rookee no respondió."""
    if estado_interaccion in (EstadoInteraccion.INTERESADO, EstadoInteraccion.DESCARTADO):
        return False
    return cumple_condiciones(alumno, oferta, matcheabilidad)


def cumple_condiciones(alumno, oferta, matcheabilidad) -> bool:
    """Si la búsqueda cumple las condiciones del interés automático, haya
    respondido o no. Es la marca "Interés automático" que ve el rookee en
    todas sus listas (2026-11-12)."""
    if not alumno.interes_auto_activo or alumno.estado_busqueda != EstadoBusqueda.ACTIVO:
        return False
    sueldo_minimo = alumno.interes_auto_sueldo_minimo
    if sueldo_minimo is not None:
        # En un rango alcanza con el máximo, igual que el filtro de sueldo del rookee.
        paga = oferta.remuneracion_maxima or oferta.remuneracion_mensual
        if paga is None or paga < sueldo_minimo:
            return False
    match_minimo = alumno.interes_auto_matcheabilidad_minima
    if match_minimo is not None and (matcheabilidad is None or matcheabilidad < match_minimo):
        return False
    return _cumple_filtros(alumno.interes_auto_filtros, oferta)
