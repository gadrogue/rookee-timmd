import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCierreDesplegable } from './cierreDesplegable';
import { useNavigate } from 'react-router-dom';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import './CampanaAvisos.css';

// Campanita de notificaciones de la barra superior (Ronda 70, 2026-11-04).
// Va en los cuatro paneles y en las páginas de detalle de empresa, antes del
// selector de tema. Pide el número de no leídos cada 30 s (pausado con la
// pestaña en segundo plano) y la lista al abrirse. Cada aviso lleva a su
// pantalla (`url` = ruta del frontend). Trae sus propios íconos, como
// SelectorTema.js. Backend: app/routers/avisos.py.
//
// Props:
//  - rutaAjustes: ruta de la página "Notificaciones" de ese panel.

const INTERVALO_MS = 30000;

const pedir = async (ruta, metodo = 'GET') => {
  const res = await fetch(`${API_URL}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  });
  if (!res.ok) throw new Error('No se pudieron cargar las notificaciones.');
  return res.json();
};

// Ícono según la categoría del aviso.
const ICONO_CATEGORIA = {
  mensajes: 'chat', recordatorio_mensajes: 'reloj',
  ofertas_nuevas: 'oferta', ofertas_nuevas_facultad: 'oferta', cambios_oferta: 'oferta', ofertas_sin_movimiento: 'reloj',
  preseleccion: 'estrella', entrevista: 'persona', interes_nuevo: 'corazon', descarte_preseleccionado: 'persona',
  contacto_empresa: 'persona', resultado_postulacion: 'check', interesados_sin_revisar: 'reloj', vigencia_busqueda: 'reloj',
  postulacion_facultad: 'check', postulaciones_pendientes: 'check', constancias_pendientes: 'documento',
  facultades_por_aprobar: 'facultad', reportes: 'alerta', verificaciones: 'documento', cuenta: 'escudo', comentarios: 'chat',
};

const TRAZOS = {
  campana: <><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" /><path d="M10 19a2 2 0 0 0 4 0" /></>,
  chat: <path d="M4 5h16v11H9l-5 4V5Z" />,
  reloj: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  oferta: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" /></>,
  estrella: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />,
  corazon: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
  persona: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  documento: <><path d="M6 3h8l4 4v14H6V3Z" /><path d="M14 3v4h4M9 13h6M9 17h6" /></>,
  facultad: <><path d="M2 9.5 12 4l10 5.5-10 5.5L2 9.5Z" /><path d="M6 12v4.5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5V12" /></>,
  alerta: <><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></>,
  escudo: <><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>,
  engranaje: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
};

// El token del link de "¿sigue vigente?" lleva el id de la búsqueda (claim `o`).
const busquedaDelToken = (url) => {
  try {
    const token = new URLSearchParams(url.split('?')[1]).get('t');
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).o;
  } catch (e) {
    return null;
  }
};

// Avisos que guardan una ruta fuera del panel: "¿Seguís buscando?" y "¿sigue
// vigente?" apuntan a las páginas sin sesión pensadas para el mail (desde la
// campanita se responde en Mi Perfil y, al abrir la búsqueda, se reinicia su
// plazo) y los de ofertas anteriores al 2026-11-09, a la ruta vieja.
const rutaDentroDelPanel = (url) => {
  if (url.startsWith('/seguis-buscando')) return '/panel-alumno?vista=perfil';
  if (url.startsWith('/busqueda-vigente')) {
    const id = busquedaDelToken(url);
    return id ? `/panel-empresa/ofertas/${id}` : '/panel-empresa';
  }
  return url.replace(/^\/panel-alumno\/ofertas\/(\d+)$/, '/panel-alumno?oferta=$1');
};

export function IconoAviso({ nombre, className = 'campana-icono' }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{TRAZOS[nombre] || TRAZOS.campana}</svg>;
}

// "Recién", "Hace 5 min", "Hace 3 h", "Ayer", "dd/mm/aaaa".
export function haceCuanto(iso) {
  if (!iso) return '';
  const fecha = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  const min = Math.floor((Date.now() - fecha.getTime()) / 60000);
  if (min < 1) return 'Recién';
  if (min < 60) return `Hace ${min} min`;
  if (min < 60 * 24 && fecha.getDate() === new Date().getDate()) return `Hace ${Math.floor(min / 60)} h`;
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  if (fecha.toDateString() === ayer.toDateString()) return 'Ayer';
  return formatFechaDMA(fecha.toISOString());
}

export default function CampanaAvisos({ rutaAjustes }) {
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const [noLeidos, setNoLeidos] = useState(0);
  const [items, setItems] = useState([]);
  const [hayMas, setHayMas] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef(null);

  const contar = useCallback(async () => {
    try {
      const r = await pedir('/avisos/no-leidos');
      setNoLeidos(r.no_leidos);
    } catch (e) { /* sin red: se reintenta en el próximo ciclo */ }
  }, []);

  useEffect(() => {
    contar();
    const id = setInterval(() => { if (!document.hidden) contar(); }, INTERVALO_MS);
    const alVolver = () => { if (!document.hidden) contar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', alVolver); };
  }, [contar]);

  const cargar = useCallback(async (antesDe) => {
    setCargando(true);
    setError('');
    try {
      const r = await pedir(`/avisos?limite=15${antesDe ? `&antes_de=${antesDe}` : ''}`);
      setItems((prev) => (antesDe ? [...prev, ...r.items] : r.items));
      setHayMas(r.hay_mas);
      setNoLeidos(r.no_leidos);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (abierto) cargar();
  }, [abierto, cargar]);
  useCierreDesplegable(abierto, () => setAbierto(false), ref);

  // Navega dentro de la app. PanelFacultad/PanelAdmin leen la URL al
  // escuchar `popstate` (no usan react-router para la sección): se lo
  // avisamos para que cambien de pantalla aunque ya estemos en ese panel.
  const ir = (url) => {
    setAbierto(false);
    if (!url) return;
    navigate(rutaDentroDelPanel(url));
    window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    window.scrollTo(0, 0);
  };

  const abrirAviso = (a) => {
    if (!a.leido) {
      setItems((prev) => prev.map((x) => (x.id === a.id ? { ...x, leido: true } : x)));
      setNoLeidos((n) => Math.max(0, n - 1));
      pedir(`/avisos/${a.id}/leer`, 'POST').catch(() => {});
    }
    ir(a.url);
  };

  const leerTodos = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, leido: true })));
    setNoLeidos(0);
    try { await pedir('/avisos/leer-todos', 'POST'); } catch (e) { contar(); }
  };

  return (
    <div className="campana" ref={ref}>
      <button
        type="button"
        className="campana-btn"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        title="Notificaciones"
      >
        <IconoAviso nombre="campana" />
        <span className="campana-oculto">Notificaciones{noLeidos ? ` (${noLeidos} sin leer)` : ''}</span>
        {noLeidos > 0 && <span className="campana-numero">{noLeidos > 99 ? '99+' : noLeidos}</span>}
      </button>
      {abierto && (
        <div className="campana-panel" role="dialog" aria-label="Notificaciones">
          <div className="campana-encabezado">
            <span className="campana-titulo">Notificaciones</span>
            {noLeidos > 0 && (
              <button type="button" className="campana-link" onClick={leerTodos}>Marcar todas como leídas</button>
            )}
          </div>
          <div className="campana-lista">
            {error && <p className="campana-vacio">{error}</p>}
            {!error && !cargando && items.length === 0 && (
              <div className="campana-vacio">
                <IconoAviso nombre="campana" className="campana-vacio-icono" />
                <p>No tenés notificaciones todavía.</p>
                <p className="campana-vacio-sub">Acá vas a ver los mensajes, las novedades y todo lo que necesite tu atención.</p>
              </div>
            )}
            {items.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`campana-item ${a.leido ? '' : 'campana-item-nuevo'}`}
                onClick={() => abrirAviso(a)}
              >
                <span className={`campana-item-icono campana-cat-${ICONO_CATEGORIA[a.categoria] || 'campana'}`}>
                  <IconoAviso nombre={ICONO_CATEGORIA[a.categoria]} />
                </span>
                <span className="campana-item-cuerpo">
                  <span className="campana-item-titulo">{a.titulo}</span>
                  {a.texto && <span className="campana-item-texto">{a.texto}</span>}
                  <span className="campana-item-fecha">{haceCuanto(a.fecha)}</span>
                </span>
                {!a.leido && <span className="campana-item-punto" aria-label="Sin leer" />}
              </button>
            ))}
            {cargando && <p className="campana-cargando">Cargando</p>}
            {hayMas && !cargando && (
              <button type="button" className="campana-mas" onClick={() => cargar(items[items.length - 1]?.id)}>
                Ver anteriores
              </button>
            )}
          </div>
          {rutaAjustes && (
            <button type="button" className="campana-pie" onClick={() => ir(rutaAjustes)}>
              <IconoAviso nombre="engranaje" />
              Configurar notificaciones
            </button>
          )}
        </div>
      )}
    </div>
  );
}
