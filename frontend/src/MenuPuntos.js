import React, { useRef, useState } from 'react';
import { useCierreDesplegable } from './cierreDesplegable';
import { Flotante } from './Animado';
import './MenuPuntos.css';

// Menú de "tres puntitos" (2026-11-05). Botón redondo con ⋮ que abre una
// lista de acciones; se cierra al elegir una, al tocar afuera, con Escape o
// al scrollear.
//
// opciones: [{ texto, icono?, onClick, peligro?, disabled? }] — `icono` es el
// id de un <symbol> del sprite de la página (ej. 'i-pencil'). Las opciones
// falsy se ignoran, así se pueden armar con condicionales.
const ANCHO_LISTA = 230; // min-width de .menu-puntos-lista + margen

export default function MenuPuntos({ opciones, etiqueta = 'Más acciones', className = '' }) {
  const [abierto, setAbierto] = useState(false);
  // La lista se abre hacia la izquierda; si no entra (el botón está cerca del
  // borde izquierdo, típico en el celular), hacia la derecha (2026-11-24: en
  // el perfil del admin se leía "der la cuenta").
  const [haciaDerecha, setHaciaDerecha] = useState(false);
  const ref = useRef(null);
  const alternar = () => {
    if (!abierto && ref.current) {
      const r = ref.current.getBoundingClientRect();
      setHaciaDerecha(r.right - ANCHO_LISTA < 8);
    }
    setAbierto((v) => !v);
  };

  useCierreDesplegable(abierto, () => setAbierto(false), ref);

  const visibles = (opciones || []).filter(Boolean);
  if (visibles.length === 0) return null;

  return (
    <div className={`menu-puntos ${className}`} ref={ref}>
      <button
        type="button"
        className="menu-puntos-btn"
        aria-label={etiqueta}
        title={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={alternar}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="5" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="12" cy="19" r="1.7" />
        </svg>
      </button>
      <Flotante abierto={abierto} como="ul" className={`menu-puntos-lista${haciaDerecha ? ' menu-puntos-lista-derecha' : ''}`} role="menu">
          {visibles.map((o) => (
            <li key={o.texto} role="none">
              <button
                type="button"
                role="menuitem"
                className={`menu-puntos-opcion${o.peligro ? ' menu-puntos-opcion-peligro' : ''}`}
                disabled={o.disabled}
                onClick={() => { setAbierto(false); o.onClick(); }}
              >
                {o.icono && <svg className="icon-inline" aria-hidden="true"><use href={`#${o.icono}`} /></svg>}
                {o.texto}
              </button>
            </li>
          ))}
      </Flotante>
    </div>
  );
}
