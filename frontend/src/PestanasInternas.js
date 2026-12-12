import React from 'react';
import './PestanasInternas.css';

// Pestañas dentro de una página (2026-11-07): el detalle de una búsqueda
// (empresa) y el de una oferta (facultad) dejan de apilar todo uno abajo
// del otro. pestanas: [{ id, texto, cantidad? }]. La activa la maneja quien
// la usa (y la suele guardar en la URL, así "atrás" vuelve a la anterior).
function PestanasInternas({ pestanas, activa, onCambiar, etiqueta = 'Secciones', guia }) {
  return (
    <div className="pestanas-internas" role="tablist" aria-label={etiqueta} data-guia={guia}>
      {pestanas.map((p) => (
        <button
          key={p.id}
          type="button"
          role="tab"
          aria-selected={activa === p.id}
          className={`pestana-interna${activa === p.id ? ' activa' : ''}`}
          onClick={() => onCambiar(p.id)}
        >
          {p.texto}
          {p.cantidad != null && <span className="pestana-interna-cantidad">{p.cantidad}</span>}
        </button>
      ))}
    </div>
  );
}

export default PestanasInternas;
