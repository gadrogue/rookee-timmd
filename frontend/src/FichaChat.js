import React, { useEffect, useState } from 'react';
import { API_URL } from './config';
import Cargando from './Cargando';
import { MatchGauge } from './CandidatoPreview';
import { unirUbicacion } from './ubicacion';
import { ERROR_CONEXION } from './textos';

const iniciales = (nombre) => (nombre || '').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';

// Foto del rookee o logo de la empresa. El logo va sobre blanco en los dos
// temas (`logo`), porque suele venir pensado para fondo claro.
export function AvatarChat({ foto, nombre, logo, className = '' }) {
  return (
    <span className={`chat-avatar${logo ? ' chat-avatar-logo' : ''} ${className}`}>
      {foto ? <img src={`${API_URL}${foto}`} alt="" /> : <span>{iniciales(nombre)}</span>}
    </span>
  );
}

// Vista previa de la otra parte, sin salir del chat (2026-11-09). Habla de la
// persona o la empresa y no de una sola búsqueda, porque hay una conversación
// por par: lista todas las búsquedas activas compatibles entre los dos. Lo de
// la empresa pide `vista_previa` para que mirar la ficha no le cuente al rookee
// como "vieron tu perfil".
const urlDatos = (rol, c) => (rol === 'empresa'
  ? `${API_URL}/empresas/ofertas/${c.oferta_id}/candidatos/${c.alumno_id}?vista_previa=true`
  : `${API_URL}/chat/alumno/empresa/${c.empresa_id}/perfil`);

const ESTADOS = {
  empresa: { interesado: 'Aplicó', descartado: 'No le interesó' },
  alumno: { interesado: 'Aplicaste', descartado: 'No te interesó' },
};

function FilaOferta({ oferta, rol, deLaCharla, actualizando, onVer, onPreseleccionar }) {
  const esEmpresa = rol === 'empresa';
  const detalle = [
    ESTADOS[rol][oferta.estado_interaccion],
    deLaCharla && (esEmpresa ? 'La charla empezó por esta' : 'Te contactaron por esta'),
  ].filter(Boolean).join(' · ');
  return (
    <li className="chat-ficha-oferta">
      <div className="chat-ficha-oferta-fila">
        <div className="chat-ficha-oferta-texto">
          <button type="button" className="chat-ficha-oferta-titulo" onClick={() => onVer(oferta.id)}>{oferta.titulo}</button>
          {detalle && <span>{detalle}</span>}
        </div>
        {oferta.matcheabilidad != null && <MatchGauge value={oferta.matcheabilidad} />}
      </div>
      {esEmpresa && (
        <button
          type="button"
          className={`btn-secundario-outline btn-chico${oferta.en_shortlist ? ' btn-activo' : ''}`}
          onClick={() => onPreseleccionar(oferta)}
          disabled={actualizando}
        >
          {actualizando ? 'Actualizando...' : oferta.en_shortlist ? 'Quitar de la preselección' : 'Preseleccionar'}
        </button>
      )}
    </li>
  );
}

export default function FichaChat({ rol, conversacion, formatoSubtitulo, onCerrar, onVerPerfilCompleto, onVerBusqueda }) {
  const c = conversacion;
  const esEmpresa = rol === 'empresa';
  const sePuedePedir = !esEmpresa || Boolean(c.oferta_id);
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(sePuedePedir);
  const [actualizandoId, setActualizandoId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!sePuedePedir) return undefined;
    let cancelado = false;
    (async () => {
      try {
        const res = await fetch(urlDatos(rol, c), { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
        if (!cancelado && res.ok) setDatos(await res.json());
      } catch (err) {
        console.error(err);
      }
      if (!cancelado) setCargando(false);
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id]);

  const alternarPreseleccion = async (oferta) => {
    setActualizandoId(oferta.id);
    setError('');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${oferta.id}/shortlist/${c.alumno_id}`, {
        method: oferta.en_shortlist ? 'DELETE' : 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) {
        setDatos((prev) => ({
          ...prev,
          ofertas_aplica: prev.ofertas_aplica.map((o) => (o.id === oferta.id ? { ...o, en_shortlist: !o.en_shortlist } : o)),
        }));
      } else {
        setError('No se pudo actualizar la preselección.');
      }
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    }
    setActualizandoId(null);
  };

  // La búsqueda por la que arrancó la charla va primero.
  const ofertas = [...((esEmpresa ? datos?.ofertas_aplica : datos?.ofertas_activas) || [])]
    .sort((a, b) => Number(b.id === c.oferta_id) - Number(a.id === c.oferta_id));
  const cantidadNotas = datos?.notas?.length || 0;
  const ubicacion = !esEmpresa && datos ? unirUbicacion(datos.localidad, datos.provincia) : '';
  const linkedin = !esEmpresa && datos
    ? (datos.redes_sociales || []).find((r) => (r.plataforma || '').toLowerCase() === 'linkedin')
    : null;

  return (
    <aside className="chat-ficha" aria-label={esEmpresa ? 'Ficha del rookee' : 'Ficha de la empresa'}>
      <button type="button" className="chat-ficha-cerrar" onClick={onCerrar} aria-label="Cerrar ficha">
        <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-x" /></svg>
      </button>

      <div className="chat-ficha-identidad">
        <AvatarChat foto={c.otra_parte_foto} nombre={c.otra_parte_nombre} logo={!esEmpresa} className="chat-ficha-avatar" />
        <strong>{c.otra_parte_nombre}</strong>
        {c.otra_parte_subtitulo && <span>{formatoSubtitulo(c.otra_parte_subtitulo)}</span>}
      </div>

      {cargando ? <Cargando texto="Cargando ficha" /> : (
        <>
          {!esEmpresa && datos?.descripcion && <p className="chat-ficha-descripcion">{datos.descripcion}</p>}

          {(ubicacion || datos?.cantidad_empleados || datos?.sitio_web || linkedin || cantidadNotas > 0) && (
            <dl className="chat-ficha-datos">
              {ubicacion && <div><dt>Ubicación</dt><dd>{ubicacion}</dd></div>}
              {datos?.cantidad_empleados && <div><dt>Tamaño</dt><dd>{datos.cantidad_empleados}</dd></div>}
              {datos?.sitio_web && <div><dt>Sitio web</dt><dd><a href={datos.sitio_web} target="_blank" rel="noreferrer">{datos.sitio_web}</a></dd></div>}
              {linkedin && <div><dt>LinkedIn</dt><dd><a href={linkedin.url} target="_blank" rel="noreferrer">Ver en LinkedIn</a></dd></div>}
              {cantidadNotas > 0 && <div><dt>Mis notas</dt><dd>{cantidadNotas} {cantidadNotas === 1 ? 'nota' : 'notas'}</dd></div>}
            </dl>
          )}

          {sePuedePedir && datos && (
            <section className="chat-ficha-seccion">
              <h4>{esEmpresa ? 'Búsquedas compatibles' : 'Ofertas compatibles con vos'}</h4>
              {ofertas.length > 0 ? (
                <ul className="chat-ficha-ofertas">
                  {ofertas.map((o) => (
                    <FilaOferta
                      key={o.id}
                      oferta={o}
                      rol={rol}
                      deLaCharla={o.id === c.oferta_id}
                      actualizando={actualizandoId === o.id}
                      onVer={onVerBusqueda}
                      onPreseleccionar={alternarPreseleccion}
                    />
                  ))}
                </ul>
              ) : (
                <p className="chat-ficha-nada">
                  {esEmpresa ? 'No hay búsquedas activas compatibles con este rookee.' : 'Esta empresa no tiene ofertas activas compatibles con vos en este momento.'}
                </p>
              )}
            </section>
          )}

          {error && <div className="error-message">{error}</div>}

          {(!esEmpresa || (c.oferta_id && datos)) && (
            <div className="chat-ficha-acciones">
              <button type="button" className="btn-secundario-outline" onClick={() => onVerPerfilCompleto(c)}>Ver perfil completo</button>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
