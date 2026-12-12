"""
Migración de la Ronda 103 (2026-12-02) — verificación de empresa:

- `empresas.verificacion_email_dominio` (+ `_pendiente`, `_codigo`, `_expira`):
  la señal del dominio solo cuenta con un email del dominio del sitio web
  confirmado con un código. A las empresas que ya estaban verificadas solas se
  les da por confirmado su email (lo eran por esa señal), así un recálculo
  posterior no les saca la verificación.
- `empresas.verificacion_rechazo_admin`: rechazada a mano por el admin.
- La tabla `documentos_verificacion_empresa` (constancia de AFIP) la crea
  `create_all` de `preparar_base.py`.

No destructiva y se puede correr más de una vez. La corre sola
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine


def main():
    with engine.begin() as conn:
        for columna in (
            "verificacion_email_dominio VARCHAR(255)",
            "verificacion_email_pendiente VARCHAR(255)",
            "verificacion_email_codigo VARCHAR(10)",
            "verificacion_email_expira TIMESTAMP WITH TIME ZONE",
            "verificacion_rechazo_admin BOOLEAN NOT NULL DEFAULT false",
        ):
            conn.execute(text(f"ALTER TABLE empresas ADD COLUMN IF NOT EXISTS {columna}"))
        conn.execute(text("""
            UPDATE empresas SET verificacion_email_dominio = lower(email)
             WHERE estado_verificacion_empresa = 'VERIFICADO_AUTOMATICO'
               AND verificacion_email_dominio IS NULL
        """))
    print("[migrar_ronda103] verificación de empresa lista")


if __name__ == "__main__":
    main()
