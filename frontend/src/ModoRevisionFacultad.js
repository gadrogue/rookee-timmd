import React, { useEffect, useRef, useState } from 'react';
import Guia from './Guia';
import { API_URL } from './config';
import Cargando from './Cargando';
import { DatosOferta } from './TarjetaOferta';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import { api } from './panelComun';
import { formatFechaDMA } from './formatoFecha';
import { TIPOS_DOCUMENTO } from './situacion';
import { formatModalidadOferta, formatTipoYHoras } from './tipoPuesto';
import './InicioRookee.css';
import { RespuestasRookee } from './PreguntasAplicar';

// Modo revisión de la facultad (2026-11-09, `?seccion=revisar&tipo=…`): de a
// uno, como el de la empresa (ModoRevision.js), pero con dos colas:
//   - postulaciones: las que esperan la decisión de la facultad (mediación),
//     la más vieja primero porque es la que antes se aprueba sola; después
//     (2026-11-19) las "sin revisar", que la empresa ya ve y nadie decidió.
//   - documentos: constancias y títulos que la revisión con IA no aprobó, con
//     el documento a la vista y el motivo.
// La cola queda fija al entrar. Aprobar y rechazar usan los mismos endpoints
// que las listas y le avisan al rookee, por eso no hay "Deshacer", ni flechas
// del teclado ni deslizar: la decisión se cambia después desde la oferta o el
// perfil. "Después" no guarda nada.

const TEXTOS = {
  postulaciones: {
    cargando: 'Cargando las postulaciones',
    error: 'No pudimos cargar las postulaciones.',
    vacio: 'No quedan postulaciones para revisar.',
    unidad: 'Postulación',
    aprobar: 'Aprobar', rechazar: 'Rechazar',
    ayuda: 'Aprobar y rechazar le avisan al rookee. Si te equivocás, cambiá la decisión desde el detalle de la oferta.',
    finAprobados: 'Las postulaciones aprobadas las ve la empresa. Las rechazadas no, aunque ya las estuviera viendo.',
  },
  documentos: {
    cargando: 'Cargando los documentos',
    error: 'No pudimos cargar los documentos.',
    vacio: 'No quedan documentos para revisar.',
    unidad: 'Documento',
    aprobar: 'Aprobar', rechazar: 'Rechazar',
    ayuda: 'Aprobar deja al rookee verificado; rechazar le avisa para que suba otro. Las dos cosas se pueden cambiar desde su perfil.',
    finAprobados: 'Los rookees con el documento rechazado reciben un aviso y pueden subir otro.',
  },
};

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

const condicion = (r) => (r.situacion === 'graduado'
  ? `Profesional${r.fecha_egreso ? ` · egreso ${formatFechaDMA(r.fecha_egreso)}` : ''}`
  : (r.porcentaje_materias_aprobadas != null ? `${Math.round(r.porcentaje_materias_aprobadas)}% de la carrera` : 'Estudiante'));

async function abrirArchivo(ruta, setError) {
  try {
    const blob = await api(ruta, { blob: true });
    window.open(URL.createObjectURL(new Blob([blob], { type: blob.type || 'application/pdf' })), '_blank');
  } catch (e) {
    setError(e.message);
  }
}

// El documento a la vista: PDF en un iframe, imagen como imagen.
function VisorDocumento({ alumnoId, nombre }) {
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let url = null;
    let cancelado = false;
    api(`/facultades/estudiantes/${alumnoId}/constancia`, { blob: true })
      .then((blob) => {
        if (cancelado) return;
        const esImagen = (blob.type || '').startsWith('image/') || /\.(jpe?g|png)$/i.test(nombre || '');
        const tipo = blob.type || (esImagen ? 'image/jpeg' : 'application/pdf');
        url = URL.createObjectURL(new Blob([blob], { type: tipo }));
        setArchivo({ url, esImagen });
      })
      .catch((e) => { if (!cancelado) setError(e.message); });
    return () => { cancelado = true; if (url) URL.revokeObjectURL(url); };
  }, [alumnoId, nombre]);

  if (error) return <div className="rkf-visor rkf-visor-vacio">{error}</div>;
  if (!archivo) return <div className="rkf-visor rkf-visor-vacio"><Cargando texto="Cargando el documento" /></div>;
  return (
    <div className="rkf-visor">
      {archivo.esImagen
        ? <img src={archivo.url} alt={`Documento de ${nombre || 'el rookee'}`} />
        : <iframe src={archivo.url} title="Documento del rookee" />}
      <a className="link-btn" href={archivo.url} target="_blank" rel="noreferrer">Abrir en otra pestaña</a>
    </div>
  );
}

export default function ModoRevisionFacultad({ tipo, irA, onSalir }) {
  const t = TEXTOS[tipo] || TEXTOS.postulaciones;
  const esDoc = tipo === 'documentos';
  const [cola, setCola] = useState(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [indice, setIndice] = useState(0);
  const [detalles, setDetalles] = useState({});
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [salida, setSalida] = useState('');
  const [totales, setTotales] = useState({ aprobados: 0, rechazados: 0, despues: 0 });
  const tarjetaRef = useRef(null);
  const temporizador = useRef(null);

  useEffect(() => {
    let cancelado = false;
    api(`/facultades/revision/${esDoc ? 'documentos' : 'postulaciones'}`)
      .then((data) => { if (!cancelado) setCola(data.items || []); })
      .catch(() => { if (!cancelado) setErrorCarga(t.error); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo]);

  const item = cola?.[indice];
  const terminado = cola && indice >= cola.length;
  const detalle = item ? detalles[item.alumno_id] : null;

  // Perfil completo, solo si lo abre.
  useEffect(() => {
    if (!item || !perfilAbierto || detalles[item.alumno_id]) return;
    const id = item.alumno_id;
    api(`/facultades/estudiantes/${id}`)
      .then((data) => setDetalles((d) => ({ ...d, [id]: data })))
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.alumno_id, perfilAbierto]);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  useEffect(() => {
    tarjetaRef.current?.focus({ preventScroll: true });
    tarjetaRef.current?.closest('.rk-modo')?.scrollIntoView({ block: 'start' });
  }, [indice]);

  const avanzar = (direccion, clave) => {
    setSalida(direccion);
    temporizador.current = setTimeout(() => {
      setSalida('');
      setPerfilAbierto(false);
      setError('');
      setTotales((x) => ({ ...x, [clave]: x[clave] + 1 }));
      setIndice((i) => i + 1);
    }, duracionSalida());
  };

  const decidir = async (accion) => {
    if (!item || enviando || salida) return;
    if (accion === 'despues') { avanzar('abajo', 'despues'); return; }
    const aprobar = accion === 'aprobar';
    // Las "sin revisar" (la empresa ya las ve, 2026-11-19) no tienen una
    // decisión de facultad: se deciden igual que desde el detalle de la oferta.
    const ruta = esDoc
      ? `/facultades/estudiantes/${item.alumno_id}/${aprobar ? 'verificar' : 'quitar-verificacion'}`
      : item.sin_revisar
        ? `/facultades/ofertas/${item.oferta.id}/postulaciones/${item.alumno_id}/${aprobar ? 'aprobar' : 'rechazar'}`
        : `/facultades/mediacion/${item.id}/${aprobar ? 'aprobar' : 'rechazar'}`;
    setEnviando(true);
    setError('');
    try {
      await api(ruta, { metodo: 'POST' });
      avanzar(aprobar ? 'derecha' : 'izquierda', aprobar ? 'aprobados' : 'rechazados');
    } catch (e) {
      setError(e.message || 'No pudimos guardar. Probá de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  if (errorCarga) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">{errorCarga}</h1>
        <div className="rk-acciones"><button type="button" className="btn-primario btn-grande" onClick={onSalir}>Volver al Inicio</button></div>
      </div>
    );
  }
  if (cola === null) return <Cargando texto={t.cargando} />;

  const irALista = () => (esDoc ? irA('estudiantes', { verificacion: 'pendiente_revision' }) : irA('postulaciones'));

  if (cola.length === 0) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">{t.vacio}</h1>
        <div className="rk-acciones">
          <button type="button" className="btn-primario btn-grande" onClick={onSalir}>Volver al Inicio</button>
        </div>
      </div>
    );
  }

  if (terminado) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">Terminaste por ahora.</h1>
        <div className="rk-resumen">
          <span><b>{totales.aprobados}</b> {totales.aprobados === 1 ? 'aprobado' : 'aprobados'}</span>
          <span><b>{totales.rechazados}</b> {totales.rechazados === 1 ? 'rechazado' : 'rechazados'}</span>
          {totales.despues > 0 && <span><b>{totales.despues}</b> para después</span>}
        </div>
        {(totales.aprobados > 0 || totales.rechazados > 0) && <p className="rk-bajada">{t.finAprobados}</p>}
        <div className="rk-acciones">
          <button type="button" className="btn-primario btn-grande" onClick={onSalir}>Volver al Inicio</button>
          <button type="button" className="btn-secundario-outline btn-grande" onClick={irALista}>{esDoc ? 'Ver rookees' : 'Ver postulaciones'}</button>
        </div>
      </div>
    );
  }

  const nombre = [item.nombre, item.apellido].filter(Boolean).join(' ');
  const cuando = hace(esDoc ? item.fecha_subida : item.fecha_interes);
  const fecha = esDoc ? item.fecha_subida : item.fecha_interes;
  const sinAcciones = !!(salida || enviando);

  return (
    <div className={`rk-modo rk-modo-revision ${esDoc ? 'rkf-modo-documentos' : ''}`}>
      <Guia clave={esDoc ? 'revision-documentos' : 'revision-postulaciones'} />
      <div className="rk-modo-cab">
        <button type="button" className="btn-secundario-outline btn-grande" onClick={onSalir}>Salir</button>
        <div className="rk-progreso" data-guia="revision-progreso">
          <span aria-live="polite">{t.unidad} {indice + 1} de {cola.length}</span>
          <div className="rk-barra"><i style={{ width: `${(indice / cola.length) * 100}%` }} /></div>
        </div>
      </div>

      <div className="rk-escena">
        <article
          key={esDoc ? item.alumno_id : item.id}
          ref={tarjetaRef}
          tabIndex={-1}
          data-guia="revision-tarjeta"
          className={`rk-tarjeta rk-tarjeta-preguntas ${salida ? `rk-sale-${salida}` : ''}`}
        >
          <span className="rk-ranura" />
          <div className="rk-cred-cab">
            <div className="rk-empresa">
              {item.foto_url
                ? <img src={`${API_URL}${item.foto_url}`} alt="" className="rk-avatar" />
                : <span className="rk-avatar rk-avatar-inicial" aria-hidden="true">{`${(item.nombre || '?').charAt(0)}${(item.apellido || '').charAt(0)}`.toUpperCase()}</span>}
              <span>
                {esDoc ? `Subió el documento ${cuando || ''}` : `Aplicó ${cuando || ''}`}
                {fecha ? ` · ${formatFechaDMA(fecha)}` : ''}
              </span>
            </div>
            {esDoc
              ? <span className="rk-etiqueta">{TIPOS_DOCUMENTO[item.documento_tipo] || 'Documento'}</span>
              : <span className="rk-etiqueta">{item.sin_revisar ? 'La empresa ya la ve' : item.dias_para_aprobarse === 0 ? 'Se aprueba sola hoy' : `Se aprueba sola en ${item.dias_para_aprobarse} ${item.dias_para_aprobarse === 1 ? 'día' : 'días'}`}</span>}
          </div>
          <h1 className="rk-oferta-titulo rk-oferta-titulo-grande">{nombre}</h1>
          <DatosOferta
            destacado={item.carrera}
            datos={[esDoc ? item.universidad : null, condicion(item), item.edad ? `${item.edad} años` : null, item.email]}
          />

          {esDoc ? (
            <div className="rkf-documento">
              <div className="rk-bloque">
                <h3>Revisión automática</h3>
                <p className="rk-descripcion">
                  {item.revision_ia_detalle
                    || (item.revision_ia_estado === 'no_procesado'
                      ? 'No se pudo leer el documento automáticamente (por ejemplo, un PDF escaneado). Revisalo a mano.'
                      : 'Sin comentarios de la revisión automática.')}
                </p>
                <p className="rk-nota">Fijate que el nombre, la universidad, la carrera y las fechas coincidan con los datos de arriba.</p>
              </div>
              {item.tiene_documento
                ? <VisorDocumento key={item.alumno_id} alumnoId={item.alumno_id} nombre={item.documento_nombre} />
                : <div className="rkf-visor rkf-visor-vacio">No encontramos el archivo.</div>}
            </div>
          ) : (
            <>
              <div className="rk-bloque">
                <h3>Aplicó a</h3>
                <p className="rk-descripcion"><b>{item.oferta.titulo}</b>, de {item.oferta.empresa}</p>
                <DatosOferta destacado={formatTipoYHoras(item.oferta)} datos={[formatModalidadOferta(item.oferta)]} />
                <div>
                  <button type="button" className="link-btn" onClick={() => irA('ofertas', { ver: item.oferta.id })}>Ver la oferta</button>
                </div>
              </div>
              {item.respuestas_preguntas?.length > 0 && (
                <div className="rk-bloque">
                  <h3>Respuestas a las preguntas de la empresa</h3>
                  <RespuestasRookee respuestas={item.respuestas_preguntas} sinRespuesta="Aplicó antes de que la empresa sumara esta pregunta." />
                </div>
              )}
              {item.carta_presentacion && (
                <div className="rk-bloque">
                  <h3>Carta de presentación</h3>
                  <p className="rk-descripcion">{item.carta_presentacion}</p>
                </div>
              )}
              {item.presentacion_personal && (
                <div className="rk-bloque"><h3>Presentación</h3><p className="rk-descripcion rk-recortada">{item.presentacion_personal}</p></div>
              )}
            </>
          )}

          <div>
            <button type="button" className="btn-secundario-outline btn-grande" aria-expanded={perfilAbierto} onClick={() => setPerfilAbierto((v) => !v)}>
              {perfilAbierto ? 'Ocultar perfil' : 'Ver perfil completo'}
            </button>
          </div>
          {perfilAbierto && !detalle && <Cargando texto="Cargando el perfil" />}
          {perfilAbierto && detalle && (
            <div className="rk-perfil">
              <PerfilEstudianteSecciones
                c={detalle}
                desde={1}
                onVerCV={() => abrirArchivo(`/facultades/estudiantes/${item.alumno_id}/cv`, setError)}
                onDescargarCertificado={(certId) => abrirArchivo(`/facultades/estudiantes/${item.alumno_id}/certificados/${certId}`, setError)}
              />
              <button type="button" className="btn-secundario-outline btn-grande" onClick={() => irA('estudiantes', { ver: item.alumno_id })}>
                Abrir su página
              </button>
            </div>
          )}
          {error && <div className="error-message" role="alert">{error}</div>}
        </article>
      </div>

      <div className="rk-decidir" data-guia="revision-decidir">
        <button type="button" className="btn-secundario-outline btn-grande btn-peligro" disabled={sinAcciones} onClick={() => decidir('rechazar')}>{t.rechazar}</button>
        <button type="button" className="btn-secundario-outline btn-grande rk-despues" disabled={sinAcciones} onClick={() => decidir('despues')}>Después</button>
        <button type="button" className="btn-primario btn-grande" disabled={sinAcciones} onClick={() => decidir('aprobar')}>{t.aprobar}</button>
      </div>
      <p className="rk-ayuda-teclado">{t.ayuda}</p>
    </div>
  );
}
