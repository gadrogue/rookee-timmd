import React from 'react';
import './FilaBusqueda.css';

// Una búsqueda en la lista del rookee como FILA (2026-11-23, boceto
// https://claude.ai/artifact/Bu5SeBmLhR4ParKqibBKsx; reemplaza a TarjetaOferta
// en Búsquedas, que sigue para las ofertas del perfil de una empresa). La
// descripción ya no va en la lista: se lee en el panel de detalle.
// Columnas: punto de "sin responder" | búsqueda | sueldo y horario | estado |
// match | acciones. Solo las pendientes traen acciones; el resto se responde
// desde el panel. Con el panel abierto quedan solo búsqueda y sueldo y
// horario; en el modo compacto (pantallas medianas y celular;
// FilaBusqueda.css) el sueldo y el chip pasan debajo del título.
// Conserva .oferta-card porque el swipe y la salida al responder
// (PanelAlumno.css) se apoyan en `.oferta-card-fila > .oferta-card`.
const ELEMENTOS_PROPIOS = 'button, a, input, label, select, textarea, [role="button"]';

export const ENCABEZADO_FILAS = (
  <div className="fila-rk-cabecera" aria-hidden="true">
    <span />
    <span>Búsqueda</span>
    <span>Sueldo y horario</span>
    <span>Estado</span>
    <span>Match</span>
    <span />
  </div>
);

export default function FilaBusqueda({
  domId, titulo, nombreEmpresa, logo, onVerEmpresa, lugar, sueldo, horario,
  chip, chipTenue, chipTitulo, chipAccion, gauge, acciones,
  pendiente, seleccionada, tenue, onAbrir,
}) {
  const alTocar = onAbrir ? (e) => {
    if (e.target.closest(ELEMENTOS_PROPIOS)) return;
    if (window.getSelection && String(window.getSelection())) return;
    onAbrir();
  } : undefined;
  const chipEl = chip ? (
    <span className="fila-rk-chip-caja">
      <span className={`tarjeta-chip${chipTenue ? ' tarjeta-chip-tenue' : ''}`} title={chipTitulo}>{chip}</span>
      {chipAccion}
    </span>
  ) : null;
  return (
    <article
      id={domId}
      className={`oferta-card fila-rk${pendiente ? ' fila-rk-pendiente' : ''}${seleccionada ? ' fila-rk-seleccionada' : ''}${tenue ? ' fila-rk-tenue' : ''}${alTocar ? ' fila-rk-clickeable' : ''}`}
      onClick={alTocar}
      data-guia="oferta-tarjeta"
    >
      <span className="fila-rk-punto" aria-hidden="true" />
      <div className="fila-rk-busqueda">
        {logo}
        <div className="fila-rk-titulos">
          <h3 className="fila-rk-titulo">
            {onAbrir ? (
              <button type="button" className="fila-rk-titulo-btn" onClick={onAbrir} aria-expanded={!!seleccionada}>{titulo}</button>
            ) : titulo}
            {pendiente && <span className="fila-rk-sr"> (sin responder)</span>}
          </h3>
          <p className="fila-rk-sub">
            {nombreEmpresa && (onVerEmpresa
              ? <button type="button" className="tarjeta-empresa" onClick={onVerEmpresa}>{nombreEmpresa}</button>
              : <span className="fila-rk-empresa">{nombreEmpresa}</span>)}
            {lugar && <span className="fila-rk-lugar">{lugar}</span>}
            {sueldo && <strong className="fila-rk-sueldo-corto">{sueldo}</strong>}
          </p>
          {chipEl && <div className="fila-rk-chip-corto">{chipEl}</div>}
        </div>
      </div>
      <div className="fila-rk-condiciones">
        {sueldo && <strong>{sueldo}</strong>}
        {horario && <span>{horario}</span>}
      </div>
      <div className="fila-rk-estado">{chipEl}</div>
      <div className="fila-rk-match">
        {gauge || <span className="fila-rk-sin-match" title="Esta búsqueda no tiene matcheabilidad">—</span>}
      </div>
      <div className="fila-rk-acciones">{acciones}</div>
    </article>
  );
}
