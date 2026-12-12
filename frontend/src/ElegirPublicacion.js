import React, { useState } from 'react';
import { formatFechaDMA } from './formatoFecha';
import {
  PRECIO_BUSQUEDA, PACKS, MAX_CARRERAS_GRATIS, formatoPesos, porBusqueda,
} from './planBusqueda';
import './PlanBusqueda.css';

// Primera pantalla de "Nueva búsqueda" (Ronda 87; rehecha el 2026-11-19 con la
// variante A del boceto https://claude.ai/artifact/2M4us455BBJP1bn6NUXSZa):
// una sola tabla Gratis | Paga con el precio arriba y el botón al pie de cada
// columna, sin título encima (2026-11-19, pedido de Gonzalo: entra sin scroll),
// así cada diferencia se dice una vez (antes había tarjetas con listas y una
// tabla que repetía lo mismo). Debajo, dos líneas para quien publica más de
// una: packs y programa. Con búsquedas compradas, una franja arriba las ofrece
// primero. Si la gratis ya se usó en los últimos 6 meses queda apagada.
// Mientras no haya pago online, la búsqueda paga y la compra quedan como
// pedido (ver app/routers/admin_panel.py).
// Primera búsqueda paga de regalo (Ronda 100, boceto
// https://claude.ai/artifact/VVycrYrQuuy9LfvpAmERWc): mientras la tenga sin
// usar, la columna Paga dice $0 y la gratis no se ofrece (el regalo la
// reemplaza en el primer semestre).

const DIFERENCIAS = [
  ['A quién ves', 'Solo a los que aplicaron', 'A todos los compatibles, aunque no hayan aplicado'],
  ['Cómo se ordenan', 'Por orden de llegada', 'Por compatibilidad, con lo que más te importa'],
  ['Cómo los contactás', 'Hasta 5 pedidos de contacto', 'Chat'],
  ['Comparador y estadísticas', null, 'Sí'],
  ['Carreras', `Hasta ${MAX_CARRERAS_GRATIS}`, 'Sin límite'],
];

const textoCantidad = (n) => (n === 1 ? '1 búsqueda' : `${n} búsquedas`);

// `puedePedir` (Ronda 97): pedir búsquedas pagas es del administrador del
// equipo; un miembro puede publicar gratis o usar las que ya están compradas.
export default function ElegirPublicacion({ estadoPlan, onElegir, onPedirCreditos, puedePedir = true }) {
  const [pack, setPack] = useState(PACKS[0].cantidad);
  const [pidiendo, setPidiendo] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const ep = estadoPlan || {};
  const gratisEl = ep.gratis_disponible_el;
  const creditos = ep.creditos || 0;
  const regalo = !!ep.regalo_disponible;
  // Las compradas, sin contar la de regalo (que ya ofrece la tabla).
  const compradas = regalo ? creditos - 1 : creditos;
  const pedidoCreditos = (ep.pedidos_pendientes || []).find((p) => p.tipo === 'creditos');
  const opcionesPack = compradas > 0 ? [{ cantidad: 1, total: PRECIO_BUSQUEDA }, ...PACKS] : PACKS;
  const packElegido = opcionesPack.find((p) => p.cantidad === pack) || opcionesPack[0];

  const comprar = async () => {
    setPidiendo(true); setError('');
    try {
      const texto = await onPedirCreditos(packElegido.cantidad);
      setMensaje(texto);
    } catch (err) {
      setError(err.message || 'No se pudo enviar el pedido.');
    } finally {
      setPidiendo(false);
    }
  };

  return (
    <div className="pb-elegir" data-guia="nueva-busqueda-plan">
      {compradas > 0 && (
        <div className="pb-creditos">
          <div className="pb-linea-texto">
            <strong>
              Te {creditos === 1 ? 'queda 1 búsqueda paga' : `quedan ${creditos} búsquedas pagas`}
              {regalo && ' (una de regalo)'}
            </strong>
            {ep.creditos_vencen_el && <span className="pb-gris">Vence{creditos === 1 ? '' : 'n'} el {formatFechaDMA(ep.creditos_vencen_el)}.</span>}
          </div>
          <div className="pb-linea-acciones">
            <button type="button" className="btn-secundario-outline" onClick={() => onElegir('programa')}>Armar un programa</button>
            <button type="button" className="btn-primario" onClick={() => onElegir('credito')}>Usar una búsqueda</button>
          </div>
        </div>
      )}

      <div className="pb-tabla-caja">
        <table className="pb-tabla">
          <thead>
            <tr>
              <th><span className="pb-oculto">Qué cambia</span></th>
              <th className={gratisEl || regalo ? 'pb-col-apagada' : undefined}>
                <div className="pb-col-cab">
                  <span className="pb-col-nombre">Gratis</span>
                  <span className="pb-precio">$0</span>
                </div>
                <span className="pb-gris">
                  {gratisEl ? `La usaste. Próxima: ${formatFechaDMA(gratisEl)}`
                    : regalo ? 'Una cada 6 meses, después de la de regalo' : '60 días · una cada 6 meses'}
                </span>
              </th>
              <th className="pb-col-paga">
                <div className="pb-col-cab">
                  <span className="pb-col-nombre">Paga</span>
                  {regalo ? (
                    <>
                      <span className="pb-precio">$0</span>
                      <s className="pb-precio-chico">{formatoPesos(PRECIO_BUSQUEDA)} + IVA</s>
                      <span className="pb-chip-regalo">Tu primera, de regalo</span>
                    </>
                  ) : (
                    <>
                      <span className="pb-precio">{formatoPesos(PRECIO_BUSQUEDA)}</span>
                      <span className="pb-precio-chico">+ IVA</span>
                    </>
                  )}
                </div>
                <span className="pb-gris">
                  {regalo && ep.regalo_vence_el ? `60 días · usala antes del ${formatFechaDMA(ep.regalo_vence_el)}` : '60 días · renovable'}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {DIFERENCIAS.map(([que, gratis, paga]) => (
              <tr key={que}>
                <th scope="row">{que}</th>
                <td>{gratis || <span className="pb-raya" aria-label="No">—</span>}</td>
                <td className="pb-col-paga">{paga}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td>
                {regalo ? (
                  <span className="pb-gris">Primero probá la paga</span>
                ) : (
                  <button type="button" className="btn-secundario-outline" disabled={!!gratisEl} onClick={() => onElegir('gratis')}>
                    {gratisEl ? 'No disponible' : 'Publicar gratis'}
                  </button>
                )}
              </td>
              <td className="pb-col-paga">
                {regalo ? (
                  <button type="button" className="btn-primario" onClick={() => onElegir('credito')}>
                    Publicar mi búsqueda de regalo
                  </button>
                ) : (
                  <>
                    <button type="button" className={creditos > 0 ? 'btn-secundario-outline' : 'btn-primario'} onClick={() => onElegir('pedido')} disabled={!puedePedir}>
                      Pedir búsqueda paga
                    </button>
                    {!puedePedir && <span className="pb-gris pb-solo-admin">La pide un administrador de tu cuenta</span>}
                  </>
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="pb-linea">
        <div className="pb-linea-texto">
          <strong>{compradas > 0 ? 'Comprar más búsquedas' : '¿Vas a publicar varias?'}</strong>
          <span className="pb-gris">
            {regalo ? 'Comprá un pack y usalas durante 12 meses. La de regalo se suma. + IVA.'
              : 'Comprá un pack y usalas durante 12 meses, cada una como una búsqueda paga. + IVA.'}
          </span>
        </div>
        <div className="pb-linea-acciones">
          <div className="pb-packs" role="radiogroup" aria-label="Cantidad de búsquedas">
            {opcionesPack.map((p) => (
              <button
                key={p.cantidad} type="button" role="radio" aria-checked={packElegido.cantidad === p.cantidad}
                className={`pb-pack${packElegido.cantidad === p.cantidad ? ' activo' : ''}`} onClick={() => setPack(p.cantidad)}
              >
                {p.cantidad} · {porBusqueda(p)}{p.cantidad > 1 && <span className="pb-pack-cu"> c/u</span>}
              </button>
            ))}
          </div>
          {!(pedidoCreditos || mensaje) && (
            <button type="button" className="btn-secundario-outline" onClick={comprar} disabled={pidiendo || !puedePedir} title={puedePedir ? undefined : 'La compra la hace un administrador de tu cuenta'}>
              {pidiendo ? 'Enviando...' : `Comprar ${textoCantidad(packElegido.cantidad)} por ${formatoPesos(packElegido.total)}`}
            </button>
          )}
        </div>
        {(pedidoCreditos || mensaje) && (
          <p className="pb-aviso-caja">{mensaje || `Ya pediste ${textoCantidad(pedidoCreditos.cantidad)}: te escribimos para coordinar el pago.`}</p>
        )}
        {error && <p className="error-message">{error}</p>}
      </div>

      {compradas === 0 && (
        <div className="pb-linea">
          <div className="pb-linea-texto">
            <strong>¿Buscás varios perfiles a la vez? Armá un programa</strong>
            <span className="pb-gris">
              Los rookees aplican una vez y vos los ves por perfil, de pasantías o de jóvenes profesionales.
              {regalo ? ' Cada perfil usa una búsqueda; la de regalo cuenta como una.' : ' Cada perfil usa una búsqueda de un pack.'}
            </span>
          </div>
        </div>
      )}

    </div>
  );
}
