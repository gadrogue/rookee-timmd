import React, { useEffect } from 'react';
import { PRECIO_BUSQUEDA, formatoPesos } from './planBusqueda';
import './ModalConfirmacion.css';
import './CartelFuncionPaga.css';

// Una función de las búsquedas pagas tocada desde una búsqueda gratis
// (Compartir, Contactar preseleccionados). 2026-11-23, boceto
// https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE, punto 7: reemplazó a
// "Cancelar / Ver planes" del cartel de confirmación. Dice qué gana ESTA
// búsqueda al pasar a paga y ofrece hacerlo ahí mismo: `onPasarAPaga` abre
// RenovarBusqueda sobre la búsqueda. Si no se puede pasar (ya lo pidió, está
// cubierta…), ofrece la pantalla del plan con `onVerPlan`.
//
// `funcion`: título de lo que tocó ("Compartir la preselección").
// `texto`: qué hace esa función, en una oración. `sinChat`: no repetir "Les
// escribís por el chat" cuando la función que tocó ya es el chat.
const INCLUYE = [
  'Ves a todos los rookees compatibles, no solo a los que aplicaron',
  'Les escribís por el chat',
  '60 días de publicación',
];

export default function CartelFuncionPaga({ funcion, texto, sinChat = false, oferta, estadoPlan, onPasarAPaga, onVerPlan, onCerrar }) {
  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  const ep = estadoPlan || {};
  const creditos = ep.creditos || 0;
  const yaPedida = !!oferta?.renovacion_pedida || oferta?.plan_busqueda === 'pendiente';
  const sePuedePasar = !!oferta?.renovable && !yaPedida;
  // Con una búsqueda comprada la usa cualquiera; pedir una es de un
  // administrador del equipo (Ronda 97).
  const soloAdmin = sePuedePasar && creditos === 0 && ep.puede_pedir === false;

  let principal = null;
  if (sePuedePasar && !soloAdmin) {
    principal = {
      texto: creditos > 0 ? 'Usar una búsqueda comprada' : `Pasar a paga · ${formatoPesos(PRECIO_BUSQUEDA)} + IVA`,
      onClick: onPasarAPaga,
    };
  } else if (!sePuedePasar && !yaPedida && onVerPlan) {
    principal = { texto: 'Ver la búsqueda paga', onClick: onVerPlan };
  }

  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-confirmacion cartel-paga" role="dialog" aria-modal="true" aria-labelledby="cartel-paga-titulo" onClick={(e) => e.stopPropagation()}>
        <span className="cartel-paga-candado" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        </span>
        <h3 id="cartel-paga-titulo">{funcion} es de las búsquedas pagas</h3>
        <div className="modal-confirmacion-texto">
          <p>{texto}</p>
          {yaPedida ? (
            <p>Ya pediste pasar <strong>{oferta.titulo}</strong> a paga: la activamos en el día y te avisamos.</p>
          ) : (
            <>
              <p className="cartel-paga-si">Si pasás <strong>{oferta?.titulo}</strong> a paga, además:</p>
              <ul className="cartel-paga-incluye">
                {INCLUYE.filter((t) => !(sinChat && t.includes('chat'))).map((t) => <li key={t}>{t}</li>)}
              </ul>
              {soloAdmin && <p className="cartel-paga-nota">Pasarla a paga lo hace un administrador de tu equipo: pedíselo.</p>}
            </>
          )}
        </div>
        <div className="modal-confirmacion-acciones">
          {principal ? (
            <>
              <button type="button" className="btn-secundario-outline" onClick={onCerrar}>Ahora no</button>
              <button type="button" className="btn-primario" onClick={principal.onClick} autoFocus>{principal.texto}</button>
            </>
          ) : (
            <button type="button" className="btn-primario" onClick={onCerrar} autoFocus>Entendido</button>
          )}
        </div>
      </div>
    </div>
  );
}
