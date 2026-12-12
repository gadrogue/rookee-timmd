import React, { useState } from 'react';
import { NIVELES_IDIOMA_DISPONIBLES, ENTRADA_IDIOMA_VACIA } from './data/experiencia';

// Entradas repetibles de "Idiomas" en "Editar perfil"/Registro (2026-08-19,
// pedido de Gonzalo: "Idiomas me gustaría que sea tambien un campo como
// experiencia y educacion, donde se puede añadir idiomas. Y que cada
// idioma que agregas, al lado haya una lista desplegable con el nivel de
// fluidez" — confirmado con Gonzalo que es UN SOLO nivel general por
// idioma (oral + escrito juntos), no dos desplegables separados. Reemplaza
// al viejo input de texto libre `idiomas`. Mismo patrón de tarjetas
// reordenables (drag & drop + botones ↑/↓) que ExperienciaLaboralForm.js/
// EducacionForm.js/OtraExperienciaForm.js — solo que acá cada tarjeta
// tiene nada más que dos campos (idioma + nivel), sin fechas ni
// descripción.
export default function IdiomaForm({ entradas, onChange }) {
  const [arrastrando, setArrastrando] = useState(null);

  const actualizar = (idx, campo, valor) => {
    onChange(entradas.map((e, i) => (i === idx ? { ...e, [campo]: valor } : e)));
  };

  const agregar = () => onChange([...entradas, { ...ENTRADA_IDIOMA_VACIA }]);
  const eliminar = (idx) => onChange(entradas.filter((_, i) => i !== idx));

  const mover = (idx, delta) => {
    const destino = idx + delta;
    if (destino < 0 || destino >= entradas.length) return;
    const nuevas = [...entradas];
    [nuevas[idx], nuevas[destino]] = [nuevas[destino], nuevas[idx]];
    onChange(nuevas);
  };

  const onDrop = (idx) => (e) => {
    e.preventDefault();
    if (arrastrando === null || arrastrando === idx) return;
    const nuevas = [...entradas];
    const [movida] = nuevas.splice(arrastrando, 1);
    nuevas.splice(idx, 0, movida);
    onChange(nuevas);
    setArrastrando(null);
  };

  return (
    <div className="entradas-lista">
      {entradas.map((entrada, idx) => (
        <div
          key={idx}
          className={`entrada-card ${arrastrando === idx ? 'arrastrando' : ''}`}
          draggable
          onDragStart={() => setArrastrando(idx)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop(idx)}
          onDragEnd={() => setArrastrando(null)}
        >
          <div className="entrada-card-header">
            <span className="entrada-card-drag" title="Arrastrá para reordenar">⠿</span>
            <strong>Idioma {idx + 1}</strong>
            <div className="entrada-card-acciones">
              <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0} aria-label="Subir"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-up" /></svg></button>
              <button type="button" onClick={() => mover(idx, 1)} disabled={idx === entradas.length - 1} aria-label="Bajar"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-down" /></svg></button>
              <button type="button" className="entrada-card-eliminar" onClick={() => eliminar(idx)}>Eliminar</button>
            </div>
          </div>

          <div className="entrada-card-campos">
            <div className="form-group">
              <label>Idioma *</label>
              <input type="text" value={entrada.idioma} onChange={(e) => actualizar(idx, 'idioma', e.target.value)} placeholder="ej: Inglés" />
            </div>
            <div className="form-group">
              <label>Nivel de fluidez</label>
              <select value={entrada.nivel} onChange={(e) => actualizar(idx, 'nivel', e.target.value)}>
                <option value="">Sin especificar</option>
                {NIVELES_IDIOMA_DISPONIBLES.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
              </select>
            </div>
          </div>
        </div>
      ))}
      <button type="button" className="entrada-agregar-btn" onClick={agregar}>+ Agregar idioma</button>
    </div>
  );
}
