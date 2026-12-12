import React, { useState } from 'react';
import { ENTRADA_HABILIDAD_VACIA } from './data/experiencia';

// Entradas repetibles de "Habilidades" en "Editar perfil"/Registro
// (2026-08-19, pedido de Gonzalo: "habilidades me gustaría que se separen
// en bullet points, por que sino despues en el armado del cv queda feo.
// osea qu emanejo de paquete office sea un bullet, resolucion de probemas
// otro" — confirmado con Gonzalo como "Lista simple de habilidades": una
// tarjeta por habilidad, sin fechas ni descripción, la más simple de todas
// las entradas estructuradas del perfil. Reemplaza al viejo textarea de
// texto libre `habilidades`. Mismo mecanismo de reordenamiento (drag & drop
// + botones ↑/↓) que el resto de los formularios de entradas, pero con un
// layout mucho más liviano (una fila por tarjeta, un solo campo de texto)
// — ver `.entrada-card-habilidad` en PanelAlumno.css/Registro.css.
export default function HabilidadesForm({ entradas, onChange }) {
  const [arrastrando, setArrastrando] = useState(null);

  const actualizar = (idx, valor) => {
    onChange(entradas.map((e, i) => (i === idx ? { ...e, habilidad: valor } : e)));
  };

  const agregar = () => onChange([...entradas, { ...ENTRADA_HABILIDAD_VACIA }]);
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
          className={`entrada-card entrada-card-habilidad ${arrastrando === idx ? 'arrastrando' : ''}`}
          draggable
          onDragStart={() => setArrastrando(idx)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop(idx)}
          onDragEnd={() => setArrastrando(null)}
        >
          <span className="entrada-card-drag" title="Arrastrá para reordenar">⠿</span>
          <input
            type="text"
            className="entrada-card-habilidad-input"
            value={entrada.habilidad}
            onChange={(e) => actualizar(idx, e.target.value)}
            placeholder="ej: Manejo de paquete Office"
          />
          <div className="entrada-card-acciones">
            <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0} aria-label="Subir"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-up" /></svg></button>
            <button type="button" onClick={() => mover(idx, 1)} disabled={idx === entradas.length - 1} aria-label="Bajar"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-down" /></svg></button>
            <button type="button" className="entrada-card-eliminar" onClick={() => eliminar(idx)}>Eliminar</button>
          </div>
        </div>
      ))}
      <button type="button" className="entrada-agregar-btn" onClick={agregar}>+ Agregar habilidad</button>
    </div>
  );
}
