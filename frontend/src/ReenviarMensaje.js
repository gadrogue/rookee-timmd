import React, { useEffect, useMemo, useState } from 'react';
import { API_URL } from './config';
import { AvatarChat } from './FichaChat';
import './ModalConfirmacion.css';
import './ReenviarMensaje.css';
import { ERROR_CONEXION } from './textos';

// Reenviar un mensaje a otras conversaciones propias (Ronda 81, 2026-11-09).
// Solo se copia el texto y llega marcado como "Reenviado". No abre
// conversaciones nuevas: se elige entre las que ya están en la bandeja.
// POST /chat/{empresa|alumno}/mensajes/{id}/reenviar.

const MAXIMO = 20;

export default function ReenviarMensaje({ rol, mensaje, conversaciones, onCerrar }) {
  const esEmpresa = rol === 'empresa';
  const [busqueda, setBusqueda] = useState('');
  const [elegidas, setElegidas] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !enviando) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [enviando, onCerrar]);

  // Orden alfabético y agrupado por la primera letra del nombre, como en
  // WhatsApp ("Á" va con la "A"; lo que no empieza con letra va en "#").
  const grupos = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const ordenadas = conversaciones
      .filter((c) => !q || (c.otra_parte_nombre || '').toLowerCase().includes(q))
      .sort((a, b) => (a.otra_parte_nombre || '').localeCompare(b.otra_parte_nombre || '', 'es', { sensitivity: 'base' }));
    const resultado = [];
    ordenadas.forEach((c) => {
      const inicial = (c.otra_parte_nombre || '').trim().charAt(0).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
      const letra = /^[A-ZÑ]$/.test(inicial) ? inicial : '#';
      const ultimo = resultado[resultado.length - 1];
      if (ultimo && ultimo.letra === letra) ultimo.conversaciones.push(c);
      else resultado.push({ letra, conversaciones: [c] });
    });
    return resultado;
  }, [conversaciones, busqueda]);

  const alternar = (id) => setElegidas((prev) => (
    prev.includes(id) ? prev.filter((x) => x !== id) : (prev.length >= MAXIMO ? prev : [...prev, id])
  ));

  const reenviar = async () => {
    setEnviando(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/chat/${esEmpresa ? 'empresa' : 'alumno'}/mensajes/${mensaje.id}/reenviar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversacion_ids: elegidas }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const detalle = data && data.detail;
        setError(typeof detalle === 'string' ? detalle : Array.isArray(detalle) ? detalle.map((d) => d.msg).join(' ') : 'No se pudo reenviar el mensaje.');
        return;
      }
      setResultado(data);
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  if (resultado) {
    const { enviados = [], no_enviados: noEnviados = [] } = resultado;
    const nombreDe = (n) => n.nombre || (conversaciones.find((c) => c.id === n.conversacion_id) || {}).otra_parte_nombre || 'Una conversación';
    return (
      <div className="modal-overlay" onClick={onCerrar}>
        <div className="modal-confirmacion reenviar-mensaje" role="dialog" aria-modal="true" aria-labelledby="reenviar-titulo" onClick={(e) => e.stopPropagation()}>
          <h3 id="reenviar-titulo">
            {enviados.length === 0 ? 'No se reenvió el mensaje'
              : enviados.length === 1 ? `Reenviado a ${enviados[0].nombre}` : `Reenviado a ${enviados.length} conversaciones`}
          </h3>
          {noEnviados.length > 0 && (
            <div className="modal-confirmacion-texto">
              <p>{noEnviados.length === 1 ? 'No se pudo reenviar a:' : 'No se pudo reenviar a estas conversaciones:'}</p>
              <ul className="reenviar-fallidos">
                {noEnviados.map((n) => <li key={n.conversacion_id}><strong>{nombreDe(n)}</strong>: {n.motivo}</li>)}
              </ul>
            </div>
          )}
          <div className="modal-confirmacion-acciones">
            <button type="button" className="btn-primario" onClick={onCerrar} autoFocus>Listo</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={() => { if (!enviando) onCerrar(); }}>
      <div className="modal-confirmacion reenviar-mensaje" role="dialog" aria-modal="true" aria-labelledby="reenviar-titulo" onClick={(e) => e.stopPropagation()}>
        <h3 id="reenviar-titulo">Reenviar mensaje</h3>
        <p className="reenviar-original">{mensaje.contenido}</p>
        <label className="chat-buscador reenviar-buscador">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre"
            aria-label="Buscar conversación"
            autoFocus
          />
        </label>
        <div className="reenviar-lista" role="group" aria-label="Conversaciones">
          {grupos.length === 0 ? (
            <p className="reenviar-vacio">No hay conversaciones con ese nombre.</p>
          ) : grupos.map((g) => (
            <div key={g.letra} className="reenviar-grupo" role="group" aria-label={g.letra === '#' ? 'Otros' : `Letra ${g.letra}`}>
              <div className="reenviar-letra" aria-hidden="true">{g.letra}</div>
              {g.conversaciones.map((c) => {
            const inhabilitada = Boolean(c.bloqueada || c.cerrada);
            const elegida = elegidas.includes(c.id);
            return (
              <label key={c.id} className={`reenviar-item${elegida ? ' elegida' : ''}${inhabilitada ? ' inhabilitada' : ''}`}>
                <input
                  type="checkbox"
                  checked={elegida}
                  disabled={inhabilitada || enviando}
                  onChange={() => alternar(c.id)}
                />
                <AvatarChat foto={c.otra_parte_foto} nombre={c.otra_parte_nombre} logo={!esEmpresa} className="reenviar-avatar" />
                <span className="reenviar-item-texto">
                  <strong>{c.otra_parte_nombre}</strong>
                  {inhabilitada && <span className="reenviar-item-nota">{c.bloqueada ? 'Bloqueada' : 'Cerrada'}</span>}
                </span>
              </label>
            );
              })}
            </div>
          ))}
        </div>
        {elegidas.length >= MAXIMO && <p className="reenviar-nota">Podés reenviar a {MAXIMO} conversaciones por vez como máximo.</p>}
        {error && <p className="error-message">{error}</p>}
        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-secundario-outline" onClick={onCerrar} disabled={enviando}>Cancelar</button>
          <button type="button" className="btn-primario" onClick={reenviar} disabled={enviando || elegidas.length === 0}>
            {enviando ? 'Reenviando...' : elegidas.length > 1 ? `Reenviar a ${elegidas.length}` : 'Reenviar'}
          </button>
        </div>
      </div>
    </div>
  );
}
