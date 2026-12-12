import React, { useEffect, useState } from 'react';
import './MenuLateral.css';
import { TemaEnMenu } from './SelectorTema';

// Barra lateral compartida por los paneles de rookee, empresa, facultad y
// admin (2026-11-04, pedido de Gonzalo): arranca minimizada (solo íconos, el
// nombre de cada sección aparece al pasar el mouse) y se expande con el botón
// de arriba; "Salir" va abajo de todo (antes estaba en la barra superior).
// Cada panel sigue armando sus propios ítems (`children`, con las clases
// .sidebar-item/.sidebar-subitem de siempre); el texto de cada ítem tiene que
// ir dentro de un <span className="sidebar-item-texto"> para que, minimizada,
// se convierta en el cartelito (ver MenuLateral.css).
//
// La preferencia (expandida o no) vive en localStorage, por navegador, igual
// que el tema; limpiarSesion() la conserva al salir.
//
// Pantallas angostas (≤768px, 2026-11-05): la barra se queda a la izquierda,
// minimizada. Al expandirla se superpone al contenido (.sidebar-flotante, ver
// MenuLateral.css) y se cierra sola al elegir una sección, al tocar el fondo o
// con Escape. Ese "abierto" es momentáneo: no se guarda, así no cambia la
// preferencia de la pantalla grande.

// Clave nueva el 2026-11-06: el predeterminado pasó a ser todo contraído y así
// nadie arrastra la barra expandida de antes.
const CLAVE = 'rookee-menu-abierto';
const CONSULTA_ANGOSTA = '(max-width: 768px)';

function leerExpandido() {
  try {
    return localStorage.getItem(CLAVE) === '1';
  } catch {
    return false;
  }
}

// `colapsado` es el estado que se ve de verdad. Minimizada no hay flechita, así
// que los paneles con desplegable ("Ofertas disponibles", "Mis Búsquedas") abren
// sus subítems al tocar el ícono.
export function useMenuLateral() {
  const [expandidoGuardado, setExpandidoGuardado] = useState(leerExpandido);
  const [abiertoAngosta, setAbiertoAngosta] = useState(false);
  const [esAngosta, setEsAngosta] = useState(() => window.matchMedia(CONSULTA_ANGOSTA).matches);

  useEffect(() => {
    const consulta = window.matchMedia(CONSULTA_ANGOSTA);
    const alCambiar = (e) => {
      setEsAngosta(e.matches);
      setAbiertoAngosta(false);
    };
    consulta.addEventListener('change', alCambiar);
    return () => consulta.removeEventListener('change', alCambiar);
  }, []);

  const alternar = () => {
    if (esAngosta) {
      setAbiertoAngosta((actual) => !actual);
      return;
    }
    setExpandidoGuardado((actual) => {
      const nuevo = !actual;
      try {
        localStorage.setItem(CLAVE, nuevo ? '1' : '0');
      } catch {
        // Sin localStorage (ventana privada, etc.) la preferencia dura hasta recargar.
      }
      return nuevo;
    });
  };

  const expandido = esAngosta ? abiertoAngosta : expandidoGuardado;
  return {
    expandido,
    colapsado: !expandido,
    // Expandida en pantalla angosta: va por encima del contenido.
    flotante: esAngosta && abiertoAngosta,
    cerrarFlotante: () => setAbiertoAngosta(false),
    alternar,
  };
}

export default function MenuLateral({ menu, onSalir, children }) {
  const { expandido, colapsado, flotante, cerrarFlotante, alternar } = menu;

  useEffect(() => {
    if (!flotante) return undefined;
    const alTeclear = (e) => { if (e.key === 'Escape') cerrarFlotante(); };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [flotante, cerrarFlotante]);

  // Superpuesta, elegir una sección la cierra. El chevron de los desplegables
  // frena la propagación (no llega acá), así abrir/cerrar un desplegable no
  // la cierra.
  const alClickEnMenu = (e) => {
    if (!flotante) return;
    const item = e.target.closest('.sidebar-item, .sidebar-subitem');
    if (item && !item.classList.contains('sidebar-item-toggle')) cerrarFlotante();
  };

  return (
    <>
    {/* Pantallas muy angostas (≤600px): la barra no se ve y este botón de
        tres barritas, arriba a la izquierda al lado del logo, la abre como
        panel desde la izquierda (ver MenuLateral.css). */}
    <button
      type="button"
      className="sidebar-boton-movil"
      onClick={alternar}
      aria-expanded={flotante}
      aria-label={flotante ? 'Cerrar menú' : 'Abrir menú'}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
    {flotante && <div className="sidebar-fondo" onClick={cerrarFlotante} aria-hidden="true" />}
    <aside className={`sidebar${colapsado ? ' sidebar-colapsado' : ''}${flotante ? ' sidebar-flotante' : ''}`}>
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="im-expandir" viewBox="0 0 24 24"><path d="M4 5h16M4 12h10M4 19h16" /><path d="M17 9l3 3-3 3" /></symbol>
        <symbol id="im-contraer" viewBox="0 0 24 24"><path d="M4 5h16M10 12h10M4 19h16" /><path d="M7 9l-3 3 3 3" /></symbol>
        <symbol id="im-salir" viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l5-5-5-5M15 12H4" /></symbol>
      </svg>
      <nav className="sidebar-nav" aria-label="Menú principal" data-guia="menu-lateral" onClick={alClickEnMenu}>
        <button
          type="button"
          className="sidebar-item sidebar-item-toggle"
          onClick={alternar}
          aria-expanded={expandido}
        >
          <span className="sidebar-icono-plano">
            <svg className="icon-inline" aria-hidden="true"><use href={expandido ? '#im-contraer' : '#im-expandir'} /></svg>
          </span>
          <span className="sidebar-item-texto">{expandido ? 'Contraer menú' : 'Expandir menú'}</span>
        </button>
        {children}
        {/* Solo con el menú abierto en el celular: ahí el tema sale de la
            barra superior (movil.css). */}
        {flotante && <TemaEnMenu />}
        <button type="button" className="sidebar-item sidebar-item-salir" onClick={onSalir}>
          <span className="sidebar-icono-plano">
            <svg className="icon-inline" aria-hidden="true"><use href="#im-salir" /></svg>
          </span>
          <span className="sidebar-item-texto">Salir</span>
        </button>
      </nav>
    </aside>
    </>
  );
}
