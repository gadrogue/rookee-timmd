import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Guia from './Guia';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import Cargando from './Cargando';
import ModalConfirmacion from './ModalConfirmacion';
import { pedirSalida, useGuardiaSalida } from './salidaSinGuardar';
import './MiCV.css';
import { ERROR_CONEXION } from './textos';

// Pestaña "Mi CV" del rookee — rediseño de las Rondas 68 y 69 (2026-11-04,
// boceto aprobado por Gonzalo: https://claude.ai/artifact/3uUhmFRKNjKUWbqwZtrMe3).
//  - Lo guardado es la versión GUARDADA de cada CV. Todo lo que el rookee
//    toca queda en un borrador local (`borrador`), que se ve en la vista
//    previa (POST /alumnos/cv-generado/vista-previa, no guarda nada) y recién
//    se guarda con "Guardar cambios" (POST .../aplicar), que suma una versión
//    al historial del CV. "Descartar cambios" vuelve a lo guardado, y las
//    flechas deshacen / rehacen de a un paso.
//  - Todas las secciones son texto: el del perfil ("Mi texto"), el de la IA o
//    uno editado por el rookee ("Editada"), que se escribe en la tarjeta de
//    la sección o directo sobre la hoja de la vista previa (los bloques de
//    texto del iframe son contenteditable). Editar el CV nunca toca el perfil.
//  - Historial: "Ver" muestra una versión vieja sin tocar el borrador y
//    "Restaurar" la carga como borrador.
//  - Vista previa fija a la derecha, con la hoja a todo el ancho, barras de
//    scroll propias, zoom (barrita + botones) y ajuste automático a una hoja.
// La forma del borrador es la misma que BorradorCV en app/schemas/alumnos.py.

const PAGINA_ANCHO = 794;
const PAGINA_ALTO = 1123;

// Todas las secciones, en el orden en que se muestran en "Contenido". Títulos
// iguales a TITULOS_SECCION de cv_render.py. `entradas`: el texto va por
// entradas (título en la primera línea, línea en blanco entre entradas).
const SECCIONES = [
  { clave: 'presentacion_personal', titulo: 'Presentación' },
  { clave: 'educacion_estructurada', titulo: 'Educación', ayuda: 'Primera línea: la carrera. Debajo, el resto de los datos.' },
  { clave: 'experiencia_laboral', titulo: 'Experiencia laboral', entradas: true },
  { clave: 'educacion', titulo: 'Formación complementaria', entradas: true },
  { clave: 'proyectos_destacados', titulo: 'Proyectos destacados' },
  { clave: 'otras_experiencias', titulo: 'Otras experiencias', entradas: true },
  { clave: 'habilidades', titulo: 'Habilidades', ayuda: 'Una habilidad por línea.' },
  { clave: 'idiomas', titulo: 'Idiomas', ayuda: 'Un idioma por línea (por ejemplo: Inglés — Avanzado).' },
  { clave: 'intereses', titulo: 'Intereses', ayuda: 'Uno por línea (por ejemplo: Fotografía: retratos en blanco y negro).' },
];
const CLAVES = SECCIONES.map((s) => s.clave);
const TITULO = Object.fromEntries(SECCIONES.map((s) => [s.clave, s.titulo]));
const POR_BLOQUES = new Set(['experiencia_laboral', 'educacion', 'otras_experiencias', 'educacion_estructurada']);

const COLORES = [
  { hex: '#16406b', nombre: 'Azul marino' },
  { hex: '#2f6ba0', nombre: 'Azul' },
  { hex: '#1f7a6d', nombre: 'Verde petróleo' },
  { hex: '#3f7d4e', nombre: 'Verde' },
  { hex: '#8a6a4f', nombre: 'Tostado' },
  { hex: '#b4532a', nombre: 'Terracota' },
  { hex: '#a23b5c', nombre: 'Bordó' },
  { hex: '#6b4fa0', nombre: 'Violeta' },
  { hex: '#3d4652', nombre: 'Grafito' },
  { hex: '#14181f', nombre: 'Negro' },
];
const FONDOS = [
  { hex: '#1f2f3d', nombre: 'Pizarra' },
  { hex: '#16406b', nombre: 'Azul marino' },
  { hex: '#0e2f52', nombre: 'Azul noche' },
  { hex: '#1f3b34', nombre: 'Verde bosque' },
  { hex: '#3b2a35', nombre: 'Ciruela' },
  { hex: '#2b2620', nombre: 'Café' },
  { hex: '#14181f', nombre: 'Negro' },
];

// Variable CSS del bloque de fondo de cada plantilla (las que no tienen
// fondo personalizable no aparecen) — ver el HTML de cada plantilla en la
// tabla plantillas_cv (migrar_ronda69.py).
const VAR_FONDO_POR_PLANTILLA = {
  sidebar: '--side-bg',
  corporativo: '--fondo-oscuro',
};

const ETIQUETA_MODO = { original: 'Mi texto', ia: 'Versión IA', retocado: 'Editada' };
const HEX = /^#[0-9a-fA-F]{6}$/;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2;
const MAX_PASOS = 60;

// Ajuste automático a una hoja: MISMA cuenta que SCRIPT_AJUSTE en
// app/services/cv_render.py (la que usa el PDF). Las plantillas escriben la
// letra como calc(Npx * var(--ft)) y los espacios como calc(Npx * var(--fe)).
const AJUSTE_MIN = 0.82;
const AJUSTE_MAX = 1.12;
function ajustarAUnaHoja(doc) {
  const pagina = doc?.querySelector('.page');
  if (!pagina) return;
  const raiz = doc.documentElement;
  const fijar = (f) => {
    raiz.style.setProperty('--ft', String(f));
    raiz.style.setProperty('--fe', String(f >= 1 ? 1 + (f - 1) * 3 : 1 + (f - 1) * 2));
  };
  pagina.style.minHeight = '0px';
  const entra = (f) => { fijar(f); return pagina.scrollHeight <= PAGINA_ALTO; };
  const buscar = (lo, hi, inicial) => {
    let mejor = inicial;
    for (let i = 0; i < 7; i += 1) {
      const m = (lo + hi) / 2;
      if (entra(m)) { mejor = m; lo = m; } else { hi = m; }
    }
    return mejor;
  };
  let mejor;
  if (entra(1)) mejor = buscar(1, AJUSTE_MAX, 1);
  else if (!entra(AJUSTE_MIN)) mejor = 1;
  else mejor = buscar(AJUSTE_MIN, 1, AJUSTE_MIN);
  fijar(mejor);
  pagina.style.minHeight = '';
}

// Estilos que se suman a la hoja de la vista previa para que se note qué se
// puede editar (no cambian el tamaño de nada: solo sombras).
const ESTILO_EDICION = `
.cv-contenido[contenteditable]{cursor:text;border-radius:3px;outline:none;transition:box-shadow .15s;}
.cv-contenido[contenteditable]:hover{box-shadow:0 0 0 2px rgba(47,107,160,.35);}
.cv-contenido[contenteditable]:focus{box-shadow:0 0 0 2px #2f6ba0;}
`;

// Texto de un bloque editado sobre la hoja, con el mismo formato que usa el
// backend para armarlo (ver cv_render.py): entradas separadas por línea en
// blanco, una línea por renglón o viñeta.
function textoDeBloque(el, clave) {
  const lineas = (t) => (t || '').replace(/ /g, ' ').split('\n').map((l) => l.trim()).filter(Boolean);
  const hijos = Array.from(el.children);
  if (POR_BLOQUES.has(clave) && hijos.length) {
    // Las entradas sin descripción van juntas en una lista (.cv-entradas-simples):
    // cada viñeta es una entrada propia.
    const bloques = hijos.flatMap((h) => (h.classList.contains('cv-entradas-simples') ? Array.from(h.children) : [h]));
    return bloques.map((h) => lineas(h.innerText).join('\n')).filter(Boolean).join('\n\n');
  }
  return lineas(el.innerText).join('\n');
}

function mensajeError(data) {
  if (!data) return ERROR_CONEXION;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail) && data.detail[0]?.msg) return data.detail[0].msg.replace(/^Value error, /, '');
  return 'Algo salió mal. Probá de nuevo.';
}

async function pedir(ruta, { metodo = 'GET', cuerpo, texto = false } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${localStorage.getItem('token')}`,
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new Error(ERROR_CONEXION);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const error = new Error(mensajeError(data));
    error.status = res.status;
    throw error;
  }
  if (res.status === 204) return null;
  return texto ? res.text() : res.json();
}

const qsCv = (id) => (id != null ? `?cv_id=${id}` : '');

// Borrador con todos los campos concretos: color/letra/fondo en null pasan
// al default de la plantilla, así comparar "lo guardado" con el borrador no
// marca cambios que no son. Una sección "Editada" puede quedar vacía (no se
// muestra en el CV); una "Versión IA" sin texto vuelve a "Mi texto".
function completar(b, plantillas) {
  const p = plantillas.find((x) => x.id === b.plantilla);
  const secciones = {};
  CLAVES.forEach((k) => {
    const s = (b.secciones || {})[k] || {};
    let modo = ETIQUETA_MODO[s.modo] ? s.modo : 'original';
    if (modo === 'ia' && !s.texto) modo = 'original';
    secciones[k] = { modo, texto: modo === 'original' ? null : (s.texto || '') };
  });
  return {
    plantilla: b.plantilla,
    color_acento: (b.color_acento || p?.color_default || '#2f6ba0').toLowerCase(),
    fuente_id: b.fuente_id || p?.fuente_default || null,
    color_fondo: (b.color_fondo || p?.fondo_default || '').toLowerCase() || null,
    orden_secciones: (b.orden_secciones || []).map(({ clave, columna }) => ({ clave, columna })),
    secciones_ocultas: [...(b.secciones_ocultas || [])].sort(),
    secciones,
  };
}

function borradorDeCV(cv) {
  return {
    plantilla: cv.plantilla,
    color_acento: cv.color_acento,
    fuente_id: cv.fuente_id,
    color_fondo: cv.color_fondo,
    orden_secciones: cv.orden_secciones,
    secciones_ocultas: cv.secciones_ocultas,
    secciones: Object.fromEntries(cv.secciones.map((s) => [s.clave_seccion, { modo: s.modo, texto: s.texto }])),
  };
}

// "Lora + Inter (clásica y moderna)" -> ["Lora + Inter", "clásica y moderna"]
function partirNombreFuente(nombre) {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(nombre || '');
  return m ? [m[1], m[2]] : [nombre || '', ''];
}

function esColorClaro(hex) {
  if (!HEX.test(hex || '')) return false;
  const c = hex.slice(1);
  const lum = (0.299 * parseInt(c.slice(0, 2), 16) + 0.587 * parseInt(c.slice(2, 4), 16) + 0.114 * parseInt(c.slice(4, 6), 16)) / 255;
  return lum > 0.62;
}

// Texto que muestra hoy una sección ("Mi texto" sale del perfil).
const textoSeccion = (s, original) => (s.modo === 'original' ? original || '' : s.texto || '');

function Interruptor({ encendido, onCambiar, etiqueta }) {
  return (
    <button type="button" role="switch" aria-checked={encendido} aria-label={etiqueta} className="micv-switch-btn" onClick={onCambiar}>
      <span className="micv-switch-texto">{encendido ? 'Incluida' : 'Sacada'}</span>
      <span className={`micv-switch${encendido ? ' encendido' : ''}`}><span className="micv-switch-perilla" /></span>
    </button>
  );
}

function Paleta({ colores, valor, onElegir, etiquetaOtro }) {
  const valorMin = (valor || '').toLowerCase();
  return (
    <div className="micv-paleta">
      {colores.map((c) => (
        <button
          key={c.hex}
          type="button"
          className={`micv-color${valorMin === c.hex ? ' seleccionado' : ''}`}
          style={{ background: c.hex }}
          title={c.nombre}
          aria-label={c.nombre}
          aria-pressed={valorMin === c.hex}
          onClick={() => onElegir(c.hex)}
        />
      ))}
      <label className="micv-color-otro">
        <input type="color" value={HEX.test(valor || '') ? valor : '#2f6ba0'} onChange={(e) => onElegir(e.target.value.toLowerCase(), 'color-otro')} />
        {etiquetaOtro}
      </label>
    </div>
  );
}

// Textarea que crece con su contenido.
function TextoEditable({ valor, onCambiar, etiqueta, placeholder }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [valor]);
  return (
    <textarea
      ref={ref}
      className="micv-texto micv-texto-editable"
      value={valor}
      onChange={(e) => onCambiar(e.target.value)}
      aria-label={etiqueta}
      placeholder={placeholder}
      rows={3}
      maxLength={10000}
    />
  );
}

export default function MiCV({ alumno, onIrAPerfil }) {
  const [plantillas, setPlantillas] = useState([]);
  const [fuentes, setFuentes] = useState([]);
  const [listaCV, setListaCV] = useState([]);
  const [cvId, setCvId] = useState(null);
  const [aplicado, setAplicado] = useState(null);
  const [borrador, setBorradorEstado] = useState(null);
  const [versiones, setVersiones] = useState([]);
  const [textosOriginales, setTextosOriginales] = useState({});
  // Textos de IA y editados ya obtenidos en esta visita, para poder volver a
  // elegirlos sin pedírselos otra vez a la IA.
  const [textosIA, setTextosIA] = useState({});
  const [retocados, setRetocados] = useState({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  // Deshacer / rehacer: pilas de borradores anteriores y siguientes.
  const [historia, setHistoria] = useState({ pasado: [], futuro: [] });
  const borradorRef = useRef(null);
  const ultimoGrupo = useRef({ grupo: null, t: 0 });

  const [tab, setTab] = useState('diseno');
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [viendoNum, setViendoNum] = useState(null);
  const [ordenAbierto, setOrdenAbierto] = useState(false);
  const [dragClave, setDragClave] = useState(null);

  const [generandoIA, setGenerandoIA] = useState(null);
  const [pidiendo, setPidiendo] = useState(null);
  const [pedidos, setPedidos] = useState({});
  // Acción abierta en una tarjeta de "Contenido": { clave, tipo: 'editar' | 'ia', texto }.
  const [accion, setAccion] = useState(null);
  const [avisosSeccion, setAvisosSeccion] = useState({});

  const [guardando, setGuardando] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const [aviso, setAviso] = useState(null); // { texto, tipo: 'ok' | 'error' }

  const [renombrando, setRenombrando] = useState(false);
  const [nombreForm, setNombreForm] = useState('');
  const [creandoCV, setCreandoCV] = useState(false);

  const [vistaHtml, setVistaHtml] = useState('');
  const [errorVista, setErrorVista] = useState('');
  const [miniaturas, setMiniaturas] = useState({});
  const [alturaHoja, setAlturaHoja] = useState(PAGINA_ALTO);
  const [anchoArea, setAnchoArea] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [layoutPreview, setLayoutPreview] = useState({ top: 0, alto: 0 });

  const iframeRef = useRef(null);
  const areaRef = useRef(null);
  const columnaRef = useRef(null);
  const avisoTimer = useRef(null);
  // Edición sobre la hoja: mientras el rookee escribe en el iframe no se
  // recarga la vista previa (se guarda el HTML nuevo y se aplica al salir).
  const editandoEnHoja = useRef(false);
  const htmlPendiente = useRef(null);
  const confirmarEdicionRef = useRef(() => {});

  const avisar = useCallback((texto, tipo = 'ok') => {
    setAviso({ texto, tipo });
    clearTimeout(avisoTimer.current);
    avisoTimer.current = setTimeout(() => setAviso(null), 5000);
  }, []);
  useEffect(() => () => clearTimeout(avisoTimer.current), []);

  // --- Borrador + deshacer/rehacer ----------------------------------------
  // `grupo`: cambios seguidos del mismo grupo (tipear en una sección, mover
  // el selector de color) cuentan como un solo paso para deshacer.
  // El borrador y las pilas viven en refs (la verdad) y se copian al estado
  // para dibujar; así deshacer nunca corre dos veces aunque React repita un
  // updater en modo desarrollo.
  const historiaRef = useRef({ pasado: [], futuro: [] });
  const publicar = useCallback((b) => {
    borradorRef.current = b;
    setBorradorEstado(b);
    setHistoria({ ...historiaRef.current });
  }, []);

  const fijarBorrador = useCallback((siguiente, grupo = null) => {
    const anterior = borradorRef.current;
    if (!siguiente || siguiente === anterior) return;
    const ahora = Date.now();
    const mismoPaso = grupo && ultimoGrupo.current.grupo === grupo && ahora - ultimoGrupo.current.t < 1500;
    ultimoGrupo.current = { grupo, t: ahora };
    const h = historiaRef.current;
    historiaRef.current = {
      pasado: anterior && !mismoPaso ? [...h.pasado, anterior].slice(-MAX_PASOS) : h.pasado,
      futuro: [],
    };
    publicar(siguiente);
  }, [publicar]);

  const reiniciarBorrador = useCallback((b) => {
    ultimoGrupo.current = { grupo: null, t: 0 };
    historiaRef.current = { pasado: [], futuro: [] };
    publicar(b);
  }, [publicar]);

  const deshacer = useCallback(() => {
    const h = historiaRef.current;
    if (!h.pasado.length) return;
    const previo = h.pasado[h.pasado.length - 1];
    historiaRef.current = { pasado: h.pasado.slice(0, -1), futuro: [borradorRef.current, ...h.futuro] };
    ultimoGrupo.current = { grupo: null, t: 0 };
    setViendoNum(null);
    publicar(previo);
  }, [publicar]);

  const rehacer = useCallback(() => {
    const h = historiaRef.current;
    if (!h.futuro.length) return;
    const siguiente = h.futuro[0];
    historiaRef.current = { pasado: [...h.pasado, borradorRef.current], futuro: h.futuro.slice(1) };
    ultimoGrupo.current = { grupo: null, t: 0 };
    setViendoNum(null);
    publicar(siguiente);
  }, [publicar]);

  // Carga un CV puntual (lo guardado + su historial) y arma el borrador.
  const cargarEstadoCV = useCallback((cv, listaPlantillas, { conservarCaches = false } = {}) => {
    const b = completar(borradorDeCV(cv), listaPlantillas);
    setCvId(cv.id);
    setAplicado(b);
    if (conservarCaches) {
      borradorRef.current = b;
      setBorradorEstado(b);
    } else {
      reiniciarBorrador(b);
    }
    setTextosOriginales(Object.fromEntries(cv.secciones.map((s) => [s.clave_seccion, s.texto_original])));
    const ia = {};
    const ret = {};
    cv.secciones.forEach((s) => {
      if (s.modo === 'ia' && s.texto) ia[s.clave_seccion] = s.texto;
      if (s.modo === 'retocado') ret[s.clave_seccion] = s.texto || '';
    });
    setTextosIA((prev) => (conservarCaches ? { ...prev, ...ia } : ia));
    setRetocados((prev) => (conservarCaches ? { ...prev, ...ret } : ret));
    if (!conservarCaches) {
      setAccion(null);
      setPedidos({});
      setAvisosSeccion({});
      setHistorialAbierto(false);
    }
    setViendoNum(null);
  }, [reiniciarBorrador]);

  const abrirCV = useCallback(async (id, listaPlantillas) => {
    const cv = await pedir(`/alumnos/cv-generado${qsCv(id)}`);
    const vs = await pedir(`/alumnos/cv-generado/versiones${qsCv(cv.id)}`);
    cargarEstadoCV(cv, listaPlantillas);
    setVersiones(vs);
    setZoom(1);
  }, [cargarEstadoCV]);

  useEffect(() => {
    (async () => {
      try {
        const [pl, fu, lista] = await Promise.all([
          pedir('/alumnos/cv-generado/plantillas'),
          pedir('/alumnos/cv-generado/fuentes'),
          pedir('/alumnos/cv-generado/lista'),
        ]);
        setPlantillas(pl);
        setFuentes(fu);
        setListaCV(lista);
        await abrirCV(lista[0]?.id ?? null, pl);
      } catch (e) {
        setError(e.message);
      } finally {
        setCargando(false);
      }
    })();
  }, [abrirCV]);

  // Las tipografías del selector se muestran escritas en su propia letra.
  useEffect(() => {
    if (!fuentes.length) return undefined;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${fuentes.map((f) => `family=${f.google_fonts}`).join('&')}&display=swap`;
    document.head.appendChild(link);
    return () => link.remove();
  }, [fuentes]);

  const hayCambios = useMemo(
    () => !!aplicado && !!borrador && JSON.stringify(aplicado) !== JSON.stringify(borrador),
    [aplicado, borrador],
  );

  // Salir con cambios sin guardar (ir a otra sección, "Salir", cerrar la
  // pestaña) pregunta con el cartel común de salidaSinGuardar.js. La
  // declaración va más abajo, después de guardar() y descartar().

  // Ctrl+Z / Ctrl+Y (o Ctrl+Shift+Z) fuera de un campo de texto.
  useEffect(() => {
    const alTeclear = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const tecla = e.key.toLowerCase();
      if (tecla === 'z' && !e.shiftKey) {
        e.preventDefault();
        deshacer();
      } else if (tecla === 'y' || (tecla === 'z' && e.shiftKey)) {
        e.preventDefault();
        rehacer();
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [deshacer, rehacer]);

  const versionVista = viendoNum != null ? versiones.find((v) => v.numero === viendoNum) : null;
  const borradorVista = useMemo(
    () => (versionVista ? completar(versionVista.borrador, plantillas) : borrador),
    [versionVista, borrador, plantillas],
  );
  const plantillaVista = plantillas.find((p) => p.id === borradorVista?.plantilla);
  const plantillaBorrador = plantillas.find((p) => p.id === borrador?.plantilla);

  // --- Cambios al borrador ---------------------------------------------
  const cambiarBorrador = (cambio, grupo) => {
    setViendoNum(null);
    fijarBorrador({ ...borradorRef.current, ...cambio }, grupo);
  };
  const cambiarSeccion = (clave, valor, grupo) => {
    setViendoNum(null);
    const actual = borradorRef.current;
    fijarBorrador({ ...actual, secciones: { ...actual.secciones, [clave]: valor } }, grupo);
  };
  const alternarIncluida = (clave) => {
    const ocultas = borradorRef.current.secciones_ocultas;
    cambiarBorrador({
      secciones_ocultas: ocultas.includes(clave) ? ocultas.filter((c) => c !== clave) : [...ocultas, clave].sort(),
    });
  };
  const avisoSeccion = (clave, texto) => setAvisosSeccion((prev) => ({ ...prev, [clave]: texto }));

  // Texto escrito por el rookee (en la tarjeta o sobre la hoja).
  const editarTexto = (clave, texto, grupo = `texto:${clave}`) => {
    setRetocados((prev) => ({ ...prev, [clave]: texto }));
    cambiarSeccion(clave, { modo: 'retocado', texto }, grupo);
  };

  confirmarEdicionRef.current = (clave, texto) => {
    const s = borradorRef.current?.secciones[clave];
    if (!s || (s.modo !== 'original' && texto === s.texto)) return;
    editarTexto(clave, texto, null);
  };

  // Al pasar de una plantilla de dos columnas a una de una sola, el orden
  // queda como una lista única (primero la columna izquierda, después la
  // derecha). Al volver a dos columnas, la primera mitad de las secciones
  // incluidas va a la izquierda y el resto a la derecha.
  const ordenParaPlantilla = (orden, ocultas, de, a) => {
    const unaDe = de && de.columnas === false;
    const unaA = a.columnas === false;
    if (!unaDe && unaA) {
      return [...orden.filter((b) => b.columna === 'izquierda'), ...orden.filter((b) => b.columna !== 'izquierda')];
    }
    if (unaDe && !unaA) {
      const incluidas = orden.filter((b) => !ocultas.includes(b.clave));
      const mitad = Math.ceil(incluidas.length / 2);
      const izquierda = new Set(incluidas.slice(0, mitad).map((b) => b.clave));
      return orden.map((b) => (ocultas.includes(b.clave) ? b : { ...b, columna: izquierda.has(b.clave) ? 'izquierda' : 'derecha' }));
    }
    return orden;
  };

  const elegirPlantilla = (p) => {
    if (p.id === borrador.plantilla) return;
    cambiarBorrador({
      plantilla: p.id,
      orden_secciones: ordenParaPlantilla(borrador.orden_secciones, borrador.secciones_ocultas, plantillaBorrador, p),
      color_acento: (p.color_default || '').toLowerCase(),
      fuente_id: p.fuente_default,
      color_fondo: (p.fondo_default || '').toLowerCase() || null,
    });
  };
  const restablecerDiseno = () => {
    if (!plantillaBorrador) return;
    cambiarBorrador({
      color_acento: plantillaBorrador.color_default.toLowerCase(),
      fuente_id: plantillaBorrador.fuente_default,
      color_fondo: (plantillaBorrador.fondo_default || '').toLowerCase() || null,
    });
  };

  const elegirModo = async (clave, modo) => {
    avisoSeccion(clave, '');
    setAccion((ac) => (ac?.clave === clave ? null : ac));
    if (modo === 'original') {
      cambiarSeccion(clave, { modo: 'original', texto: null });
      return;
    }
    if (modo === 'retocado') {
      if (clave in retocados) cambiarSeccion(clave, { modo: 'retocado', texto: retocados[clave] });
      return;
    }
    if (textosIA[clave]) {
      cambiarSeccion(clave, { modo: 'ia', texto: textosIA[clave] });
      return;
    }
    setGenerandoIA(clave);
    try {
      const r = await pedir(`/alumnos/cv-generado/secciones/${clave}/redaccion-ia`, { metodo: 'POST' });
      if (r.advertencia || !r.texto) {
        avisoSeccion(clave, r.advertencia || 'La IA no pudo redactar esta sección.');
        return;
      }
      setTextosIA((prev) => ({ ...prev, [clave]: r.texto }));
      cambiarSeccion(clave, { modo: 'ia', texto: r.texto });
    } catch (e) {
      avisoSeccion(clave, e.message);
    } finally {
      setGenerandoIA(null);
    }
  };

  // "Cambio con IA": la IA reescribe el texto que se ve hoy según el pedido
  // y el resultado va directo al CV (se puede deshacer con la flecha).
  const aplicarCambioIA = async (clave) => {
    const instruccion = (pedidos[clave] || '').trim();
    if (!instruccion) {
      avisoSeccion(clave, 'Escribí qué querés cambiar (por ejemplo: "más corta").');
      return;
    }
    avisoSeccion(clave, '');
    setPidiendo(clave);
    try {
      const textoActual = textoSeccion(borradorRef.current.secciones[clave], textosOriginales[clave]);
      const r = await pedir(`/alumnos/cv-generado/secciones/${clave}/propuesta`, {
        metodo: 'POST',
        cuerpo: { texto_actual: textoActual, instruccion },
      });
      if (r.advertencia) {
        avisoSeccion(clave, r.advertencia);
        return;
      }
      editarTexto(clave, r.texto, null);
      setPedidos((prev) => ({ ...prev, [clave]: '' }));
      setAccion(null);
    } catch (e) {
      avisoSeccion(clave, e.message);
    } finally {
      setPidiendo(null);
    }
  };

  // "Editar": el texto se edita en una copia y recién se aplica al CV con
  // "Guardar" (en la hoja, en cambio, se edita en vivo).
  const abrirAccion = (clave, tipo) => {
    avisoSeccion(clave, '');
    const s = borradorRef.current.secciones[clave];
    setAccion({ clave, tipo, texto: tipo === 'editar' ? textoSeccion(s, textosOriginales[clave]) : '' });
  };
  const guardarEdicion = () => {
    if (!accion) return;
    const s = borradorRef.current.secciones[accion.clave];
    if (accion.texto !== textoSeccion(s, textosOriginales[accion.clave])) editarTexto(accion.clave, accion.texto, null);
    setAccion(null);
  };

  // Orden de las secciones: arrastrar entre las dos columnas (o dentro de la
  // única columna, con columna = null: ahí la columna de cada sección no cambia).
  const soltarEn = (e, columna, indice) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragClave) return;
    const arrastrada = borrador.orden_secciones.find((b) => b.clave === dragClave);
    const resto = borrador.orden_secciones.filter((b) => b.clave !== dragClave);
    const ocultas = borrador.secciones_ocultas;
    let vistos = 0;
    let posicion = resto.length;
    for (let i = 0; i < resto.length; i += 1) {
      const cuenta = !ocultas.includes(resto[i].clave) && (!columna || resto[i].columna === columna);
      if (cuenta) {
        if (vistos === indice) {
          posicion = i;
          break;
        }
        vistos += 1;
      }
    }
    setDragClave(null);
    const movida = { clave: dragClave, columna: columna || arrastrada?.columna || 'izquierda' };
    cambiarBorrador({ orden_secciones: [...resto.slice(0, posicion), movida, ...resto.slice(posicion)] });
  };

  // --- Vista previa -----------------------------------------------------
  // El HTML se pide de nuevo solo cuando cambia la estructura o el texto;
  // color, letra y fondo se aplican en vivo sobre el mismo HTML (variables
  // CSS), sin esperar al servidor.
  const claveEstructura = borradorVista
    ? JSON.stringify([cvId, borradorVista.plantilla, borradorVista.orden_secciones, borradorVista.secciones_ocultas, borradorVista.secciones])
    : '';
  useEffect(() => {
    if (!borradorVista) return undefined;
    const t = setTimeout(async () => {
      try {
        const html = await pedir('/alumnos/cv-generado/vista-previa', { metodo: 'POST', cuerpo: borradorVista, texto: true });
        if (editandoEnHoja.current) htmlPendiente.current = html;
        else setVistaHtml(html);
        setErrorVista('');
      } catch (e) {
        setErrorVista(e.message);
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveEstructura]);

  const medirHoja = () => {
    const doc = iframeRef.current?.contentDocument;
    const pagina = doc?.querySelector('.page');
    if (!pagina) return;
    const alto = Math.max(PAGINA_ALTO, Math.ceil(pagina.scrollHeight));
    setAlturaHoja((prev) => (Math.abs(prev - alto) > 2 ? alto : prev));
  };

  const ajustarYMedir = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const correr = () => {
      ajustarAUnaHoja(doc);
      medirHoja();
    };
    correr();
    // Cuando terminan de cargar las letras el alto cambia: se vuelve a ajustar.
    doc.fonts?.ready.then(correr).catch(() => {});
  };

  const aplicarVariables = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc?.documentElement || !borradorVista) return;
    const estilo = doc.documentElement.style;
    if (HEX.test(borradorVista.color_acento || '')) estilo.setProperty('--accent', borradorVista.color_acento);
    const fuente = fuentes.find((f) => f.id === borradorVista.fuente_id);
    if (fuente?.css_stack) estilo.setProperty('--font-stack', fuente.css_stack);
    if (fuente) estilo.setProperty('--font-titulos', fuente.css_stack_titulos || fuente.css_stack);
    const varFondo = VAR_FONDO_POR_PLANTILLA[borradorVista.plantilla];
    if (varFondo && HEX.test(borradorVista.color_fondo || '')) estilo.setProperty(varFondo, borradorVista.color_fondo);
    // Cambiar la letra cambia el alto: se vuelve a ajustar a una hoja.
    setTimeout(ajustarYMedir, 40);
  };

  // Vuelve editables los bloques de texto de la hoja.
  const prepararEdicion = (doc) => {
    if (!doc?.body || versionVista) return;
    const estilo = doc.createElement('style');
    estilo.textContent = ESTILO_EDICION;
    doc.head.appendChild(estilo);
    doc.querySelectorAll('.cv-contenido[data-clave]').forEach((el) => {
      el.setAttribute('contenteditable', 'plaintext-only');
      if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
      el.setAttribute('spellcheck', 'true');
      el.setAttribute('title', 'Hacé clic para editar este texto (solo cambia en este CV)');
    });
    const confirmar = (el) => {
      if (!el || el.dataset.sucio !== '1') return;
      el.dataset.sucio = '';
      confirmarEdicionRef.current(el.dataset.clave, textoDeBloque(el, el.dataset.clave));
    };
    const salirDeEdicion = () => {
      setTimeout(() => {
        const activo = doc.activeElement;
        if (activo && activo.isContentEditable && doc.hasFocus()) return;
        editandoEnHoja.current = false;
        if (htmlPendiente.current) {
          const html = htmlPendiente.current;
          htmlPendiente.current = null;
          setVistaHtml(html);
        }
      }, 0);
    };
    doc.addEventListener('focusin', (e) => {
      if (e.target?.dataset?.clave) editandoEnHoja.current = true;
    });
    doc.addEventListener('input', (e) => {
      const el = e.target?.closest?.('.cv-contenido[data-clave]');
      if (el) {
        el.dataset.sucio = '1';
        // Mientras se escribe, la hoja puede crecer: se re-mide sin reajustar.
        medirHoja();
      }
    });
    doc.addEventListener('focusout', (e) => {
      confirmar(e.target?.closest?.('.cv-contenido[data-clave]'));
      salirDeEdicion();
    });
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') e.target?.blur?.();
    });
    doc.defaultView?.addEventListener('blur', () => {
      doc.querySelectorAll('.cv-contenido[data-sucio="1"]').forEach(confirmar);
      salirDeEdicion();
    });
  };

  const alCargarHoja = () => {
    editandoEnHoja.current = false;
    prepararEdicion(iframeRef.current?.contentDocument);
    aplicarVariables();
  };

  useEffect(() => {
    aplicarVariables();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [borradorVista?.color_acento, borradorVista?.fuente_id, borradorVista?.color_fondo, fuentes]);

  // Ancho disponible para la hoja (toda la columna de la vista previa, sin
  // la barra de scroll).
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    const medir = () => setAnchoArea(area.clientWidth);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(area);
    return () => obs.disconnect();
  }, [cargando]);

  // La columna de la vista previa queda fija debajo del título de la
  // sección y ocupa el resto del alto visible, con su propio scroll.
  useLayoutEffect(() => {
    const calcular = () => {
      const col = columnaRef.current;
      if (!col) return;
      const zona = col.closest('.panel-main-area');
      const titulo = col.closest('.main-content')?.querySelector('h2');
      const top = (titulo?.offsetHeight || 80) + 12;
      const alto = (zona ? zona.clientHeight : window.innerHeight) - top - 16;
      setLayoutPreview((prev) => (prev.top === top && prev.alto === alto ? prev : { top, alto: Math.max(360, alto) }));
    };
    calcular();
    window.addEventListener('resize', calcular);
    return () => window.removeEventListener('resize', calcular);
  }, [cargando]);

  // Margen de 16px a cada lado de la hoja cuando entra en el ancho.
  const anchoUtil = Math.max(0, anchoArea - 32);
  const escala = anchoUtil > 0 ? (anchoUtil * zoom) / PAGINA_ANCHO : 0.6;
  const paginas = Math.max(1, Math.ceil((alturaHoja - 4) / PAGINA_ALTO));

  // Miniaturas de las plantillas, con el contenido guardado de este CV.
  useEffect(() => {
    if (!aplicado || !plantillas.length) return undefined;
    let cancelado = false;
    (async () => {
      const resultado = {};
      await Promise.all(plantillas.map(async (p) => {
        try {
          resultado[p.id] = await pedir('/alumnos/cv-generado/vista-previa', {
            metodo: 'POST',
            texto: true,
            cuerpo: { ...aplicado, plantilla: p.id, color_acento: p.color_default, fuente_id: p.fuente_default, color_fondo: p.fondo_default },
          });
        } catch {
          // Sin miniatura se muestra solo el nombre.
        }
      }));
      if (!cancelado) setMiniaturas(resultado);
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cvId, plantillas]);

  const ajustarMiniatura = (e) => {
    const doc = e.target.contentDocument;
    if (!doc) return;
    ajustarAUnaHoja(doc);
    doc.fonts?.ready.then(() => ajustarAUnaHoja(doc)).catch(() => {});
  };

  // --- Guardar, descartar, historial -------------------------------------
  // Devuelve si pudo guardar (lo usa también "Guardar y salir").
  const guardar = async () => {
    setGuardando(true);
    try {
      const r = await pedir(`/alumnos/cv-generado/aplicar${qsCv(cvId)}`, { metodo: 'POST', cuerpo: borradorRef.current });
      cargarEstadoCV(r.cv_generado, plantillas, { conservarCaches: true });
      setVersiones((prev) => [r.version, ...prev]);
      avisar(`Guardamos la versión ${r.version.numero}. Es la que se descarga.`);
      return true;
    } catch (e) {
      avisar(e.message, 'error');
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const descartar = () => {
    fijarBorrador(aplicado);
    setAccion(null);
    setViendoNum(null);
  };

  const nombreCVActual = listaCV.find((c) => c.id === cvId)?.nombre;
  useGuardiaSalida(hayCambios, {
    titulo: '¿Guardás los cambios de tu CV?',
    texto: `Cambiaste ${nombreCVActual ? `"${nombreCVActual}"` : 'tu CV'} y todavía no lo guardaste. Si salís sin guardar, se pierden los cambios.`,
    guardar,
    descartar,
  });

  const restaurar = (version) => {
    const b = completar(version.borrador, plantillas);
    const ret = {};
    CLAVES.forEach((k) => {
      if (b.secciones[k].modo === 'retocado') ret[k] = b.secciones[k].texto;
    });
    setRetocados((prev) => ({ ...prev, ...ret }));
    fijarBorrador(b);
    setViendoNum(null);
    setHistorialAbierto(false);
    avisar(`Cargamos la versión ${version.numero}. Guardala para que quede.`);
  };

  // --- Tus CVs -------------------------------------------------------------
  // Cambiar de CV o crear otro con cambios sin guardar: el mismo cartel de
  // salir, con sus textos.
  // `destino` = nombre del CV que se abre; null = se crea uno nuevo.
  const antesDeCambiarDeCV = (accion, destino) => pedirSalida(accion, {
    titulo: '¿Guardás antes de cambiar de CV?',
    texto: `Tenés cambios sin guardar en "${nombreCVActual || 'este CV'}". Si ${destino ? `abrís "${destino}"` : 'creás otro'} sin guardar, se pierden.`,
    textoSalir: destino ? 'Cambiar sin guardar' : 'Crear sin guardar',
    textoGuardar: destino ? 'Guardar y cambiar' : 'Guardar y crear',
  });

  const abrirOtroCV = async (id) => {
    try {
      await abrirCV(id, plantillas);
    } catch (e) {
      avisar(e.message, 'error');
    }
  };

  const elegirCV = (id) => {
    if (id === cvId) return;
    antesDeCambiarDeCV(() => { abrirOtroCV(id); }, listaCV.find((c) => c.id === id)?.nombre || 'el otro CV');
  };

  const crearCV = () => antesDeCambiarDeCV(() => { crearCVAhora(); }, null);

  const crearCVAhora = async () => {
    setCreandoCV(true);
    try {
      const cv = await pedir('/alumnos/cv-generado/lista', { metodo: 'POST', cuerpo: { nombre: `CV ${listaCV.length + 1}` } });
      setListaCV((prev) => [...prev, { id: cv.id, nombre: cv.nombre, plantilla: cv.plantilla }]);
      await abrirCV(cv.id, plantillas);
      avisar(`Creamos "${cv.nombre}".`);
    } catch (e) {
      avisar(e.message, 'error');
    } finally {
      setCreandoCV(false);
    }
  };

  const guardarNombre = async (e) => {
    e.preventDefault();
    const nombre = nombreForm.trim();
    if (!nombre) return;
    try {
      const cv = await pedir(`/alumnos/cv-generado/${cvId}/nombre`, { metodo: 'PUT', cuerpo: { nombre } });
      setListaCV((prev) => prev.map((c) => (c.id === cvId ? { ...c, nombre: cv.nombre } : c)));
      setRenombrando(false);
    } catch (err) {
      avisar(err.message, 'error');
    }
  };

  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const eliminarCV = async () => {
    setEliminando(true);
    try {
      await pedir(`/alumnos/cv-generado/${cvId}`, { metodo: 'DELETE' });
      const lista = await pedir('/alumnos/cv-generado/lista');
      setListaCV(lista);
      setConfirmarEliminar(false);
      await abrirCV(lista[0]?.id ?? null, plantillas);
    } catch (e) {
      setConfirmarEliminar(false);
      avisar(e.message, 'error');
    } finally {
      setEliminando(false);
    }
  };

  const descargar = async () => {
    setDescargando(true);
    try {
      const res = await fetch(`${API_URL}/alumnos/cv-generado/descargar${qsCv(cvId)}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (!res.ok) throw new Error(mensajeError(await res.json().catch(() => null)));
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      const nombreCV = listaCV.length > 1 ? ` (${listaCV.find((c) => c.id === cvId)?.nombre || ''})` : '';
      enlace.href = url;
      enlace.download = `CV - ${alumno?.nombre || ''} ${alumno?.apellido || ''}${nombreCV}.pdf`;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
      if (hayCambios) avisar('Descargamos la última versión guardada: tus cambios sin guardar no se incluyen.');
    } catch (e) {
      avisar(e.message || 'No se pudo descargar el CV.', 'error');
    } finally {
      setDescargando(false);
    }
  };

  // --- Render ----------------------------------------------------------------
  if (cargando) {
    return (
      <div className="micv">
        <h2>Mi CV</h2>
        <Cargando texto="Cargando tu CV" />
      </div>
    );
  }
  if (error || !borrador) {
    return (
      <div className="micv">
        <h2>Mi CV</h2>
        <p className="error-message">{error || 'No se pudo cargar tu CV.'}</p>
      </div>
    );
  }

  const cvActual = listaCV.find((c) => c.id === cvId);
  const bloquesIncluidos = borrador.orden_secciones.filter((b) => !borrador.secciones_ocultas.includes(b.clave));
  const unaColumna = plantillaBorrador?.columnas === false;
  const cambiarZoom = (z) => setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100)));

  const renderDiseno = () => (
    <div className="micv-grupos">
      <section className="micv-grupo">
        <h3 className="micv-grupo-titulo">Plantilla</h3>
        <div className="micv-plantillas">
          {plantillas.map((p) => {
            const sel = borrador.plantilla === p.id;
            return (
              <button key={p.id} type="button" className={`micv-plantilla${sel ? ' seleccionada' : ''}`} aria-pressed={sel} onClick={() => elegirPlantilla(p)}>
                <span className="micv-miniatura" aria-hidden="true">
                  {miniaturas[p.id] && (
                    <iframe title={`Miniatura de la plantilla ${p.nombre}`} tabIndex={-1} sandbox="allow-same-origin" scrolling="no" srcDoc={miniaturas[p.id]} onLoad={ajustarMiniatura} />
                  )}
                </span>
                <span className="micv-plantilla-nombre">
                  {sel && <svg className="icon-inline" aria-hidden="true"><use href="#i-check" /></svg>}
                  {p.nombre}
                </span>
                {p.descripcion && <span className="micv-plantilla-desc">{p.descripcion}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="micv-grupo">
        <h3 className="micv-grupo-titulo">Color</h3>
        <Paleta colores={COLORES} valor={borrador.color_acento} onElegir={(hex, grupo) => cambiarBorrador({ color_acento: hex }, grupo)} etiquetaOtro="Otro" />
        {esColorClaro(borrador.color_acento) && (
          <p className="micv-nota">Este color es muy claro: los títulos pueden costar leerse sobre fondo blanco.</p>
        )}
      </section>

      {plantillaBorrador?.fondo_default && (
        <section className="micv-grupo">
          <h3 className="micv-grupo-titulo">Color de fondo</h3>
          <Paleta colores={FONDOS} valor={borrador.color_fondo} onElegir={(hex, grupo) => cambiarBorrador({ color_fondo: hex }, grupo && 'fondo-otro')} etiquetaOtro="Otro" />
        </section>
      )}

      <section className="micv-grupo">
        <h3 className="micv-grupo-titulo">Tipografía</h3>
        <div className="micv-fuentes">
          {fuentes.map((f) => {
            const sel = borrador.fuente_id === f.id;
            const [nombre, detalle] = partirNombreFuente(f.nombre);
            const [titulos, texto] = nombre.split(' + ');
            return (
              <button key={f.id} type="button" className={`micv-fuente${sel ? ' seleccionada' : ''}`} aria-pressed={sel} onClick={() => cambiarBorrador({ fuente_id: f.id })}>
                <span className="micv-fuente-muestra">
                  <span style={{ fontFamily: f.css_stack_titulos || f.css_stack }}>{titulos}</span>
                  {texto && <span className="micv-fuente-mas" style={{ fontFamily: f.css_stack }}> + {texto}</span>}
                </span>
                {detalle && <span className="micv-fuente-detalle">{detalle}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="micv-grupo">
        <button type="button" className="micv-desplegable" aria-expanded={ordenAbierto} onClick={() => setOrdenAbierto((v) => !v)}>
          <span className="micv-grupo-titulo">Orden de las secciones</span>
          <span className={`micv-chevron${ordenAbierto ? ' abierto' : ''}`} aria-hidden="true">▾</span>
        </button>
        {ordenAbierto && (
          <>
            <p className="micv-nota">
              {unaColumna ? 'Arrastrá las secciones para ordenarlas.' : 'Arrastrá las secciones para ordenarlas o pasarlas de columna.'}
            </p>
            <div className={`micv-orden${unaColumna ? ' una-columna' : ''}`}>
              {(unaColumna ? [null] : ['izquierda', 'derecha']).map((columna) => {
                const bloques = columna ? bloquesIncluidos.filter((b) => b.columna === columna) : bloquesIncluidos;
                let tituloColumna = 'Columna derecha';
                if (!columna) tituloColumna = 'Orden en la hoja';
                else if (columna === 'izquierda') tituloColumna = 'Columna izquierda';
                return (
                  <div key={columna || 'unica'} className="micv-orden-columna" onDragOver={(e) => e.preventDefault()} onDrop={(e) => soltarEn(e, columna, bloques.length)}>
                    <span className="micv-orden-titulo">{tituloColumna}</span>
                    {bloques.length === 0 && <span className="micv-orden-vacia">Soltá acá una sección</span>}
                    {bloques.map((b, i) => (
                      <div
                        key={b.clave}
                        className={`micv-orden-chip${dragClave === b.clave ? ' arrastrando' : ''}`}
                        draggable
                        onDragStart={(e) => {
                          setDragClave(b.clave);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', b.clave);
                        }}
                        onDragEnd={() => setDragClave(null)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => soltarEn(e, columna, i)}
                      >
                        <span className="micv-orden-handle" aria-hidden="true">⠿</span>
                        {TITULO[b.clave] || b.clave}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <button type="button" className="micv-link micv-restablecer" onClick={restablecerDiseno}>
        Volver al color y la letra de la plantilla
      </button>
    </div>
  );

  const renderSeccion = ({ clave, titulo, entradas, ayuda }) => {
    const incluida = !borrador.secciones_ocultas.includes(clave);
    const s = borrador.secciones[clave];
    const original = textosOriginales[clave] || '';
    const vacia = !original.trim();
    const editando = accion?.clave === clave && accion.tipo === 'editar';
    const conIA = accion?.clave === clave && accion.tipo === 'ia';
    const opciones = ['original', 'ia', ...(clave in retocados ? ['retocado'] : [])];
    const texto = textoSeccion(s, original);
    let subtitulo = 'Tu texto, el de la IA o uno editado';
    if (!incluida) subtitulo = 'No aparece en este CV';
    else if (vacia && s.modo === 'original') subtitulo = 'Todavía no cargaste nada en tu perfil';
    return (
      <div key={clave} className={`micv-seccion${incluida ? '' : ' sacada'}`}>
        <div className="micv-seccion-encabezado">
          <div className="micv-seccion-titulos">
            <strong>{titulo}</strong>
            <span>{subtitulo}</span>
          </div>
          <Interruptor encendido={incluida} onCambiar={() => alternarIncluida(clave)} etiqueta={`Incluir ${titulo} en el CV`} />
        </div>
        {incluida && (
          <div className="micv-seccion-cuerpo">
            <div className="micv-segmentado" role="group" aria-label={`Texto de ${titulo}`}>
              {opciones.map((modo) => (
                <button
                  key={modo}
                  type="button"
                  className={s.modo === modo ? 'activo' : ''}
                  aria-pressed={s.modo === modo}
                  disabled={generandoIA === clave || (modo === 'ia' && vacia)}
                  title={modo === 'ia' && vacia ? 'Primero cargá esta sección en tu perfil' : undefined}
                  onClick={() => elegirModo(clave, modo)}
                >
                  {modo === 'ia' && generandoIA === clave ? 'Redactando…' : ETIQUETA_MODO[modo]}
                </button>
              ))}
            </div>
            {editando ? (
              <>
                <TextoEditable
                  valor={accion.texto}
                  onCambiar={(v) => setAccion((ac) => ({ ...ac, texto: v }))}
                  etiqueta={`Texto de ${titulo} en este CV`}
                  placeholder={vacia ? 'Escribí acá lo que quieras mostrar en el CV.' : ''}
                />
                {(entradas || ayuda) && (
                  <span className="micv-ayuda">
                    {entradas ? 'Cada entrada lleva su título en la primera línea; dejá una línea en blanco entre entradas.' : ayuda}
                  </span>
                )}
                <div className="micv-seccion-botones">
                  <button type="button" className="btn-primario btn-chico" onClick={guardarEdicion}>Guardar</button>
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setAccion(null)}>Cancelar</button>
                </div>
              </>
            ) : (
              <>
                {texto.trim()
                  ? <div className="micv-texto">{texto}</div>
                  : <div className="micv-texto micv-texto-vacio">{s.modo === 'retocado' ? 'Sin texto: esta sección no se muestra en el CV.' : 'Todavía no hay nada en esta sección.'}</div>}
                {conIA ? (
                  <form className="micv-pedido" onSubmit={(e) => { e.preventDefault(); aplicarCambioIA(clave); }}>
                    <input
                      type="text"
                      value={pedidos[clave] || ''}
                      onChange={(e) => setPedidos((prev) => ({ ...prev, [clave]: e.target.value }))}
                      placeholder="¿Qué querés cambiar? (ej: más corta)"
                      aria-label={`Indicación para la IA en ${titulo}`}
                      maxLength={500}
                      disabled={pidiendo === clave}
                      autoFocus
                    />
                    <div className="micv-seccion-botones">
                      <button type="submit" className="btn-primario btn-chico" disabled={pidiendo === clave}>
                        {pidiendo === clave ? 'Aplicando…' : 'Aplicar'}
                      </button>
                      <button type="button" className="btn-secundario-outline btn-chico" disabled={pidiendo === clave} onClick={() => setAccion(null)}>Cancelar</button>
                    </div>
                  </form>
                ) : (
                  <div className="micv-seccion-botones">
                    <button type="button" className="btn-secundario-outline btn-chico" onClick={() => abrirAccion(clave, 'editar')}>
                      Editar
                    </button>
                    <button type="button" className="btn-secundario-outline btn-chico" disabled={!texto.trim()} title={!texto.trim() ? 'Primero escribí algo en esta sección' : undefined} onClick={() => abrirAccion(clave, 'ia')}>
                      Cambio con IA
                    </button>
                  </div>
                )}
              </>
            )}
            {avisosSeccion[clave] && (
              <div className="micv-aviso-seccion"><svg className="icon-inline" aria-hidden="true"><use href="#i-alert" /></svg>{avisosSeccion[clave]}</div>
            )}
            {vacia && (
              <p className="micv-nota">
                También podés cargarla en <button type="button" className="micv-link" onClick={onIrAPerfil}>Mi Perfil</button> para usarla en todos tus CVs.
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderContenido = () => (
    <div className="micv-secciones">
      {SECCIONES.map(renderSeccion)}
    </div>
  );

  const renderHistorial = () => (
    <div className="micv-historial">
      <div className="micv-historial-encabezado">
        <h3 className="micv-grupo-titulo">Historial de "{cvActual?.nombre}"</h3>
        <button type="button" className="btn-secundario-outline btn-chico" onClick={() => { setHistorialAbierto(false); setViendoNum(null); }}>Cerrar</button>
      </div>
      <p className="micv-nota">Restaurar una versión no borra las otras.</p>
      {versiones.map((v, i) => {
        const viendo = viendoNum === v.numero;
        return (
          <div key={v.id} className={`micv-version${viendo ? ' viendo' : ''}`}>
            <div className="micv-version-encabezado">
              <strong>Versión {v.numero}</strong>
              {i === 0 && <span className="micv-chip">La que se descarga</span>}
            </div>
            <span className="micv-version-fecha">{formatFechaDMA(v.creado_en)} · {new Date(v.creado_en).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</span>
            {v.resumen && <span className="micv-version-resumen">{v.resumen}</span>}
            <div className="micv-version-acciones">
              <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setViendoNum(viendo ? null : v.numero)}>
                {viendo ? 'Viéndola' : 'Ver'}
              </button>
              <button type="button" className="btn-primario btn-chico" onClick={() => restaurar(v)}>Restaurar</button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="micv">
      <h2>Mi CV</h2>
      <Guia clave="mi-cv" />
      {confirmarEliminar && (
        <ModalConfirmacion
          titulo={`¿Eliminar "${nombreCVActual || 'este CV'}"?`}
          textoConfirmar="Eliminar CV"
          textoProcesando="Eliminando..."
          peligro
          procesando={eliminando}
          onConfirmar={eliminarCV}
          onCancelar={() => setConfirmarEliminar(false)}
        >
          <p>Se borra el CV con todas sus versiones guardadas. No se puede deshacer. Tu perfil y tus otros CVs no cambian.</p>
        </ModalConfirmacion>
      )}

      <div className="micv-cabecera">
        <div className="micv-cvs" data-guia="micv-cvs">
          <span className="micv-cvs-rotulo">Tus CVs</span>
          {listaCV.map((c) => (c.id === cvId && renombrando ? (
            <form key={c.id} className="micv-renombrar" onSubmit={guardarNombre}>
              <input type="text" value={nombreForm} onChange={(e) => setNombreForm(e.target.value)} maxLength={100} aria-label="Nombre del CV" autoFocus />
              <button type="submit" className="micv-link">Guardar</button>
              <button type="button" className="micv-link" onClick={() => setRenombrando(false)}>Cancelar</button>
            </form>
          ) : (
            <span key={c.id} className={`micv-cv${c.id === cvId ? ' activo' : ''}`}>
              <button type="button" className="micv-cv-nombre" aria-pressed={c.id === cvId} onClick={() => elegirCV(c.id)}>{c.nombre}</button>
              {c.id === cvId && (
                <>
                  <button type="button" className="micv-cv-icono" title="Cambiar nombre" aria-label="Cambiar nombre" onClick={() => { setNombreForm(c.nombre); setRenombrando(true); }}>
                    <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-pencil" /></svg>
                  </button>
                  <button type="button" className="micv-cv-icono" title="Eliminar" aria-label="Eliminar este CV" onClick={() => setConfirmarEliminar(true)}>
                    <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-trash" /></svg>
                  </button>
                </>
              )}
            </span>
          )))}
          <button type="button" className="micv-cv-nuevo" onClick={crearCV} disabled={creandoCV}>
            <svg className="icon-inline" aria-hidden="true"><use href="#i-plus" /></svg>{creandoCV ? 'Creando…' : 'Nuevo CV'}
          </button>
        </div>
        <button type="button" className="btn-primario" onClick={descargar} disabled={descargando}>
          <svg className="icon-inline" aria-hidden="true"><use href="#i-download" /></svg>
          {descargando ? 'Generando PDF…' : 'Descargar PDF'}
        </button>
      </div>

      <div className="micv-layout">
        <div className="micv-panel">
          {historialAbierto ? renderHistorial() : (
            <>
              <div className="micv-tabs" role="tablist" data-guia="micv-tabs">
                <button type="button" role="tab" aria-selected={tab === 'diseno'} className={tab === 'diseno' ? 'activo' : ''} onClick={() => setTab('diseno')}>Diseño</button>
                <button type="button" role="tab" aria-selected={tab === 'contenido'} className={tab === 'contenido' ? 'activo' : ''} onClick={() => setTab('contenido')}>Contenido</button>
              </div>
              {tab === 'diseno' ? renderDiseno() : renderContenido()}
            </>
          )}
        </div>

        <div
          ref={columnaRef}
          className="micv-preview"
          style={{ '--micv-top': `${layoutPreview.top}px`, '--micv-alto': `${layoutPreview.alto}px` }}
        >
          <div className="micv-preview-barra">
            <div className="micv-preview-titulos">
              <strong>Vista previa</strong>
              <span className="micv-preview-paginas">{paginas === 1 ? '1 hoja' : `${paginas} hojas`}</span>
            </div>
            <div className="micv-acciones" data-guia="micv-guardar">
              <div className="micv-pasos" role="group" aria-label="Deshacer y rehacer">
                <button type="button" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" disabled={!historia.pasado.length} onClick={deshacer}>
                  <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-undo" /></svg>
                </button>
                <button type="button" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" disabled={!historia.futuro.length} onClick={rehacer}>
                  <svg className="icon-inline icon-inline-standalone micv-rehacer" aria-hidden="true"><use href="#i-undo" /></svg>
                </button>
              </div>
              <button type="button" className="btn-secundario-outline btn-chico" onClick={descartar} disabled={!hayCambios || guardando}>Descartar cambios</button>
              <button type="button" className="btn-primario btn-chico" onClick={guardar} disabled={!hayCambios || guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
            </div>
          </div>

          <div className="micv-preview-barra">
            <div className="micv-zoom" role="group" aria-label="Tamaño de la vista previa">
              <button type="button" aria-label="Achicar" disabled={zoom <= ZOOM_MIN} onClick={() => cambiarZoom(zoom - 0.1)}>−</button>
              <input
                type="range"
                min={ZOOM_MIN * 100}
                max={ZOOM_MAX * 100}
                step={5}
                value={Math.round(zoom * 100)}
                onChange={(e) => cambiarZoom(Number(e.target.value) / 100)}
                aria-label="Tamaño de la vista previa"
                aria-valuetext={zoom === 1 ? 'Ancho completo' : `${Math.round(zoom * 100)}%`}
              />
              <button type="button" aria-label="Agrandar" disabled={zoom >= ZOOM_MAX} onClick={() => cambiarZoom(zoom + 0.1)}>+</button>
              <button type="button" className="micv-zoom-valor" title="Volver al ancho completo" onClick={() => setZoom(1)}>
                {zoom === 1 ? 'Ancho completo' : `${Math.round(zoom * 100)}%`}
              </button>
            </div>
            {!historialAbierto && (
              <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setHistorialAbierto(true)}>
                Historial ({versiones.length})
              </button>
            )}
          </div>

          {versionVista && (
            <div className="micv-estado">
              <span>Estás mirando la <strong>versión {versionVista.numero}</strong>. Tus cambios no se tocaron.</span>
              <div className="micv-estado-acciones">
                <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setViendoNum(null)}>Volver a lo mío</button>
                <button type="button" className="btn-primario btn-chico" onClick={() => restaurar(versionVista)}>Restaurar esta versión</button>
              </div>
            </div>
          )}
          {aviso && <div role="status" className={`micv-aviso${aviso.tipo === 'error' ? ' error' : ''}`}>{aviso.texto}</div>}
          {errorVista && <div className="micv-aviso error">{errorVista}</div>}

          <div ref={areaRef} className="micv-hoja-area">
            <div className="micv-hoja" style={{ width: `${Math.round(PAGINA_ANCHO * escala)}px`, height: `${Math.round(alturaHoja * escala)}px` }}>
              {vistaHtml ? (
                <iframe
                  ref={iframeRef}
                  title={`Vista previa de ${cvActual?.nombre || 'tu CV'}${plantillaVista ? ` con la plantilla ${plantillaVista.nombre}` : ''}`}
                  srcDoc={vistaHtml}
                  onLoad={alCargarHoja}
                  sandbox="allow-same-origin"
                  scrolling="no"
                  className={versionVista ? 'solo-lectura' : ''}
                  style={{ width: `${PAGINA_ANCHO}px`, height: `${alturaHoja}px`, transform: `scale(${escala})` }}
                />
              ) : (
                <Cargando texto="Armando la vista previa" />
              )}
              {Array.from({ length: paginas - 1 }, (_, i) => (
                <div key={i} className="micv-corte" style={{ top: `${Math.round((i + 1) * PAGINA_ALTO * escala)}px` }}>
                  <span>Hoja {i + 2}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
