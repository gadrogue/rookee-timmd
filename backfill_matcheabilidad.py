"""
Backfill / recálculo manual de matcheabilidad IA (ver
claude/diseno-matcheabilidad-ia.md y app/services/matcheabilidad.py en el
proyecto — documento de diseño y servicio de cálculo, respectivamente).

Para qué sirve:
  - Primera corrida después de cargar la IA_API_KEY de verdad en .env, para
    que las ofertas y alumnos que ya existían en la base (publicados/creados
    antes de configurar la IA) tengan su matcheabilidad calculada sin
    esperar a que alguien abra el panel de candidatos o edite algo.
  - Red de seguridad si se perdió un background task (ej. el servidor se
    reinició a mitad de camino de un precálculo — ver
    app/routers/empresas.py / app/routers/alumnos.py, donde se disparan
    automáticamente al publicar/editar una oferta o al editar el perfil de
    un alumno).

No hace falta correrlo en el uso normal del día a día — los triggers de
arriba ya cubren eso solos, en background. Es una herramienta de
mantenimiento/recuperación, no un paso del flujo normal.

Uso:
    python backfill_matcheabilidad.py            # solo ofertas activas
    python backfill_matcheabilidad.py --todas     # también pausadas/cerradas
"""
import sys
from app.database import engine
from app.models.empresas import OfertaPasantia
from app.models.enums import EstadoOferta
from app.services.matching import precalcular_matcheabilidad_oferta
from sqlalchemy.orm import sessionmaker

INCLUIR_NO_ACTIVAS = "--todas" in sys.argv

def backfill():
    Session = sessionmaker(bind=engine)
    session = Session()
    try:
        print("\n🎯 Rookee.ar - Backfill de matcheabilidad IA")
        print("=" * 50)
        query = session.query(OfertaPasantia)
        if not INCLUIR_NO_ACTIVAS:
            query = query.filter(OfertaPasantia.estado == EstadoOferta.ACTIVA)
        ofertas = query.all()
        if not ofertas:
            extra = "" if INCLUIR_NO_ACTIVAS else " activas. Usá --todas para incluir pausadas/cerradas."
            print(f"⚠️  No hay ofertas{extra}")
            return

        print(f"📋 {len(ofertas)} oferta(s) a procesar...\n")
        total_candidatos = 0
        total_errores = 0
        for oferta in ofertas:
            try:
                n = precalcular_matcheabilidad_oferta(session, oferta)
                total_candidatos += n
                print(f"   ✅ Oferta #{oferta.id} {oferta.titulo!r}: {n} candidato(s) calculado(s)/actualizado(s).")
            except Exception as e:
                total_errores += 1
                print(f"   ❌ Oferta #{oferta.id} {oferta.titulo!r}: {e!r}")

        print(f"\n✨ Listo. {total_candidatos} candidato(s) procesados en {len(ofertas)} oferta(s), {total_errores} error(es) de oferta.")
        if total_candidatos:
            print("   (los errores puntuales de la IA por candidato -si la IA falla o no está configurada- ya")
            print("   quedan guardados en MatchScoreIA.error, no rompen el resto del backfill ni de este script)")
    finally:
        session.close()

if __name__ == "__main__":
    backfill()
