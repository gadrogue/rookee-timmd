import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API_URL } from './config';
import { abreviarCarrera, abreviarUniversidad } from './data/abreviaturas';
import './CandidatoPreview.css';

// Preview de un candidato de una oferta: lo usan el detalle de la oferta
// (DetalleOfertaEmpresa.js) y la sección "Preselecciones" del panel
// (PanelEmpresa.js) — mismo componente para que se vean idénticos. Depende de
// las clases de PanelEmpresa.css y de los símbolos #i-star (sprite de la
// página que lo renderiza).


// Gauge circular de matcheabilidad — mismo componente que en PanelEmpresa.js
// (duplicado a propósito, ver nota de deuda técnica ahí).
export function MatchGauge({ value }) {
  const size = 52;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value != null ? Math.max(0, Math.min(100, value)) : 0;
  const color = value == null ? 'var(--neutral-300)' : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-500)' : 'var(--neutral-500)';
  // El número, un tono más oscuro que el arco (2026-11-24, igual que el del
  // rookee): en celeste o gris daba menos de 3:1 de contraste con match bajo.
  const colorNumero = value == null ? 'var(--neutral-500)' : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-700)' : 'var(--neutral-700)';
  const dashoffset = circumference * (1 - pct / 100);
  return (
    <div className="match-gauge" title={value != null ? `Matcheabilidad: ${value}%` : 'Matcheabilidad pendiente (IA)'}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--neutral-200)" strokeWidth={stroke} />
        {value != null && (
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            className="gauge-arco" style={{ '--gauge-c': circumference }} strokeDasharray={circumference} strokeDashoffset={dashoffset} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
      </svg>
      <span className="match-gauge-value" style={{ color: colorNumero }}>{value != null ? `${value}%` : '—'}</span>
    </div>
  );
}

// Si el rookee dijo que no busca o hace mucho que no entra (Ronda 75).
export const ETIQUETA_DISPONIBILIDAD = (c) => {
  if (c.estado_busqueda === 'no_disponible') return 'Ya no está buscando';
  if (c.estado_busqueda === 'pausado') return 'No busca por ahora';
  return c.sin_actividad_reciente ? 'Sin actividad hace más de 60 días' : null;
};

// Tarjeta de un rookee en la lista de una búsqueda y en su preselección
// (rediseño 2026-11-14, boceto aprobado
// https://claude.ai/artifact/5DPKfiZiGPvqY44cXfVeLM). Dos líneas: nombre con
// un solo chip de estado, y carrera · universidad · avance. A la derecha, las
// decisiones y, al final, el gauge (cuándo aplicó se ve solo en el detalle,
// 2026-11-19). Tocar la tarjeta
// (o el nombre) abre el detalle del rookee; en el modo selección, la marca.
// Notas, contacto pedido y disponibilidad se ven en el detalle, no acá.
const ELEMENTOS_PROPIOS = 'button, a, input, label, select, textarea';

function avanceCarrera(c) {
  if (c.situacion === 'graduado') {
    const anio = c.fecha_egreso_estimada ? new Date(c.fecha_egreso_estimada).getUTCFullYear() : null;
    return anio ? `Profesional (se recibió en ${anio})` : 'Profesional';
  }
  const pct = c.porcentaje_materias_aprobadas != null ? Math.round(c.porcentaje_materias_aprobadas) : null;
  if (c.anio_carrera != null) return `${c.anio_carrera}.º año${pct != null ? ` (${pct}% de la carrera)` : ''}`;
  return pct != null ? `${pct}% de la carrera` : null;
}

// Un solo chip, con la fuerza del azul según qué tan avanzado está el rookee.
// "Sin revisar" viene del backend (`sin_revisar`, postulaciones.sin_revisar):
// la misma regla que el botón "Revisar" de la búsqueda.
const OPINION = { favor: 'Me gusta', contra: 'No me convence' };
const MAX_OPINIONES = 3;

// "Martín: Me gusta · Ana: No me convence y 2 más"
function textoOpiniones(opiniones) {
  const visibles = opiniones.slice(0, MAX_OPINIONES).map((o) => `${o.nombre}: ${OPINION[o.tipo] || 'Opinó'}`).join(' · ');
  const resto = opiniones.length - MAX_OPINIONES;
  return resto > 0 ? `${visibles} y ${resto} más` : visibles;
}

function chipEstado(c, enPreseleccion, inerte, sinChipRevisar) {
  if (inerte) return { texto: 'No le interesa', clase: 'cp-chip-descartado' };
  if (c.descartado_por_empresa) return { texto: `Descartado${c.descarte_comunicado_en ? ' · avisado' : ''}`, clase: 'cp-chip-descartado' };
  // Etapa "Entrevista" (Ronda 95): marca dentro de la preselección.
  if (c.en_shortlist && c.en_entrevista) return { texto: 'En entrevista', clase: 'cp-chip-preseleccionado' };
  if (c.en_shortlist) return enPreseleccion ? null : { texto: 'Preseleccionado', clase: 'cp-chip-preseleccionado' };
  if (c.interes_label === 'interesado') return c.sin_revisar && !sinChipRevisar ? { texto: 'Sin revisar', clase: 'cp-chip-sin-revisar', punto: true } : null;
  if (c.interes_automatico) return { texto: 'Le podría interesar', clase: 'cp-chip-interes', titulo: 'La búsqueda coincide con lo que el rookee dijo que busca. Todavía no aplicó, pero le podés escribir.' };
  if (c.interes_label === 'no le interesa') return { texto: 'No le interesa', clase: 'cp-chip-descartado' };
  return null;
}

export default function CandidatoPreview({
  c, ofertaId, onToggleShortlist, actualizandoShortlist, onToggleDescarte, actualizandoDescarte,
  onToggleEntrevista, actualizandoEntrevista, seleccionable, seleccionado, onToggleSeleccion, enPreseleccion, inerte,
  // En el bloque "Sin revisar" el chip repetía el título (2026-11-23).
  sinChipRevisar,
}) {
  const navigate = useNavigate();
  const iniciales = `${c.nombre?.[0] || ''}${c.apellido?.[0] || ''}`.toUpperCase();
  const urlDetalle = `/panel-empresa/ofertas/${ofertaId}/candidatos/${c.alumno_id}`;
  const chip = chipEstado(c, enPreseleccion, inerte, sinChipRevisar);
  const subtitulo = [abreviarCarrera(c.carrera), abreviarUniversidad(c.universidad), avanceCarrera(c)].filter(Boolean).join(' · ');
  const alTocar = (e) => {
    if (e.target.closest(ELEMENTOS_PROPIOS)) return;
    if (window.getSelection && String(window.getSelection())) return;
    if (seleccionable && onToggleSeleccion) onToggleSeleccion();
    else navigate(urlDetalle);
  };
  return (
    <div
      className={`candidato-preview-card cp-tarjeta${!c.aplica ? ' candidato-no-aplica' : ''}${c.descartado_por_empresa ? ' candidato-descartado' : ''}${seleccionado ? ' cp-seleccionada' : ''}${inerte ? ' cp-inerte' : ''}`}
      onClick={alTocar}
      data-guia="rookee-decidir"
    >
      {/* Siempre montada donde se puede seleccionar, para que entre y salga
          con una transición (2026-11-05). Ver .candidato-preview-checkbox. */}
      {onToggleSeleccion && (
        <label
          className={`checkbox-option rescate-check candidato-preview-checkbox${seleccionable ? ' visible' : ''}`}
          aria-hidden={!seleccionable}
        >
          <input
            type="checkbox"
            checked={!!seleccionado}
            onChange={onToggleSeleccion}
            disabled={!seleccionable}
            aria-label={`Seleccionar a ${c.nombre} ${c.apellido}`}
          />
        </label>
      )}
      <div className="candidato-preview-identidad">
        <div className="candidato-preview-avatar cp-avatar">
          {c.foto_url ? <img src={`${API_URL}${c.foto_url}`} alt={`Foto de ${c.nombre}`} /> : <span>{iniciales || '?'}</span>}
        </div>
        <div className="candidato-preview-info">
          <div className="cp-nombre-fila">
            <Link to={urlDetalle} className="cp-nombre">{c.nombre} {c.apellido}</Link>
            {chip && (
              <span className={`cp-chip ${chip.clase}`} title={chip.titulo}>
                {chip.punto && <span className="cp-chip-punto" aria-hidden="true" />}
                {chip.texto}
              </span>
            )}
          </div>
          {subtitulo && <p className="cp-sub" title={[c.carrera, c.universidad].filter(Boolean).join(' · ')}>{subtitulo}</p>}
          {/* Lo que opinaron los que abrieron el link compartido de la
              preselección (2026-11-22). */}
          {enPreseleccion && c.opiniones_compartidas?.length > 0 && (
            <p className="cp-opiniones">{textoOpiniones(c.opiniones_compartidas)}</p>
          )}
          {/* Desde el 2026-11-23 se puede preseleccionar a un compatible que no
              aplicó: en el bloque Preseleccionados se aclara. */}
          {enPreseleccion && !inerte && c.interes_label !== 'interesado' && <p className="cp-tambien">Todavía no aplicó</p>}
          {/* Programa de pasantías (Ronda 89): otros perfiles en los que aplicó. */}
          {c.tambien_en && c.tambien_en.length > 0 && <p className="cp-tambien">También en: {c.tambien_en.join(', ')}</p>}
          {/* Ya no cumple un requisito excluyente (por ejemplo, cambió su perfil
              después de aplicar). */}
          {c.aplica === false && c.filtros_incumplidos?.length > 0 && (
            <p className="cp-tambien">No cumple: {c.filtros_incumplidos.join(', ')}</p>
          )}
          {/* Preguntas de la empresa (Ronda 94): no dio la respuesta esperada. */}
          {c.no_cumple_preguntas?.length > 0 && (
            <p className="cp-tambien">Respondió distinto a lo que esperás: {c.no_cumple_preguntas.join(' · ')}</p>
          )}
        </div>
      </div>
      {/* Si ya decidió, solo queda el botón que lo deshace (2026-09-20).
          `inerte` (2026-11-19): el rookee dijo "No me interesa"; se ve en gris
          y sin botones, salvo "Quitar de preselección" si estaba
          preseleccionado (si no, quedaría ahí para siempre). El perfil se
          sigue abriendo tocando la tarjeta. */}
      {/* Desde el 2026-11-23 la lista de una búsqueda no pasa acciones (se
          decide desde el perfil): sin ninguna, no hay columna de botones. */}
      {(onToggleDescarte || onToggleShortlist || onToggleEntrevista) && (
      <div className="cp-acciones">
        {onToggleDescarte && !inerte && (!c.en_shortlist || c.descartado_por_empresa) && (
          <button
            type="button"
            className="btn-secundario-outline btn-chico"
            onClick={() => onToggleDescarte(c.alumno_id, c.descartado_por_empresa)}
            disabled={actualizandoDescarte}
          >
            {actualizandoDescarte ? '...' : c.descartado_por_empresa ? 'Quitar descarte' : 'Descartar'}
          </button>
        )}
        {onToggleShortlist && !(c.en_entrevista && onToggleEntrevista && !inerte && !c.descartado_por_empresa) && (inerte ? c.en_shortlist : (!c.descartado_por_empresa || c.en_shortlist)) && (
          <button
            type="button"
            className="btn-secundario-outline btn-chico"
            onClick={() => onToggleShortlist(c.alumno_id, c.en_shortlist)}
            disabled={actualizandoShortlist}
          >
            {actualizandoShortlist ? '...' : c.en_shortlist ? 'Quitar de preselección' : 'Preseleccionar'}
          </button>
        )}
        {/* Entrevista (Ronda 95): un preseleccionado se pasa a entrevista; en
            entrevista solo queda el botón que lo deshace. */}
        {onToggleEntrevista && !inerte && c.en_shortlist && !c.descartado_por_empresa && (
          <button
            type="button"
            className="btn-secundario-outline btn-chico"
            onClick={() => onToggleEntrevista(c.alumno_id, c.en_entrevista)}
            disabled={actualizandoEntrevista}
          >
            {actualizandoEntrevista ? '...' : c.en_entrevista ? 'Quitar de entrevista' : 'Pasar a entrevista'}
          </button>
        )}
      </div>
      )}
      <div className="cp-gauge">
        {/* Plan tradicional con este rookee (2026-10-28): gauge con candado. */}
        {c.plan_premium === false ? (
          <div className="match-gauge-bloqueado" title="La matcheabilidad está en las búsquedas pagas">
            <MatchGauge value={null} />
            <svg className="match-gauge-candado" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
          </div>
        ) : (
          <MatchGauge value={c.matcheabilidad} />
        )}
      </div>
    </div>
  );
}
