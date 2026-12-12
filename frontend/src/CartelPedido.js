import React, { useEffect } from 'react';
import './ModalConfirmacion.css';
import './CartelPedido.css';

// Después de pedir una búsqueda paga, un programa con búsquedas de más o una
// renovación que hay que cobrar (2026-11-23, boceto
// https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE, punto 5). Antes era un
// alert(); va en un cartel porque explica qué sigue. Un solo botón.
//
// `tipo`: 'busqueda' | 'programa' | 'renovacion'. `detalle`: el mensaje del
// backend, cuando agrega algo (cuántas búsquedas faltan en un programa).
const TITULOS = {
  busqueda: 'Pedimos la activación de tu búsqueda',
  programa: 'Pedimos la activación de tu programa',
  renovacion: 'Pedimos la renovación',
};

export default function CartelPedido({ tipo = 'busqueda', titulo, detalle, onCerrar }) {
  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const nombre = titulo ? <strong>{titulo}</strong> : (tipo === 'programa' ? 'El programa' : 'La búsqueda');
  const pasos = [
    'Te escribimos a tu email para coordinar el pago.',
    'La activamos en el día y te avisamos.',
  ];
  if (tipo !== 'renovacion') pasos.push('Los 60 días empiezan a contar recién ahí.');

  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-confirmacion" role="dialog" aria-modal="true" aria-labelledby="cartel-pedido-titulo" onClick={(e) => e.stopPropagation()}>
        <h3 id="cartel-pedido-titulo">{TITULOS[tipo] || TITULOS.busqueda}</h3>
        <div className="modal-confirmacion-texto">
          {tipo === 'renovacion'
            ? <p>{nombre} sigue como está hasta que la renovemos.</p>
            : <p>{nombre} quedó guardad{tipo === 'programa' ? 'o' : 'a'} y pausad{tipo === 'programa' ? 'o' : 'a'}: los rookees no {tipo === 'programa' ? 'lo' : 'la'} ven hasta que {tipo === 'programa' ? 'lo' : 'la'} activemos.</p>}
          {detalle && tipo === 'programa' && <p>{detalle.split(':')[0]} para cubrir todos los perfiles: se cobran como búsquedas sueltas.</p>}
          <ol className="cartel-pedido-pasos">
            {pasos.map((p) => <li key={p}>{p}</li>)}
          </ol>
        </div>
        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-primario" onClick={onCerrar} autoFocus>Entendido</button>
        </div>
      </div>
    </div>
  );
}
