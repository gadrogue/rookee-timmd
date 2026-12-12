"""Cuentas de demostración (2026-12-01).

Las cuentas de `cargar_demo.py` y `cargar_demo_tgn.py` usan emails
@demo.rookee.ar y conviven en la base de producción con las cuentas reales.
Para que no se mezclen, solo se ven entre sí: un rookee real no ve búsquedas
de una empresa demo, una empresa real no ve rookees demo (y al revés), una
facultad real no ve rookees ni ofertas demo, y a esos emails nunca les sale
un mail (no existen). El admin ve todo.
"""

DOMINIO_DEMO = "demo.rookee.ar"
_PATRON = f"%@{DOMINIO_DEMO}"


def es_demo(email) -> bool:
    return bool(email) and email.strip().lower().endswith(f"@{DOMINIO_DEMO}")


def mismo_mundo(columna_email, demo: bool):
    """Filtro SQL: emails del mismo lado (demo o real) que `demo`."""
    return columna_email.ilike(_PATRON) if demo else ~columna_email.ilike(_PATRON)
