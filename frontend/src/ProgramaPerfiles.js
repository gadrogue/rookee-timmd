import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_URL } from './config';
import BuscadorSelect from './BuscadorSelect';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { AREAS_DISPONIBLES, AREA_ROTATIVA } from './data/areas';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { PRECIO_BUSQUEDA, formatoPesos } from './planBusqueda';
import './ModalConfirmacion.css';
import './ProgramaPerfiles.css';

// Programa de pasantías (Ronda 89, ver app/services/programa.py): en el
// detalle de un perfil, la fila con todos los perfiles del programa (cada uno
// es una búsqueda con su propia lista de rookees) y "+ Agregar perfil".

const ESTADO = { pausada: 'Pausado', cerrada: 'Cerrado', cubierta: 'Cubierto' };

function AgregarPerfil({ programa, onCerrar, onHecho }) {
  const [nombre, setNombre] = useState('');
  const [carreras, setCarreras] = useState([]);
  const [cupo, setCupo] = useState(1);
  const [queBuscas, setQueBuscas] = useState('');
  const [area, setArea] = useState('');
  const [tareas, setTareas] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const [sinBusquedas, setSinBusquedas] = useState(false);
  const [pedido, setPedido] = useState('');
  const [puedePedir, setPuedePedir] = useState(true);

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !procesando) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [procesando, onCerrar]);

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` };
  const agregar = async () => {
    if (!nombre.trim()) { setError('Poné un nombre al perfil.'); return; }
    if (carreras.length === 0) { setError('Elegí al menos una carrera.'); return; }
    setProcesando(true); setError('');
    try {
      const res = await fetch(`${API_URL}/empresas/programas/${programa.id}/perfiles`, {
        method: 'POST', headers,
        body: JSON.stringify({
          nombre: nombre.trim(), cupo: Number(cupo) || 1, area: area || null, tareas_perfil: tareas.trim() || null,
          carreras_aceptadas: carreras, prompt_perfil_buscado: queBuscas.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && /búsquedas/.test(data.detail || '')) {
        // Pedir es de un administrador del equipo (Ronda 97).
        const eq = await fetch(`${API_URL}/empresas/equipo`, { headers }).then((r) => r.json()).catch(() => ({}));
        if (eq.soy_admin === false) setPuedePedir(false);
        setSinBusquedas(true); setProcesando(false); return;
      }
      if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No se pudo sumar el perfil.');
      onHecho(data.oferta_id);
    } catch (err) {
      setError(err.message);
      setProcesando(false);
    }
  };
  const pedirUna = async () => {
    setProcesando(true); setError('');
    try {
      const res = await fetch(`${API_URL}/empresas/creditos/pedido`, { method: 'POST', headers, body: JSON.stringify({ cantidad: 1 }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'No se pudo enviar el pedido.');
      setPedido(data.mensaje || 'Recibimos tu pedido.');
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => { if (!procesando) onCerrar(); }}>
      <div className="modal-confirmacion pp-modal" role="dialog" aria-modal="true" aria-labelledby="pp-agregar-titulo" onClick={(e) => e.stopPropagation()}>
        <h3 id="pp-agregar-titulo">Agregar un perfil a "{programa.titulo}"</h3>
        <div className="modal-confirmacion-texto">
          {sinBusquedas ? (
            <>
              {puedePedir
                ? <p>No te quedan búsquedas para sumar un perfil. Pedí una suelta ({formatoPesos(PRECIO_BUSQUEDA)} + IVA) y, cuando la activemos, volvé a sumarlo.</p>
                : <p>No te quedan búsquedas para sumar un perfil. Pedir una es de un administrador de tu equipo: avisale y, cuando la activemos, volvé a sumarlo.</p>}
              {pedido && <p className="pb-aviso-caja">{pedido}</p>}
            </>
          ) : (
            <div className="pp-campos">
              <label>Nombre del perfil<input type="text" value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Ingeniería de mantenimiento" autoFocus /></label>
              <label>Vacantes<input type="number" min="1" max="50" value={cupo} onChange={(e) => setCupo(e.target.value)} /></label>
              <div className="pp-campo">
                <span>Área (opcional)</span>
                <BuscadorSelect opciones={[AREA_ROTATIVA, ...AREAS_DISPONIBLES]} valor={area} onChange={(v) => setArea(v || '')} placeholder="Buscá el área" permitirVacio />
              </div>
              <div className="pp-campo">
                <span>Carreras</span>
                <BuscadorMultiSelect opciones={CARRERAS_DISPONIBLES} valores={carreras} onChange={setCarreras} placeholder="Buscá y agregá carreras" />
              </div>
              <label>Qué va a hacer (opcional)<textarea rows={2} value={tareas} onChange={(e) => setTareas(e.target.value)} placeholder="Qué va a hacer en este perfil" /></label>
              <label>Qué buscás<textarea rows={2} value={queBuscas} onChange={(e) => setQueBuscas(e.target.value)} placeholder="Qué buscás en este perfil" /></label>
              <p className="pb-nota">Usa una de tus búsquedas. Lo demás (condiciones y requisitos) sale del programa; lo cambiás después desde el perfil.</p>
            </div>
          )}
          {error && <p className="error-message">{error}</p>}
        </div>
        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-secundario-outline" onClick={onCerrar} disabled={procesando}>{pedido ? 'Cerrar' : 'Cancelar'}</button>
          {sinBusquedas ? (
            !pedido && puedePedir && <button type="button" className="btn-primario" onClick={pedirUna} disabled={procesando}>Pedir una búsqueda</button>
          ) : (
            <button type="button" className="btn-primario" onClick={agregar} disabled={procesando}>{procesando ? 'Sumando...' : 'Agregar perfil'}</button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ProgramaPerfiles({ oferta, onCambio }) {
  const navigate = useNavigate();
  const [agregando, setAgregando] = useState(false);
  const programa = oferta.programa;
  if (!programa) return null;
  const abierto = ['activa', 'pausada'].includes(oferta.estado);
  return (
    <div className="pp-fila" data-guia="programa-perfiles">
      <span className="pp-rotulo">Perfiles del programa</span>
      <div className="pp-perfiles" role="tablist" aria-label="Perfiles del programa">
        {programa.perfiles.map((p) => (
          <button
            key={p.id} type="button" role="tab" aria-selected={p.id === oferta.id}
            className={`pp-perfil${p.id === oferta.id ? ' activo' : ''}`}
            data-salida={p.id !== oferta.id ? '' : undefined}
            onClick={() => { if (p.id !== oferta.id) navigate(`/panel-empresa/ofertas/${p.id}`); }}
          >
            {p.nombre}
            <span className="pp-num">{p.aplicaron}</span>
            {ESTADO[p.estado] && p.estado !== oferta.estado && <span className="pp-estado">{ESTADO[p.estado]}</span>}
          </button>
        ))}
      </div>
      {abierto && oferta.plan_busqueda !== 'pendiente' && (
        <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setAgregando(true)}>+ Agregar perfil</button>
      )}
      <span className="pp-ayuda">El número es cuántos aplicaron en cada perfil: un rookee puede contar en más de uno.</span>
      {agregando && (
        <AgregarPerfil
          programa={programa}
          onCerrar={() => setAgregando(false)}
          onHecho={(id) => { setAgregando(false); if (onCambio) onCambio(); navigate(`/panel-empresa/ofertas/${id}`); }}
        />
      )}
    </div>
  );
}
