import React, { useEffect } from 'react';
import { formatFechaDMA } from './formatoFecha';
import './VisorArchivo.css';

// Visor de un PDF sobre la pantalla: "Tu CV" del rookee y el CV de un rookee
// en el detalle de la empresa (2026-11-23, boceto
// https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE, punto 6; reemplazó al
// cartel de 560px con la × suelta y Descargar abajo). Casi pantalla completa
// (pantalla entera en el celular), con una barra arriba: título, archivo y
// fecha, Descargar y la ×. Se cierra con la ×, Escape o tocando afuera.
//
// `url`: blob: del PDF (lo libera quien lo creó, en `onCerrar`).
export default function VisorArchivo({ titulo, archivo, fecha, url, onDescargar, onCerrar }) {
  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', alTecla);
    return () => window.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const detalle = [archivo, fecha && `subido el ${formatFechaDMA(fecha)}`].filter(Boolean).join(' · ');

  return (
    <div className="modal-overlay visor-archivo-fondo" onClick={onCerrar}>
      <div className="visor-archivo" role="dialog" aria-modal="true" aria-labelledby="visor-archivo-titulo" onClick={(e) => e.stopPropagation()}>
        <div className="visor-archivo-barra">
          <div className="visor-archivo-nombre">
            <h3 id="visor-archivo-titulo">{titulo}</h3>
            {detalle && <span>{detalle}</span>}
          </div>
          {onDescargar && (
            <button type="button" className="btn-secundario-outline btn-chico" onClick={onDescargar}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 19h16" /></svg>
              Descargar
            </button>
          )}
          <button type="button" className="visor-archivo-cerrar" onClick={onCerrar} aria-label="Cerrar" autoFocus>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <iframe className="visor-archivo-hoja" title={titulo} src={url} />
      </div>
    </div>
  );
}
