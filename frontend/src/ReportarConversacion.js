import React, { useEffect, useState } from 'react';
import { API_URL } from './config';
import { Pastillas } from './CartelRespuesta';
import { alTocarFondo } from './rebote';
import { ERROR_CONEXION } from './textos';
import './ModalConfirmacion.css';
import './ReportarConversacion.css';

// Reportar una conversación, rookee y empresa (2026-11-23, boceto
// https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE, punto 4; reemplazó al
// cartel viejo con desplegable y al alert() de "Reporte enviado").
// El motivo es obligatorio (antes venía elegido "Spam") y se puede bloquear la
// conversación en el mismo paso. Después de enviar, el "gracias" va en el
// mismo cartel. La otra parte no se entera: el reporte solo le llega al admin.
//
// Los valores de MOTIVOS tienen que coincidir con MOTIVOS_REPORTE_VALIDOS de
// app/services/chat.py.
const MOTIVOS = [
  { value: 'spam', label: 'Spam o publicidad' },
  { value: 'contenido_inapropiado', label: 'Contenido ofensivo' },
  { value: 'acoso', label: 'Acoso' },
  { value: 'estafa', label: 'Intento de estafa' },
  { value: 'otro', label: 'Otra cosa' },
];

function extraerError(data) {
  if (!data) return 'No se pudo enviar el reporte.';
  if (typeof data.detail === 'string') return data.detail;
  return 'No se pudo enviar el reporte.';
}

// `rol`: 'alumno' | 'empresa'. `onBloqueada(conversacion)`: si además la
// bloqueó, con la conversación actualizada.
export default function ReportarConversacion({ rol, conversacion, onCerrar, onBloqueada }) {
  const [motivo, setMotivo] = useState('');
  const [detalle, setDetalle] = useState('');
  const [bloquear, setBloquear] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [enviado, setEnviado] = useState(null); // { bloqueada }

  const otraParte = conversacion?.otra_parte_nombre || (rol === 'alumno' ? 'la empresa' : 'el rookee');
  const yaBloqueada = !!conversacion?.bloqueada;

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !enviando) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [enviando, onCerrar]);

  const enviar = async () => {
    if (!motivo) { setError('Elegí qué pasó.'); return; }
    setEnviando(true);
    setError('');
    const base = `${API_URL}/chat/${rol}/conversaciones/${conversacion.id}`;
    const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
    try {
      const res = await fetch(`${base}/reportar`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo, detalle: detalle.trim() || null }),
      });
      if (!res.ok) {
        setError(extraerError(await res.json().catch(() => null)));
        return;
      }
      let bloqueada = false;
      if (bloquear && !yaBloqueada) {
        // Si bloquear falla, el reporte ya salió: se avisa en el gracias.
        const resB = await fetch(`${base}/bloquear`, { method: 'POST', headers }).catch(() => null);
        if (resB?.ok) {
          bloqueada = true;
          onBloqueada?.(await resB.json());
        } else {
          bloqueada = null;
        }
      }
      setEnviado({ bloqueada });
    } catch (err) {
      setError(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  if (enviado) {
    return (
      <div className="modal-overlay" onClick={onCerrar}>
        <div className="modal-confirmacion reportar-conversacion" role="dialog" aria-modal="true" aria-labelledby="reportar-titulo" onClick={(e) => e.stopPropagation()}>
          <span className="reportar-ok" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </span>
          <h3 id="reportar-titulo">Recibimos tu reporte</h3>
          <div className="modal-confirmacion-texto">
            <p>Lo revisamos y, si hace falta, tomamos medidas con la cuenta. Gracias por avisarnos.</p>
            {enviado.bloqueada === true && <p>La conversación quedó bloqueada. Podés desbloquearla desde el menú del chat.</p>}
            {enviado.bloqueada === null && <p>No pudimos bloquear la conversación: probá desde el menú del chat.</p>}
          </div>
          <div className="modal-confirmacion-acciones">
            <button type="button" className="btn-primario" onClick={onCerrar} autoFocus>Listo</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (!enviando) alTocarFondo(e, !!motivo || !!detalle.trim(), onCerrar); }}>
      <div className="modal-confirmacion modal-confirmacion-cerrable reportar-conversacion" role="dialog" aria-modal="true" aria-labelledby="reportar-titulo" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-confirmacion-cerrar" onClick={onCerrar} disabled={enviando} aria-label="Cerrar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <h3 id="reportar-titulo">Reportar la conversación con {otraParte}</h3>
        <div className="modal-confirmacion-texto">
          <p>Lo revisa el equipo de rookee. {otraParte.charAt(0).toUpperCase() + otraParte.slice(1)} no se entera de que la reportaste.</p>
          <div className="reportar-campo">
            <span className="reportar-rotulo" id="reportar-motivo">¿Qué pasó?</span>
            <Pastillas
              opciones={MOTIVOS}
              activa={(v) => motivo === v}
              onElegir={(v) => { setMotivo(v); setError(''); }}
              etiqueta="¿Qué pasó?"
            />
          </div>
          <div className="reportar-campo">
            <label className="reportar-rotulo" htmlFor="reportar-detalle">
              Contanos más <span className="reportar-opcional">(opcional)</span>
            </label>
            <textarea
              id="reportar-detalle"
              className="reportar-detalle"
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Qué dijo, cuándo…"
            />
          </div>
          {!yaBloqueada && (
            <label className="reportar-bloquear">
              <input type="checkbox" checked={bloquear} onChange={(e) => setBloquear(e.target.checked)} />
              <span>
                Bloquear también la conversación
                <small>Ninguno de los dos va a poder escribir. Podés desbloquearla cuando quieras.</small>
              </span>
            </label>
          )}
          {error && <p className="error-message" role="alert">{error}</p>}
        </div>
        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-secundario-outline" onClick={onCerrar} disabled={enviando}>Cancelar</button>
          <button type="button" className="btn-primario" onClick={enviar} disabled={enviando || !motivo}>
            {enviando ? 'Enviando...' : 'Enviar reporte'}
          </button>
        </div>
      </div>
    </div>
  );
}
