"""Migración Ronda 52 — Separar "Perfil + Experiencia laboral" en dos
criterios propios de matcheabilidad y sumar "Habilidades blandas" como
quinto criterio (2026-09-15, pedido de Gonzalo — ver
app/services/matcheabilidad.py: _SYSTEM_PROMPT ahora le pide 4 scores a la
IA en vez de 3, más el subscore académico de regla que no cambió).

Agrega:
  - ofertas_pasantia.peso_habilidades_blandas (INTEGER NOT NULL DEFAULT 15) —
    quinto slider de pesos de matcheabilidad, ver
    OfertaPasantia.peso_habilidades_blandas en app/models/empresas.py.
  - match_scores_ia.score_habilidades_blandas (INTEGER, nullable) —
    subscore de IA nuevo, cacheado igual que score_habilidades/
    score_experiencia/score_perfil_buscado.
  - match_scores_ia.explicacion_habilidades_blandas (TEXT, nullable).

No toca los pesos ya guardados de ofertas existentes (peso_habilidades/
peso_experiencia/peso_academico/peso_perfil_buscado siguen con los valores
que cada empresa haya configurado) — una oferta publicada antes de esta
ronda va a sumar más de 100 entre sus 5 pesos hasta que la empresa la
reedite y los reacomode a mano (el combinador ya renormaliza por el total
real, no por 100 literal, así que el score sigue siendo válido mientras
tanto — ver _combinar_subscores en app/services/matcheabilidad.py).

Uso:
    python migrar_ronda52.py
"""
import sys
from sqlalchemy import text
from app.database import engine

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 52 (matcheabilidad: perfil/experiencia separados + habilidades blandas)")
    print("=" * 70)
    try:
        with engine.begin() as conn:
            print("   ➕ ofertas_pasantia.peso_habilidades_blandas (INTEGER)...")
            conn.execute(text(
                "ALTER TABLE ofertas_pasantia ADD COLUMN IF NOT EXISTS "
                "peso_habilidades_blandas INTEGER NOT NULL DEFAULT 15"
            ))

            print("   ➕ match_scores_ia.score_habilidades_blandas (INTEGER)...")
            conn.execute(text("ALTER TABLE match_scores_ia ADD COLUMN IF NOT EXISTS score_habilidades_blandas INTEGER"))

            print("   ➕ match_scores_ia.explicacion_habilidades_blandas (TEXT)...")
            conn.execute(text("ALTER TABLE match_scores_ia ADD COLUMN IF NOT EXISTS explicacion_habilidades_blandas TEXT"))
        print("\n✅ Migración completa (o ya estaba aplicada — no rompe nada correrla de nuevo).")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")


if __name__ == "__main__":
    migrar()
