import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import ModalConfirmacion from './ModalConfirmacion';
import { pintarResaltados, puntoDeTexto, rangoDeCita, seleccionEnPerfil } from './notasAnclas';
import './NotasCandidato.css';
import { avisarError } from './avisosFlotantes';
import useEquipo from './useEquipo';

// Notas privadas de la empresa sobre un rookee (2026-11-05): "Mis notas" en
// DetalleCandidatoEmpresa.js. Se selecciona un texto del perfil, aparece
// "Comentar" y la nota queda a la derecha, a la altura del texto. Las notas
// sin texto (generales) van arriba; si el rookee cambió el texto comentado, la
// nota pasa a "Este texto cambió" con la cita original.

const TIPOS = [
  { valor: 'favor', texto: 'A favor' },
  { valor: 'contra', texto: 'En contra' },
  { valor: 'neutro', texto: 'Sin marcar' },
];
const SEPARACION = 10;

const mensajeError = (data) => {
  if (typeof data?.detail === 'string') return data.detail;
  if (Array.isArray(data?.detail)) return data.detail.map((d) => d.msg.replace(/^Value error, /, '')).join(' ');
  return 'No se pudo guardar la nota.';
};

async function pedir(url, opciones) {
  const token = localStorage.getItem('token');
  const res = await fetch(`${API_URL}${url}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(mensajeError(data));
  return data;
}

// Estado de las notas de un rookee; vive en la página para que el botón "Mis
// notas" tenga el contador aunque el panel esté cerrado.
export function useNotasCandidato(ofertaId, alumnoId, notasIniciales) {
  const [notas, setNotas] = useState([]);
  useEffect(() => { setNotas(notasIniciales || []); }, [notasIniciales]);

  const crear = useCallback(async (datos) => {
    const nota = await pedir(`/empresas/ofertas/${ofertaId}/candidatos/${alumnoId}/notas`, { method: 'POST', body: JSON.stringify(datos) });
    setNotas((prev) => [...prev, nota]);
    return nota;
  }, [ofertaId, alumnoId]);

  const editar = useCallback(async (id, datos) => {
    const nota = await pedir(`/empresas/notas/${id}`, { method: 'PUT', body: JSON.stringify(datos) });
    setNotas((prev) => prev.map((n) => (n.id === id ? nota : n)));
  }, []);

  const borrar = useCallback(async (id) => {
    await pedir(`/empresas/notas/${id}`, { method: 'DELETE' });
    setNotas((prev) => prev.filter((n) => n.id !== id));
  }, []);

  return { notas, crear, editar, borrar };
}

function SelectorTipo({ valor, onCambiar }) {
  return (
    <div className="selector-pastillas notas-tipos" role="group" aria-label="Tipo de nota">
      {TIPOS.map((t) => (
        <button
          key={t.valor}
          type="button"
          className={valor === t.valor ? `activo notas-tipo-${t.valor}` : ''}
          aria-pressed={valor === t.valor}
          onClick={() => onCambiar(t.valor)}
        >
          {t.texto}
        </button>
      ))}
    </div>
  );
}

// Menciones con @ (Ronda 99): se escribe @ + el principio de un nombre y
// aparece la lista del equipo; al elegir queda "@Nombre Apellido" en el texto.
// Al guardar viajan los ids de los que siguen escritos así.
const sinTildes = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MENCION_EN_CURSO = /(^|\s)@([^\s@]{0,30})$/;

function coincide(persona, consulta) {
  const q = sinTildes(consulta);
  if (!q) return true;
  const nombre = sinTildes(persona.nombre);
  return nombre.startsWith(q) || nombre.split(/\s+/).some((p) => p.startsWith(q));
}

// El texto de una nota con las menciones resaltadas.
export function TextoConMenciones({ texto, menciones }) {
  const nombres = (menciones || []).map((m) => `@${m.nombre}`).filter((n) => texto.includes(n));
  if (!nombres.length) return texto;
  const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patron = new RegExp(`(${[...nombres].sort((a, b) => b.length - a.length).map(escapar).join('|')})`);
  return texto.split(patron).map((p, i) => (nombres.includes(p) ? <span key={i} className="notas-mencion">{p}</span> : p));
}

// Formulario común de crear y editar una nota.
function FormNota({ cita, inicial, onGuardar, onCancelar }) {
  const [texto, setTexto] = useState(inicial?.texto || '');
  const [tipo, setTipo] = useState(inicial?.tipo || 'neutro');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const { personas, varios } = useEquipo();
  const [sugerencia, setSugerencia] = useState(null); // { inicio, fin, consulta }
  const [indice, setIndice] = useState(0);
  const campoRef = useRef(null);

  const candidatos = useMemo(
    () => (sugerencia && varios ? personas.filter((p) => !p.soyYo && coincide(p, sugerencia.consulta)).slice(0, 6) : []),
    [sugerencia, varios, personas],
  );

  const detectar = (valor, cursor) => {
    const m = varios ? MENCION_EN_CURSO.exec(valor.slice(0, cursor)) : null;
    setSugerencia(m ? { inicio: cursor - m[2].length - 1, fin: cursor, consulta: m[2] } : null);
    setIndice(0);
  };

  const elegir = (p) => {
    const insertado = `@${p.nombre} `;
    const nuevo = texto.slice(0, sugerencia.inicio) + insertado + texto.slice(sugerencia.fin);
    const cursor = sugerencia.inicio + insertado.length;
    setTexto(nuevo);
    setSugerencia(null);
    requestAnimationFrame(() => {
      const el = campoRef.current;
      if (el) { el.focus(); el.setSelectionRange(cursor, cursor); }
    });
  };

  const guardar = async () => {
    if (!texto.trim()) { setError('Escribí algo en la nota.'); return; }
    setGuardando(true);
    setError('');
    const conocidas = [...personas, ...(inicial?.menciones || [])];
    const menciones = [...new Set(conocidas.filter((p) => texto.includes(`@${p.nombre}`)).map((p) => p.id))];
    try {
      await onGuardar({ texto, tipo, menciones });
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  const listaAbierta = candidatos.length > 0;
  return (
    <div className="notas-form">
      {cita && <p className="notas-cita">“{cita}”</p>}
      <div className="notas-campo">
        <textarea
          ref={campoRef}
          autoFocus
          rows={3}
          value={texto}
          maxLength={2000}
          aria-label="Tu nota"
          placeholder={varios ? 'Escribí tu nota. Con @ le avisás a alguien de tu equipo.' : 'Escribí tu nota'}
          role={varios ? 'combobox' : undefined}
          aria-expanded={varios ? listaAbierta : undefined}
          aria-controls={listaAbierta ? 'notas-menciones' : undefined}
          aria-activedescendant={listaAbierta ? `notas-mencion-${candidatos[indice]?.id}` : undefined}
          onChange={(e) => { setTexto(e.target.value); detectar(e.target.value, e.target.selectionStart); }}
          onClick={(e) => detectar(e.target.value, e.target.selectionStart)}
          onBlur={() => setTimeout(() => setSugerencia(null), 150)}
          onKeyDown={(e) => {
            if (listaAbierta) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const paso = e.key === 'ArrowDown' ? 1 : -1;
                setIndice((i) => (i + paso + candidatos.length) % candidatos.length);
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); elegir(candidatos[indice]); return; }
              if (e.key === 'Escape') { e.stopPropagation(); setSugerencia(null); return; }
            }
            if (e.key === 'Escape') onCancelar();
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) guardar();
          }}
        />
        {listaAbierta && (
          <ul className="notas-menciones" id="notas-menciones" role="listbox" aria-label="Tu equipo">
            {candidatos.map((p, i) => (
              <li
                key={p.id}
                id={`notas-mencion-${p.id}`}
                role="option"
                aria-selected={i === indice}
                className={i === indice ? 'activa' : ''}
                onMouseDown={(e) => { e.preventDefault(); elegir(p); }}
                onMouseEnter={() => setIndice(i)}
              >
                <span className="notas-mencion-inicial" aria-hidden="true">{(p.nombre || '?')[0].toUpperCase()}</span>
                <span className="notas-mencion-nombre">{p.nombre}</span>
                <span className="notas-mencion-rol">{p.rol === 'administrador' ? 'Administración' : 'Miembro'}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <SelectorTipo valor={tipo} onCambiar={setTipo} />
      {error && <p className="error-message notas-error">{error}</p>}
      <div className="notas-form-acciones">
        <button type="button" className="btn-secundario-outline btn-chico" onClick={onCancelar} disabled={guardando}>Cancelar</button>
        <button type="button" className="btn-primario btn-chico" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
      </div>
    </div>
  );
}

function TarjetaNota({ nota, ofertaId, activa, cambio, onActivar, onEditar, onBorrar }) {
  const [editando, setEditando] = useState(false);

  if (editando) {
    return (
      <FormNota
        cita={nota.cita}
        inicial={nota}
        onCancelar={() => setEditando(false)}
        onGuardar={async (datos) => { await onEditar(nota.id, datos); setEditando(false); }}
      />
    );
  }
  const tipo = TIPOS.find((t) => t.valor === nota.tipo);
  const deOtraOferta = nota.oferta_titulo && String(nota.oferta_id) !== String(ofertaId);
  return (
    <>
      <button type="button" className="notas-cuerpo" onClick={onActivar} aria-pressed={activa}>
        <span className="notas-etiquetas">
          {cambio && <span className="notas-etiqueta notas-tipo-neutro">Este texto cambió</span>}
          {/* Opinión de alguien sin cuenta desde una preselección compartida (Ronda 96). */}
          {nota.autor_externo && <span className="notas-etiqueta notas-etiqueta-borde">Opinión de {nota.autor_externo}</span>}
          {nota.seccion === 'general' && !nota.autor_externo && <span className="notas-etiqueta notas-tipo-neutro">Nota general</span>}
          {nota.tipo !== 'neutro' && <span className={`notas-etiqueta notas-tipo-${nota.tipo}`}>{tipo.texto}</span>}
          {nota.solo_oferta && <span className="notas-etiqueta notas-etiqueta-borde">Solo en esta búsqueda</span>}
          {deOtraOferta && <span className="notas-etiqueta notas-etiqueta-borde">De: {nota.oferta_titulo}</span>}
        </span>
        {nota.cita && (cambio || activa) && <span className="notas-cita">“{nota.cita}”</span>}
        <span className="notas-texto"><TextoConMenciones texto={nota.texto} menciones={nota.menciones} /></span>
      </button>
      <div className="notas-pie">
        <span>
          {/* Quién del equipo la escribió (Ronda 98); sin nombre con una sola persona. */}
          {nota.autor && `${nota.autor.soy_yo ? 'Vos' : nota.autor.nombre} · `}
          {formatFechaDMA(nota.fecha_edicion || nota.fecha_creacion)}{nota.fecha_edicion ? ' (editada)' : ''}
        </span>
        <span>
          {!nota.autor_externo && <button type="button" className="link-btn" onClick={() => setEditando(true)}>Editar</button>}
          <button type="button" className="link-btn" onClick={() => onBorrar(nota)}>Borrar</button>
        </span>
      </div>
    </>
  );
}

// `raizRef`: la tarjeta del perfil, con las secciones `data-nota-seccion`.
// `borrador` / `onBorrador`: la nota que se está escribiendo; lo maneja la
// página porque el nombre del rookee (fuera de este panel) abre una general.
// `versionPerfil`: cambia cuando se vuelve a cargar el perfil.
// `notaInicial`: id de una nota a resaltar al abrir (link del aviso de una mención).
export default function PanelNotas({
  raizRef, ofertaId, notas, crear, editar, borrar, borrador, onBorrador, versionPerfil, notaInicial,
}) {
  const [seleccion, setSeleccion] = useState(null);
  const [posPopover, setPosPopover] = useState(null);
  const [activa, setActiva] = useState(null);
  const [aBorrar, setABorrar] = useState(null);
  const [borrando, setBorrando] = useState(false);
  const listaRef = useRef(null);
  const elementos = useRef(new Map());

  // En un efecto y no al renderizar: la tarjeta del perfil puede montarse junto
  // con este panel, y recién acá su ref ya está disponible.
  const [rangos, setRangos] = useState(() => new Map());
  useLayoutEffect(() => {
    const mapa = new Map();
    notas.forEach((n) => {
      if (n.seccion === 'general') return;
      const r = rangoDeCita(raizRef.current, n);
      if (r) mapa.set(n.id, r);
    });
    setRangos(mapa);
  }, [notas, versionPerfil, raizRef]);

  const ubicadas = useMemo(() => notas.filter((n) => rangos.has(n.id)), [notas, rangos]);
  const generales = useMemo(() => notas.filter((n) => n.seccion === 'general'), [notas]);
  const sinUbicar = useMemo(() => notas.filter((n) => n.seccion !== 'general' && !rangos.has(n.id)), [notas, rangos]);

  // Resaltados del texto.
  useEffect(() => {
    const grupos = { 'nota-favor': [], 'nota-contra': [], 'nota-neutro': [], 'nota-activa': [], 'nota-pendiente': [] };
    ubicadas.forEach((n) => {
      const r = rangos.get(n.id);
      grupos[`nota-${n.tipo}`].push(r);
      if (activa === n.id) grupos['nota-activa'].push(r);
    });
    if (borrador?.rango) grupos['nota-pendiente'].push(borrador.rango);
    pintarResaltados(grupos);
  }, [ubicadas, rangos, activa, borrador]);
  useEffect(() => () => pintarResaltados({}), []);

  // Cada nota va a la altura de su texto; si no entra, se corre hacia abajo.
  const acomodar = useCallback(() => {
    const lista = listaRef.current;
    if (!lista) return;
    const arriba = lista.getBoundingClientRect().top;
    const alturaDe = (rango) => rango.getBoundingClientRect().top - arriba;
    const items = [];
    generales.forEach((n) => items.push({ id: n.id, y: 0, orden: 0 }));
    if (borrador && !borrador.rango) items.push({ id: 'borrador', y: 0, orden: 0 });
    ubicadas.forEach((n) => items.push({ id: n.id, y: alturaDe(rangos.get(n.id)), orden: 1 }));
    if (borrador?.rango) items.push({ id: 'borrador', y: alturaDe(borrador.rango), orden: 1 });
    items.sort((a, b) => a.orden - b.orden || a.y - b.y);
    let y = 0;
    items.forEach((item) => {
      const el = elementos.current.get(item.id);
      if (!el) return;
      y = Math.max(y, item.y);
      el.style.setProperty('--nota-top', `${Math.round(y)}px`);
      y += el.offsetHeight + SEPARACION;
    });
    lista.style.setProperty('--notas-alto', `${Math.round(y)}px`);
  }, [generales, ubicadas, rangos, borrador]);

  useLayoutEffect(() => { acomodar(); });

  // La nota del link del aviso: se activa y se lleva a la vista una sola vez.
  const notaInicialHecha = useRef(false);
  useEffect(() => {
    if (!notaInicial || notaInicialHecha.current) return;
    const nota = notas.find((n) => String(n.id) === String(notaInicial));
    if (!nota) return;
    notaInicialHecha.current = true;
    setActiva(nota.id);
    requestAnimationFrame(() => elementos.current.get(nota.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }, [notaInicial, notas]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observador = new ResizeObserver(() => acomodar());
    if (raizRef.current) observador.observe(raizRef.current);
    if (listaRef.current) observador.observe(listaRef.current);
    elementos.current.forEach((el) => observador.observe(el));
    return () => observador.disconnect();
  }, [acomodar, raizRef]);

  // "Comentar" aparece al terminar de seleccionar (mouse, teclado o touch).
  useEffect(() => {
    let presionado = false;
    let espera = null;
    const evaluar = () => setSeleccion(seleccionEnPerfil(raizRef.current));
    const alBajar = (e) => {
      if (e.target.closest?.('.notas-popover')) return;
      presionado = true;
      setSeleccion(null);
    };
    const alSubir = () => {
      if (!presionado) return;
      presionado = false;
      setTimeout(evaluar, 0);
    };
    const alCambiar = () => {
      if (presionado) return;
      clearTimeout(espera);
      espera = setTimeout(evaluar, 150);
    };
    document.addEventListener('pointerdown', alBajar);
    document.addEventListener('pointerup', alSubir);
    document.addEventListener('pointercancel', alSubir);
    document.addEventListener('selectionchange', alCambiar);
    return () => {
      clearTimeout(espera);
      document.removeEventListener('pointerdown', alBajar);
      document.removeEventListener('pointerup', alSubir);
      document.removeEventListener('pointercancel', alSubir);
      document.removeEventListener('selectionchange', alCambiar);
    };
  }, [raizRef]);

  useEffect(() => {
    if (!seleccion) { setPosPopover(null); return undefined; }
    const ubicar = () => {
      const r = seleccion.rango.getBoundingClientRect();
      const izquierda = Math.max(8, Math.min(window.innerWidth - 110, r.left));
      setPosPopover({ left: izquierda, top: r.top > 56 ? r.top - 44 : r.bottom + 8 });
    };
    ubicar();
    window.addEventListener('scroll', ubicar, true);
    window.addEventListener('resize', ubicar);
    return () => {
      window.removeEventListener('scroll', ubicar, true);
      window.removeEventListener('resize', ubicar);
    };
  }, [seleccion]);

  // Tocar un texto resaltado activa su nota.
  useEffect(() => {
    const raiz = raizRef.current;
    if (!raiz) return undefined;
    const alTocar = (e) => {
      if (!window.getSelection()?.isCollapsed) return;
      const punto = puntoDeTexto(e.clientX, e.clientY);
      if (!punto) return;
      const nota = ubicadas.find((n) => {
        try { return rangos.get(n.id).comparePoint(punto.nodo, punto.offset) === 0; } catch { return false; }
      });
      if (!nota) return;
      setActiva(nota.id);
      elementos.current.get(nota.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    raiz.addEventListener('click', alTocar);
    return () => raiz.removeEventListener('click', alTocar);
  }, [raizRef, ubicadas, rangos]);

  const comentar = () => {
    onBorrador(seleccion);
    setSeleccion(null);
    window.getSelection()?.removeAllRanges();
  };

  const guardarBorrador = async (datos) => {
    const { seccion, cita, prefijo, sufijo } = borrador;
    const nota = await crear({ ...datos, seccion, cita, prefijo, sufijo });
    onBorrador(null);
    setActiva(nota.id);
  };

  const confirmarBorrado = async () => {
    setBorrando(true);
    try {
      await borrar(aBorrar.id);
      setABorrar(null);
    } catch (e) {
      avisarError(e.message);
    } finally {
      setBorrando(false);
    }
  };

  const guardarElemento = (id) => (el) => {
    if (el) elementos.current.set(id, el);
    else elementos.current.delete(id);
  };

  const claseItem = (id) => `notas-item${activa === id ? ' notas-item-activa' : ''}`;
  const tarjeta = (nota, cambio = false) => (
    <TarjetaNota
      nota={nota}
      ofertaId={ofertaId}
      activa={activa === nota.id}
      cambio={cambio}
      onActivar={() => setActiva(nota.id)}
      onEditar={editar}
      onBorrar={setABorrar}
    />
  );

  return (
    <aside className="notas-panel" aria-label="Mis notas">
      <div className="notas-encabezado">
        <h3>Mis notas</h3>
        <p>Solo las ve tu empresa. Seleccioná un texto para comentarlo, o tocá el nombre para una nota general.</p>
      </div>

      <div className="notas-lista" ref={listaRef}>
        {generales.map((n) => <div key={n.id} ref={guardarElemento(n.id)} className={claseItem(n.id)}>{tarjeta(n)}</div>)}
        {ubicadas.map((n) => <div key={n.id} ref={guardarElemento(n.id)} className={claseItem(n.id)}>{tarjeta(n)}</div>)}
        {borrador && (
          <div ref={guardarElemento('borrador')} className="notas-item notas-item-activa">
            <FormNota
              key={borrador.cita || 'general'}
              cita={borrador.cita}
              onCancelar={() => onBorrador(null)}
              onGuardar={guardarBorrador}
            />
          </div>
        )}
      </div>

      {sinUbicar.length > 0 && (
        <div className="notas-sin-ubicar">
          {sinUbicar.map((n) => <div key={n.id} className={`${claseItem(n.id)} notas-item-cambio`}>{tarjeta(n, true)}</div>)}
        </div>
      )}

      {notas.length === 0 && !borrador && (
        <p className="notas-vacio">Todavía no tomaste notas sobre este rookee.</p>
      )}

      {seleccion && posPopover && !borrador && (
        <button
          type="button"
          className="btn-primario btn-chico notas-popover"
          style={posPopover}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={comentar}
        >
          Comentar
        </button>
      )}

      {aBorrar && (
        <ModalConfirmacion
          titulo="¿Borrar esta nota?"
          textoConfirmar="Borrar nota"
          textoProcesando="Borrando..."
          procesando={borrando}
          peligro
          onConfirmar={confirmarBorrado}
          onCancelar={() => setABorrar(null)}
        >
          No se puede deshacer.
        </ModalConfirmacion>
      )}
    </aside>
  );
}
