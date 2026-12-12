import React from 'react';
import { MESES_DISPONIBLES } from './data/experiencia';

// Mes y año en dos selects (2026-11-27): para la fecha de finalización del
// profesional, que no tiene por qué acordarse del día. Devuelve
// 'aaaa-mm-01' (o '' si falta alguno de los dos) con el mismo
// handleChange({ target: { name, value } }) que CampoFecha.
// `min` y `max` ('aaaa-mm-dd') acotan los años y, en el año del borde, los meses.
export default function CampoMesAnio({ id, name, value, onChange, min, max }) {
  const [anio, mes] = value ? value.split('-').map((x) => parseInt(x, 10)) : [null, null];
  const [anioMin, mesMin] = min ? min.split('-').map((x) => parseInt(x, 10)) : [new Date().getFullYear() - 60, 1];
  const [anioMax, mesMax] = max ? max.split('-').map((x) => parseInt(x, 10)) : [new Date().getFullYear() + 10, 12];

  const [mesElegido, setMesElegido] = React.useState(mes || '');
  const [anioElegido, setAnioElegido] = React.useState(anio || '');
  // Si el valor cambia de afuera (CV, restaurar el formulario), seguirlo.
  React.useEffect(() => {
    if (value) { setMesElegido(mes); setAnioElegido(anio); }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const avisar = (m, a) => {
    const v = m && a ? `${a}-${String(m).padStart(2, '0')}-01` : '';
    if (v !== (value || '')) onChange({ target: { name, value: v } });
  };

  const anios = [];
  for (let a = anioMax; a >= anioMin; a -= 1) anios.push(a);
  const mesPermitido = (m, a) => !a || ((a !== anioMin || m >= mesMin) && (a !== anioMax || m <= mesMax));

  return (
    <div className="campo-mes-anio">
      <select
        id={id}
        aria-label="Mes"
        value={mesElegido}
        onChange={(e) => { const m = parseInt(e.target.value, 10) || ''; setMesElegido(m); avisar(m, anioElegido); }}
      >
        <option value="">Mes</option>
        {MESES_DISPONIBLES.map((m) => (
          <option key={m.value} value={m.value} disabled={!mesPermitido(m.value, anioElegido)}>{m.label}</option>
        ))}
      </select>
      <select
        aria-label="Año"
        value={anioElegido}
        onChange={(e) => {
          const a = parseInt(e.target.value, 10) || '';
          // Un mes que en ese año queda afuera del rango se borra.
          const m = mesElegido && mesPermitido(mesElegido, a) ? mesElegido : '';
          setAnioElegido(a); setMesElegido(m); avisar(m, a);
        }}
      >
        <option value="">Año</option>
        {anios.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
    </div>
  );
}
