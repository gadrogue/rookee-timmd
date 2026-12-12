import React, { useEffect, useRef, useState } from 'react';
import Guia from './Guia';
import { useNavigate } from 'react-router-dom';
import { API_URL } from './config';
import Cargando from './Cargando';
import { DatosOferta } from './TarjetaOferta';
import { DesgloseMatcheabilidad } from './explicacionMatcheabilidad';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import { ETIQUETA_DISPONIBILIDAD } from './CandidatoPreview';
import { formatFechaDMA } from './formatoFecha';
import './InicioRookee.css';
import { RespuestasRookee } from './PreguntasAplicar';
import { ERROR_CONEXION } from './textos';
import { avisarError } from './avisosFlotantes';

// Modo revisión de la empresa (2026-11-09, `?tab=revisar&busqueda=<id>`): las
// aplicaciones sin revisar de UNA búsqueda, de a una. El orden es por fecha de
// aplicación, la más vieja primero (decisión de Gonzalo): la matcheabilidad se
// ve como un dato más, pero no decide quién aparece primero. "Después" no
// guarda nada. Preseleccionar y descartar usan los mismos endpoints que la
// lista. "Deshacer" vuelve atrás de a un paso, todas las veces que haga falta
// (pila `historial`). "La empresa vio tu perfil" se
// marca solo al preseleccionar o descartar (decisión de Gonzalo): mirar la
// tarjeta, abrir el perfil, "Después" o "Salir" no cuentan.

const UMBRAL_DESLIZAR = 90;

function duracionSalida() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  const segundos = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t-entrada'));
  return Number.isNaN(segundos) ? 350 : segundos * 1000;
}

const hace = (fecha) => {
  if (!fecha) return null;
  const d = Math.floor((Date.now() - new Date(fecha).getTime()) / 86400000);
  if (d <= 0) return 'hoy';
  if (d === 1) return 'ayer';
  return `hace ${d} días`;
};

const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

// "Abrir su página" lleva al detalle del rookee, que desmonta esta pantalla.
// Antes de salir se guarda dónde estaba (cola, posición, contadores y la pila
// de Deshacer) y al volver se retoma desde el mismo rookee (2026-11-14).
const claveGuardado = (ofertaId) => `rookee-revision-${ofertaId}`;
function leerGuardado(ofertaId) {
  try {
    const crudo = sessionStorage.getItem(claveGuardado(ofertaId));
    sessionStorage.removeItem(claveGuardado(ofertaId));
    const guardado = crudo ? JSON.parse(crudo) : null;
    // Si no volvió enseguida, la revisión arranca de nuevo.
    return guardado && Date.now() - guardado.guardadoEn < 30 * 60000 ? guardado : null;
  } catch (err) {
    return null;
  }
}

async function bajarArchivo(url, nombre) {
  const res = await fetch(url, { headers: auth() });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    avisarError(typeof data.detail === 'string' ? data.detail : 'No se pudo descargar el archivo.');
    return;
  }
  const enlace = document.createElement('a');
  enlace.href = window.URL.createObjectURL(await res.blob());
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.URL.revokeObjectURL(enlace.href);
}

// "Salir" vuelve a donde se entró (`&desde=` en la URL, 2026-11-20). Sin
// `desde`, al Inicio. Se guarda con la cola, así volver desde la página de un
// rookee no lo pierde.
function destinoSalida(desde, ofertaId) {
  switch (desde) {
    case 'busquedas': return { texto: 'Volver a Búsquedas', ruta: '/panel-empresa?tab=mis-ofertas' };
    case 'busqueda': return { texto: 'Volver a la búsqueda', ruta: `/panel-empresa/ofertas/${ofertaId}` };
    case 'estadisticas': return { texto: 'Volver a Estadísticas', ruta: '/panel-empresa?tab=estadisticas' };
    case 'estadisticas-busqueda': return { texto: 'Volver a la búsqueda', ruta: `/panel-empresa/ofertas/${ofertaId}?pestana=estadisticas` };
    default: return { texto: 'Volver al Inicio', ruta: '/panel-empresa?tab=inicio' };
  }
}

export default function ModoRevision({ ofertaId, desde: desdeUrl, gauge, onSalir }) {
  const navigate = useNavigate();
  const [desde, setDesde] = useState(desdeUrl || null);
  // Al terminar se puede avisar a los descartados sin ir a la búsqueda.
  const [avisando, setAvisando] = useState(false);
  const [avisados, setAvisados] = useState(null);
  const [cola, setCola] = useState(null);
  const [titulo, setTitulo] = useState('');
  const [errorCarga, setErrorCarga] = useState('');
  const [indice, setIndice] = useState(0);
  const [detalles, setDetalles] = useState({});
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [salida, setSalida] = useState('');
  const [historial, setHistorial] = useState([]);
  const ultimo = historial[historial.length - 1];
  const [totales, setTotales] = useState({ preseleccionados: 0, descartados: 0, despues: 0 });
  const tarjetaRef = useRef(null);
  const selloSiRef = useRef(null);
  const selloNoRef = useRef(null);
  const arrastre = useRef(null);
  const temporizador = useRef(null);

  // La cola queda fija al entrar.
  useEffect(() => {
    let cancelado = false;
    fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos?incluir_no_aplican=false`, { headers: auth() })
      .then(async (res) => {
        if (!res.ok) throw new Error('carga');
        const data = await res.json();
        if (cancelado) return;
        setTitulo(data.oferta_titulo || '');
        // `sin_revisar` lo calcula el backend (postulaciones.sin_revisar), la
        // misma regla que la tarjeta de la búsqueda y el Inicio.
        const pendiente = (c) => !!c.sin_revisar;
        const guardado = leerGuardado(ofertaId);
        if (guardado) {
          // Lo ya recorrido queda igual (para Deshacer); de lo que falta se
          // saca a quien se decidió desde su página.
          const actuales = new Map((data.candidatos || []).map((c) => [c.alumno_id, c]));
          const resto = guardado.cola.slice(guardado.indice)
            .map((c) => actuales.get(c.alumno_id))
            .filter((c) => c && pendiente(c));
          setCola([...guardado.cola.slice(0, guardado.indice), ...resto]);
          setIndice(guardado.indice);
          setTotales(guardado.totales);
          setHistorial(guardado.historial);
          if (!desdeUrl && guardado.desde) setDesde(guardado.desde);
          return;
        }
        setCola((data.candidatos || [])
          .filter(pendiente)
          .sort((a, b) => new Date(a.fecha_interaccion || 0) - new Date(b.fecha_interaccion || 0)));
      })
      .catch(() => { if (!cancelado) setErrorCarga('No pudimos cargar las aplicaciones de esta búsqueda.'); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofertaId]);

  const rookee = cola?.[indice];
  const terminado = cola && indice >= cola.length;
  const detalle = rookee ? detalles[rookee.alumno_id] : null;

  // Perfil completo del que está en pantalla, como vista previa: no marca
  // "vista". Eso pasa recién al preseleccionarlo o descartarlo (ver decidir).
  useEffect(() => {
    if (!rookee || detalles[rookee.alumno_id]) return;
    const id = rookee.alumno_id;
    fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${id}?vista_previa=true`, { headers: auth() })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data) setDetalles((d) => ({ ...d, [id]: data })); })
      .catch((err) => console.error(err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rookee?.alumno_id]);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  useEffect(() => {
    tarjetaRef.current?.focus({ preventScroll: true });
    tarjetaRef.current?.closest('.rk-modo')?.scrollIntoView({ block: 'start' });
  }, [indice]);

  const avanzar = (direccion, clave, paso) => {
    setSalida(direccion);
    temporizador.current = setTimeout(() => {
      setSalida('');
      setPerfilAbierto(false);
      setError('');
      setTotales((t) => ({ ...t, [clave]: t[clave] + 1 }));
      setHistorial((h) => [...h, paso]);
      setIndice((i) => i + 1);
    }, duracionSalida());
  };

  const decidir = async (accion) => {
    if (!rookee || enviando || salida) return;
    if (accion === 'despues') { avanzar('abajo', 'despues', { accion, rookee }); return; }
    setEnviando(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/${accion === 'preseleccionar' ? 'shortlist' : 'descarte'}/${rookee.alumno_id}`, { method: 'POST', headers: auth() });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.detail === 'string' ? data.detail : 'No pudimos guardar. Probá de nuevo.');
        return;
      }
      // Decidió algo sobre este rookee: recién ahora cuenta como "la empresa vio
      // tu perfil" (el GET sin vista_previa lo marca). "Después" y "Salir" no.
      fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${rookee.alumno_id}`, { headers: auth() }).catch((err) => console.error(err));
      avanzar(accion === 'preseleccionar' ? 'derecha' : 'izquierda', accion === 'preseleccionar' ? 'preseleccionados' : 'descartados', { accion, rookee });
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  const deshacer = async () => {
    if (!ultimo || enviando || salida) return;
    const { accion, rookee: r } = ultimo;
    if (accion !== 'despues') {
      setEnviando(true);
      try {
        const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/${accion === 'preseleccionar' ? 'shortlist' : 'descarte'}/${r.alumno_id}`, { method: 'DELETE', headers: auth() });
        if (!res.ok) { setError('No pudimos deshacer. Probá de nuevo.'); return; }
      } catch (err) {
        console.error(err);
        setError(ERROR_CONEXION);
        return;
      } finally {
        setEnviando(false);
      }
    }
    const clave = { preseleccionar: 'preseleccionados', descartar: 'descartados', despues: 'despues' }[accion];
    setTotales((t) => ({ ...t, [clave]: t[clave] - 1 }));
    setHistorial((h) => h.slice(0, -1));
    setError('');
    setPerfilAbierto(false);
    setIndice((i) => i - 1);
  };

  useEffect(() => {
    if (!rookee) return undefined;
    const alTeclear = (e) => {
      if (enviando || salida || e.target.matches('input, textarea, select')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); decidir('preseleccionar'); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); decidir('descartar'); }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  // Deslizar: a la derecha preselecciona, a la izquierda descarta (se puede deshacer).
  const empezarArrastre = (e) => {
    if (salida || enviando || perfilAbierto || e.target.closest('button, a')) return;
    arrastre.current = { x: e.clientX, dx: 0 };
    tarjetaRef.current.style.transition = 'none';
    tarjetaRef.current.setPointerCapture(e.pointerId);
  };
  const moverArrastre = (e) => {
    if (!arrastre.current) return;
    const dx = e.clientX - arrastre.current.x;
    arrastre.current.dx = dx;
    tarjetaRef.current.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    selloSiRef.current.style.opacity = Math.max(0, Math.min(1, dx / UMBRAL_DESLIZAR));
    selloNoRef.current.style.opacity = Math.max(0, Math.min(1, -dx / UMBRAL_DESLIZAR));
  };
  const soltarArrastre = () => {
    if (!arrastre.current) return;
    const { dx } = arrastre.current;
    arrastre.current = null;
    tarjetaRef.current.style.transition = '';
    tarjetaRef.current.style.transform = '';
    selloSiRef.current.style.opacity = '';
    selloNoRef.current.style.opacity = '';
    if (dx > UMBRAL_DESLIZAR) decidir('preseleccionar');
    else if (dx < -UMBRAL_DESLIZAR) decidir('descartar');
  };

  const abrirPagina = () => {
    try {
      sessionStorage.setItem(claveGuardado(ofertaId), JSON.stringify({ cola, indice, totales, historial, desde, guardadoEn: Date.now() }));
    } catch (err) { /* sin sessionStorage, al volver arranca de nuevo */ }
    navigate(`/panel-empresa/ofertas/${ofertaId}/candidatos/${rookee.alumno_id}?desde=revision`);
  };

  const volver = destinoSalida(desde, ofertaId);
  const salir = () => onSalir(volver.ruta);
  const irABusqueda = () => navigate(`/panel-empresa/ofertas/${ofertaId}`);
  const verBusqueda = desde !== 'busqueda' && desde !== 'estadisticas-busqueda';

  const avisarDescartes = async () => {
    setAvisando(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/comunicar-descartes`, { method: 'POST', headers: auth() });
      if (!res.ok) { setError('No pudimos avisarles. Probá de nuevo.'); return; }
      const data = await res.json().catch(() => ({}));
      setAvisados(data.comunicados ?? totales.descartados);
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    } finally {
      setAvisando(false);
    }
  };
  const irAPreseleccion = () => navigate(`/panel-empresa/ofertas/${ofertaId}?bloque=preseleccionados`);

  if (errorCarga) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">{errorCarga}</h1>
        <div className="rk-acciones"><button type="button" className="btn-primario btn-grande" onClick={salir}>{volver.texto}</button></div>
      </div>
    );
  }
  if (cola === null) return <Cargando texto="Cargando las aplicaciones" />;

  if (cola.length === 0) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">No quedan aplicaciones para revisar en esta búsqueda.</h1>
        <div className="rk-acciones">
          <button type="button" className="btn-primario btn-grande" onClick={salir}>{volver.texto}</button>
          {verBusqueda && <button type="button" className="btn-secundario-outline btn-grande" onClick={irABusqueda}>Ver búsqueda</button>}
        </div>
      </div>
    );
  }

  if (terminado) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">Terminaste por ahora.</h1>
        <div className="rk-resumen">
          <span><b>{totales.preseleccionados}</b> {totales.preseleccionados === 1 ? 'preseleccionado' : 'preseleccionados'}</span>
          <span><b>{totales.descartados}</b> {totales.descartados === 1 ? 'descartado' : 'descartados'}</span>
          {totales.despues > 0 && <span><b>{totales.despues}</b> para después</span>}
        </div>
        {totales.descartados > 0 && avisados === null && (
          <p className="rk-bajada">
            {totales.descartados === 1 ? 'El rookee que descartaste no se entera' : 'Los rookees que descartaste no se enteran'} hasta que les avises o cierres la búsqueda.{' '}
            <button type="button" className="link-btn" disabled={avisando} onClick={avisarDescartes}>{avisando ? 'Avisando...' : 'Avisarles ahora'}</button>
          </p>
        )}
        {avisados !== null && (
          <p className="rk-bajada" role="status">
            {avisados === 1 ? 'Listo: le avisamos a 1 rookee de esta búsqueda que no avanza.' : `Listo: les avisamos a ${avisados} rookees de esta búsqueda que no avanzan.`}
          </p>
        )}
        {error && <p className="error-message">{error}</p>}
        <div className="rk-acciones">
          <button type="button" className="btn-primario btn-grande" onClick={salir}>{volver.texto}</button>
          {totales.preseleccionados > 0
            ? <button type="button" className="btn-secundario-outline btn-grande" onClick={irAPreseleccion}>Ver preseleccionados</button>
            : verBusqueda && <button type="button" className="btn-secundario-outline btn-grande" onClick={irABusqueda}>Ver búsqueda</button>}
          {/* Deshacer un descarte ya avisado le mandaría "te volvieron a considerar". */}
          {ultimo && avisados === null && <button type="button" className="btn-secundario-outline btn-grande" disabled={enviando || avisando} onClick={deshacer}>Deshacer</button>}
        </div>
      </div>
    );
  }

  const nombre = [rookee.nombre, rookee.apellido].filter(Boolean).join(' ');
  const disponibilidad = ETIQUETA_DISPONIBILIDAD(detalle || rookee);
  const presentacion = (detalle || rookee).presentacion_personal;
  const carta = (detalle || rookee).carta_presentacion;
  const respuestas = (detalle || rookee).respuestas_preguntas;
  const aplico = hace(rookee.fecha_interaccion);
  const sinAcciones = !!(salida || enviando);

  return (
    <div className="rk-modo rk-modo-revision">
      <Guia clave="revision-empresa" />
      <div className="rk-modo-cab">
        <button type="button" className="btn-secundario-outline btn-grande" onClick={salir}>Salir</button>
        <div className="rk-progreso" data-guia="revision-progreso">
          <span aria-live="polite">{titulo} · Aplicación {indice + 1} de {cola.length}</span>
          <div className="rk-barra"><i style={{ width: `${(indice / cola.length) * 100}%` }} /></div>
        </div>
        {ultimo && <button type="button" className="btn-secundario-outline btn-grande" disabled={sinAcciones} onClick={deshacer}>Deshacer</button>}
      </div>

      <div className="rk-escena">
        <article
          key={rookee.alumno_id}
          ref={tarjetaRef}
          tabIndex={-1}
          data-guia="revision-tarjeta"
          className={`rk-tarjeta ${perfilAbierto ? 'rk-tarjeta-preguntas' : ''} ${salida ? `rk-sale-${salida}` : ''}`}
          onPointerDown={empezarArrastre}
          onPointerMove={moverArrastre}
          onPointerUp={soltarArrastre}
          onPointerCancel={soltarArrastre}
        >
          <span className="rk-ranura" />
          <span ref={selloNoRef} className="rk-sello rk-sello-no" aria-hidden="true">Descartar</span>
          <span ref={selloSiRef} className="rk-sello rk-sello-si" aria-hidden="true">Preseleccionar</span>
          <div className="rk-cred-cab">
            <div className="rk-empresa">
              {rookee.foto_url
                ? <img src={`${API_URL}${rookee.foto_url}`} alt="" className="rk-avatar" />
                : <span className="rk-avatar rk-avatar-inicial" aria-hidden="true">{`${(rookee.nombre || '?').charAt(0)}${(rookee.apellido || '').charAt(0)}`.toUpperCase()}</span>}
              <span>{aplico ? `Aplicó ${aplico}` : 'Aplicó'}{rookee.fecha_interaccion ? ` · ${formatFechaDMA(rookee.fecha_interaccion)}` : ''}</span>
            </div>
            {gauge(rookee)}
          </div>
          <h1 className="rk-oferta-titulo rk-oferta-titulo-grande">{nombre}</h1>
          <DatosOferta
            destacado={rookee.carrera}
            datos={[
              rookee.universidad,
              rookee.situacion === 'graduado' ? 'Profesional' : (rookee.porcentaje_materias_aprobadas != null ? `${rookee.porcentaje_materias_aprobadas}% de la carrera` : null),
              rookee.edad ? `${rookee.edad} años` : null,
            ]}
          />
          {disponibilidad && <span className="rk-etiqueta rk-etiqueta-suelta">{disponibilidad}</span>}

          {respuestas?.length > 0 && (
            <div className="rk-bloque">
              <h3>Respuestas a tus preguntas</h3>
              <RespuestasRookee respuestas={respuestas} />
            </div>
          )}
          {carta && (
            <div className="rk-bloque">
              <h3>Carta de presentación</h3>
              <p className="rk-descripcion">{carta}</p>
            </div>
          )}
          {presentacion
            ? <div className="rk-bloque"><h3>Presentación</h3><p className="rk-descripcion rk-recortada">{presentacion}</p></div>
            : !carta && <p className="rk-nota">No cargó una presentación personal.</p>}

          <div>
            <button type="button" className="btn-secundario-outline btn-grande" aria-expanded={perfilAbierto} disabled={!detalle} onClick={() => setPerfilAbierto((v) => !v)}>
              {!detalle ? 'Cargando perfil...' : perfilAbierto ? 'Ocultar perfil' : 'Ver perfil completo'}
            </button>
          </div>
          {perfilAbierto && detalle && (
            <div className="rk-perfil">
              {detalle.matcheabilidad_detalle?.length > 0 && (
                <div className="detalle-seccion">
                  <h3 className="detalle-seccion-titulo">Matcheabilidad</h3>
                  <DesgloseMatcheabilidad detalle={detalle.matcheabilidad_detalle} score={detalle.matcheabilidad} />
                </div>
              )}
              <PerfilEstudianteSecciones
                ocultarSensibles
                c={detalle}
                desde={1}
                onVerCV={() => bajarArchivo(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${rookee.alumno_id}/cv/descargar`, detalle.cv?.nombre_original || 'cv.pdf')}
                onDescargarCertificado={(id, archivo) => bajarArchivo(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${rookee.alumno_id}/certificados/${id}/descargar`, archivo || 'certificado.pdf')}
              />
              <button type="button" className="btn-secundario-outline btn-grande" onClick={abrirPagina}>
                Abrir su página
              </button>
            </div>
          )}
          {error && <div className="error-message" role="alert">{error}</div>}
        </article>
      </div>

      <div className="rk-decidir" data-guia="revision-decidir">
        <button type="button" className="btn-secundario-outline btn-grande" disabled={sinAcciones} onClick={() => decidir('descartar')}>Descartar</button>
        <button type="button" className="btn-secundario-outline btn-grande rk-despues" disabled={sinAcciones} onClick={() => decidir('despues')}>Después</button>
        <button type="button" className="btn-primario btn-grande" disabled={sinAcciones} onClick={() => decidir('preseleccionar')}>Preseleccionar</button>
      </div>
      <p className="rk-ayuda-teclado">Descartar no le avisa al rookee.</p>
    </div>
  );
}
