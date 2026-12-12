"""Registro de lo que pasa por detrás (2026-11-21), para la sección "Estado del
sistema" del panel admin: contadores por día y últimos errores.

Se llama desde lugares que no tienen sesión de base (el envío de mails corre
en BackgroundTasks, la consulta a AFIP en un hilo), así que cada función abre
la suya. Nunca levanta una excepción: si no se puede registrar, el mail o la
consulta siguen igual."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import text

DIAS_ERRORES = 90
HUSO_AR = timezone(timedelta(hours=-3))


def hoy_ar():
    return datetime.now(timezone.utc).astimezone(HUSO_AR).date()


def sumar(clave: str, cantidad: int = 1) -> None:
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        db.execute(text(
            "INSERT INTO contadores_diarios (dia, clave, cantidad) VALUES (:dia, :clave, :n) "
            "ON CONFLICT (dia, clave) DO UPDATE SET cantidad = contadores_diarios.cantidad + :n"
        ), {"dia": hoy_ar(), "clave": clave, "n": cantidad})
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        print(f"[sistema] no se pudo sumar {clave}: {e}")
    finally:
        db.close()


def registrar_error(origen: str, detalle: str) -> None:
    from app.database import SessionLocal
    from app.models.sistema import ErrorSistema
    db = SessionLocal()
    try:
        db.add(ErrorSistema(origen=origen, detalle=(detalle or "")[:2000]))
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        print(f"[sistema] no se pudo registrar el error ({origen}): {e}")
    finally:
        db.close()


def limpiar_errores_viejos(db) -> None:
    from app.models.sistema import ErrorSistema
    db.query(ErrorSistema).filter(
        ErrorSistema.fecha < datetime.now(timezone.utc) - timedelta(days=DIAS_ERRORES),
    ).delete(synchronize_session=False)
    db.commit()
