"""
Migración de la Ronda 98 (2026-11-22) — varios usuarios por empresa, segunda
tanda: quién hizo qué y avisos por persona.

- Autoría: `notas_candidato`, `mensajes_chat`, `shortlist_ofertas` y
  `descartes_candidatos` suman el id de la persona del equipo (sin FK: se puede
  ir) y su nombre en ese momento. Las filas viejas quedan en NULL.
- Avisos: desde esta ronda, en `avisos`/`preferencias_aviso` el destinatario
  "empresa" es una PERSONA (UsuarioEmpresa.id). El primer administrador de cada
  empresa vieja tiene el mismo id que la empresa (migrar_ronda97), así que lo
  de antes ya quedó a su nombre. Los ajustes de la cuenta (hoy solo
  `avisar_preseleccion`) pasan a destinatario_tipo "cuenta_emp" con el id de la
  empresa (ver CUENTA_EMPRESA en app/services/avisos.py).

No destructiva y se puede correr más de una vez. La corre sola
`preparar_base.py` en cada arranque del backend.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import text

from app.database import engine

COLUMNAS = {
    "notas_candidato": [("autor_usuario_id", "INTEGER"), ("autor_nombre", "VARCHAR(120)")],
    "mensajes_chat": [("autor_usuario_id", "INTEGER"), ("autor_nombre", "VARCHAR(120)")],
    "shortlist_ofertas": [
        ("preseleccionado_por_id", "INTEGER"), ("preseleccionado_por_nombre", "VARCHAR(120)"),
        ("entrevista_por_id", "INTEGER"), ("entrevista_por_nombre", "VARCHAR(120)"),
    ],
    "descartes_candidatos": [("descartado_por_id", "INTEGER"), ("descartado_por_nombre", "VARCHAR(120)")],
}
AJUSTES_EMPRESA = ("avisar_preseleccion",)


def main():
    with engine.begin() as conn:
        for tabla, columnas in COLUMNAS.items():
            for nombre, tipo in columnas:
                conn.execute(text(f"ALTER TABLE {tabla} ADD COLUMN IF NOT EXISTS {nombre} {tipo}"))
        for clave in AJUSTES_EMPRESA:
            conn.execute(text(
                "UPDATE preferencias_aviso SET destinatario_tipo = 'cuenta_emp' "
                "WHERE destinatario_tipo = 'empresa' AND clave = :c"
            ), {"c": clave})
    print("[migrar_ronda98] autoría y avisos por persona listos")


if __name__ == "__main__":
    main()
