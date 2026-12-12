import React, { useState } from 'react';
import { ENTRADA_HOBBY_VACIA } from './data/experiencia';

const LARGO_MAXIMO_DESCRIPCION = 1000;

// Entradas repetibles de "Hobbies" en "Editar perfil" y en el registro
// (2026-09-18, pedido de Gonzalo: sección nueva después de "Otras
// experiencias" — la más simple de todas las entradas estructuradas, solo
// título y descripción, sin fechas). Mismo patrón de tarjetas reordenables
// (drag & drop + botones ↑/↓) que ExperienciaLaboralForm.js/
// OtraExperienciaForm.js.
export default function HobbyForm({ entradas, onChange }) {
  const [arrastrando, setArrastrando] = useState(null);

  const actualizar = (idx, campo, valor) => {
    onChange(entradas.map((e, i) => (i === idx ? { ...e, [campo]: valor } : e)));
  };

  const agregar = () => onChange([...entradas, { ...ENTRADA_HOBBY_VACIA }]);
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
            <strong>Hobby {idx + 1}</strong>
            <div className="entrada-card-acciones">
              <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0} aria-label="Subir"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-up" /></svg></button>
              <button type="button" onClick={() => mover(idx, 1)} disabled={idx === entradas.length - 1} aria-label="Bajar"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-down" /></svg></button>
              <button type="button" className="entrada-card-eliminar" onClick={() => eliminar(idx)}>Eliminar</button>
            </div>
          </div>

          <div className="entrada-card-campos">
            <div className="form-group">
              <label>Título *</label>
              <input type="text" value={entrada.titulo} onChange={(e) => actualizar(idx, 'titulo', e.target.value)} placeholder="ej: Ajedrez" />
            </div>

            <div className="form-group entrada-card-descripcion">
              <label>Descripción</label>
              <textarea
                value={entrada.descripcion}
                onChange={(e) => actualizar(idx, 'descripcion', e.target.value.slice(0, LARGO_MAXIMO_DESCRIPCION))}
                placeholder="Contá brevemente de qué se trata"
                rows={3}
                maxLength={LARGO_MAXIMO_DESCRIPCION}
                className="textarea-autoajustable"
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
              />
              <p className="entrada-card-contador">{(entrada.descripcion || '').length}/{LARGO_MAXIMO_DESCRIPCION}</p>
            </div>
          </div>
        </div>
      ))}
      <button type="button" className="entrada-agregar-btn" onClick={agregar}>+ Agregar hobby o interés</button>
    </div>
  );
}
