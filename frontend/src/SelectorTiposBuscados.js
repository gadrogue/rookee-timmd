import React from 'react';
import { TIPOS_PUESTO } from './tipoPuesto';

// Tipos de puesto que busca el estudiante/graduado (Ronda 66). Filtro duro
// de los dos lados (ver tipos_buscados en app/services/tipo_puesto.py): solo
// le aparecen esas ofertas, y la empresa solo lo ve en esas. Un graduado no
// puede elegir pasantías. Lo usan Registro.js y "Editar perfil".
export const tiposDisponibles = (situacion) =>
  TIPOS_PUESTO.filter((t) => situacion !== 'graduado' || t.value !== 'pasantia');

// Lo que se manda al backend: solo los tipos válidos para la situación.
export const tiposParaGuardar = (situacion, valores) =>
  tiposDisponibles(situacion).map((t) => t.value).filter((v) => valores.includes(v));

export const formatTiposBuscados = (lista, situacion) => {
  const elegidos = lista?.length ? tiposDisponibles(situacion).filter((t) => lista.includes(t.value)) : tiposDisponibles(situacion);
  return elegidos.map((t) => t.label).join(', ');
};

export default function SelectorTiposBuscados({ situacion, valores, onChange, className = 'checkbox-group' }) {
  const toggle = (v) => onChange(valores.includes(v) ? valores.filter((x) => x !== v) : [...valores, v]);
  return (
    <div className={className}>
      {tiposDisponibles(situacion).map((t) => (
        <label key={t.value} className={`checkbox-option${valores.includes(t.value) ? ' checkbox-option-marcado' : ''}`}>
          <input type="checkbox" checked={valores.includes(t.value)} onChange={() => toggle(t.value)} />
          {t.label}
        </label>
      ))}
    </div>
  );
}
