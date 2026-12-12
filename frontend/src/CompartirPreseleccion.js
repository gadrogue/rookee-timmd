// Compartir la preselección de una búsqueda paga con alguien de la empresa
// sin cuenta (Ronda 96, app/routers/compartir.py). Desde el 2026-11-22 el
// cartel solo tiene "Copiar enlace" y "Descargar PDF" (pedido de Gonzalo): la
// empresa no ve ni administra los links. El enlace se pide apenas se abre el
// cartel (y al cambiar "Incluir mis notas"), así copiarlo es inmediato; el
// backend reusa el del mismo día. El PDF se arma en el backend y se descarga
// directo (2026-11-22), sin crear ningún link.
import React, { useEffect, useRef, useState } from 'react';
import { API_URL } from './config';
import './ModalConfirmacion.css';
import './CompartirPreseleccion.css';
import { ERROR_CONEXION } from './textos';

export const urlCompartido = (token) => `${window.location.origin}/preseleccion/${token}`;

export const nombrePdf = (titulo) => `Preselección - ${(titulo || 'búsqueda').replace(/[\\/:*?"<>|]/g, '-')}.pdf`;

// Baja un archivo sin abrir otra pestaña.
export function descargarArchivo(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const autorizacion = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

export default function CompartirPreseleccion({ ofertaId, titulo, onCerrar }) {
  const [incluirNotas, setIncluirNotas] = useState(false);
  const [tokens, setTokens] = useState({});
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState('');
  const pedidos = useRef({});

  const pedirToken = (notas) => {
    if (!pedidos.current[notas]) {
      pedidos.current[notas] = (async () => {
        const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/compartir`, {
          method: 'POST',
          headers: { ...autorizacion(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ incluir_notas: notas }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No pudimos armar el enlace.');
        setTokens((t) => ({ ...t, [notas]: data.token }));
        return data.token;
      })().catch((e) => {
        delete pedidos.current[notas];
        setError(e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message);
        return null;
      });
    }
    return pedidos.current[notas];
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setError(''); pedirToken(incluirNotas); }, [incluirNotas]);

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [onCerrar]);

  useEffect(() => {
    if (!copiado) return undefined;
    const t = setTimeout(() => setCopiado(false), 2500);
    return () => clearTimeout(t);
  }, [copiado]);

  const copiar = async () => {
    setError('');
    const token = tokens[incluirNotas] || await pedirToken(incluirNotas);
    if (!token) return;
    try {
      await navigator.clipboard.writeText(urlCompartido(token));
      setCopiado(true);
    } catch (e) {
      setError(`No pudimos copiarlo solo. Copialo de acá: ${urlCompartido(token)}`);
    }
  };

  const [descargando, setDescargando] = useState(false);
  const descargar = async () => {
    setError('');
    setDescargando(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/preseleccion.pdf?incluir_notas=${incluirNotas}`, { headers: autorizacion() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data.detail === 'string' ? data.detail : 'No pudimos armar el PDF.');
      }
      descargarArchivo(await res.blob(), nombrePdf(titulo));
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message);
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onCerrar}>
      <div className="modal-confirmacion cmp-modal" role="dialog" aria-modal="true" aria-labelledby="cmp-titulo" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="cmp-cerrar" onClick={onCerrar} aria-label="Cerrar">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
        <h3 id="cmp-titulo">Compartir la preselección</h3>
        <p className="cmp-ayuda">
          Quien abra el enlace ve los perfiles y los CV, y te deja su opinión. No necesita cuenta.
        </p>
        <p className="cmp-ayuda cmp-responsabilidad">
          Compartilo solo con gente de tu empresa que participa de esta búsqueda. Lo que hagan con estos datos queda bajo tu responsabilidad.
        </p>
        <label className="checkbox-option cmp-notas">
          <input type="checkbox" checked={incluirNotas} onChange={(e) => setIncluirNotas(e.target.checked)} />
          Incluir mis notas sobre cada rookee
        </label>
        {error && <p className="error-message cmp-error">{error}</p>}
        <div className="cmp-acciones">
          <button type="button" className="btn-secundario-outline" onClick={descargar} disabled={descargando}>{descargando ? 'Armando el PDF...' : 'Descargar PDF'}</button>
          <button type="button" className="btn-primario" onClick={copiar}>{copiado ? 'Enlace copiado' : 'Copiar enlace'}</button>
        </div>
        <p className="cmp-copiado" role="status" aria-live="polite">{copiado ? 'Ya lo podés pegar donde quieras.' : ''}</p>
      </div>
    </div>
  );
}
