"""
Migración de la Ronda 70 (2026-11-04) — centro de notificaciones nuevo.

Solo datos, no toca el esquema (las tablas nuevas `avisos`,
`preferencias_aviso` y `tareas_programadas` las crea `init_db.py` /
`preparar_base.py`). No destructivo y se puede correr más de una vez:

Copia a `preferencias_aviso` los avisos por mail que cada rookee o empresa
había APAGADO en las tablas viejas (`preferencias_notificacion` y
`preferencias_notificacion_empresa`), para no volver a mandarle algo que ya
había pedido no recibir. Lo que estaba prendido no se copia: vale el default
nuevo (por ejemplo, "Ofertas nuevas" pasa a resumen diario).
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401
from app.database import Base, engine, SessionLocal
from app.models.avisos import PreferenciaAviso
from app.models.notificaciones import PreferenciasNotificacion, PreferenciasNotificacionEmpresa

# columna vieja -> categoría nueva. Cierre y pausa pasaron a ser una sola
# ("cambios_oferta"): se apaga solo si las dos estaban apagadas.
ALUMNO = {
    "email_mensajes_nuevos": "mensajes",
    "email_ofertas_nuevas": "ofertas_nuevas",
    "email_preseleccion": "preseleccion",
}
EMPRESA = {
    "email_mensajes_nuevos": "mensajes",
    "email_interes_nuevo": "interes_nuevo",
}


def _apagar(db, tipo, id_, clave):
    existe = db.query(PreferenciaAviso).filter_by(destinatario_tipo=tipo, destinatario_id=id_, clave=clave).first()
    if existe:
        return 0
    db.add(PreferenciaAviso(destinatario_tipo=tipo, destinatario_id=id_, clave=clave, valor="nunca"))
    return 1


def main():
    Base.metadata.create_all(bind=engine, checkfirst=True)
    db = SessionLocal()
    n = 0
    try:
        for p in db.query(PreferenciasNotificacion):
            for col, clave in ALUMNO.items():
                if getattr(p, col) is False:
                    n += _apagar(db, "alumno", p.alumno_id, clave)
            if p.email_cambios_oferta is False and p.email_oferta_pausada is False:
                n += _apagar(db, "alumno", p.alumno_id, "cambios_oferta")
        for p in db.query(PreferenciasNotificacionEmpresa):
            for col, clave in EMPRESA.items():
                if getattr(p, col) is False:
                    n += _apagar(db, "empresa", p.empresa_id, clave)
        db.commit()
    finally:
        db.close()
    print(f"[ronda70] preferencias copiadas: {n}")


if __name__ == "__main__":
    main()
