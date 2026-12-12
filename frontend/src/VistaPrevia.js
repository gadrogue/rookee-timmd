import React, { useEffect } from 'react';
import './VistaPrevia.css';

// "Así te ven" (2026-11-07): ventana que muestra cómo ve la otra parte lo que
// uno cargó. La usan la empresa (su búsqueda, tal como la ve un rookee,
// antes de crearla) y el rookee (su perfil, tal como lo ve una empresa).
// Se cierra con la X, con Escape o tocando afuera.
function VistaPrevia({ titulo, aclaracion, onCerrar, children }) {
  useEffect(() => {
    const alApretar = (e) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alApretar);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', alApretar);
      document.body.style.overflow = overflowAnterior;
    };
  }, [onCerrar]);

  return (
    <div className="vista-previa-fondo" onClick={onCerrar}>
      <div className="vista-previa" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="vista-previa-cabecera">
          <div>
            <h3 className="vista-previa-titulo">{titulo}</h3>
            {aclaracion && <p className="vista-previa-aclaracion">{aclaracion}</p>}
          </div>
          <button type="button" className="vista-previa-cerrar" onClick={onCerrar} aria-label="Cerrar vista previa">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
          </button>
        </div>
        <div className="vista-previa-cuerpo">{children}</div>
      </div>
    </div>
  );
}

export default VistaPrevia;
