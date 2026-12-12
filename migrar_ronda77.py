"""
Migración de la Ronda 77 (2026-11-06) — carrera "Diseño".

Solo datos. Suma la carrera nueva a las ofertas que ya aceptan todas las
carreras de diseño con nombre propio: si no, quien elija "Diseño" no vería
ninguna de esas ofertas, porque el filtro compara el texto exacto.

Solo actúa si ninguna oferta acepta todavía "Diseño". Así, una empresa que más
adelante la saque de su oferta no la vuelve a tener en el próximo arranque.
Se puede correr más de una vez, y la corre sola `preparar_base.py`.
"""
import sys

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from sqlalchemy import bindparam, text

from app.database import engine

CARRERA = "Diseño"
ESPECIFICAS = [
    "Diseño Gráfico",
    "Diseño de Imagen y Sonido",
    "Diseño UX/UI y Experiencia de Usuario",
    "Diseño Industrial",
    "Diseño de Indumentaria y Textil",
]


def main():
    with engine.begin() as conn:
        ya_esta = conn.execute(
            text("SELECT 1 FROM ofertas_carreras WHERE carrera = :c LIMIT 1"), {"c": CARRERA}
        ).first()
        if ya_esta:
            print(f'[migrar_ronda77] la carrera "{CARRERA}" ya estaba cargada')
            return
        ofertas = conn.execute(
            text(
                "SELECT oferta_id FROM ofertas_carreras WHERE carrera IN :especificas "
                "GROUP BY oferta_id HAVING COUNT(DISTINCT carrera) = :total"
            ).bindparams(bindparam("especificas", expanding=True)),
            {"especificas": ESPECIFICAS, "total": len(ESPECIFICAS)},
        ).scalars().all()
        for oferta_id in ofertas:
            conn.execute(
                text("INSERT INTO ofertas_carreras (oferta_id, carrera) VALUES (:o, :c)"),
                {"o": oferta_id, "c": CARRERA},
            )
    print(f'[migrar_ronda77] "{CARRERA}" sumada a {len(ofertas)} ofertas')


if __name__ == "__main__":
    main()
