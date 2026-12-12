import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { API_URL } from './config';
import { useGuardiaSalida } from './salidaSinGuardar';
import { Interruptor } from './AjustesAvisos';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { INDUSTRIAS_DISPONIBLES } from './data/industrias';
import { AREAS_DISPONIBLES } from './data/areas';
import { PROVINCIAS } from './data/ubicaciones';
import { CANTIDAD_EMPLEADOS_OPCIONES, TIPO_EMPRESA_OPCIONES } from './data/empresas';
import { TIPOS_PUESTO } from './tipoPuesto';
import { ERROR_CONEXION } from './textos';

const aTexto = (valor) => (valor == null ? '' : String(valor));
const aNumero = (texto) => (texto === '' ? null : Number(texto));

// Íconos de las tarjetas de opciones (trazo, 24x24).
const ICONOS = {
  pasantia: <><path d="M3 9.5 12 5l9 4.5-9 4.5-9-4.5Z" /><path d="M7 11.5V16c1.5 1.3 3.2 2 5 2s3.5-.7 5-2v-4.5" /></>,
  part_time: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v8.5h8.5" /></>,
  full_time: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>,
  presencial: <><rect x="5" y="3.5" width="14" height="17" rx="1" /><path d="M9 7.5h.01M13 7.5h.01M9 11h.01M13 11h.01M10 20.5v-4h4v4" /></>,
  remoto: <><path d="M4 11.5 12 5l8 6.5" /><path d="M6 10v9.5h12V10" /><path d="M10 19.5v-5h4v5" /></>,
  hibrido: <><path d="M3 20.5V8l5-3 5 3v12.5" /><path d="M13 12.5l4-3 4 3v8" /><path d="M2 20.5h20" /></>,
  MANANA: <><circle cx="12" cy="14" r="4" /><path d="M12 5v2M5 14H3M21 14h-2M6.6 8.6 5.2 7.2M17.4 8.6l1.4-1.4M3 19h18" /></>,
  TARDE: <><path d="M7 16a5 5 0 0 1 10 0" /><path d="M12 7v2M4.5 16H3M21 16h-1.5M6.3 10.3 5.2 9.2M17.7 10.3l1.1-1.1M3 19.5h18" /></>,
  NOCHE: <path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z" />,
  FLEXIBLE: <><path d="M4 9h13l-3-3M20 15H7l3 3" /></>,
  Startup: <><path d="M12 3c3 2 4.5 5 4.5 9l-2 3h-5l-2-3c0-4 1.5-7 4.5-9Z" /><circle cx="12" cy="9.5" r="1.5" /><path d="M9.5 15 7 18.5l3-.5M14.5 15l2.5 3.5-3-.5M12 17v3" /></>,
  PyME: <><path d="M4 9.5 5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12v8h13v-8M10 20v-4.5h4V20" /></>,
  Multinacional: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5Z" /></>,
  'Organización sin fines de lucro': <path d="M12 20s-7-4.4-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.6-9.5 9-9.5 9Z" />,
  'Organismo público': <><path d="M3 9 12 4l9 5H3Z" /><path d="M5 9v9M9.7 9v9M14.3 9v9M19 9v9M3 20.5h18" /></>,
  Otro: <><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>,
};

const DETALLES = {
  pasantia: '20 hs semanales',
  part_time: 'Hasta 6 hs por día',
  full_time: '7 a 9 hs por día',
  presencial: 'En la oficina',
  remoto: 'Desde tu casa',
  hibrido: 'Un poco y un poco',
};

export const ETIQUETAS_TIPO_EMPRESA = { 'Organización sin fines de lucro': 'Sin fines de lucro' };

// Tarjetas con ícono para elegir una o varias opciones. Estas piezas (Campo,
// Tarjetas, Slider y los resúmenes) también las usa ExplorarEmpresas.js.
export function Tarjetas({ opciones, valores, onCambiar, columnas }) {
  const alternar = (v) => onCambiar(valores.includes(v) ? valores.filter((x) => x !== v) : [...valores, v]);
  return (
    <div className="interes-auto-tarjetas" style={columnas ? { '--columnas': columnas } : undefined}>
      {opciones.map((o) => {
        const elegida = valores.includes(o.value);
        return (
          <button key={o.value} type="button" className={`interes-auto-tarjeta ${elegida ? 'elegida' : ''}`} aria-pressed={elegida} onClick={() => alternar(o.value)}>
            {ICONOS[o.value] && <svg className="interes-auto-tarjeta-icono" viewBox="0 0 24 24" aria-hidden="true">{ICONOS[o.value]}</svg>}
            <span className="interes-auto-tarjeta-texto">{o.label}</span>
            {DETALLES[o.value] && <span className="interes-auto-tarjeta-detalle">{DETALLES[o.value]}</span>}
          </button>
        );
      })}
    </div>
  );
}

// Slider sobre posiciones 0..n-1. Con `soloDesde`, una sola manija y queda
// marcado de ahí hasta el final; si no, dos manijas (desde y hasta).
export function Slider({ cantidad, desde, hasta = cantidad - 1, soloDesde = false, onCambiar, marcas = [], etiqueta }) {
  const pos = (i) => `calc(10px + (100% - 20px) * ${i / (cantidad - 1)})`;
  const max = cantidad - 1;
  return (
    <div className="interes-auto-slider">
      <div className="interes-auto-slider-pista">
        {/* En los extremos el relleno llega al borde de la pista (no al centro
            de la última posición, que dejaba la punta en gris). */}
        <div
          className="interes-auto-slider-relleno"
          style={{
            left: desde === 0 ? 0 : pos(desde),
            right: soloDesde || hasta === max ? 0 : `calc(100% - ${pos(hasta)})`,
          }}
        />
      </div>
      <input
        type="range" min={0} max={max} step={1} value={desde}
        aria-label={soloDesde ? etiqueta : `${etiqueta}: desde`}
        style={{ zIndex: !soloDesde && desde > max / 2 ? 3 : 2 }}
        onChange={(e) => onCambiar(Math.min(Number(e.target.value), soloDesde ? max : hasta), hasta)}
      />
      {!soloDesde && (
        <input
          type="range" min={0} max={max} step={1} value={hasta}
          aria-label={`${etiqueta}: hasta`}
          onChange={(e) => onCambiar(desde, Math.max(Number(e.target.value), desde))}
        />
      )}
      {marcas.length > 0 && (
        <div className="interes-auto-slider-marcas" aria-hidden="true">
          {marcas.map(([i, texto]) => <span key={i} style={{ left: pos(i) }}>{texto}</span>)}
        </div>
      )}
    </div>
  );
}

// `vacio`: lo que dice el campo sin nada elegido ("Cualquiera" en los sliders;
// "Ninguna" en los campos de opciones del interés automático).
// `accion` va a la derecha del título en lugar del resumen (la casilla "Todas").
export function Campo({ titulo, valor, vacio = 'Cualquiera', accion, children }) {
  return (
    <div className="interes-auto-campo">
      <div className="interes-auto-campo-cab">
        <span className="interes-auto-rotulo">{titulo}</span>
        {accion || (valor !== undefined && <span className={`interes-auto-valor ${valor ? 'con-valor' : ''}`}>{valor || vacio}</span>)}
      </div>
      {children}
    </div>
  );
}

// Cuerpo de un bloque con su propio scroll (2026-11-19, pedido de Gonzalo): la
// barra del navegador está oculta y en su lugar va una propia, encima del
// contenido (no le saca ancho), que aparece solo con el mouse cerca del borde
// derecho y se puede arrastrar. La rueda y el touch scrollean como siempre.
function CuerpoConScroll({ children }) {
  const cuerpoRef = useRef(null);
  const [barra, setBarra] = useState(null); // { alto, arriba } en px; null si todo entra
  const [cerca, setCerca] = useState(false);
  const [arrastre, setArrastre] = useState(null);

  const medir = useCallback(() => {
    const el = cuerpoRef.current;
    if (!el) return;
    const { scrollHeight, clientHeight, scrollTop } = el;
    if (scrollHeight <= clientHeight + 1) {
      setBarra((prev) => (prev ? null : prev));
      return;
    }
    const alto = Math.max(32, Math.round((clientHeight * clientHeight) / scrollHeight));
    const arriba = Math.round(((clientHeight - alto) * scrollTop) / (scrollHeight - clientHeight));
    setBarra((prev) => (prev && prev.alto === alto && prev.arriba === arriba ? prev : { alto, arriba }));
  }, []);

  // En cada render (cambió algo adentro) y cuando cambia el tamaño.
  useLayoutEffect(() => { medir(); });
  useLayoutEffect(() => {
    const el = cuerpoRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [medir]);

  const empezarArrastre = (e) => {
    const el = cuerpoRef.current;
    if (!el || !barra) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setArrastre({ y: e.clientY, scroll: el.scrollTop });
  };
  const arrastrar = (e) => {
    const el = cuerpoRef.current;
    if (!arrastre || !el || !barra) return;
    const recorrido = el.clientHeight - barra.alto;
    if (recorrido <= 0) return;
    el.scrollTop = arrastre.scroll + ((e.clientY - arrastre.y) * (el.scrollHeight - el.clientHeight)) / recorrido;
  };

  const visible = barra && (cerca || arrastre);
  return (
    <div
      className="interes-auto-bloque-scroll"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setCerca(r.right - e.clientX < 28);
      }}
      onMouseLeave={() => setCerca(false)}
    >
      <div ref={cuerpoRef} className="interes-auto-bloque-cuerpo" onScroll={medir}>{children}</div>
      {barra && (
        <div
          className={`interes-auto-barra ${visible ? 'visible' : ''} ${arrastre ? 'arrastrando' : ''}`}
          style={{ top: barra.arriba, height: barra.alto }}
          aria-hidden="true"
          onPointerDown={empezarArrastre}
          onPointerMove={arrastrar}
          onPointerUp={() => setArrastre(null)}
          onPointerCancel={() => setArrastre(null)}
        />
      )}
    </div>
  );
}

// Todas las opciones de un campo: se guarda como TODAS
// (app/services/interes_automatico.py), así una opción que se sume después
// también entra.
const TODAS = '*';

// Área, ubicación y rubro (2026-11-19): casilla "Todas" a la derecha del
// título, que marca todas; después se pueden sacar de a una. Sin la casilla,
// se eligen de a una en la lista.
// Con todas marcadas, el campo es una sola línea ("Todas las provincias") en
// vez de un chip por opción; tocarla abre la lista para sacar alguna.
function ListaConTodas({ opciones, valores, onCambiar, placeholder, textoTodas }) {
  const todas = valores.length === opciones.length;
  const [abierta, setAbierta] = useState(false);
  useEffect(() => { if (todas) setAbierta(false); }, [todas]);
  if (todas && !abierta) {
    return (
      <button type="button" className="interes-auto-linea-todas" onClick={() => setAbierta(true)}>
        <span>{textoTodas}</span>
        <span className="interes-auto-linea-todas-accion">Ver o sacar alguna</span>
      </button>
    );
  }
  return <BuscadorMultiSelect opciones={opciones} valores={valores} onChange={onCambiar} placeholder={placeholder} />;
}

function CasillaTodas({ opciones, valores, onCambiar }) {
  const todas = valores.length === opciones.length;
  return (
    <label className="interes-auto-casilla-todas">
      <input type="checkbox" checked={todas} onChange={(e) => onCambiar(e.target.checked ? [...opciones] : [])} />
      Todas
    </label>
  );
}

// Duración: posiciones del slider. La primera es "sin mínimo" y la última "sin máximo".
const PASOS_DURACION = [1, 2, 3, 4, 6, 9, 12, 18, 24, 36, null];
const indiceDuracion = (meses, porDefecto) => {
  if (meses == null || meses === '') return porDefecto;
  const i = PASOS_DURACION.findIndex((p) => p != null && p >= Number(meses));
  return i === -1 ? PASOS_DURACION.length - 2 : i;
};

function resumirDuracion(desde, hasta) {
  if (desde && hasta) return desde === hasta ? `${desde} meses` : `De ${desde} a ${hasta} meses`;
  if (desde) return `${desde} meses o más`;
  if (hasta) return `Hasta ${hasta} meses`;
  return '';
}

// Cantidad de empleados: el slider elige un tramo continuo de las opciones.
export const LIMITES_EMPLEADOS = [[1, 10], [11, 50], [51, 200], [201, 500], [501, 1000], [1001, null]];

export function resumirEmpleados(lista) {
  if (lista.length === 0) return '';
  const indices = lista.map((v) => CANTIDAD_EMPLEADOS_OPCIONES.indexOf(v)).filter((i) => i >= 0);
  const desde = LIMITES_EMPLEADOS[Math.min(...indices)][0];
  const hasta = LIMITES_EMPLEADOS[Math.max(...indices)][1];
  if (hasta == null) return `${desde.toLocaleString('es-AR')} o más`;
  if (desde === 1) return `Hasta ${hasta.toLocaleString('es-AR')}`;
  return `De ${desde} a ${hasta.toLocaleString('es-AR')}`;
}

export const resumirLista = (valores, etiqueta = (v) => v) => {
  if (valores.length === 0) return '';
  const textos = valores.map(etiqueta);
  return textos.length <= 2 ? textos.join(', ') : `${textos.slice(0, 2).join(', ')} y ${textos.length - 2} más`;
};

// Un campo con todas sus opciones marcadas se guarda como TODAS.
const CAMPOS_CON_TODAS = {
  tipos_puesto: TIPOS_PUESTO.map((o) => o.value),
  tipos_empresa: TIPO_EMPRESA_OPCIONES,
  areas: AREAS_DISPONIBLES,
  provincias: PROVINCIAS,
  industrias: INDUSTRIAS_DISPONIBLES,
};
function paraGuardar(listas) {
  const salida = { ...listas };
  Object.entries(CAMPOS_CON_TODAS).forEach(([campo, opciones]) => {
    if (opciones.every((o) => listas[campo].includes(o))) salida[campo] = [TODAS];
  });
  return salida;
}

// Configuración del interés automático (app/services/interes_automatico.py).
// Se abre desde la ruedita de Búsquedas. El interruptor guarda al tocarlo; las
// condiciones, con su botón. Tres bloques (el puesto, las condiciones, la
// empresa) siempre abiertos, cada uno con su scroll. En los campos de opciones
// hay que elegir (vacío = ninguna); "Cualquiera" queda para los sliders.
export default function InteresAutomatico({ alumno, opcionesModalidad, opcionesFranja, onGuardado }) {
  const [activo, setActivo] = useState(alumno.interes_auto_activo);
  const [sueldo, setSueldo] = useState(aTexto(alumno.interes_auto_sueldo_minimo));
  const [match, setMatch] = useState(alumno.interes_auto_matcheabilidad_minima ?? 0);
  const inicial = alumno.interes_auto_filtros || {};
  const [duracion, setDuracion] = useState([
    indiceDuracion(inicial.duracion_minima, 0),
    indiceDuracion(inicial.duracion_maxima, PASOS_DURACION.length - 1),
  ]);
  // Opciones de los campos de tarjetas: "Todas" guardado (migrar_ronda90.py) se
  // muestra con todas marcadas.
  const valoresTarjetas = {
    tipos_puesto: TIPOS_PUESTO.map((o) => o.value),
    modalidades: opcionesModalidad.map((o) => o.value),
    franjas: opcionesFranja.map((o) => o.value),
    tipos_empresa: TIPO_EMPRESA_OPCIONES,
  };
  const todasLasOpciones = { ...valoresTarjetas, areas: AREAS_DISPONIBLES, provincias: PROVINCIAS, industrias: INDUSTRIAS_DISPONIBLES };
  // "Todas" guardado (TODAS) se muestra con todas marcadas.
  const leer = (campo) => {
    const v = inicial[campo] || [];
    return v.includes(TODAS) ? [...todasLasOpciones[campo]] : v;
  };
  const [listas, setListas] = useState({
    tipos_puesto: leer('tipos_puesto'),
    modalidades: leer('modalidades'),
    franjas: leer('franjas'),
    areas: leer('areas'),
    provincias: leer('provincias'),
    industrias: leer('industrias'),
    tipos_empresa: leer('tipos_empresa'),
    tamanos_empresa: inicial.tamanos_empresa || [],
  });
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [error, setError] = useState('');

  const duracionMinima = duracion[0] === 0 ? null : PASOS_DURACION[duracion[0]];
  const duracionMaxima = PASOS_DURACION[duracion[1]];

  // Cambios sin guardar: salir de acá pregunta (salidaSinGuardar.js).
  const condiciones = JSON.stringify({ sueldo, match, duracion, listas });
  const guardadasRef = useRef(condiciones);

  const guardar = async (nuevoActivo) => {
    setGuardando(true);
    setGuardado(false);
    setError('');
    try {
      const res = await fetch(`${API_URL}/alumnos/interes-automatico`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({
          activo: nuevoActivo,
          sueldo_minimo: aNumero(sueldo),
          matcheabilidad_minima: match > 0 ? match : null,
          filtros: { ...paraGuardar(listas), duracion_minima: duracionMinima, duracion_maxima: duracionMaxima },
        }),
      });
      if (!res.ok) {
        setError('No se pudieron guardar las condiciones. Probá de nuevo en un rato.');
        return false;
      }
      guardadasRef.current = condiciones;
      setActivo(nuevoActivo);
      setGuardado(nuevoActivo);
      onGuardado();
      return true;
    } catch (err) {
      setError(ERROR_CONEXION);
      return false;
    } finally {
      setGuardando(false);
    }
  };

  useGuardiaSalida(condiciones !== guardadasRef.current, {
    titulo: '¿Guardás tus condiciones?',
    texto: 'Cambiaste las condiciones del interés automático y todavía no las guardaste. Si salís sin guardar, se pierden.',
    guardar: () => guardar(true),
  });

  const conCambio = (fn) => (...valor) => { setGuardado(false); fn(...valor); };
  const lista = (campo) => conCambio((valor) => setListas((prev) => ({ ...prev, [campo]: valor })));
  const etiquetaDe = (opciones) => (v) => opciones.find((o) => o.value === v)?.label || v;
  // Resumen de un campo de opciones: "Todas" si están todas marcadas.
  const resumenOpciones = (campo, etiqueta) => {
    const v = listas[campo];
    if (v.length === todasLasOpciones[campo].length) return 'Todas';
    return resumirLista(v, etiqueta);
  };

  // La tarjeta ocupa el alto de la pantalla y "Guardar" queda siempre a la
  // vista; si un bloque no entra, se scrollea adentro de él (PanelAlumno.css).
  // Con los bloques uno debajo del otro (1100px o menos) el alto es libre.
  const seccionRef = useRef(null);
  useLayoutEffect(() => {
    const ajustar = () => {
      const el = seccionRef.current;
      if (!el) return;
      // Apagado es solo el interruptor (2026-11-23): con el alto de la
      // pantalla quedaba una tarjeta enorme y vacía.
      if (window.innerWidth <= 1100 || !activo) {
        el.style.height = '';
        return;
      }
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(480, window.innerHeight - arriba - 24)}px`;
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, [activo]);

  const indiceEmpleados = listas.tamanos_empresa.map((v) => CANTIDAD_EMPLEADOS_OPCIONES.indexOf(v)).filter((i) => i >= 0);
  const empleadosDesde = indiceEmpleados.length ? Math.min(...indiceEmpleados) : 0;
  const empleadosHasta = indiceEmpleados.length ? Math.max(...indiceEmpleados) : CANTIDAD_EMPLEADOS_OPCIONES.length - 1;
  const cambiarEmpleados = conCambio((desde, hasta) => {
    const todo = desde === 0 && hasta === CANTIDAD_EMPLEADOS_OPCIONES.length - 1;
    setListas((prev) => ({ ...prev, tamanos_empresa: todo ? [] : CANTIDAD_EMPLEADOS_OPCIONES.slice(desde, hasta + 1) }));
  });

  // Campos de opciones de cada bloque: vacíos no dejan pasar ninguna búsqueda
  // (el bloque dice "Falta elegir N campos").
  const camposDe = {
    puesto: ['tipos_puesto', 'areas'],
    condiciones: ['modalidades', 'franjas', 'provincias'],
    empresa: ['industrias', 'tipos_empresa'],
  };

  const bloques = [
    {
      clave: 'puesto', titulo: 'El puesto',
      contenido: (
        <>
          <Campo titulo="Tipo de puesto" vacio="Ninguno" valor={resumenOpciones('tipos_puesto', etiquetaDe(TIPOS_PUESTO))}>
            <Tarjetas opciones={TIPOS_PUESTO} valores={listas.tipos_puesto} onCambiar={lista('tipos_puesto')} columnas={3} />
          </Campo>
          <Campo titulo="Área" accion={<CasillaTodas opciones={AREAS_DISPONIBLES} valores={listas.areas} onCambiar={lista('areas')} />}>
            <ListaConTodas opciones={AREAS_DISPONIBLES} valores={listas.areas} onCambiar={lista('areas')} placeholder="Elegí una o varias áreas" textoTodas="Todas las áreas" />
          </Campo>
          <Campo titulo="Matcheabilidad mínima" valor={match > 0 ? `${match}% o más` : ''}>
            <Slider
              cantidad={21} desde={match / 5} soloDesde etiqueta="Matcheabilidad mínima"
              onCambiar={conCambio((i) => setMatch(i * 5))}
              marcas={[[0, '0%'], [10, '50%'], [20, '100%']]}
            />
          </Campo>
        </>
      ),
    },
    {
      clave: 'condiciones', titulo: 'Las condiciones',
      contenido: (
        <>
          <Campo titulo="Sueldo mínimo">
            <label className="interes-auto-monto">
              <span>$</span>
              <input type="number" inputMode="numeric" min={0} placeholder="Sin mínimo" aria-label="Sueldo mínimo" value={sueldo} onChange={(e) => conCambio(setSueldo)(e.target.value)} />
              <span>por mes</span>
            </label>
          </Campo>
          <Campo titulo="Duración" valor={resumirDuracion(duracionMinima, duracionMaxima)}>
            <Slider
              cantidad={PASOS_DURACION.length} desde={duracion[0]} hasta={duracion[1]} etiqueta="Duración"
              onCambiar={conCambio((a, b) => setDuracion([a, b]))}
              marcas={[[0, '1 mes'], [6, '12'], [8, '24'], [PASOS_DURACION.length - 1, 'Sin límite']]}
            />
          </Campo>
          <Campo titulo="Modalidad" vacio="Ninguna" valor={resumenOpciones('modalidades', etiquetaDe(opcionesModalidad))}>
            <Tarjetas opciones={opcionesModalidad} valores={listas.modalidades} onCambiar={lista('modalidades')} columnas={3} />
          </Campo>
          <Campo titulo="Horario" vacio="Ninguno" valor={resumenOpciones('franjas', etiquetaDe(opcionesFranja))}>
            <Tarjetas opciones={opcionesFranja} valores={listas.franjas} onCambiar={lista('franjas')} columnas={4} />
          </Campo>
          <Campo titulo="Ubicación" accion={<CasillaTodas opciones={PROVINCIAS} valores={listas.provincias} onCambiar={lista('provincias')} />}>
            <ListaConTodas opciones={PROVINCIAS} valores={listas.provincias} onCambiar={lista('provincias')} placeholder="Elegí una o varias provincias" textoTodas="Todas las provincias" />
          </Campo>
        </>
      ),
    },
    {
      clave: 'empresa', titulo: 'La empresa',
      contenido: (
        <>
          <Campo titulo="Rubro" accion={<CasillaTodas opciones={INDUSTRIAS_DISPONIBLES} valores={listas.industrias} onCambiar={lista('industrias')} />}>
            <ListaConTodas opciones={INDUSTRIAS_DISPONIBLES} valores={listas.industrias} onCambiar={lista('industrias')} placeholder="Elegí uno o varios rubros" textoTodas="Todos los rubros" />
          </Campo>
          <Campo titulo="Tipo de empresa" vacio="Ninguno" valor={resumenOpciones('tipos_empresa', (v) => ETIQUETAS_TIPO_EMPRESA[v] || v)}>
            <Tarjetas
              opciones={TIPO_EMPRESA_OPCIONES.map((v) => ({ value: v, label: ETIQUETAS_TIPO_EMPRESA[v] || v }))}
              valores={listas.tipos_empresa} onCambiar={lista('tipos_empresa')} columnas={3}
            />
          </Campo>
          <Campo titulo="Cantidad de empleados" valor={resumirEmpleados(listas.tamanos_empresa)}>
            <Slider
              cantidad={CANTIDAD_EMPLEADOS_OPCIONES.length} desde={empleadosDesde} hasta={empleadosHasta} etiqueta="Cantidad de empleados"
              onCambiar={cambiarEmpleados}
              marcas={LIMITES_EMPLEADOS.map(([d], i) => [i, i === LIMITES_EMPLEADOS.length - 1 ? '+1000' : String(d)])}
            />
          </Campo>
        </>
      ),
    },
  ];

  return (
    <section ref={seccionRef} className={`interes-auto ${activo ? 'interes-auto-prendido' : ''}`}>
      <div className="interes-auto-cab">
        <div>
          <strong>Interés automático</strong>
          <p>
            Marcamos las búsquedas que cumplen estas condiciones y la empresa ve que te interesan. No es aplicar:
            para eso seguís usando "Aplicar".
          </p>
        </div>
        <Interruptor activo={activo} onCambiar={guardar} etiqueta="Interés automático" />
      </div>

      {activo && (
        <form className="interes-auto-form" onSubmit={(e) => { e.preventDefault(); guardar(true); }}>
          <div className="interes-auto-bloques">
            {bloques.map((b, n) => {
              const faltan = camposDe[b.clave].filter((c) => listas[c].length === 0).length;
              return (
                <div key={b.clave} className="interes-auto-bloque">
                  <div className="interes-auto-bloque-cab">
                    <span className="interes-auto-bloque-numero">{n + 1}</span>
                    <span className="interes-auto-bloque-titulos">
                      <strong>{b.titulo}</strong>
                      <span title={faltan === 0 ? undefined : 'Un campo vacío no deja pasar ninguna búsqueda: elegí al menos una opción o marcá "Todas".'}>{faltan === 0 ? 'Completo' : `Falta elegir ${faltan === 1 ? '1 campo' : `${faltan} campos`}`}</span>
                    </span>
                  </div>
                  <CuerpoConScroll>{b.contenido}</CuerpoConScroll>
                </div>
              );
            })}
          </div>
          <div className="interes-auto-pie">
            {guardado && <span className="campo-ayuda">Condiciones guardadas</span>}
            <button type="submit" className="btn-primario" disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar condiciones'}
            </button>
          </div>
        </form>
      )}
      {error && <div className="error-message">{error}</div>}
    </section>
  );
}
