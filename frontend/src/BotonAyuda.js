import React, { useEffect, useRef, useState } from 'react';
import { useCierreDesplegable } from './cierreDesplegable';
import { guiaDeEstaPantalla, reiniciarGuias } from './guias';
import './Guia.css';

// Botón "?" de la barra superior (2026-11-15): vuelve a mostrar la guía de
// la pantalla actual o reinicia todas. Va antes de la campanita. Cuando se
// cierra una guía, titila y avisa que la guía se puede volver a ver desde acá.

export default function BotonAyuda() {
  const [abierto, setAbierto] = useState(false);
  const [hayGuia, setHayGuia] = useState(!!guiaDeEstaPantalla());
  const [aviso, setAviso] = useState('');
  const [latido, setLatido] = useState(false);
  const ref = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    const actualizar = () => setHayGuia(!!guiaDeEstaPantalla());
    const alCerrarGuia = () => {
      setLatido(false);
      requestAnimationFrame(() => setLatido(true));
      mostrarAviso('Si la querés ver de nuevo, está en este botón.');
    };
    window.addEventListener('rookee-guias-cambio', actualizar);
    window.addEventListener('rookee-guia-cerrada', alCerrarGuia);
    return () => {
      window.removeEventListener('rookee-guias-cambio', actualizar);
      window.removeEventListener('rookee-guia-cerrada', alCerrarGuia);
      clearTimeout(timer.current);
    };
  }, []);

  useCierreDesplegable(abierto, () => setAbierto(false), ref);

  function mostrarAviso(texto) {
    setAviso(texto);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAviso(''), 3500);
  }

  const verEsta = () => {
    setAbierto(false);
    const g = guiaDeEstaPantalla();
    if (g) setTimeout(() => g.abrir(), 80);
  };

  const reiniciar = async () => {
    setAbierto(false);
    try {
      await reiniciarGuias();
      const g = guiaDeEstaPantalla();
      if (g) setTimeout(() => g.abrir(), 80);
      else mostrarAviso('Listo. Las guías van a volver a salir en cada pantalla.');
    } catch (e) {
      mostrarAviso(e.message);
    }
  };

  return (
    <div className="ayuda" ref={ref}>
      <button
        type="button"
        className={`ayuda-btn${latido ? ' latido' : ''}`}
        onClick={() => { setAviso(''); setAbierto((v) => !v); }}
        onAnimationEnd={() => setLatido(false)}
        aria-expanded={abierto}
        aria-haspopup="menu"
        aria-label="Ayuda"
        title="Ayuda"
      >
        ?
      </button>
      {abierto && (
        <div className="ayuda-menu" role="menu">
          <button type="button" role="menuitem" onClick={verEsta} disabled={!hayGuia}>
            Ver la guía de esta pantalla
            <small>{hayGuia ? 'Lo principal de lo que tenés delante' : 'Esta pantalla no tiene guía'}</small>
          </button>
          <button type="button" role="menuitem" onClick={reiniciar}>
            Volver a mostrar todas las guías
            <small>Salen de nuevo la próxima vez que entres a cada pantalla</small>
          </button>
        </div>
      )}
      {aviso && !abierto && <div className="ayuda-aviso" role="status">{aviso}</div>}
    </div>
  );
}
