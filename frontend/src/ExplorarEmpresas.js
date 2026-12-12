import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Guia from './Guia';
import { API_URL } from './config';
import { INDUSTRIAS_DISPONIBLES } from './data/industrias';
import { CANTIDAD_EMPLEADOS_OPCIONES, TIPO_EMPRESA_OPCIONES } from './data/empresas';
import { PROVINCIAS_MAPA, LIMITES_PAIS, proyectar } from './data/provinciasMapa';
import {
  Campo, Tarjetas, Slider, resumirEmpleados, resumirLista, LIMITES_EMPLEADOS, ETIQUETAS_TIPO_EMPRESA,
} from './InteresAutomatico';
import { Interruptor } from './AjustesAvisos';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { abreviarCABA, unirUbicacion } from './ubicacion';
import './ExplorarEmpresas.css';

// "Explorar empresas" del rookee con mapa (Ronda 82, 2026-11-10; boceto
// aprobado https://claude.ai/artifact/17np4BFym8xmk1xiZg6SHg). Tres partes:
// - El mapa de Argentina (límites del IGN, data/provinciasMapa.js): de lejos
//   un número por provincia; al acercarse, los números se parten por zona y
//   cuando entran sin pisarse aparecen las tarjetitas de cada sede. Click en
//   una provincia = ver solo esa, hasta alejarse o hacer click afuera.
// - Filtros (rubro, ofertas compatibles, tipo, empleados: las mismas piezas que
//   el interés automático) que se pliegan con el botón de abajo del zoom.
// - La lista: las empresas de lo que se ve en el mapa, en orden alfabético,
//   con un buscador arriba que busca en todas. Click = el perfil (`onAbrirEmpresa`).
// Sin tarjetas: mapa y lista van directo sobre el lienzo.
// Cada sede es un punto; la empresa aparece una sola vez en la lista. Las
// empresas sin sede ubicada solo se listan con el país entero a la vista.

const VISIBLE_MIN = 120;
const MAX_ESCALA = 9000;
const RADIO_GRUPO = 52;
const TARJETA_ANCHO = 210;
const TARJETA_ALTO = 58;
const TARJETA_SEPARACION = 6;
const OTROS_RUBROS = 'Otros rubros';
const COLORES_INICIALES = ['#2F6BA0', '#1E7A6E', '#8A5A2B', '#5B4F99', '#8E3B5C', '#3F6B2F', '#2B5C8A', '#6E4A1F'];

const normalizar = (t) => (t || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const PROVINCIA_POR_NOMBRE = Object.fromEntries(PROVINCIAS_MAPA.map((p) => [normalizar(p.nombre), p]));
const nombreCorto = (provincia) => abreviarCABA(provincia);
// CABA y la provincia de Buenos Aires cuentan como una sola zona, como en el
// matching (2026-11-27): CABA es tan chica que su número quedaba encima del de
// Buenos Aires y al tocarlo se veía solo la provincia, sin las de CABA.
const CABA = 'Ciudad Autónoma de Buenos Aires';
const zonaDe = (provincia) => (provincia === CABA ? 'Buenos Aires' : provincia);
const nombreZona = (zona) => (zona === 'Buenos Aires' ? 'CABA y Buenos Aires' : nombreCorto(zona));
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function iniciales(nombre) {
  const palabras = nombre.split(/\s+/).filter((w) => w.length > 2 && !/^(de|del|las|los|sa|srl|sas)$/i.test(w));
  const base = palabras.length ? palabras : nombre.split(/\s+/);
  return ((base[0] || '?')[0] + (base[1] ? base[1][0] : (base[0] || '')[1] || '')).toUpperCase();
}

function prepararEmpresas(empresas) {
  return empresas.map((e, i) => {
    const nombre = e.nombre_comercial || e.razon_social;
    const c = {
      id: e.id, nombre, original: e,
      rubro: e.industria || OTROS_RUBROS,
      tipo: e.tipo_empresa || null,
      emp: CANTIDAD_EMPLEADOS_OPCIONES.indexOf(e.cantidad_empleados),
      compat: (e.ofertas_activas || []).length,
      logo: e.logo_url ? `${API_URL}${e.logo_url}` : null,
      ini: iniciales(nombre),
      color: COLORES_INICIALES[(e.id * 7 + i) % COLORES_INICIALES.length],
      ubicacion: unirUbicacion(e.localidad, e.provincia),
      sedes: [],
    };
    const sedes = [...(e.sedes || [])].sort((a, b) => b.principal - a.principal);
    sedes.forEach((s) => {
      if (s.latitud == null || s.longitud == null) return;
      const prov = PROVINCIA_POR_NOMBRE[normalizar(s.provincia)];
      if (!prov) return;
      const [x, y] = proyectar(s.latitud, s.longitud);
      c.sedes.push({
        clave: `${e.id}-${s.id}`, c, x, y, prov: zonaDe(prov.nombre), principal: s.principal,
        // Mismo punto = mismo lugar (aunque la localidad esté escrita distinto).
        lugar: `${x.toFixed(4)}|${y.toFixed(4)}`, localidad: s.localidad,
        ubicacion: unirUbicacion(s.localidad, s.provincia),
      });
    });
    c.totalSedes = Math.max(sedes.length, 1);
    return c;
  });
}

function Logo({ c, tamano = 32 }) {
  const [fallo, setFallo] = useState(false);
  if (c.logo && !fallo) {
    return <img className="xp-logo" src={c.logo} alt="" style={{ width: tamano, height: tamano }} onError={() => setFallo(true)} />;
  }
  return (
    <span className="xp-logo xp-logo-iniciales" aria-hidden="true" style={{ width: tamano, height: tamano, background: c.color, fontSize: Math.round(tamano * 0.38) }}>
      {c.ini}
    </span>
  );
}

function Tarjetita({ sede, resaltada, onAbrir, onHover }) {
  const { c } = sede;
  return (
    <button
      type="button" className={`xp-tarjetita${resaltada ? ' resaltada' : ''}`}
      onClick={() => onAbrir(c)} onPointerEnter={() => onHover([c.id])} onPointerLeave={() => onHover(null)}
    >
      <Logo c={c} />
      <span className="xp-tarjetita-txt">
        <b>{c.nombre}</b>
        <small>{c.rubro}</small>
        <small>{sede.ubicacion}{c.totalSedes > 1 && <span className="xp-sedes"> · {c.totalSedes} sedes</span>}</small>
      </span>
    </button>
  );
}

const letraDe = (nombre) => {
  const l = (nombre || '').trim().charAt(0).toUpperCase();
  if (l === 'Ñ') return l;
  const n = normalizar(l).toUpperCase();
  return /[A-Z]/.test(n) ? n : '#';
};

// En orden alfabético. La letra va en una columna angosta a la izquierda, a la
// altura de la primera empresa de su grupo, y queda fija arriba mientras se
// recorre ese grupo (sin títulos ni rayas, que quedaban toscos).
const ListaEmpresas = memo(function ListaEmpresas({ items, resaltadas, onAbrir, onHover }) {
  const grupos = [];
  items.forEach((it) => {
    const l = letraDe(it.c.nombre);
    if (!grupos.length || grupos[grupos.length - 1].letra !== l) grupos.push({ letra: l, items: [] });
    grupos[grupos.length - 1].items.push(it);
  });
  return grupos.map((g) => (
    <div key={g.letra} className="xp-grupo" role="group" aria-label={g.letra === '#' ? 'Otros' : g.letra}>
      <span className="xp-grupo-letra" aria-hidden="true">{g.letra}</span>
      <div className="xp-grupo-items">
        {g.items.map(({ c, ubicacion }) => (
          <button
            key={c.id} type="button" data-id={c.id}
            className={`xp-item${resaltadas.has(c.id) ? ' resaltada' : ''}`}
            onClick={() => onAbrir(c)} onPointerEnter={() => onHover(c.id)}
          >
            <Logo c={c} tamano={40} />
            <span className="xp-item-txt">
              <b>{c.nombre}</b>
              <small>{[ubicacion, c.rubro].filter(Boolean).join(' · ')}</small>
            </span>
            {c.compat > 0 && <span className="xp-item-ofertas">{plural(c.compat, 'oferta', 'ofertas')}</span>}
          </button>
        ))}
      </div>
    </div>
  ));
});

export default function ExplorarEmpresas({ empresas, onAbrirEmpresa }) {
  const datos = useMemo(() => prepararEmpresas(empresas), [empresas]);
  const todasLasSedes = useMemo(() => datos.flatMap((c) => c.sedes), [datos]);
  const hayDatos = datos.length > 0;

  // ---------- Filtros ----------
  const [rubros, setRubros] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [empDesde, setEmpDesde] = useState(0);
  const [empHasta, setEmpHasta] = useState(CANTIDAD_EMPLEADOS_OPCIONES.length - 1);
  const [soloCompatibles, setSoloCompatibles] = useState(false);
  // En el celular arrancan cerrados: se abren encima del mapa.
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(() => typeof window === 'undefined' || window.innerWidth > 768);
  const rangoCompleto = empDesde === 0 && empHasta === CANTIDAD_EMPLEADOS_OPCIONES.length - 1;

  const pasa = useCallback((c, salvo) => {
    if (soloCompatibles && !c.compat) return false;
    if (salvo !== 'rubro' && rubros.length && !rubros.includes(c.rubro)) return false;
    if (salvo !== 'tipo' && tipos.length && !tipos.includes(c.tipo)) return false;
    if (!rangoCompleto && (c.emp < empDesde || c.emp > empHasta)) return false;
    return true;
  }, [soloCompatibles, rubros, tipos, rangoCompleto, empDesde, empHasta]);

  const filtrosPanel = (soloCompatibles ? 1 : 0) + (rubros.length ? 1 : 0) + (tipos.length ? 1 : 0) + (rangoCompleto ? 0 : 1);
  const limpiarPanel = () => {
    setRubros([]); setSoloCompatibles(false); setTipos([]); setEmpDesde(0); setEmpHasta(CANTIDAD_EMPLEADOS_OPCIONES.length - 1);
  };

  // ---------- Mapa: tamaño, vista y animación ----------
  const mapaRef = useRef(null);
  const [dims, setDims] = useState({ W: 0, H: 0 });
  const [vista, setVista] = useState(null); // { s, tx, ty }
  const vistaRef = useRef(null);
  vistaRef.current = vista;
  const animRef = useRef(0);
  const reducirMovimiento = useMemo(() => typeof window !== 'undefined' && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  const escalaPais = useCallback((W, H) => Math.max(4, Math.min(
    (W - 60) / (LIMITES_PAIS[2] - LIMITES_PAIS[0]), (H - 70) / (LIMITES_PAIS[3] - LIMITES_PAIS[1]),
  )), []);
  const fitS = dims.W ? escalaPais(dims.W, dims.H) : 20;

  const encuadre = useCallback((x0, y0, x1, y1, margen = 60, minimo = 0, d = dims) => {
    const base = escalaPais(d.W, d.H);
    let s = Math.min((d.W - 2 * margen) / Math.max(x1 - x0, 1e-6), (d.H - 2 * margen) / Math.max(y1 - y0, 1e-6));
    s = Math.min(MAX_ESCALA, Math.max(s, minimo, base * 0.85));
    return { s, tx: d.W / 2 - ((x0 + x1) / 2) * s, ty: d.H / 2 - ((y0 + y1) / 2) * s + 14 };
  }, [dims, escalaPais]);
  const vistaPais = useCallback((d = dims) => encuadre(...LIMITES_PAIS, 30, 0, d), [dims, encuadre]);

  const irA = useCallback((destino) => {
    cancelAnimationFrame(animRef.current);
    setHoverMapa(null); // el marcador que estaba bajo el mouse puede desaparecer
    const v0 = vistaRef.current;
    if (!v0 || reducirMovimiento) { setVista(destino); return; }
    const { W, H } = dims;
    const c0 = [(W / 2 - v0.tx) / v0.s, (H / 2 - v0.ty) / v0.s];
    const c1 = [(W / 2 - destino.tx) / destino.s, (H / 2 - destino.ty) / destino.s];
    const t0 = performance.now();
    const paso = (ahora) => {
      let t = Math.min(1, (ahora - t0) / 520);
      t = 1 - (1 - t) ** 3;
      const s = v0.s * (destino.s / v0.s) ** t;
      const cx = c0[0] + (c1[0] - c0[0]) * t;
      const cy = c0[1] + (c1[1] - c0[1]) * t;
      setVista({ s, tx: W / 2 - cx * s, ty: H / 2 - cy * s });
      if (t < 1) animRef.current = requestAnimationFrame(paso);
    };
    animRef.current = requestAnimationFrame(paso);
  }, [dims, reducirMovimiento]);
  useEffect(() => () => cancelAnimationFrame(animRef.current), []);

  // Al cambiar de tamaño (por ejemplo, al plegar los filtros) el mapa conserva
  // su centro; la primera vez muestra el país entero.
  const encuadreRef = useRef(encuadre);
  encuadreRef.current = encuadre;
  const dimsRef = useRef(dims);
  useEffect(() => {
    const el = mapaRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const obs = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const prev = dimsRef.current;
      if (!r.width || !r.height || (r.width === prev.W && r.height === prev.H)) return;
      const nuevo = { W: r.width, H: r.height };
      const v = vistaRef.current;
      if (!v || !prev.W) setVista(encuadreRef.current(...LIMITES_PAIS, 30, 0, nuevo));
      else {
        const cx = (prev.W / 2 - v.tx) / v.s, cy = (prev.H / 2 - v.ty) / v.s;
        setVista({ s: v.s, tx: nuevo.W / 2 - cx * v.s, ty: nuevo.H / 2 - cy * v.s });
      }
      dimsRef.current = nuevo;
      setDims(nuevo);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hayDatos]);

  // ---------- Provincia elegida ----------
  const [foco, setFoco] = useState(null);
  const focoEscalaRef = useRef(0);
  const [popover, setPopover] = useState(null); // `lugar` de una localidad con muchas empresas

  const enfocar = (nombre) => {
    const prov = PROVINCIAS_MAPA.find((p) => p.nombre === nombre);
    const el = mapaRef.current && mapaRef.current.querySelector(`path[data-prov="${prov.id}"]`);
    if (!el || !vista) return;
    const b = el.getBBox();
    const destino = encuadre(b.x, b.y, b.x + b.width, b.y + b.height, 50, fitS * 2.4);
    const quieto = vista.s >= fitS * 2.3 && vista.s >= destino.s;
    focoEscalaRef.current = quieto ? vista.s : destino.s;
    setFoco(nombre); setPopover(null); setTooltip(null);
    if (!quieto) irA(destino);
  };
  const revisarFoco = (s) => {
    if (foco && (s < focoEscalaRef.current * 0.5 || s < fitS * 2.3)) setFoco(null);
  };
  // El mapa se mueve libre mientras se vea tierra: algún punto de una
  // provincia al menos VISIBLE_MIN px adentro de los bordes, o tierra en el
  // centro de la pantalla (muy de cerca, los puntos de muestra quedan lejos
  // entre sí). Si un movimiento la deja afuera, se corre lo mínimo para que
  // vuelva el punto de tierra más cercano: se desliza contra el borde en vez
  // de frenarse de golpe. Los puntos salen de la forma real de cada provincia
  // (una vez, con isPointInFill), no de su rectángulo, que en Tierra del Fuego
  // con Malvinas es casi todo mar.
  const tierraRef = useRef(null);
  const limitar = (v) => {
    const { W, H } = dimsRef.current;
    if (!W || !mapaRef.current) return v;
    const paths = [...mapaRef.current.querySelectorAll('path[data-prov]')];
    if (!paths.length) return v;
    const svg = paths[0].ownerSVGElement;
    const pt = svg && svg.createSVGPoint ? svg.createSVGPoint() : null;
    const dentro = (el, x, y) => {
      if (!pt || !el.isPointInFill) return true;
      pt.x = x; pt.y = y;
      try { return el.isPointInFill(pt); } catch (e) { return true; }
    };
    const enTierra = (x, y) => paths.some((el) => {
      const b = el.getBBox();
      if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) return false;
      return dentro(el, x, y);
    });
    if (!tierraRef.current) {
      const puntos = [];
      paths.forEach((el) => {
        const b = el.getBBox();
        const paso = Math.max(0.05, Math.min(0.25, Math.min(b.width, b.height) / 4));
        for (let x = b.x + paso / 2; x < b.x + b.width; x += paso) {
          for (let y = b.y + paso / 2; y < b.y + b.height; y += paso) {
            if (dentro(el, x, y)) puntos.push([x, y]);
          }
        }
      });
      tierraRef.current = puntos;
    }
    const m = Math.min(VISIBLE_MIN, W / 2, H / 2);
    if (enTierra((W / 2 - v.tx) / v.s, (H / 2 - v.ty) / v.s)) return v;
    let mejor = null;
    for (const [x, y] of tierraRef.current) {
      const sx = x * v.s + v.tx, sy = y * v.s + v.ty;
      const dx = sx < m ? m - sx : sx > W - m ? W - m - sx : 0;
      const dy = sy < m ? m - sy : sy > H - m ? H - m - sy : 0;
      const d = dx * dx + dy * dy;
      if (!d) return v;
      if (!mejor || d < mejor.d) mejor = { dx, dy, d };
    }
    return mejor ? { s: v.s, tx: v.tx + mejor.dx, ty: v.ty + mejor.dy } : v;
  };
  const zoomEn = (px, py, factor) => {
    const v = vistaRef.current;
    if (!v) return;
    const s = Math.max(fitS * 0.85, Math.min(MAX_ESCALA, v.s * factor));
    const k = s / v.s;
    revisarFoco(s);
    setVista(limitar({ s, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k }));
  };
  const zoomBoton = (factor) => {
    const v = vistaRef.current;
    if (!v) return;
    const s = Math.max(fitS * 0.85, Math.min(MAX_ESCALA, v.s * factor));
    revisarFoco(s);
    irA({ s, tx: dims.W / 2 - (dims.W / 2 - v.tx) * (s / v.s), ty: dims.H / 2 - (dims.H / 2 - v.ty) * (s / v.s) });
  };
  const verPais = () => { setFoco(null); setPopover(null); irA(vistaPais()); };

  // ---------- Lo que se ve ----------
  const sedesFiltradas = useMemo(
    () => todasLasSedes.filter((x) => pasa(x.c) && (!foco || x.prov === foco)),
    [todasLasSedes, pasa, foco],
  );
  const caja = vista && dims.W ? {
    x0: -vista.tx / vista.s, y0: -vista.ty / vista.s, x1: (dims.W - vista.tx) / vista.s, y1: (dims.H - vista.ty) / vista.s,
  } : null;
  const enCaja = (p, m = 0) => !caja || (p.x >= caja.x0 - m && p.x <= caja.x1 + m && p.y >= caja.y0 - m && p.y <= caja.y1 + m);
  const aPantalla = (x, y) => [x * vista.s + vista.tx, y * vista.s + vista.ty];
  const modoProvincias = !!vista && vista.s < fitS * 2.3;

  const sedesEnCaja = caja ? sedesFiltradas.filter((x) => enCaja(x)) : sedesFiltradas;
  // El país entero a la vista (no alcanza con que se vean todas las sedes: puede haber pocas).
  const paisEntero = !foco && (!caja || (caja.x0 <= LIMITES_PAIS[0] + 0.5 && caja.y0 <= LIMITES_PAIS[1] + 0.5
    && caja.x1 >= LIMITES_PAIS[2] - 0.5 && caja.y1 >= LIMITES_PAIS[3] - 0.5));

  // Buscador de la lista: con texto busca en todas las empresas (con los
  // filtros puestos), sin importar lo que se ve en el mapa.
  const [busqueda, setBusqueda] = useState('');
  const qLista = normalizar(busqueda);

  // Lista: una fila por empresa, con la sede que se ve (la principal si se ven varias).
  const itemsMapa = useMemo(() => {
    const porEmpresa = new Map();
    sedesEnCaja.forEach((x) => {
      const prev = porEmpresa.get(x.c.id);
      if (!prev || (x.principal && !prev.principal)) porEmpresa.set(x.c.id, x);
    });
    const items = [...porEmpresa.values()].map((x) => ({
      c: x.c,
      ubicacion: x.c.totalSedes > 1 ? `${x.ubicacion} y ${plural(x.c.totalSedes - 1, 'sede', 'sedes')} más` : x.ubicacion,
    }));
    if (paisEntero) {
      datos.filter((c) => !c.sedes.length && pasa(c)).forEach((c) => items.push({ c, ubicacion: c.ubicacion }));
    }
    return items.sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sedesEnCaja.map((x) => x.clave).join(','), paisEntero, datos, pasa]);
  const itemsLista = useMemo(() => {
    if (!qLista) return itemsMapa;
    return datos
      .filter((c) => pasa(c) && normalizar(c.nombre).includes(qLista))
      .map((c) => ({
        c,
        ubicacion: c.totalSedes > 1 ? `${c.ubicacion} y ${plural(c.totalSedes - 1, 'sede', 'sedes')} más` : c.ubicacion,
      }))
      .sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es'));
  }, [qLista, itemsMapa, datos, pasa]);

  // Cuántas empresas hay de cada rubro/tipo en la zona, con el resto de los filtros puestos.
  const conteo = (salvo, valorDe) => {
    const vistas = new Set();
    const cuenta = {};
    todasLasSedes.forEach((x) => {
      if (vistas.has(x.c.id) || (foco && x.prov !== foco) || !enCaja(x) || !pasa(x.c, salvo)) return;
      vistas.add(x.c.id);
      const v = valorDe(x.c);
      cuenta[v] = (cuenta[v] || 0) + 1;
    });
    return cuenta;
  };
  const conteoTipos = conteo('tipo', (c) => c.tipo);

  let zona = 'En todo el país';
  if (qLista) zona = 'En todo el país, con tu búsqueda';
  else if (foco) zona = `Solo en ${nombreZona(foco)}`;
  else if (!paisEntero) {
    const provs = [...new Set(sedesEnCaja.map((x) => x.prov))];
    zona = provs.length === 0 ? 'En la zona que estás viendo'
      : provs.length <= 2 ? `En ${provs.map(nombreZona).join(' y ')}`
        : `En la zona que estás viendo · ${provs.length} provincias`;
  }

  // ---------- Marcadores ----------
  const marcadores = useMemo(() => {
    if (!vista || !dims.W) return { provincias: [], grupos: [], porProvincia: {} };
    const porProvincia = {};
    sedesFiltradas.forEach((x) => { (porProvincia[x.prov] = porProvincia[x.prov] || new Set()).add(x.c.id); });
    if (modoProvincias) return { provincias: Object.keys(porProvincia), grupos: [], porProvincia };
    const margen = 80 / vista.s;
    const grupos = [];
    sedesFiltradas.forEach((x) => {
      if (!(x.x >= caja.x0 - margen && x.x <= caja.x1 + margen && x.y >= caja.y0 - margen && x.y <= caja.y1 + margen)) return;
      const px = x.x * vista.s + vista.tx, py = x.y * vista.s + vista.ty;
      let g = grupos.find((q) => Math.abs(q.sx - px) < RADIO_GRUPO && Math.abs(q.sy - py) < RADIO_GRUPO);
      if (!g) { g = { sx: px, sy: py, items: [] }; grupos.push(g); }
      g.items.push(x);
    });
    grupos.forEach((g, i) => {
      g.clave = `${i}-${g.items[0].clave}`;
      g.x = g.items.reduce((a, x) => a + x.x, 0) / g.items.length;
      g.y = g.items.reduce((a, x) => a + x.y, 0) / g.items.length;
      g.px = g.x * vista.s + vista.tx; g.py = g.y * vista.s + vista.ty;
      g.ids = [...new Set(g.items.map((x) => x.c.id))];
      g.mismaLocalidad = g.items.every((x) => x.lugar === g.items[0].lugar);
      g.tarjetas = g.mismaLocalidad && g.items.length <= 3;
    });
    // Tarjetitas solo donde entran sin pisar a nadie; si no, número.
    const ocupado = [];
    const choca = (b) => ocupado.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const cajaBurbuja = (g) => ({ x0: g.px - 24, x1: g.px + 24, y0: g.py - 24, y1: g.py + 34 });
    grupos.filter((g) => !g.tarjetas).forEach((g) => ocupado.push(cajaBurbuja(g)));
    grupos.filter((g) => g.tarjetas).sort((a, b) => a.items.length - b.items.length || a.py - b.py).forEach((g) => {
      const alto = g.items.length * (TARJETA_ALTO + TARJETA_SEPARACION);
      const b = { x0: g.px - TARJETA_ANCHO / 2 - 6, x1: g.px + TARJETA_ANCHO / 2 + 6, y0: g.py - 8, y1: g.py + 14 + alto };
      if (choca(b)) { g.tarjetas = false; ocupado.push(cajaBurbuja(g)); } else ocupado.push(b);
    });
    return { provincias: [], grupos, porProvincia };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, dims, sedesFiltradas, modoProvincias]);

  const maxPorProvincia = Math.max(1, ...Object.values(marcadores.porProvincia).map((s) => s.size));

  // ---------- Resaltado mapa <-> lista ----------
  const [hoverLista, setHoverLista] = useState(null);
  const [hoverMapa, setHoverMapa] = useState(null);
  const resaltadasLista = useMemo(() => new Set(hoverMapa || []), [hoverMapa]);
  const marcadoEn = (ids) => hoverLista != null && ids.includes(hoverLista);

  // ---------- Interacción con el mapa ----------
  const punteros = useRef(new Map());
  const pellizco = useRef(null);
  const arrastrado = useRef(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [tooltip, setTooltip] = useState(null);

  const alBajar = (ev) => {
    if (ev.target.closest('.xp-zoom, .xp-popover, .xp-foco')) return;
    punteros.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY });
    arrastrado.current = false;
    cancelAnimationFrame(animRef.current);
    if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      pellizco.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const alMover = (ev) => {
    const p = punteros.current.get(ev.pointerId);
    if (!p) {
      const path = modoProvincias && !foco && ev.target.closest && ev.target.closest('path[data-prov]');
      if (path) {
        const nombre = zonaDe(path.getAttribute('data-nombre'));
        const n = marcadores.porProvincia[nombre] ? marcadores.porProvincia[nombre].size : 0;
        const r = mapaRef.current.getBoundingClientRect();
        setTooltip({ x: ev.clientX - r.left, y: ev.clientY - r.top, nombre: nombreZona(nombre), n });
      } else if (tooltip) setTooltip(null);
      return;
    }
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (!arrastrado.current && Math.hypot(p.x - p.x0, p.y - p.y0) > 4) {
      arrastrado.current = true;
      try { mapaRef.current.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ }
      setArrastrando(true); setTooltip(null);
    }
    const v = vistaRef.current;
    if (punteros.current.size === 2 && pellizco.current) {
      const [a, b] = [...punteros.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = mapaRef.current.getBoundingClientRect();
      zoomEn((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pellizco.current);
      pellizco.current = d;
    } else if (arrastrado.current && v) {
      const nueva = limitar({ s: v.s, tx: v.tx + dx, ty: v.ty + dy });
      vistaRef.current = nueva;
      setVista(nueva);
    }
  };
  const alSoltar = (ev) => {
    punteros.current.delete(ev.pointerId);
    if (punteros.current.size < 2) pellizco.current = null;
    if (!punteros.current.size) {
      setArrastrando(false);
      setTimeout(() => { arrastrado.current = false; }, 0);
    }
  };

  // La rueda necesita un listener no pasivo para poder frenar el scroll de la página.
  const zoomEnRef = useRef(zoomEn);
  zoomEnRef.current = zoomEn;
  useEffect(() => {
    const el = mapaRef.current;
    if (!el) return undefined;
    const rueda = (ev) => {
      ev.preventDefault();
      cancelAnimationFrame(animRef.current);
      const r = el.getBoundingClientRect();
      zoomEnRef.current(ev.clientX - r.left, ev.clientY - r.top, Math.exp(-ev.deltaY * 0.0016));
    };
    el.addEventListener('wheel', rueda, { passive: false });
    return () => el.removeEventListener('wheel', rueda);
  }, [hayDatos]);

  const alDobleClick = (ev) => {
    if (ev.target.closest('.xp-zoom, .xp-popover, .xp-tarjetita, .xp-foco') || !vista) return;
    const r = mapaRef.current.getBoundingClientRect();
    const px = ev.clientX - r.left, py = ev.clientY - r.top;
    const s = Math.min(MAX_ESCALA, vista.s * 2.2);
    irA({ s, tx: px - (px - vista.tx) * (s / vista.s), ty: py - (py - vista.ty) * (s / vista.s) });
  };

  const sinArrastre = (fn) => (...args) => { if (!arrastrado.current) fn(...args); };
  const abrirEmpresaMapa = sinArrastre((c) => onAbrirEmpresa(c.original));

  const abrirGrupo = (g) => {
    if (g.mismaLocalidad) {
      const s = Math.min(MAX_ESCALA, Math.max(vista.s * 2.5, fitS * 18));
      if (g.items.length > 3) setPopover(g.items[0].lugar);
      irA({ s, tx: dims.W / 2 - g.x * s - 80, ty: dims.H / 2 - g.y * s });
      return;
    }
    const xs = g.items.map((x) => x.x), ys = g.items.map((x) => x.y);
    irA(encuadre(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 110, vista.s * 1.8));
  };

  const alClick = (ev) => {
    if (arrastrado.current) return;
    if (ev.target.closest('.xp-popover, .xp-zoom, .xp-foco, .xp-tarjetita, .xp-burbuja')) return;
    const path = ev.target.closest('path[data-prov]');
    if (path) {
      const nombre = zonaDe(path.getAttribute('data-nombre'));
      if (nombre !== foco) enfocar(nombre);
      return;
    }
    if (foco) { setFoco(null); setPopover(null); return; }
    if (popover) setPopover(null);
  };

  useEffect(() => {
    if (!popover) return undefined;
    const tecla = (ev) => { if (ev.key === 'Escape') setPopover(null); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [popover]);

  // En el celular los filtros tapan el mapa (y el botón que los abre): se
  // cierran con la ×, con "Ver N empresas" o con Escape.
  useEffect(() => {
    if (!filtrosAbiertos) return undefined;
    const tecla = (ev) => { if (ev.key === 'Escape' && window.innerWidth <= 768) setFiltrosAbiertos(false); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [filtrosAbiertos]);

  // ---------- Rubros del filtro ----------
  const listaRef = useRef(null);

  const opcionesRubro = useMemo(() => {
    const presentes = new Set(datos.map((c) => c.rubro));
    const lista = [...INDUSTRIAS_DISPONIBLES.filter((r) => presentes.has(r)),
      ...[...presentes].filter((r) => r !== OTROS_RUBROS && !INDUSTRIAS_DISPONIBLES.includes(r)).sort((a, b) => a.localeCompare(b, 'es'))];
    if (presentes.has(OTROS_RUBROS)) lista.push(OTROS_RUBROS);
    return lista;
  }, [datos]);

  // ---------- Render ----------
  if (!datos.length) return <p>Todavía no hay empresas verificadas para mostrar.</p>;

  const transformacion = vista ? `matrix(${vista.s} 0 0 ${vista.s} ${vista.tx} ${vista.ty})` : undefined;
  const sedesPopover = popover ? sedesFiltradas.filter((x) => x.lugar === popover) : [];
  const etiquetas = [];
  if (vista && !modoProvincias) {
    if (vista.s < fitS * 14) {
      PROVINCIAS_MAPA.forEach((p) => {
        if (p.id === 'AR-C' || (foco && zonaDe(p.nombre) !== foco)) return;
        const [x, y] = aPantalla(p.c[0], p.c[1]);
        if (x > -50 && x < dims.W + 50 && y > -20 && y < dims.H + 20) etiquetas.push({ k: p.id, x, y: y + 26, texto: p.nombre, tipo: '' });
      });
    }
  }
  if (vista && vista.s > fitS * 1.2 && (!foco || foco === 'Tierra del Fuego')) {
    const [mx, my] = aPantalla(...proyectar(-51.75, -59.3));
    etiquetas.push({ k: 'malvinas', x: mx, y: my + 30, texto: 'Islas Malvinas', tipo: 'isla' });
  }

  return (
    <div className="xp">
      <Guia clave="explorar-empresas" listo={!!empresas && empresas.length > 0} />
      <section className="xp-explorador" aria-label="Mapa y filtros">
        <div className="xp-cuerpo">
          <div
            ref={mapaRef}
            data-guia="xp-mapa"
            className={`xp-mapa${modoProvincias ? ' modo-provincias' : ''}${foco ? ' en-foco' : ''}${arrastrando ? ' arrastrando' : ''}`}
            onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar}
            onPointerLeave={() => setTooltip(null)} onClick={alClick} onDoubleClick={alDobleClick}
          >
            <svg className="xp-svg" aria-hidden="true">
              <g transform={transformacion}>
                {/* Las elegidas van al final: si no, la vecina dibujada después tapa
                    su borde azul en el límite que comparten. */}
                {(foco ? [...PROVINCIAS_MAPA].sort((a, b) => (zonaDe(a.nombre) === foco) - (zonaDe(b.nombre) === foco)) : PROVINCIAS_MAPA).map((p) => {
                  const n = marcadores.porProvincia[zonaDe(p.nombre)] ? marcadores.porProvincia[zonaDe(p.nombre)].size : 0;
                  const relleno = modoProvincias && n && !foco
                    ? `color-mix(in srgb, var(--blue-500) ${Math.round(8 + 30 * Math.sqrt(n / maxPorProvincia))}%, var(--xp-tierra))`
                    : undefined;
                  const clase = foco ? (zonaDe(p.nombre) === foco ? 'dentro' : 'fuera') : '';
                  return <path key={p.id} d={p.d} data-prov={p.id} data-nombre={p.nombre} className={`xp-prov ${clase}`} style={relleno ? { fill: relleno } : undefined} />;
                })}
              </g>
            </svg>

            <div className="xp-capa">
              {etiquetas.map((e) => (
                <span key={e.k} className={`xp-etiqueta ${e.tipo}`} style={{ left: e.x, top: e.y }}>{nombreCorto(e.texto)}</span>
              ))}
            </div>

            <div className="xp-capa">
              {vista && modoProvincias && marcadores.provincias.map((nombre) => {
                const p = PROVINCIAS_MAPA.find((x) => x.nombre === nombre);
                const ids = [...marcadores.porProvincia[nombre]];
                const [x, y] = aPantalla(p.c[0], p.c[1]);
                const d = Math.round(24 + 18 * Math.sqrt(ids.length / maxPorProvincia));
                return (
                  <button
                    key={nombre} type="button" className={`xp-burbuja${marcadoEn(ids) ? ' resaltada' : ''}`} style={{ left: x, top: y }}
                    aria-label={`${nombreZona(nombre)}: ${plural(ids.length, 'empresa', 'empresas')}`}
                    onClick={sinArrastre(() => enfocar(nombre))} onPointerEnter={() => setHoverMapa(ids)} onPointerLeave={() => setHoverMapa(null)}
                  >
                    <span className="xp-bola" style={{ width: d, height: d, fontSize: d > 34 ? 14 : 12.5 }}>{ids.length}</span>
                  </button>
                );
              })}
              {vista && !modoProvincias && marcadores.grupos.map((g) => {
                if (g.tarjetas) {
                  return (
                    <React.Fragment key={g.clave}>
                      <span className="xp-pin" style={{ left: g.px, top: g.py }} />
                      <div className="xp-colgante" style={{ left: g.px - TARJETA_ANCHO / 2, top: g.py + 12 }}>
                        {g.items.map((x) => (
                          <Tarjetita key={x.clave} sede={x} resaltada={marcadoEn([x.c.id])} onAbrir={abrirEmpresaMapa} onHover={setHoverMapa} />
                        ))}
                      </div>
                    </React.Fragment>
                  );
                }
                if (g.ids.length === 1) {
                  const { c } = g.items[0];
                  return (
                    <button
                      key={g.clave} type="button" className={`xp-burbuja xp-burbuja-logo${marcadoEn(g.ids) ? ' resaltada' : ''}`}
                      style={{ left: g.px, top: g.py }} aria-label={c.nombre} title={c.nombre}
                      onClick={sinArrastre(() => abrirGrupo(g))} onPointerEnter={() => setHoverMapa(g.ids)} onPointerLeave={() => setHoverMapa(null)}
                    >
                      <Logo c={c} tamano={30} />
                    </button>
                  );
                }
                const n = g.ids.length;
                const d = Math.round(26 + 6 * Math.log2(n + 1));
                const pie = g.mismaLocalidad ? nombreCorto(g.items[0].localidad)
                  : (g.items.every((x) => x.prov === g.items[0].prov) && vista.s < fitS * 6 ? nombreZona(g.items[0].prov) : '');
                return (
                  <button
                    key={g.clave} type="button" className={`xp-burbuja${marcadoEn(g.ids) ? ' resaltada' : ''}`}
                    style={{ left: g.px, top: g.py }} aria-label={`${plural(n, 'empresa', 'empresas')}${pie ? ` en ${pie}` : ''}`}
                    onClick={sinArrastre(() => abrirGrupo(g))} onPointerEnter={() => setHoverMapa(g.ids)} onPointerLeave={() => setHoverMapa(null)}
                  >
                    <span className="xp-bola" style={{ width: d, height: d }}>{n}</span>
                    {pie && <span className="xp-pie">{pie}</span>}
                  </button>
                );
              })}
              {vista && popover && sedesPopover.length > 0 && !modoProvincias && (() => {
                const x0 = sedesPopover[0];
                const [x, y] = aPantalla(x0.x, x0.y);
                const left = Math.max(8, Math.min(dims.W - 248, x + 30));
                const top = Math.max(56, Math.min(dims.H - 310, y - 40));
                return (
                  <div className="xp-popover" style={{ left, top }} role="dialog" aria-label={`Empresas en ${nombreCorto(x0.localidad)}`}>
                    <header>
                      <span>{nombreCorto(x0.localidad)} · {sedesPopover.length}</span>
                      <button type="button" aria-label="Cerrar" onClick={() => setPopover(null)}>×</button>
                    </header>
                    <div className="xp-popover-lista">
                      {[...sedesPopover].sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es')).map((s) => (
                        <Tarjetita key={s.clave} sede={s} resaltada={marcadoEn([s.c.id])} onAbrir={(c) => onAbrirEmpresa(c.original)} onHover={setHoverMapa} />
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="xp-arriba">
              <div>
                {foco && (
                  <button type="button" className="xp-foco" onClick={() => setFoco(null)} aria-label={`Dejar de ver solo ${nombreZona(foco)}`}>
                    Solo {nombreZona(foco)} <span aria-hidden="true">×</span>
                  </button>
                )}
              </div>
              <div className="xp-controles">
              <div className="xp-zoom">
                <button type="button" aria-label="Acercar" onClick={() => zoomBoton(1.8)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
                <button type="button" aria-label="Alejar" onClick={() => zoomBoton(1 / 1.8)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg></button>
                <button type="button" aria-label="Ver todo el país" onClick={verPais}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg></button>
              </div>
              <button
                type="button" className={`xp-btn-filtros${filtrosAbiertos ? ' activo' : ''}`} data-guia="xp-filtros"
                aria-label={filtrosAbiertos ? 'Ocultar filtros' : 'Mostrar filtros'} title="Filtros"
                aria-expanded={filtrosAbiertos} aria-controls="xp-panel-filtros" onClick={() => setFiltrosAbiertos((a) => !a)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
                {filtrosPanel > 0 && <span className="xp-contador">{filtrosPanel}</span>}
              </button>
              </div>
            </div>
            {/* Con una provincia elegida, en ese lugar va el chip "Solo …". */}
            {!foco && <div className="xp-ayuda">Arrastrá para moverte · rueda o pellizco para acercar · click en una provincia para ver solo esa</div>}
            {tooltip && (
              <div className="xp-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
                <b>{tooltip.nombre}</b> · {plural(tooltip.n, 'empresa', 'empresas')}
              </div>
            )}
          </div>

          {/* Solo en el celular (movil.css): fondo oscuro detrás de la hoja de filtros. */}
          {filtrosAbiertos && <div className="xp-filtros-fondo" aria-hidden="true" onClick={() => setFiltrosAbiertos(false)} />}
          <aside className={`xp-filtros${filtrosAbiertos ? '' : ' cerrado'}`} id="xp-panel-filtros" aria-label="Filtros" aria-hidden={!filtrosAbiertos}>
            <div className="xp-filtros-interior">
              <div className="xp-filtros-cab">
                <h3>Filtros</h3>
                {filtrosPanel > 0 && <button type="button" className="link-btn" onClick={limpiarPanel}>Limpiar</button>}
                <button type="button" className="xp-filtros-cerrar" aria-label="Cerrar filtros" onClick={() => setFiltrosAbiertos(false)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              </div>
              <div className="xp-filtros-cuerpo">
                <div className="xp-interruptor">
                  <span>
                    <b>Con ofertas para vos</b>
                    <small>Solo empresas con ofertas activas compatibles con vos</small>
                  </span>
                  <Interruptor activo={soloCompatibles} onCambiar={setSoloCompatibles} etiqueta="Solo empresas con ofertas compatibles" />
                </div>
                <Campo titulo="Rubro">
                  <BuscadorMultiSelect opciones={opcionesRubro} valores={rubros} onChange={setRubros} placeholder="Buscá uno o varios rubros" />
                </Campo>
                <Campo titulo="Tipo de empresa" valor={resumirLista(tipos, (v) => ETIQUETAS_TIPO_EMPRESA[v] || v)}>
                  <Tarjetas
                    opciones={TIPO_EMPRESA_OPCIONES.map((v) => ({
                      value: v,
                      label: <>{ETIQUETAS_TIPO_EMPRESA[v] || v}<span className="xp-tarjeta-cuenta">{plural(conteoTipos[v] || 0, 'empresa', 'empresas')}</span></>,
                    }))}
                    valores={tipos} onCambiar={setTipos} columnas={2}
                  />
                </Campo>
                <Campo titulo="Cantidad de empleados" valor={rangoCompleto ? '' : resumirEmpleados(CANTIDAD_EMPLEADOS_OPCIONES.slice(empDesde, empHasta + 1))}>
                  <Slider
                    cantidad={CANTIDAD_EMPLEADOS_OPCIONES.length} desde={empDesde} hasta={empHasta} etiqueta="Cantidad de empleados"
                    onCambiar={(d, h) => { setEmpDesde(d); setEmpHasta(h); }}
                    marcas={LIMITES_EMPLEADOS.map(([d], i) => [i, i === LIMITES_EMPLEADOS.length - 1 ? '+1000' : String(d)])}
                  />
                </Campo>
                <p className="xp-nota">La ubicación la elegís con el mapa.</p>
              </div>
              <div className="xp-filtros-pie">
                <button type="button" className="btn-primario" onClick={() => setFiltrosAbiertos(false)}>
                  Ver {plural(itemsLista.length, 'empresa', 'empresas')}
                </button>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section className="xp-lista-col" aria-label="Empresas" data-guia="xp-lista">
        <div className="xp-lista-cab">
          <label className="xp-lista-buscar" htmlFor="xp-buscar-empresa">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input id="xp-buscar-empresa" type="search" autoComplete="off" placeholder="Buscar una empresa" value={busqueda} onChange={(ev) => setBusqueda(ev.target.value)} />
          </label>
          <div className="xp-lista-cab-linea">
            <h3>{plural(itemsLista.length, 'empresa', 'empresas')}</h3>
            {!paisEntero && !qLista && <button type="button" className="link-btn" onClick={verPais}>Ver todo el país</button>}
          </div>
          <small>{zona}</small>
        </div>
        <div className="xp-lista" ref={listaRef} onPointerLeave={() => setHoverLista(null)}>
          {itemsLista.length ? (
            <ListaEmpresas items={itemsLista} resaltadas={resaltadasLista} onAbrir={(c) => onAbrirEmpresa(c.original)} onHover={setHoverLista} />
          ) : (
            <div className="xp-vacio">
              <b>No hay empresas acá</b>
              <span>{qLista ? 'Ninguna empresa coincide con tu búsqueda.' : filtrosPanel ? 'Probá con otros filtros o mirá todo el país.' : 'Alejá el mapa o mirá todo el país.'}</span>
              <div className="xp-vacio-botones">
                {filtrosPanel > 0 && (
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={limpiarPanel}>Limpiar filtros</button>
                )}
                <button type="button" className="btn-secundario-outline btn-chico" onClick={verPais}>Ver todo el país</button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
