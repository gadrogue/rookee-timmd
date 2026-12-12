import React from 'react';
import { etiquetaRemuneracion } from './tipoPuesto';

// Remuneración de una oferta (Ronda 71, 2026-11-05): un monto fijo, un rango
// o sin informar. En la API: `remuneracion_mensual` (monto fijo, o el mínimo
// del rango) y `remuneracion_maxima` (máximo del rango, si hay). Espejo de
// tipo_puesto.validar_remuneracion en el backend.

export const MODOS_REMUNERACION = [
  { value: 'monto', label: 'Monto fijo' },
  { value: 'rango', label: 'Rango' },
  { value: 'no_informar', label: 'No informar' },
];

const pesos = (n) => `$${Number(n).toLocaleString('es-AR')}`;

export function modoRemuneracion(o) {
  if (o?.remuneracion_mensual && o?.remuneracion_maxima) return 'rango';
  if (o?.remuneracion_mensual) return 'monto';
  return 'no_informar';
}

// Texto para mostrar: "$500.000 / mes", "$500.000 – $700.000 / mes" o
// "A convenir".
export function formatRemuneracion(o) {
  const modo = modoRemuneracion(o);
  if (modo === 'rango') return `${pesos(o.remuneracion_mensual)} – ${pesos(o.remuneracion_maxima)} / mes`;
  if (modo === 'monto') return `${pesos(o.remuneracion_mensual)} / mes`;
  return 'A convenir';
}

// Un solo número para ordenar: el monto fijo o el punto medio del rango
// (mismo criterio que las estadísticas del mercado). null si no informa.
export function remuneracionDeReferencia(o) {
  const modo = modoRemuneracion(o);
  if (modo === 'rango') return (Number(o.remuneracion_mensual) + Number(o.remuneracion_maxima)) / 2;
  if (modo === 'monto') return Number(o.remuneracion_mensual);
  return null;
}

// Lo más alto que puede pagar la oferta (para el filtro "sueldo mínimo" del
// rookee: una oferta con rango entra si su máximo llega a lo pedido).
export function remuneracionMaximaPosible(o) {
  const modo = modoRemuneracion(o);
  if (modo === 'rango') return Number(o.remuneracion_maxima);
  if (modo === 'monto') return Number(o.remuneracion_mensual);
  return null;
}

// Campos del formulario a partir de una oferta guardada.
export function remuneracionDesdeOferta(o) {
  return {
    remuneracion_modo: modoRemuneracion(o),
    remuneracion_mensual: o?.remuneracion_mensual ?? '',
    remuneracion_maxima: o?.remuneracion_maxima ?? '',
  };
}

export const REMUNERACION_INICIAL = { remuneracion_modo: 'monto', remuneracion_mensual: '', remuneracion_maxima: '' };

export function payloadRemuneracion(datos) {
  const num = (v) => (v !== '' && v != null ? parseFloat(v) : null);
  if (datos.remuneracion_modo === 'no_informar') return { remuneracion_mensual: null, remuneracion_maxima: null };
  if (datos.remuneracion_modo === 'rango') {
    return { remuneracion_mensual: num(datos.remuneracion_mensual), remuneracion_maxima: num(datos.remuneracion_maxima) };
  }
  return { remuneracion_mensual: num(datos.remuneracion_mensual), remuneracion_maxima: null };
}

export function errorRemuneracion(datos) {
  const min = parseFloat(datos.remuneracion_mensual);
  const max = parseFloat(datos.remuneracion_maxima);
  if (datos.remuneracion_modo === 'monto') {
    if (datos.remuneracion_mensual !== '' && !(min > 0)) return 'La remuneración tiene que ser un monto mayor a 0.';
  }
  if (datos.remuneracion_modo === 'rango') {
    if (!(min > 0) || !(max > 0)) return 'Para un rango de remuneración indicá el monto mínimo y el máximo.';
    if (max <= min) return 'En el rango de remuneración, el máximo tiene que ser mayor que el mínimo.';
  }
  return null;
}

// Campo del formulario de oferta (crear y editar): selector Monto fijo /
// Rango / No informar en pastillas + los montos que correspondan. Mismo
// patrón onChange({ target: { name, value } }) que el resto del formulario.
export function CampoRemuneracion({ datos, onChange }) {
  const modo = datos.remuneracion_modo || 'monto';
  const etiqueta = etiquetaRemuneracion(datos.tipo_puesto);
  const elegir = (valor) => onChange({ target: { name: 'remuneracion_modo', value: valor } });
  return (
    <div className="form-group campo-remuneracion">
      <label>{etiqueta} mensual (ARS)</label>
      <div className="selector-pastillas" role="radiogroup" aria-label={`Cómo informar la ${etiqueta.toLowerCase()}`}>
        {MODOS_REMUNERACION.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={modo === m.value}
            className={modo === m.value ? 'activo' : ''}
            onClick={() => elegir(m.value)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {modo === 'monto' && (
        <input
          type="number" min="0" name="remuneracion_mensual" value={datos.remuneracion_mensual}
          onChange={onChange} placeholder="Ej: 500000" aria-label={`${etiqueta} mensual`}
        />
      )}
      {modo === 'rango' && (
        <div className="campo-remuneracion-rango">
          <input
            type="number" min="0" name="remuneracion_mensual" value={datos.remuneracion_mensual}
            onChange={onChange} placeholder="Mínimo, ej: 500000" aria-label="Mínimo"
          />
          <span aria-hidden="true">–</span>
          <input
            type="number" min="0" name="remuneracion_maxima" value={datos.remuneracion_maxima}
            onChange={onChange} placeholder="Máximo, ej: 700000" aria-label="Máximo"
          />
        </div>
      )}
      {modo === 'no_informar' && (
        <p className="campo-ayuda">Los rookees van a ver "A convenir".</p>
      )}
    </div>
  );
}
