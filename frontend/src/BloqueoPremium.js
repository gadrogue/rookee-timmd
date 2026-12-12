import React from 'react';

// Pantalla bloqueada del plan tradicional (2026-10-28, pedido de Gonzalo, ver
// app/services/planes.py): un cartel grande con candado encima de una parte
// del contenido real (`children`), que se ve recortada alrededor del cartel
// pero no se puede usar ni scrollear. Lo usan las estadísticas ("Inicio" y
// las de cada oferta, con datos de muestra de demoEstadisticas.js) y
// "Mensajes". `alto` fija el recorte; sin children es solo el cartel.
export default function BloqueoPremium({ titulo, texto, onVerPlan, alto, compacto = false, children }) {
  return (
    <div
      className={`bloqueo-premium${compacto ? ' bloqueo-premium-compacto' : ''}${children ? '' : ' bloqueo-premium-solo'}`}
      style={alto ? { height: alto } : undefined}
    >
      {children && (
        <div className="bloqueo-premium-fondo" aria-hidden="true" inert="">
          {children}
        </div>
      )}
      <div className="bloqueo-premium-cartel" role="region" aria-label={titulo}>
        <svg className="bloqueo-premium-candado" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="1.5" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          <circle cx="12" cy="15.5" r="1.2" />
        </svg>
        <h3>{titulo}</h3>
        <p>{texto}</p>
        {onVerPlan && (
          <button type="button" className="btn-primario" onClick={onVerPlan}>
            Ver la búsqueda paga
          </button>
        )}
      </div>
    </div>
  );
}
