import React, { useState } from 'react';
import { API_URL } from './config';
import ModalConfirmacion from './ModalConfirmacion';
import { avisarError, avisarOk } from './avisosFlotantes';
import { ERROR_CONEXION } from './textos';
import useEquipo from './useEquipo';
import './CambiarResponsable.css';

// Responsable de una búsqueda (Ronda 99): quién del equipo está a cargo. Le
// llegan los recordatorios de esa búsqueda. Solo tiene sentido con más de una
// persona en el equipo (`useEquipo().varios`).

// "a tu cargo" / "a cargo de Ana Pérez", o null si no corresponde mostrarlo.
export function textoResponsable(oferta, varios) {
  const r = oferta?.responsable;
  if (!varios || !r) return null;
  return r.soy_yo ? 'a tu cargo' : `a cargo de ${r.nombre}`;
}

export default function CambiarResponsable({ oferta, onCambiado, onCerrar }) {
  const { personas } = useEquipo();
  const [elegido, setElegido] = useState(oferta.responsable?.id ?? null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (elegido === oferta.responsable?.id) { onCerrar(); return; }
    setGuardando(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${oferta.id}/responsable`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario_id: elegido }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { avisarError(data?.detail || 'No se pudo cambiar el responsable.'); setGuardando(false); return; }
      const persona = personas.find((p) => p.id === elegido);
      avisarOk(persona?.soyYo ? 'Quedaste a cargo de la búsqueda.' : `Le avisamos a ${persona?.nombre || 'la persona'} que queda a cargo.`);
      onCambiado(data.responsable);
    } catch {
      avisarError(ERROR_CONEXION);
      setGuardando(false);
    }
  };

  return (
    <ModalConfirmacion
      titulo="¿Quién está a cargo?"
      textoConfirmar="Guardar"
      textoProcesando="Guardando..."
      procesando={guardando}
      deshabilitado={elegido == null}
      onConfirmar={guardar}
      onCancelar={onCerrar}
    >
      <p className="resp-ayuda">Le llegan los recordatorios de &quot;{oferta.titulo}&quot;.</p>
      <div className="resp-lista" role="radiogroup" aria-label="Responsable">
        {personas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={elegido === p.id}
            className={`resp-opcion${elegido === p.id ? ' activa' : ''}`}
            onClick={() => setElegido(p.id)}
          >
            <span className="resp-inicial" aria-hidden="true">{(p.nombre || '?')[0].toUpperCase()}</span>
            <span className="resp-nombre">{p.nombre}{p.soyYo ? ' (vos)' : ''}</span>
            {elegido === p.id && (
              <svg className="resp-tilde" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
            )}
          </button>
        ))}
      </div>
    </ModalConfirmacion>
  );
}
