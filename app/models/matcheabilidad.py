from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text, UniqueConstraint, CheckConstraint
from sqlalchemy.orm import relationship
from app.database import Base

# Nombres válidos para ExcepcionFiltroDuro.criterio — a propósito los mismos
# que usa CRITERIOS_FILTRO_DURO en app/services/matching.py (los nombres de
# columna filtro_duro_* de OfertaPasantia), para que una excepción siempre
# apunte a un filtro duro real y no a un string suelto sin sentido.
CRITERIOS_EXCEPCIONABLES = (
    "filtro_duro_porcentaje_minimo",
    "filtro_duro_promedio_minimo",
    "filtro_duro_anio_carrera_minimo",
    "filtro_duro_franja_horaria",
    "filtro_duro_modalidad",
    "filtro_duro_fecha_egreso",
)

class MatchScoreIA(Base):
    """Cachea SOLO la parte del score de matcheabilidad que sale de la IA
    (afinidad de habilidades y de experiencia/perfil — los dos únicos
    criterios de texto libre, ver diseno-matcheabilidad-ia.md en el proyecto).
    Los otros dos grupos del score (desempeño académico, disponibilidad y
    tiempos) son reglas simples sobre datos estructurados y se calculan en
    vivo en app/services/matcheabilidad.py, sin pasar por acá — no hace falta
    cachearlos porque no cuestan nada ni dependen de una llamada a IA.

    Por eso `entradas_hash` depende únicamente de los campos de TEXTO que
    alimentan el prompt (habilidades/experiencia/etc. del alumno,
    título/descripción/habilidades_deseadas de la oferta) y no de los pesos
    ni de los campos numéricos/de fecha: cambiar un peso, el promedio del
    alumno, o la fecha de disponibilidad NUNCA dispara una llamada nueva a la
    IA, se recombina en el momento con lo que ya está cacheado acá."""
    __tablename__ = "match_scores_ia"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id",          ondelete="CASCADE"), nullable=False, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    score_habilidades       = Column(Integer, nullable=True, comment="0-100. Habilidades TÉCNICAS/duras. None mientras no se calculó o si la última llamada a la IA falló (ver error).")
    explicacion_habilidades = Column(Text, nullable=True)
    # Ronda 52 (2026-09-15, pedido de Gonzalo): habilidades BLANDAS, criterio
    # propio — antes mezclado sin separar dentro de score_experiencia (ver
    # app/services/matcheabilidad.py, _SYSTEM_PROMPT).
    score_habilidades_blandas       = Column(Integer, nullable=True, comment="0-100. Habilidades BLANDAS (comunicación, trabajo en equipo, etc.). Mismo criterio que score_habilidades.")
    explicacion_habilidades_blandas = Column(Text, nullable=True)
    score_experiencia       = Column(Integer, nullable=True, comment="0-100. Experiencia LABORAL previa (+ preferencia experiencia_laboral_deseada de la oferta). Mismo criterio que score_habilidades.")
    explicacion_experiencia = Column(Text, nullable=True)
    # Tercer criterio de IA (Ronda 34, 2026-08-15, pedido de Gonzalo): afinidad
    # entre OfertaPasantia.prompt_perfil_buscado y el perfil completo del
    # alumno. Queda en None (no "0") si la oferta no cargó ese prompt — ver
    # _obtener_o_calcular_match_ia en app/services/matcheabilidad.py, que
    # nulifica el valor devuelto por la IA en ese caso en vez de tratarlo
    # como una afinidad real.
    # Ronda 52: acotado a afinidad de PERFIL GENERAL solamente — hasta
    # entonces también incorporaba la preferencia de experiencia laboral
    # previa de la oferta, que se movió a score_experiencia (ver arriba).
    score_perfil_buscado       = Column(Integer, nullable=True, comment="0-100 o None si la oferta no cargó prompt_perfil_buscado.")
    explicacion_perfil_buscado = Column(Text, nullable=True)
    entradas_hash = Column(String(64), nullable=True, comment="Hash (sha256) de los campos de texto del alumno+oferta que alimentaron el prompt. Si no cambió, no hace falta volver a llamar a la IA.")
    proveedor_ia  = Column(String(80), nullable=True, comment="Ej. 'openai:gpt-4o-mini'. Solo informativo/auditoría, no se usa para nada funcional.")
    calculado_en  = Column(DateTime(timezone=True), nullable=True)
    error         = Column(Text, nullable=True, comment="Último error de la IA (rate limit, timeout, JSON inválido, etc.), si lo hubo. No bloquea nada — el candidato sigue mostrando 'Pendiente (IA)'.")
    __table_args__ = (
        UniqueConstraint("alumno_id", "oferta_id", name="uq_matchscoreia_alumno_oferta"),
        CheckConstraint("score_habilidades IS NULL OR (score_habilidades >= 0 AND score_habilidades <= 100)", name="ck_matchscoreia_score_habilidades_valido"),
        CheckConstraint("score_habilidades_blandas IS NULL OR (score_habilidades_blandas >= 0 AND score_habilidades_blandas <= 100)", name="ck_matchscoreia_score_habilidades_blandas_valido"),
        CheckConstraint("score_experiencia IS NULL OR (score_experiencia >= 0 AND score_experiencia <= 100)", name="ck_matchscoreia_score_experiencia_valido"),
        CheckConstraint("score_perfil_buscado IS NULL OR (score_perfil_buscado >= 0 AND score_perfil_buscado <= 100)", name="ck_matchscoreia_score_perfil_buscado_valido"),
    )
    alumno = relationship("Alumno")
    oferta = relationship("OfertaPasantia")

class ExcepcionFiltroDuro(Base):
    """Una fila por cada filtro duro puntual que una empresa decidió
    perdonarle a un alumno específico, para una oferta específica — "rescatar"
    a un candidato que no aplica por un filtro duro que a la empresa, en ese
    caso puntual, no le importa tanto. No cambia el filtro duro de la oferta
    en sí (sigue aplicando normalmente para todos los demás candidatos).

    Granular por criterio a propósito: si un alumno falla dos filtros duros,
    la empresa puede exceptuar uno solo y dejar el otro activo. Se consulta
    desde _oferta_bloqueada_por_filtro_duro_adicional / get_ofertas_para_alumno
    / alumno_cumple_requisitos_oferta / get_candidatos_para_oferta en
    app/services/matching.py, y se crea/revoca desde los endpoints de
    app/routers/empresas.py (individual y masiva — ver
    diseno-matcheabilidad-ia.md para el diseño completo)."""
    __tablename__ = "excepciones_filtro_duro"
    id        = Column(Integer, primary_key=True, index=True)
    alumno_id = Column(Integer, ForeignKey("alumnos.id",          ondelete="CASCADE"), nullable=False, index=True)
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="CASCADE"), nullable=False, index=True)
    criterio  = Column(String(50), nullable=False, comment="Nombre de la columna filtro_duro_* exceptuada — ver CRITERIOS_EXCEPCIONABLES.")
    motivo    = Column(Text, nullable=True, comment="Opcional: por qué la empresa decidió exceptuar este criterio para este alumno.")
    creada_por_empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    fecha_creacion = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    __table_args__ = (
        UniqueConstraint("alumno_id", "oferta_id", "criterio", name="uq_excepcion_alumno_oferta_criterio"),
        # Nota: la base real puede seguir teniendo 'filtro_duro_disponible_desde'
        # habilitado en este constraint (create_all no altera constraints de
        # tablas ya existentes) — inofensivo, ya no se genera desde código
        # nuevo desde que ese filtro se deprecó (2026-09-17).
        CheckConstraint(
            "criterio IN ('filtro_duro_porcentaje_minimo', 'filtro_duro_promedio_minimo', "
            "'filtro_duro_anio_carrera_minimo', 'filtro_duro_franja_horaria', 'filtro_duro_modalidad', "
            "'filtro_duro_fecha_egreso')",
            name="ck_excepcion_criterio_valido",
        ),
    )
    alumno  = relationship("Alumno")
    oferta  = relationship("OfertaPasantia")
    empresa = relationship("Empresa")
