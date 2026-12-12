"""Migración Ronda 62 — pesos de matcheabilidad que no suman 100 (2026-09-28).

migrar_ronda52.py agregó el quinto peso (peso_habilidades_blandas, default 15)
sin tocar los otros cuatro, así que las ofertas publicadas antes quedaron
sumando más de 100 (ej. 25+25+25+25+15 = 115). El score no cambiaba (el
combinador divide por el total real), pero el desglose le mostraba a la
empresa pesos que no cierran.

Esta migración reescala los 5 pesos de cada oferta cuya suma no es 100 a un
total de 100, manteniendo las proporciones (redondeo por mayor resto, así la
suma da 100 exacto). Ofertas con todos los pesos en 0 no se tocan.

Solo datos, no esquema. Seguro de correr más de una vez (las ofertas que ya
suman 100 se saltan)."""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

CAMPOS = ["peso_perfil_buscado", "peso_experiencia", "peso_habilidades_blandas", "peso_habilidades", "peso_academico"]


def reescalar(pesos: list[int]) -> list[int]:
    total = sum(pesos)
    exactos = [p * 100 / total for p in pesos]
    base = [int(x) for x in exactos]
    faltan = 100 - sum(base)
    por_resto = sorted(range(len(pesos)), key=lambda i: exactos[i] - base[i], reverse=True)
    for i in por_resto[:faltan]:
        base[i] += 1
    return base


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 62 (pesos de matcheabilidad a 100)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            filas = conn.execute(text(f"SELECT id, titulo, {', '.join(CAMPOS)} FROM ofertas_pasantia")).fetchall()
            cambiadas = 0
            for fila in filas:
                pesos = [int(v or 0) for v in fila[2:]]
                total = sum(pesos)
                if total == 100 or total <= 0:
                    continue
                nuevos = reescalar(pesos)
                conn.execute(
                    text(f"UPDATE ofertas_pasantia SET {', '.join(f'{c} = :{c}' for c in CAMPOS)} WHERE id = :id"),
                    {"id": fila[0], **dict(zip(CAMPOS, nuevos))},
                )
                cambiadas += 1
                print(f"   🔁 Oferta {fila[0]} ({fila[1]}): {pesos} (suma {total}) -> {nuevos}")
        print(f"\n✅ Listo: {cambiadas} oferta(s) reescalada(s).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
