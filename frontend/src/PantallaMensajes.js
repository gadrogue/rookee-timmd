import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Guia from './Guia';
import { formatFechaDMA } from './formatoFecha';
import Cargando from './Cargando';
import MenuPuntos from './MenuPuntos';
import ModalConfirmacion from './ModalConfirmacion';
import FichaChat, { AvatarChat } from './FichaChat';
import ReenviarMensaje from './ReenviarMensaje';
import { API_URL } from './config';
import { ERROR_CONEXION } from './textos';

// Pantalla "Mensajes" de la empresa y del rookee (2026-11-09). Los dos paneles
// siguen teniendo su estado y sus llamadas a la API; esto es solo cómo se ve,
// para que un cambio se haga una sola vez. Estilos en Chat.css.

// Dos mensajes seguidos de la misma persona van en la misma tanda (y una sola
// hora, la de la última) si no pasó más que esto entre uno y otro.
const SEPARACION_TANDA_MS = 10 * 60 * 1000;

const FILTROS = [
  { id: 'todas', texto: 'Todas' },
  { id: 'sin-leer', texto: 'Sin leer' },
];

const mismoDia = (isoA, isoB) => {
  const a = new Date(isoA);
  const b = new Date(isoB);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
};

const ayerISO = () => {
  const ayer = new Date();
  ayer.setDate(ayer.getDate() - 1);
  return ayer.toISOString();
};

// "8:51 PM": se arma a mano porque Intl con es-AR devuelve "p. m.".
const formatHora = (iso) => {
  if (!iso) return '';
  const fecha = new Date(iso);
  const minutos = String(fecha.getMinutes()).padStart(2, '0');
  return `${fecha.getHours() % 12 || 12}:${minutos} ${fecha.getHours() >= 12 ? 'PM' : 'AM'}`;
};

const formatDivisor = (iso) => {
  if (mismoDia(iso, new Date().toISOString())) return 'Hoy';
  if (mismoDia(iso, ayerISO())) return 'Ayer';
  return formatFechaDMA(iso);
};

const formatFechaLista = (iso) => {
  if (!iso) return '';
  if (mismoDia(iso, new Date().toISOString())) return formatHora(iso);
  if (mismoDia(iso, ayerISO())) return 'Ayer';
  return formatFechaDMA(iso);
};

const mismaTanda = (a, b) => (
  Boolean(a && b)
  && a.es_propio === b.es_propio
  // Varios usuarios por empresa (Ronda 98): otra persona del equipo empieza otra tanda.
  && (a.autor?.nombre || null) === (b.autor?.nombre || null)
  && mismoDia(a.fecha_envio, b.fecha_envio)
  && Math.abs(new Date(b.fecha_envio) - new Date(a.fecha_envio)) <= SEPARACION_TANDA_MS
);

function Credencial() {
  return <div className="chat-credencial" aria-hidden="true"><i><b /><b /></i></div>;
}

// Íconos de responder y reenviar (flecha curva, como en WhatsApp).
const IconoResponder = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v4" /></svg>
);
const IconoReenviar = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0-6 6v4" /></svg>
);
const IconoEditar = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
);

// Editar (Ronda 85): el backend manda `editable_hasta` solo en los mensajes
// propios y mientras estén dentro de los 15 minutos. Se vuelve a mirar la hora
// acá porque la pantalla puede quedar abierta; si igual se pasa, el backend
// lo rechaza y el error aparece en la barra de "Editando mensaje".
const sePuedeEditar = (m) => Boolean(
  m && m.es_propio && !m.eliminado && !m._pendiente && m.editable_hasta
  && new Date(m.editable_hasta).getTime() > Date.now(),
);

// Texto corto de un mensaje citado (arriba de una respuesta o en la barra de
// "Respondiendo a").
const textoCita = (cita) => {
  if (!cita) return '';
  if (cita.eliminado) return 'Mensaje eliminado';
  return cita.contenido || cita.archivo_nombre_original || 'Adjunto';
};

function Cita({ cita, quien, onClick }) {
  return (
    <button type="button" className={`chat-cita${cita.es_propio ? ' chat-cita-propia' : ''}`} onClick={onClick} title="Ir al mensaje">
      <span className="chat-cita-autor">{quien}</span>
      <span className={`chat-cita-texto${cita.eliminado ? ' chat-cita-eliminada' : ''}`}>{textoCita(cita)}</span>
    </button>
  );
}

function Burbuja({
  mensaje, inicioTanda, finTanda, conTilde, resaltado, accionesVisibles, nombreOtraParte,
  onEliminar, onDescargarAdjunto, onResponder, onReenviar, onEditar, onIrAMensaje, onAlternarAcciones,
  edicion,
}) {
  const m = mensaje;
  const clases = `chat-burbuja ${m.es_propio ? 'chat-burbuja-propia' : 'chat-burbuja-ajena'}${inicioTanda || edicion ? ' chat-burbuja-inicio' : ''}${resaltado && !edicion ? ' chat-burbuja-resaltada' : ''}${accionesVisibles && !edicion ? ' chat-burbuja-con-acciones' : ''}${edicion ? ' chat-burbuja-editando' : ''}`;
  const puedeReenviar = !m.eliminado && !m._pendiente && Boolean((m.contenido || '').trim());
  const burbuja = (
    <div className={clases} title={edicion ? undefined : formatHora(m.fecha_envio)} data-mensaje-id={m.id} onClick={edicion ? undefined : onAlternarAcciones}>
      {/* Quién del equipo lo mandó (Ronda 98): solo lo ve la empresa, y solo
          en los de otra persona (los propios no llevan nombre). */}
      {inicioTanda && m.autor && !m.autor.soy_yo && (
        <span className="chat-autor">{m.autor.nombre}</span>
      )}
      {m.reenviado && !m.eliminado && (
        <span className="chat-reenviado"><IconoReenviar />Reenviado</span>
      )}
      {m.responde_a && !m.eliminado && (
        <Cita
          cita={m.responde_a}
          quien={m.responde_a.es_propio ? 'Vos' : nombreOtraParte}
          onClick={(e) => { e.stopPropagation(); onIrAMensaje(m.responde_a.id); }}
        />
      )}
      {m.eliminado ? (
        <p className="chat-mensaje-eliminado">
          {m.eliminado_por_mi ? 'Eliminaste este mensaje.' : 'Este mensaje fue eliminado.'}
        </p>
      ) : (
        <>
          {edicion
            ? <CampoEdicion edicion={edicion} />
            : m.contenido && <p>{m.contenido}</p>}
          {m.archivo_url && (
            <button type="button" className="chat-adjunto-btn" onClick={() => onDescargarAdjunto(m.id, m.archivo_nombre_original)}>
              <svg className="icon-inline" aria-hidden="true"><use href="#i-paperclip" /></svg>{m.archivo_nombre_original || 'Adjunto'}
            </button>
          )}
        </>
      )}
      {!finTanda && m.editado && (
        <span className="chat-burbuja-fecha"><span className="chat-editado">Editado</span></span>
      )}
      {finTanda && (
        <span className="chat-burbuja-fecha">
          {m.editado && <span className="chat-editado" title={m.editado_en ? `Editado a las ${formatHora(m.editado_en)}` : undefined}>Editado</span>}
          {formatHora(m.fecha_envio)}
          {conTilde && (
            <span
              className={`chat-tick ${m._pendiente ? 'chat-tick-enviando' : m.leido ? 'chat-tick-visto' : 'chat-tick-enviado'}`}
              title={m._pendiente ? 'Enviando' : m.leido ? 'Visto' : 'Enviado'}
            >
              <svg className="icon-inline icon-inline-standalone" aria-hidden="true">
                <use href={m._pendiente ? '#i-check' : '#i-check-double'} />
              </svg>
            </span>
          )}
        </span>
      )}
      {!m.eliminado && !m._pendiente && !edicion && (
        <div className="chat-burbuja-acciones" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="chat-burbuja-accion" title="Responder" aria-label="Responder este mensaje" onClick={() => onResponder(m)}>
            <IconoResponder />
          </button>
          {puedeReenviar && (
            <button type="button" className="chat-burbuja-accion" title="Reenviar" aria-label="Reenviar este mensaje" onClick={() => onReenviar(m)}>
              <IconoReenviar />
            </button>
          )}
          {sePuedeEditar(m) && (
            <button type="button" className="chat-burbuja-accion" title="Editar" aria-label="Editar este mensaje" onClick={() => onEditar(m)}>
              <IconoEditar />
            </button>
          )}
          {m.es_propio && m.eliminable !== false && (
            <button type="button" className="chat-burbuja-accion chat-burbuja-eliminar" title="Eliminar mensaje" aria-label="Eliminar mensaje" onClick={() => onEliminar(m.id)}>
              <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-trash" /></svg>
            </button>
          )}
        </div>
      )}
    </div>
  );
  if (!edicion) return burbuja;
  // Editando (estilo WhatsApp): el texto se cambia en la misma burbuja, que
  // queda destacada sobre el resto del hilo, con Cancelar y Guardar debajo.
  return (
    <div className="chat-edicion">
      {burbuja}
      {edicion.error && <p className="chat-editando-error" role="alert">{edicion.error}</p>}
      <div className="chat-edicion-botones">
        <button type="button" className="btn-secundario-outline btn-chico" onClick={edicion.onCancelar} disabled={edicion.guardando}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn-primario btn-chico"
          onClick={edicion.onGuardar}
          disabled={edicion.guardando || !edicion.texto.trim()}
        >
          {edicion.guardando ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </div>
  );
}

// Campo de texto dentro de la burbuja. Crece con el texto (ancho y alto) gracias
// a una copia invisible del valor en la misma celda de la grilla.
function CampoEdicion({ edicion }) {
  const campo = useRef(null);
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  return (
    <span className="chat-burbuja-campo" data-valor={`${edicion.texto} `}>
      <textarea
        ref={campo}
        value={edicion.texto}
        onChange={(e) => edicion.onCambio(e.target.value)}
        aria-label="Editar mensaje"
        maxLength={4000}
        rows={1}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!edicion.guardando && edicion.texto.trim()) edicion.onGuardar();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            edicion.onCancelar();
          }
        }}
      />
    </span>
  );
}

function FormMensaje({
  valor, onCambio, onEnviar, enviando, conversacion, respondiendoA, nombreOtraParte, onCancelarRespuesta,
  editando, onEditarUltimo,
}) {
  const campo = useRef(null);
  const cerrada = Boolean(conversacion && conversacion.cerrada);
  const bloqueada = Boolean(conversacion && conversacion.bloqueada);
  const inhabilitado = cerrada || bloqueada || Boolean(editando);

  useLayoutEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [valor]);

  // Al elegir "Responder", el cursor va al campo.
  useEffect(() => {
    if (respondiendoA && campo.current) campo.current.focus();
  }, [respondiendoA]);

  let placeholder = 'Escribí un mensaje';
  if (cerrada) placeholder = 'Conversación cerrada';
  else if (bloqueada) placeholder = 'Conversación bloqueada: no se pueden mandar mensajes';

  return (
    <div className={`chat-form-caja${editando ? ' chat-form-pausada' : ''}`} data-guia="chat-campo">
      {respondiendoA && !inhabilitado && (
        <div className="chat-respondiendo">
          <div className="chat-respondiendo-cita">
            <span className="chat-cita-autor">Respondiendo a {respondiendoA.es_propio ? 'tu mensaje' : nombreOtraParte}</span>
            <span className="chat-cita-texto">{textoCita(respondiendoA)}</span>
          </div>
          <button type="button" className="chat-respondiendo-cerrar" aria-label="Cancelar la respuesta" title="Cancelar" onClick={onCancelarRespuesta}>×</button>
        </div>
      )}
      <form className="chat-form-enviar" onSubmit={onEnviar}>
        <textarea
          ref={campo}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          placeholder={placeholder}
          aria-label="Mensaje"
          maxLength={4000}
          rows={1}
          disabled={inhabilitado}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!enviando && valor.trim()) onEnviar(e);
            } else if (e.key === 'Escape' && respondiendoA) {
              onCancelarRespuesta();
            } else if (e.key === 'ArrowUp' && !valor && !editando && onEditarUltimo && onEditarUltimo()) {
              // Flecha arriba con el campo vacío: editar el último mensaje propio.
              e.preventDefault();
            }
          }}
        />
        <button
          type="submit"
          className="btn-primario chat-enviar-btn"
          aria-label="Enviar"
          disabled={enviando || !valor.trim() || inhabilitado}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2 11 13" /><path d="m22 2-7 20-4-9-9-4z" /></svg>
          <span>{enviando ? 'Enviando...' : 'Enviar'}</span>
        </button>
      </form>
      {!cerrada && !bloqueada && (
        <p className="chat-form-ayuda">
          {editando ? 'Enter para guardar. Escape para cancelar.' : 'Enter para enviar. Shift + Enter para un renglón nuevo.'}
        </p>
      )}
    </div>
  );
}

export default function PantallaMensajes({
  rol, // 'empresa' | 'alumno'
  conversaciones,
  bandejaCargada,
  abiertaId,
  abierta,
  mensajes,
  cargandoMensajes,
  onAbrir,
  onVolver,
  texto,
  onTexto,
  onEnviar,
  enviando,
  onEliminarMensaje,
  onDescargarAdjunto,
  actualizandoBloqueo,
  onAlternarBloqueo,
  procesandoCierre,
  onAccionCierre,
  onReportar,
  onMarcarNoLeida,
  onVerPerfilCompleto,
  onVerBusqueda,
  onIrABusquedas,
  avisoCierre, // Ronda 87: el chat se cierra en unos días (empresa sin búsqueda paga vigente)
  formatoSubtitulo = (s) => s,
}) {
  const esEmpresa = rol === 'empresa';
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todas');
  const [fichaAbierta, setFichaAbierta] = useState(false);
  const [mensajeAEliminar, setMensajeAEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);
  // Responder y reenviar (Ronda 81). `accionesDe`: en pantallas táctiles,
  // tocar un mensaje muestra sus botones (en la compu aparecen con el mouse).
  const [respondiendoA, setRespondiendoA] = useState(null);
  const [mensajeAReenviar, setMensajeAReenviar] = useState(null);
  const [resaltadoId, setResaltadoId] = useState(null);
  const [accionesDe, setAccionesDe] = useState(null);
  // Editar (Ronda 85; dentro de la burbuja desde 2026-11-14). La pantalla
  // llama a la API ella misma y guarda la versión editada en `editados` hasta
  // que el polling del panel traiga una igual o más nueva. El texto que se
  // edita vive en `textoEdicion`; el campo de abajo no se toca.
  const [editandoA, setEditandoA] = useState(null);
  const [textoEdicion, setTextoEdicion] = useState('');
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState(null);
  const [editados, setEditados] = useState({});

  useEffect(() => {
    setFichaAbierta(false); setRespondiendoA(null); setAccionesDe(null);
    setEditandoA(null); setTextoEdicion(''); setErrorEdicion(null); setEditados({});
  }, [abiertaId]);

  const mensajesVista = useMemo(() => mensajes.map((m) => {
    const local = editados[m.id];
    if (!local || m.eliminado) return m;
    const delServidor = m.editado_en ? new Date(m.editado_en).getTime() : 0;
    return delServidor >= new Date(local.editado_en).getTime() ? m : local;
  }), [mensajes, editados]);

  const empezarEdicion = (m) => {
    setRespondiendoA(null);
    setAccionesDe(null);
    setErrorEdicion(null);
    setEditandoA(m);
    setTextoEdicion(m.contenido || '');
  };

  const terminarEdicion = () => {
    setEditandoA(null);
    setTextoEdicion('');
    setErrorEdicion(null);
  };

  const editarUltimo = () => {
    const ultimo = [...mensajesVista].reverse().find((m) => m.es_propio && !m.eliminado && (!m.autor || m.autor.soy_yo));
    if (!sePuedeEditar(ultimo)) return false;
    empezarEdicion(ultimo);
    return true;
  };

  const guardarEdicion = async () => {
    const m = editandoA;
    const nuevo = textoEdicion.trim();
    if (!m || !nuevo || guardandoEdicion) return;
    if (nuevo === m.contenido) { terminarEdicion(); return; }
    setGuardandoEdicion(true);
    setErrorEdicion(null);
    try {
      const res = await fetch(`${API_URL}/chat/${rol}/conversaciones/${abiertaId}/mensajes/${m.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contenido: nuevo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorEdicion(typeof data.detail === 'string' ? data.detail : 'No se pudo editar el mensaje.');
        return;
      }
      setEditados((prev) => ({ ...prev, [data.id]: data }));
      terminarEdicion();
    } catch (err) {
      console.error(err);
      setErrorEdicion(ERROR_CONEXION);
    } finally {
      setGuardandoEdicion(false);
    }
  };

  // Tocar la cita lleva al mensaje original y lo resalta un momento.
  const irAMensaje = (id) => {
    const el = scroll.current && scroll.current.querySelector(`[data-mensaje-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setResaltadoId(id);
    setTimeout(() => setResaltadoId((actual) => (actual === id ? null : actual)), 1600);
  };

  // El panel recibe la respuesta como segundo argumento: { responde_a_id, cita }
  // (la cita es para la burbuja optimista mientras el envío no vuelve).
  const enviar = (e) => {
    if (editandoA) {
      if (e && e.preventDefault) e.preventDefault();
      return undefined;
    }
    const extra = respondiendoA ? {
      responde_a_id: respondiendoA.id,
      cita: {
        id: respondiendoA.id, contenido: respondiendoA.contenido, es_propio: respondiendoA.es_propio,
        eliminado: false, archivo_nombre_original: respondiendoA.archivo_nombre_original,
      },
    } : {};
    setRespondiendoA(null);
    return onEnviar(e, extra);
  };

  useEffect(() => {
    if (!fichaAbierta) return undefined;
    const alTecla = (e) => { if (e.key === 'Escape') setFichaAbierta(false); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [fichaAbierta]);

  // Abre al final y sigue los mensajes nuevos, salvo que la persona haya
  // subido a leer algo anterior (el polling no la puede mover de ahí).
  const scroll = useRef(null);
  const pegadoAbajo = useRef(true);

  // Al empezar a editar, el mensaje queda a la vista.
  useEffect(() => {
    if (!editandoA || !scroll.current) return;
    const el = scroll.current.querySelector(`[data-mensaje-id="${editandoA.id}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [editandoA]);
  const conversacionMostrada = useRef(null);
  const cantidadMostrada = useRef(0);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const cambio = conversacionMostrada.current !== abiertaId;
    const propioNuevo = mensajes.length > cantidadMostrada.current && mensajes[mensajes.length - 1]?.es_propio;
    if (cambio || pegadoAbajo.current || propioNuevo) {
      el.scrollTop = el.scrollHeight;
      pegadoAbajo.current = true;
    }
    conversacionMostrada.current = abiertaId;
    cantidadMostrada.current = mensajes.length;
  }, [abiertaId, mensajes, cargandoMensajes]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return conversaciones.filter((c) => {
      if (q && !(c.otra_parte_nombre || '').toLowerCase().includes(q)) return false;
      if (filtro === 'sin-leer') return c.no_leidos > 0 || c.marcada_no_leida;
      return true;
    });
  }, [conversaciones, busqueda, filtro]);

  const conversacionesSinLeer = conversaciones.filter((c) => c.no_leidos > 0 || c.marcada_no_leida).length;
  const idxUltimoPropio = mensajesVista.reduce((ultimo, m, i) => (m.es_propio && !m.eliminado ? i : ultimo), -1);
  const titulo = esEmpresa
    ? <div className="section-header"><h2>Mensajes</h2></div>
    : <h2>Mensajes</h2>;

  if (!bandejaCargada) {
    return <div className="mensajes-section">{titulo}<Cargando texto="Cargando conversaciones" /></div>;
  }

  if (conversaciones.length === 0) {
    return (
      <div className="mensajes-section">
        {titulo}
        <div className="chat-layout chat-layout-vacio">
          <div className="chat-vacio">
            <Credencial />
            {esEmpresa ? (
              <>
                <h3>Tus charlas con <em>rookees</em> van a estar acá.</h3>
                <p>Entrá a una búsqueda, abrí un rookee y tocá "Contactar".</p>
              </>
            ) : (
              <>
                <h3>Cuando una empresa te escriba, <em>la charla</em> aparece acá.</h3>
                <p>Mientras tanto, podés ver las búsquedas compatibles con tu perfil.</p>
              </>
            )}
            <button type="button" className="btn-primario btn-grande" onClick={onIrABusquedas}>
              {esEmpresa ? 'Ir a Búsquedas' : 'Ver búsquedas'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mensajes-section">
      {titulo}
      <Guia clave={esEmpresa ? 'mensajes-empresa' : 'mensajes-rookee'} listo={!!abierta && !cargandoMensajes} />

      <div className={`chat-layout${abiertaId ? ' chat-con-hilo' : ''}${fichaAbierta && abierta ? ' chat-con-ficha' : ''}`}>
        <div className="chat-lista-conversaciones" data-guia="chat-lista">
          <div className="chat-bandeja-herramientas">
            <label className="chat-buscador">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre"
                aria-label="Buscar conversación"
              />
            </label>
            <div className="chat-filtros">
              {FILTROS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`filtro-toggle-btn${filtro === f.id ? ' filtro-toggle-btn-activo' : ''}`}
                  aria-pressed={filtro === f.id}
                  onClick={() => setFiltro(f.id)}
                >
                  {f.texto}
                </button>
              ))}
            </div>
          </div>

          <div className="chat-conversaciones">
            {visibles.length === 0 ? (
              <p className="chat-sin-conversaciones">No hay conversaciones con ese filtro.</p>
            ) : visibles.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chat-conversacion-item${abiertaId === c.id ? ' activa' : ''}${c.no_leidos > 0 || c.marcada_no_leida ? ' no-leida' : ''}`}
                onClick={() => onAbrir(c.id)}
              >
                <AvatarChat foto={c.otra_parte_foto} nombre={c.otra_parte_nombre} logo={!esEmpresa} className="chat-conversacion-avatar" />
                <div className="chat-conversacion-item-texto">
                  <div className="chat-conversacion-item-header">
                    <strong>{c.otra_parte_nombre}</strong>
                    <span className="chat-conversacion-item-header-derecha">
                      {c.ultimo_mensaje_fecha && <span className="chat-conversacion-fecha">{formatFechaLista(c.ultimo_mensaje_fecha)}</span>}
                      {c.no_leidos > 0 && <span className="chat-badge-no-leidos">{c.no_leidos}</span>}
                      {!c.no_leidos && c.marcada_no_leida && <span className="chat-punto-no-leida" title="Marcada como no leída" />}
                    </span>
                  </div>
                  <p className={`chat-conversacion-ultimo-mensaje${c.ultimo_mensaje_contenido ? '' : ' sin-mensajes'}`}>
                    {c.ultimo_mensaje_contenido
                      ? `${c.ultimo_mensaje_es_propio ? 'Vos: ' : ''}${c.ultimo_mensaje_contenido}`
                      : 'Todavía sin mensajes'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="chat-hilo">
          {!abiertaId ? (
            <div className="chat-vacio">
              <Credencial />
              <h3>
                {conversacionesSinLeer > 0
                  ? <>Tenés <em>{conversacionesSinLeer} {conversacionesSinLeer === 1 ? 'conversación' : 'conversaciones'}</em> sin leer.</>
                  : 'Estás al día.'}
              </h3>
              <p>Elegí una conversación de la lista para seguirla.</p>
            </div>
          ) : cargandoMensajes ? (
            <Cargando texto="Cargando mensajes" />
          ) : (
            <>
              <div className={`chat-hilo-header${abierta ? '' : ' chat-hilo-solo-volver'}`}>
                <button type="button" className="chat-hilo-volver" onClick={onVolver} aria-label="Volver a las conversaciones">
                  <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-left" /></svg>
                </button>
                {abierta && (
                  <>
                    <button
                      type="button"
                      className="chat-hilo-perfil-btn"
                      data-guia="chat-ficha"
                      onClick={() => setFichaAbierta((v) => !v)}
                      aria-expanded={fichaAbierta}
                      title={esEmpresa ? 'Ver ficha del rookee' : 'Ver ficha de la empresa'}
                    >
                      <AvatarChat foto={abierta.otra_parte_foto} nombre={abierta.otra_parte_nombre} logo={!esEmpresa} className="chat-hilo-perfil-avatar" />
                      <span className="chat-hilo-perfil-texto">
                        <span className="chat-hilo-perfil-nombre">{abierta.otra_parte_nombre}</span>
                        {abierta.otra_parte_subtitulo && (
                          <span className="chat-hilo-subtitulo">{formatoSubtitulo(abierta.otra_parte_subtitulo)}</span>
                        )}
                      </span>
                    </button>
                    <div className="chat-hilo-header-acciones">
                      <MenuPuntos
                        etiqueta="Más opciones"
                        opciones={[
                          abierta.ultimo_mensaje_contenido && {
                            texto: 'Marcar como no leído', icono: 'i-eye', onClick: onMarcarNoLeida,
                          },
                          (!abierta.bloqueada || abierta.bloqueada_por_mi) && {
                            texto: abierta.bloqueada ? 'Desbloquear' : 'Bloquear',
                            icono: abierta.bloqueada ? undefined : 'i-ban',
                            onClick: onAlternarBloqueo,
                            disabled: actualizandoBloqueo,
                          },
                          { texto: 'Reportar', icono: 'i-alert', onClick: onReportar },
                        ]}
                      />
                    </div>
                  </>
                )}
              </div>

              {abierta && avisoCierre && <p className="chat-aviso-bloqueada chat-aviso-cierre">{avisoCierre}</p>}
              {abierta && abierta.cerrada && (
                <p className="chat-aviso-bloqueada">
                  {abierta.cerrada_por_mi
                    ? <>Cerraste esta conversación. <button type="button" className="link-btn" onClick={() => onAccionCierre('reabrir')} disabled={procesandoCierre}>Reabrir</button></>
                    : `${esEmpresa ? 'El rookee' : 'La empresa'} ya no sigue en este proceso, así que la conversación quedó cerrada.`}
                </p>
              )}
              {abierta && abierta.bloqueada && (
                <p className="chat-aviso-bloqueada">
                  {abierta.bloqueada_por_mi
                    ? `Bloqueaste esta conversación: ni vos ni ${esEmpresa ? 'el rookee' : 'la empresa'} pueden mandar mensajes nuevos hasta que la desbloquees.`
                    : 'Esta conversación está bloqueada por la otra parte: no se pueden mandar mensajes nuevos.'}
                </p>
              )}

              <div
                className={`chat-mensajes-scroll${editandoA ? ' chat-mensajes-editando' : ''}`}
                ref={scroll}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  pegadoAbajo.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                }}
              >
                {mensajesVista.length === 0 ? (
                  <p className="chat-sin-mensajes">
                    {esEmpresa ? 'Todavía no hay mensajes. Escribí el primero.' : 'Todavía no hay mensajes en esta conversación.'}
                  </p>
                ) : mensajesVista.map((m, i) => {
                  const anterior = mensajesVista[i - 1];
                  const siguiente = mensajesVista[i + 1];
                  const nuevoDia = !anterior || !mismoDia(anterior.fecha_envio, m.fecha_envio);
                  const enEdicion = editandoA && editandoA.id === m.id;
                  return (
                    <React.Fragment key={m.id}>
                      {nuevoDia && <div className="chat-divisor-fecha"><span>{formatDivisor(m.fecha_envio)}</span></div>}
                      <Burbuja
                        mensaje={m}
                        inicioTanda={!mismaTanda(anterior, m)}
                        finTanda={!mismaTanda(m, siguiente)}
                        conTilde={i === idxUltimoPropio}
                        resaltado={resaltadoId === m.id}
                        edicion={enEdicion ? {
                          texto: textoEdicion,
                          onCambio: setTextoEdicion,
                          onGuardar: guardarEdicion,
                          onCancelar: terminarEdicion,
                          guardando: guardandoEdicion,
                          error: errorEdicion,
                        } : null}
                        accionesVisibles={accionesDe === m.id}
                        nombreOtraParte={(abierta && abierta.otra_parte_nombre) || (esEmpresa ? 'El rookee' : 'La empresa')}
                        onEliminar={setMensajeAEliminar}
                        onDescargarAdjunto={onDescargarAdjunto}
                        onResponder={(msg) => { if (editandoA) terminarEdicion(); setRespondiendoA(msg); setAccionesDe(null); }}
                        onEditar={empezarEdicion}
                        onReenviar={(msg) => { setMensajeAReenviar(msg); setAccionesDe(null); }}
                        onIrAMensaje={irAMensaje}
                        onAlternarAcciones={() => {
                          if (!window.matchMedia || !window.matchMedia('(hover: none)').matches) return;
                          setAccionesDe((actual) => (actual === m.id ? null : m.id));
                        }}
                      />
                    </React.Fragment>
                  );
                })}
              </div>

              <FormMensaje
                valor={texto}
                onCambio={onTexto}
                onEnviar={enviar}
                enviando={enviando}
                conversacion={abierta}
                respondiendoA={respondiendoA}
                editando={editandoA}
                onEditarUltimo={editarUltimo}
                nombreOtraParte={(abierta && abierta.otra_parte_nombre) || (esEmpresa ? 'el rookee' : 'la empresa')}
                onCancelarRespuesta={() => setRespondiendoA(null)}
              />
            </>
          )}
        </div>

        {fichaAbierta && abierta && (
          <>
            <div className="chat-ficha-fondo" onClick={() => setFichaAbierta(false)} />
            <FichaChat
              key={abierta.id}
              rol={rol}
              conversacion={abierta}
              formatoSubtitulo={formatoSubtitulo}
              onCerrar={() => setFichaAbierta(false)}
              onVerPerfilCompleto={onVerPerfilCompleto}
              onVerBusqueda={onVerBusqueda}
            />
          </>
        )}
      </div>

      {mensajeAReenviar && (
        <ReenviarMensaje
          rol={rol}
          mensaje={mensajeAReenviar}
          conversaciones={conversaciones}
          onCerrar={() => setMensajeAReenviar(null)}
        />
      )}

      {mensajeAEliminar !== null && (
        <ModalConfirmacion
          titulo="¿Eliminar este mensaje?"
          textoConfirmar="Eliminar"
          textoProcesando="Eliminando..."
          procesando={eliminando}
          peligro
          onConfirmar={async () => {
            setEliminando(true);
            await onEliminarMensaje(mensajeAEliminar);
            setEliminando(false);
            setMensajeAEliminar(null);
          }}
          onCancelar={() => setMensajeAEliminar(null)}
        >
          <p>Se va a eliminar para las dos partes de la conversación.</p>
        </ModalConfirmacion>
      )}
    </div>
  );
}
