import React from 'react';
import isotipo from './assets/brand/rookee-isotipo.svg';
import isotipoReducido from './assets/brand/rookee-isotipo-reducido.svg';
import './Cargando.css';

// Estados de carga con la identidad de rookee (2026-11-03, reemplazan los
// "Cargando..." en texto plano).
// - PantallaCarga: pantalla completa mientras un panel trae sus datos
//   iniciales (la credencial del logo hamacándose + barra indeterminada).
// - Cargando: versión chica para dentro del contenido (listas, detalles,
//   hilos de chat). `texto` opcional, sin puntos suspensivos (los pone la
//   animación).
// Las dos tienen role="status" para lectores de pantalla y se quedan quietas
// con prefers-reduced-motion.

export function PantallaCarga({ texto = 'Cargando' }) {
  return (
    <div className="carga-pantalla" role="status" aria-live="polite">
      <div className="carga-pantalla-centro">
        <div className="carga-credencial">
          <span className="carga-credencial-halo" aria-hidden="true" />
          <img src={isotipo} alt="" className="carga-credencial-img" />
        </div>
        <div className="carga-barra" aria-hidden="true"><span /></div>
        <p className="carga-texto">{texto}<PuntosCarga /></p>
      </div>
    </div>
  );
}

export default function Cargando({ texto = 'Cargando' }) {
  return (
    <div className="carga-bloque" role="status" aria-live="polite">
      <img src={isotipoReducido} alt="" className="carga-bloque-img" />
      <span className="carga-texto">{texto}<PuntosCarga /></span>
    </div>
  );
}

function PuntosCarga() {
  return (
    <span className="carga-puntos" aria-hidden="true">
      <span>.</span><span>.</span><span>.</span>
    </span>
  );
}
