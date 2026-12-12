import React from 'react';
import { Plegable } from './Animado';
import './TarjetaOferta.css';

// Una línea de datos sin rótulos ("$150.000 / mes · Remoto · CABA"), usada en
// las tarjetas de oferta de los dos lados. `destacado` va primero y en negrita.
export function DatosOferta({ datos, destacado }) {
  const resto = datos.filter(Boolean);
  return (
    <p className="tarjeta-datos">
      {destacado && <span><strong>{destacado}</strong></span>}
      {resto.map((dato) => <span key={dato}>{dato}</span>)}
    </p>
  );
}

// Tarjeta de oferta del rookee (2026-11-06): su tarea es decidir si le
// interesa, por eso va sueldo y matcheabilidad a la vista y un solo botón
// relleno. Las acciones dependen de la pestaña y las arma quien la usa.
// Desde 2026-11-12 el detalle se abre en un panel lateral (DetalleBusqueda.js):
// `seleccionada` marca la tarjeta abierta y, con `abrirConClick`, tocar
// cualquier parte de la tarjeta que no sea un botón o un link lo abre. Desde
// 2026-11-19 no hay link "Ver detalle" (pedido de Gonzalo): para el teclado y
// los lectores de pantalla, el título es el botón que lo abre. El chip de
// estado va al principio del pie; `chipAccion` es un
// botón chico que va pegado al chip (el lápiz del motivo de un descarte). `detalle` solo se usa en las
// ofertas del perfil de una empresa, que se despliegan adentro de la tarjeta.
const ELEMENTOS_PROPIOS = 'button, a, input, label, select, textarea, [role="button"]';

export default function TarjetaOferta({
  domId, titulo, nombreEmpresa, logo, onVerEmpresa, fecha, gauge, destacado, datos, descripcion,
  chip, chipTenue, chipTitulo, chipAccion, abierta, seleccionada, abrirConClick, onToggleDetalle, acciones, extra, detalle,
}) {
  const alTocar = abrirConClick && onToggleDetalle ? (e) => {
    if (e.target.closest(ELEMENTOS_PROPIOS)) return;
    // Seleccionar texto no abre el detalle.
    if (window.getSelection && String(window.getSelection())) return;
    onToggleDetalle();
  } : undefined;
  return (
    <article
      id={domId}
      className={`oferta-card tarjeta-oferta${seleccionada ? ' tarjeta-seleccionada' : ''}${alTocar ? ' tarjeta-clickeable' : ''}`}
      onClick={alTocar}
      data-guia="oferta-tarjeta"
    >
      <div className="tarjeta-cab">
        {logo}
        <div className="tarjeta-titulos">
          <h4 className="tarjeta-titulo">
            {alTocar ? (
              <button type="button" className="tarjeta-titulo-btn" onClick={onToggleDetalle} aria-expanded={!!abierta}>{titulo}</button>
            ) : titulo}
          </h4>
          <div className="tarjeta-sub">
            {nombreEmpresa && (onVerEmpresa
              ? <button type="button" className="tarjeta-empresa" onClick={onVerEmpresa}>{nombreEmpresa}</button>
              : <span>{nombreEmpresa}</span>)}
            {fecha}
          </div>
        </div>
        {gauge}
      </div>
      <DatosOferta destacado={destacado} datos={datos} />
      {/* Con el detalle abierto en el panel, la descripción se lee ahí. */}
      {descripcion && !seleccionada && <p className={`tarjeta-descripcion${abierta && detalle ? ' tarjeta-descripcion-completa' : ''}`}>{descripcion}</p>}
      {extra}
      <div className="tarjeta-pie">
        {chip && <span className={`tarjeta-chip tarjeta-pie-chip${chipTenue ? ' tarjeta-chip-tenue' : ''}`} title={chipTitulo}>{chip}</span>}
        {chip && chipAccion}
        <span className="tarjeta-pie-espacio" />
        {acciones}
      </div>
      {detalle && <Plegable abierto={!!abierta}>{detalle}</Plegable>}
    </article>
  );
}
