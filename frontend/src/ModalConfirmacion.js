import React, { useEffect } from 'react';
import './ModalConfirmacion.css';

// Cartel para confirmar una acción (2026-11-05). Reemplaza al
// window.confirm() del navegador, que no sigue el diseño de la plataforma.
// Se cierra con el botón de la izquierda, tocando el fondo o con Escape (salvo
// mientras se está procesando la acción).
//
// 2026-11-23: con `peligro` el foco arranca en el botón de la izquierda (un
// Enter de más no borra nada). `onSecundario` le da al botón de la izquierda
// una acción propia (ej. "Salir sin guardar" en salidaSinGuardar.js): en ese
// caso el fondo, Escape y la × (`cerrable`) siguen siendo `onCancelar`.
export default function ModalConfirmacion({
  titulo,
  children,
  textoConfirmar = 'Confirmar',
  textoProcesando = 'Procesando...',
  textoCancelar = 'Cancelar',
  procesando = false,
  // Confirmar apagado hasta que el cartel tenga lo que pide (ej. un motivo).
  deshabilitado = false,
  peligro = false,
  cerrable = false,
  onSecundario,
  onConfirmar,
  onCancelar,
}) {
  useEffect(() => {
    const alTecla = (e) => {
      if (e.key === 'Escape' && !procesando) onCancelar();
    };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [procesando, onCancelar]);

  return (
    <div className="modal-overlay" onClick={() => { if (!procesando) onCancelar(); }}>
      <div
        className={`modal-confirmacion${cerrable ? ' modal-confirmacion-cerrable' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="modal-confirmacion-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        {cerrable && (
          <button type="button" className="modal-confirmacion-cerrar" onClick={onCancelar} disabled={procesando} aria-label="Cerrar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
        <h3 id="modal-confirmacion-titulo">{titulo}</h3>
        <div className="modal-confirmacion-texto">{children}</div>
        <div className="modal-confirmacion-acciones">
          <button
            type="button"
            className="btn-secundario-outline"
            onClick={onSecundario || onCancelar}
            disabled={procesando}
            autoFocus={peligro}
          >
            {textoCancelar}
          </button>
          <button
            type="button"
            className={`btn-primario${peligro ? ' modal-confirmacion-peligro' : ''}`}
            onClick={onConfirmar}
            disabled={procesando || deshabilitado}
            autoFocus={!peligro}
          >
            {procesando ? textoProcesando : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
