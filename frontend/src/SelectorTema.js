import React, { useEffect, useRef, useState } from 'react';
import { useCierreDesplegable } from './cierreDesplegable';
import { OPCIONES_TEMA, guardarPreferenciaTema, leerPreferenciaTema } from './tema';

// Botón de la barra superior para elegir el tema (2026-11-03): claro, oscuro
// o según el sistema. Va en la barra de los cuatro paneles y de las páginas
// de detalle, antes del usuario. Trae sus propios íconos (no depende del
// sprite de cada panel). Se cierra con click afuera o Escape.

function IconoTema({ id }) {
  if (id === 'i-tema-luna') {
    return <svg className="selector-tema-icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" /></svg>;
  }
  if (id === 'i-tema-sistema') {
    return <svg className="selector-tema-icono" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>;
  }
  return (
    <svg className="selector-tema-icono" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export default function SelectorTema() {
  const [preferencia, setPreferencia] = useState(leerPreferenciaTema);
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const alCambiar = (e) => setPreferencia(e.detail);
    window.addEventListener('rookee-tema', alCambiar);
    return () => window.removeEventListener('rookee-tema', alCambiar);
  }, []);

  useCierreDesplegable(abierto, () => setAbierto(false), ref);

  const actual = OPCIONES_TEMA.find((o) => o.valor === preferencia) || OPCIONES_TEMA[0];

  return (
    <div className="selector-tema" ref={ref}>
      <button
        type="button"
        className="selector-tema-btn"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        title={`Tema: ${actual.texto}`}
      >
        <IconoTema id={actual.icono} />
        <span className="selector-tema-oculto">Tema: {actual.texto}</span>
      </button>
      {abierto && (
        <ul className="selector-tema-menu" role="menu">
          {OPCIONES_TEMA.map((o) => (
            <li key={o.valor}>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={o.valor === preferencia}
                className={`selector-tema-opcion ${o.valor === preferencia ? 'activa' : ''}`}
                onClick={() => { guardarPreferenciaTema(o.valor); setPreferencia(o.valor); setAbierto(false); }}
              >
                <IconoTema id={o.icono} />
                {o.texto}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// En el celular (2026-11-23) el tema no va en la barra superior, que tenía
// cinco botones redondos: va dentro del menú lateral abierto, arriba de
// "Salir", como tres opciones a la vista (MenuLateral.js).
const TEXTO_CORTO = { claro: 'Claro', oscuro: 'Oscuro', sistema: 'Sistema' };

export function TemaEnMenu() {
  const [preferencia, setPreferencia] = useState(leerPreferenciaTema);

  useEffect(() => {
    const alCambiar = (e) => setPreferencia(e.detail);
    window.addEventListener('rookee-tema', alCambiar);
    return () => window.removeEventListener('rookee-tema', alCambiar);
  }, []);

  return (
    <div className="sidebar-tema" role="radiogroup" aria-label="Tema">
      <span className="sidebar-tema-titulo">Tema</span>
      <div className="sidebar-tema-opciones">
        {OPCIONES_TEMA.map((o) => (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={o.valor === preferencia}
            className={`sidebar-tema-opcion ${o.valor === preferencia ? 'activa' : ''}`}
            onClick={() => { guardarPreferenciaTema(o.valor); setPreferencia(o.valor); }}
          >
            {TEXTO_CORTO[o.valor]}
          </button>
        ))}
      </div>
    </div>
  );
}
