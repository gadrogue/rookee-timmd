import React, { useEffect, useState } from 'react';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import { PRECIO_BUSQUEDA, PRECIO_RENOVACION_30, formatoPesos } from './planBusqueda';
import './ModalConfirmacion.css';
import './PlanBusqueda.css';

// Renovar una búsqueda paga o pasar a paga una gratis (Ronda 87). 60 días con
// una de las búsquedas compradas (o pedida, si no le quedan) o 30 días a mitad
// de precio (siempre pedida: se cobra por fuera). Con premium manual se renueva
// sin cargo. Ver POST /empresas/ofertas/{id}/renovar.
// `inicial`: la opción que arranca elegida ('credito', 'pedido60', 'pedido30').
export default function RenovarBusqueda({ oferta, estadoPlan, onCerrar, onHecho, inicial }) {
  const ep = estadoPlan || {};
  const creditos = ep.creditos || 0;
  const esPaga = oferta.plan_busqueda === 'paga';
  const opciones = ep.premium_manual
    ? [{ id: 'manual', dias: 60, modo: 'credito', titulo: '60 días', detalle: 'Sin cargo con tu plan' }]
    : [
      creditos > 0
        ? { id: 'credito', dias: 60, modo: 'credito', titulo: '60 días', detalle: `Usa 1 de tus ${creditos} búsquedas` }
        : { id: 'pedido60', dias: 60, modo: 'pedido', titulo: '60 días', detalle: `${formatoPesos(PRECIO_BUSQUEDA)} + IVA` },
      ...(esPaga ? [{ id: 'pedido30', dias: 30, modo: 'pedido', titulo: '30 días', detalle: `${formatoPesos(PRECIO_RENOVACION_30)} + IVA · la mitad` }] : []),
    ];
  const [elegida, setElegida] = useState((opciones.find((o) => o.id === inicial) || opciones[0]).id);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !procesando) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [procesando, onCerrar]);

  const opcion = opciones.find((o) => o.id === elegida) || opciones[0];
  const confirmar = async () => {
    setProcesando(true); setError('');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${oferta.id}/renovar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ dias: opcion.dias, modo: opcion.modo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'No se pudo renovar la búsqueda.');
      onHecho(data.mensaje, data);
    } catch (err) {
      setError(err.message);
      setProcesando(false);
    }
  };

  let desde = 'desde hoy';
  if (esPaga && oferta.vence_el && !oferta.vencida) desde = `desde el ${formatFechaDMA(oferta.vence_el)}, cuando vence`;
  const pedido = opcion.modo === 'pedido' && !ep.premium_manual;
  // Pedir (pagar) es de un administrador del equipo (Ronda 97).
  const bloqueado = pedido && ep.puede_pedir === false;

  return (
    <div className="modal-overlay" onClick={() => { if (!procesando) onCerrar(); }}>
      <div className="modal-confirmacion" role="dialog" aria-modal="true" aria-labelledby="renovar-titulo" onClick={(e) => e.stopPropagation()}>
        <h3 id="renovar-titulo">{esPaga ? 'Renovar la búsqueda' : 'Pasar a búsqueda paga'}</h3>
        <div className="modal-confirmacion-texto">
          <p>
            <strong>{oferta.titulo}</strong> suma los días que elijas {desde}
            {oferta.vencida ? ' y vuelve a publicarse.' : '.'}
          </p>
          <div className="pb-renovar-opciones" role="radiogroup" aria-label="Cuánto tiempo">
            {opciones.map((o) => (
              <button
                key={o.id} type="button" role="radio" aria-checked={elegida === o.id}
                className={`pb-renovar-opcion${elegida === o.id ? ' activo' : ''}`} onClick={() => setElegida(o.id)}
              >
                <span><strong>{o.titulo}</strong><small>{o.detalle}</small></span>
              </button>
            ))}
          </div>
          {pedido && !bloqueado && <p className="pb-nota" style={{ marginTop: 10 }}>Te escribimos para coordinar el pago y la activamos en el día.</p>}
          {bloqueado && <p className="pb-nota" style={{ marginTop: 10 }}>Pedir una búsqueda paga lo hace un administrador de tu equipo: avisale para que la pida.</p>}
          {error && <p className="error-message">{error}</p>}
        </div>
        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-secundario-outline" onClick={onCerrar} disabled={procesando}>Cancelar</button>
          <button type="button" className="btn-primario" onClick={confirmar} disabled={procesando || bloqueado} autoFocus>
            {procesando ? 'Procesando...' : pedido ? 'Pedir' : 'Renovar'}
          </button>
        </div>
      </div>
    </div>
  );
}
