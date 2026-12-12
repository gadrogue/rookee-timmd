import React, { useEffect, useLayoutEffect, useRef } from 'react';
import './DetalleBusqueda.css';

// Detalle de una búsqueda del lado rookee (2026-11-12, boceto aprobado
// https://claude.ai/artifact/K4DhfeTRpZ8dpNzuwburZp). Reemplazó al detalle que
// se desplegaba adentro de la tarjeta: en computadora es un panel fijo a la
// derecha y la lista sigue a la vista; en celular (movil.css), una hoja de
// pantalla completa. Se abre con ?detalle=<id> en la URL (PanelAlumno.js), así
// el botón atrás lo cierra. Las acciones van fijas abajo (desde 2026-11-23
// también en la computadora: la lista pasó a filas y solo las pendientes
// tienen botones; "Ya no me interesa" está solo acá). El cuerpo lo arma
// PanelAlumno.js (renderDetalleOferta). El encabezado no repite lo que ya
// dice la fila (estado, sueldo, datos); el sueldo y los datos solo aparecen
// en el celular, donde la fila queda tapada.
export default function DetalleBusqueda({
  pendiente = false, titulo, nombreEmpresa, logo, onVerEmpresa, gauge, datos, acciones, volverTexto, onCerrar, children,
}) {
  const tituloRef = useRef(null);
  const panelRef = useRef(null);

  // Al abrir (o cambiar de búsqueda) el foco va al título, para que el lector
  // de pantalla y el teclado sigan en el panel.
  useEffect(() => {
    tituloRef.current?.focus({ preventScroll: true });
  }, [titulo]);

  // El panel queda quieto (2026-11-12: que cambiara de alto mientras se
  // recorre la lista molestaba). Arriba, debajo de la línea de Filtros y
  // Ordenar (.busquedas-controles) o, si no está, de la fila de listas
  // (.busquedas-cabecera); las dos quedan fijas al bajar (PanelAlumno.css);
  // abajo, a 24px del borde (DetalleBusqueda.css). Se calcula al abrirlo y al
  // cambiar el tamaño de la ventana, no al scrollear. En el celular es una hoja
  // entera (movil.css).
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return undefined;
    const tope = parseFloat(getComputedStyle(panel).getPropertyValue('--detalle-arriba')) || 76;
    const ubicar = () => {
      const controles = document.querySelector('.busquedas-controles')?.getBoundingClientRect().bottom;
      const cabecera = document.querySelector('.busquedas-cabecera')?.getBoundingClientRect().bottom || 0;
      const arriba = controles ? controles + 20 : cabecera; // a la altura de la primera tarjeta
      panel.style.top = `${Math.round(Math.max(tope, arriba))}px`;
    };
    ubicar();
    window.addEventListener('resize', ubicar);
    return () => window.removeEventListener('resize', ubicar);
  }, []);

  useEffect(() => {
    const alTeclear = (e) => {
      if (e.key !== 'Escape') return;
      // Un cartel abierto encima (aplicar, descartar) se cierra primero.
      if (document.querySelector('.modal-overlay:not(.modal-saliendo)')) return;
      onCerrar();
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [onCerrar]);

  return (
    <aside ref={panelRef} className={`detalle-busqueda${pendiente ? ' detalle-busqueda-pendiente' : ''}`} aria-label={`Detalle de la búsqueda ${titulo}`}>
      <div className="detalle-busqueda-volver">
        <button type="button" className="detalle-busqueda-volver-btn" onClick={onCerrar}>
          <span aria-hidden="true">←</span> {volverTexto}
        </button>
      </div>

      <header className="detalle-busqueda-cab">
        <div className="detalle-busqueda-identidad">
          {logo}
          <div className="detalle-busqueda-titulos">
            <h2 ref={tituloRef} tabIndex={-1}>{titulo}</h2>
            {nombreEmpresa && (
              <div className="detalle-busqueda-sub">
                {onVerEmpresa
                  ? <button type="button" className="detalle-busqueda-empresa" onClick={onVerEmpresa}>{nombreEmpresa}</button>
                  : <span>{nombreEmpresa}</span>}
              </div>
            )}
          </div>
          {gauge}
          <button type="button" className="detalle-busqueda-cerrar" onClick={onCerrar} aria-label="Cerrar detalle">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {/* Solo en el celular (movil.css): ahí el panel tapa la tarjeta. */}
        {datos && <div className="detalle-busqueda-datos-movil">{datos}</div>}
      </header>

      <div className="detalle-busqueda-cuerpo">
        {children}
      </div>

      {acciones && <footer className="detalle-busqueda-pie">{acciones}</footer>}
    </aside>
  );
}
