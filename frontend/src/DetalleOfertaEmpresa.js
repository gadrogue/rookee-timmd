import React, { useState, useEffect, useMemo, useRef } from 'react';
import Cargando from './Cargando';
import { limpiarSesion } from './sessionGuard';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import './PanelEmpresa.css';
import SidebarEmpresa from './SidebarEmpresa';
import AppTopbarEmpresa from './AppTopbarEmpresa';
import { CamposDesplegables, OpcionesFiltro, useDesplegable } from './FiltrosDesplegables';
import { OTRA_OPCION } from './data/ubicaciones';
import { AREAS_DISPONIBLES, AREA_ROTATIVA } from './data/areas';
import { API_URL } from './config';
import { remuneracionDesdeOferta, payloadRemuneracion, errorRemuneracion } from './remuneracion';
import { formatFechaDMA } from './formatoFecha';
import { partesUbicacion } from './ubicacion';
import { abreviarCarrera, abreviarUniversidad } from './data/abreviaturas';
import CandidatoPreview from './CandidatoPreview';
import BloqueoPremium from './BloqueoPremium';
import ComparadorRookees, { ComparadorBloqueado, estadoComparar, COMPARAR_MAXIMO } from './ComparadorRookees';
import { lineaBusqueda } from './TarjetaBusquedaEmpresa';
import MenuPuntos from './MenuPuntos';
import CambiarResponsable, { textoResponsable } from './CambiarResponsable';
import useEquipo from './useEquipo';
import { ETIQUETA_DISPONIBILIDAD } from './CandidatoPreview';
import ModalConfirmacion from './ModalConfirmacion';
import { useGuardiaSalida, useHuella } from './salidaSinGuardar';
import ContactarVarios from './ContactarVarios';
import CompartirPreseleccion from './CompartirPreseleccion';
import CamposBusqueda, { PESO_TOTAL_OBJETIVO, sumaPesos } from './CamposBusqueda';
import { ajustarPorTipoPuesto, errorTipoPuesto, payloadTipoPuesto, tipoPuestoDesdeOferta } from './tipoPuesto';
import { ofertasDemo, candidatosDemoPorOferta } from './demoEstadisticas';
import { agregarEncuestaLocal } from './encuestaAgregada';
import EstadisticasEmpresa from './EstadisticasEmpresa';
import PestanasInternas from './PestanasInternas';
import Guia from './Guia';
import CartelFuncionPaga from './CartelFuncionPaga';
import RenovarBusqueda from './RenovarBusqueda';
import FichaBusqueda from './FichaBusqueda';
import VistaPreviaBusqueda from './VistaPreviaBusqueda';
import ProgramaPerfiles from './ProgramaPerfiles';
import { chipPlanConEstado, chipPlanRelevante, ofrecerRenovar, textoRenovar, formatoPesos, PRECIO_RENOVACION_30 } from './planBusqueda';
import './PlanBusqueda.css';
import { puedePublicarParecida } from './busquedaParecida';
import { Plegable, Flotante } from './Animado';
import { preguntasParaGuardar, preguntasDesdeOferta, errorPreguntas } from './PreguntasAplicar';
import { ERROR_CONEXION } from './textos';
import { avisarError, avisarOk } from './avisosFlotantes';
import CartelPedido from './CartelPedido';

// Página standalone de UNA oferta, del lado empresa (2026-08-26, rediseño de
// "Mis Ofertas" — ver claude/diseno-rediseno-visual-paneles.md, pedido de
// Gonzalo). Antes, cada tarjeta de "Mis Ofertas" tenía dos botones que
// expandían contenido INLINE en la misma tarjeta ("Ver detalle" y "Ver
// candidatos"), amontonando demasiada información junta. Ahora ambos se
// unifican acá: el detalle completo de la oferta arriba, la lista de
// candidatos (con filtros, rescate y shortlist) debajo — todo en una
// pestaña nueva, mismo patrón que DetalleOfertaAlumno.js del lado alumno.
//
// Decisiones de diseño tomadas acá (sin un patrón exacto a seguir):
//  - Los sliders de PESO de la matcheabilidad NO se hicieron editables en
//    esta página en la primera versión — eso cambió en la ronda siguiente
//    (2026-08-26, pedido de Gonzalo, punto 1): "Editar" ahora abre el
//    mecanismo de edición completo ACÁ MISMO en vez de redirigir a
//    PanelEmpresa.js. Se DUPLICÓ a propósito el mecanismo entero
//    (formEdicion/errorEdicion/guardandoEdicion, iniciarEdicionOferta,
//    cancelarEdicionOferta, los 3 handlers de cambio, guardarEdicionOferta,
//    armarPayloadOferta y camposOferta) desde PanelEmpresa.js — mismo
//    criterio que ya se usa en todo este archivo y en
//    DetalleOfertaAlumno.js: páginas standalone no comparten closures entre
//    sí, se duplica lo que haga falta. El mecanismo de `?editar=<id>` que
//    quedó en PanelEmpresa.js sigue existiendo tal cual (por si se usa
//    desde otro lado), pero el botón "Editar" de ACÁ ya no lo dispara.
//  - "Contactar" y "Ver shortlist" no pueden abrir el chat/la carpeta
//    completos en esta pestaña (esas UIs viven enteras dentro del panel
//    principal) — la acción dispara el request igual (crea/reabre el hilo,
//    o confirma el toggle) y deja un link "Ir a Mensajes"/"Ir a Carpetas"
//    hacia /panel-empresa para continuar ahí.
//  - "Aplica / en shortlist / contactado" (pedido para el preview de
//    candidato): el backend no trackea "contactado" en ningún lado hoy, así
//    que el indicador de estado usa lo que sí existe — si aplica el filtro
//    duro, si está en la shortlist, y el interes_label del alumno
//    (le interesa / no dijo nada / no le interesa).
//  - Sidebar completo (2026-08-26, pedido de Gonzalo, punto 4): antes esta
//    página tenía un `.panel-header-simple` (solo logo+empresa+salir, sin
//    navegación). Ahora usa el mismo layout `.panel-body` (sidebar +
//    `.panel-main-area`) que PanelEmpresa.js, con el sidebar extraído a
//    SidebarEmpresa.js (compartido, evita triplicar el ResizeObserver del
//    colapso responsive — ver ese archivo). Ningún tab de los 6 corresponde
//    a esta página, así que se le pasa `tab={null}` (ningún ítem activo) y
//    `onNavegarTab` navega a `/panel-empresa?tab=<tab>` en vez de cambiar
//    de tab in-place.

const ESTADO_OFERTA_LABELS = { activa: 'Activa', pausada: 'Pausada', cerrada: 'Cerrada', cubierta: 'Cubierta' };
// Mismo criterio que ESTADO_OFERTA_DOT en PanelEmpresa.js: verde para
// activa, gris para pausada/cubierta, rojo para cerrada.
const ESTADO_OFERTA_DOT = { activa: 'status-dot-green', pausada: 'status-dot-gray', cerrada: 'status-dot-red', cubierta: 'status-dot-gray' };
// Opciones para ordenar la lista de candidatos (Ronda 54, 2026-09-17,
// pedido de Gonzalo) — mismo patrón que ORDEN_OPCIONES en PanelAlumno.js.
// Matcheabilidad queda primera (default) por ser la más usada para decidir
// a quién contactar primero.
// Lista de rookees en tres bloques plegables (2026-11-19, pedido de Gonzalo;
// mismo criterio que las Búsquedas del rookee): Preseleccionados (destacado),
// Pendientes (sin decisión tuya) y Descartados (en gris, plegado). Reemplazó a
// la pantalla de preselección (PreseleccionesEmpresa.js) y al filtro
// "Estado". Un rookee preseleccionado y descartado a la vez va en
// Preseleccionados. Lo abierto o cerrado se recuerda por navegador.
// Desde el 2026-11-23 (boceto https://claude.ai/artifact/Q9mW1reapfqCs8ggqcze9y)
// la lista va en dos pestañas: "Aplicaron" (la lista de trabajo) y
// "Compatibles" (los que no aplicaron, a los que igual se puede preseleccionar
// o descartar: decisión de Gonzalo). Antes, el bloque Pendientes mezclaba a
// los que aplicaron sin revisar con todos los compatibles que nunca
// respondieron. Los preseleccionados van todos juntos en "Aplicaron", hayan
// aplicado o no, para que Compartir y Contactar tomen a todos.
const BLOQUES_ROOKEES = [
  // Preseleccionados primero (2026-11-23, pedido de Gonzalo): es la lista
  // corta a la que se vuelve; los sin revisar tienen "Revisión rápida".
  { id: 'preseleccionados', titulo: 'Preseleccionados', pestana: 'aplicaron' },
  { id: 'sin-revisar', titulo: 'Sin revisar', pestana: 'aplicaron' },
  { id: 'en-contacto', titulo: 'En contacto', pestana: 'aplicaron' },
  { id: 'descartados', titulo: 'Descartados', pestana: 'aplicaron' },
  // Los preseleccionados que no aplicaron se ven también acá, así la cuenta
  // de "No aplicaron" coincide con lo que muestra (2026-11-23).
  { id: 'compatibles-preseleccionados', titulo: 'Preseleccionados', pestana: 'compatibles' },
  { id: 'compatibles', titulo: 'Compatibles', pestana: 'compatibles' },
  { id: 'compatibles-descartados', titulo: 'Descartados', pestana: 'compatibles' },
  { id: 'no-interesa', titulo: 'Dijeron que no les interesa', pestana: 'compatibles' },
];
const BLOQUES_ABIERTOS_INICIAL = {
  'sin-revisar': true, preseleccionados: true, 'en-contacto': true, descartados: false,
  'compatibles-preseleccionados': true, compatibles: true, 'compatibles-descartados': false, 'no-interesa': false,
};
const CLAVE_BLOQUES_ROOKEES = 'rookee-bloques-rookees';
const leerBloquesAbiertos = () => {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_BLOQUES_ROOKEES) || 'null');
    if (guardado && typeof guardado === 'object') return { ...BLOQUES_ABIERTOS_INICIAL, ...guardado };
  } catch (e) { /* sin almacenamiento: se usan los de siempre */ }
  return { ...BLOQUES_ABIERTOS_INICIAL };
};
// Los que dijeron "No me interesa" van en gris y sin botones (salvo "Quitar de
// preselección"); el perfil se puede abrir igual.
const noLeInteresa = (c) => c.interes_label === 'no le interesa';
const aplico = (c) => c.interes_label === 'interesado';

// Primera búsqueda paga de regalo (Ronda 100, artboard 3 del boceto
// https://claude.ai/artifact/VVycrYrQuuy9LfvpAmERWc): desde 7 días antes de
// vencer, lo que le dio la búsqueda y cómo seguir. Las conversaciones son las
// que la empresa tiene con rookees de esta lista (el chat es por par, no por búsqueda).
const DIA_MS = 86400000;
const diasParaVencer = (o) => Math.ceil((new Date(o.vence_el).getTime() - Date.now()) / DIA_MS);
const regaloPorVencer = (o) => !!o && o.de_regalo && o.plan_busqueda === 'paga' && !o.vencida && !!o.vence_el
  && (o.estado === 'activa' || o.estado === 'pausada') && diasParaVencer(o) <= 7 && o.renovable && !o.renovacion_pedida;

function RegaloPorVencer({ oferta, candidatos, onRenovar, onCubierta }) {
  const compatibles = candidatos.filter((c) => c.aplica).length;
  const aplicaron = candidatos.filter(aplico).length;
  const charlas = candidatos.filter((c) => c.en_chat);
  const sinAplicar = charlas.filter((c) => !aplico(c)).length;
  const numeros = [
    [compatibles, compatibles === 1 ? 'rookee compatible' : 'rookees compatibles'],
    [aplicaron, aplicaron === 1 ? 'aplicó' : 'aplicaron'],
    [charlas.length, charlas.length === 1 ? 'conversación' : 'conversaciones'],
    ...(sinAplicar > 0 ? [[sinAplicar, sinAplicar === 1 ? 'con un rookee que no había aplicado' : 'con rookees que no habían aplicado']] : []),
  ];
  return (
    <section className="pb-regalo" aria-label="Tu búsqueda de regalo">
      <div className="pb-regalo-cabeza">
        <strong>Tu búsqueda de regalo vence el {formatFechaDMA(oferta.vence_el)}</strong>
        <span className="pb-gris">Después se pausa. Los chats siguen abiertos 7 días más.</span>
      </div>
      <div className="pb-regalo-numeros">
        {numeros.map(([n, texto]) => (
          <div key={texto} className="pb-regalo-numero"><b>{n}</b><span>{texto}</span></div>
        ))}
      </div>
      <div className="pb-cartel-acciones">
        <button type="button" className="btn-primario" onClick={() => onRenovar('pedido30')}>Renovar 30 días · {formatoPesos(PRECIO_RENOVACION_30)} + IVA</button>
        <button type="button" className="btn-secundario-outline" onClick={() => onRenovar(true)}>Renovar 60 días</button>
        <button type="button" className="btn-secundario-outline" onClick={onCubierta}>Marcar como cubierta</button>
      </div>
    </section>
  );
}
const bloqueDe = (c) => {
  if (c.en_shortlist) return 'preseleccionados';
  if (aplico(c)) {
    if (c.descartado_por_empresa) return 'descartados';
    // "Sin revisar" es la misma regla que "Revisar" (`sin_revisar` del backend);
    // el resto de los que aplicaron sin decisión ya tienen chat o contacto.
    return c.sin_revisar ? 'sin-revisar' : 'en-contacto';
  }
  if (noLeInteresa(c)) return 'no-interesa';
  return c.descartado_por_empresa ? 'compatibles-descartados' : 'compatibles';
};
const pestanaDeBloque = (id) => BLOQUES_ROOKEES.find((b) => b.id === id)?.pestana || 'aplicaron';
// Entre los compatibles, primero los que "le podría interesar".
const rangoCompatible = (c) => (c.interes_automatico ? 0 : 1);
const seleccionableEnBloque = (c) => !noLeInteresa(c) || c.en_shortlist;
// Orden "Año de carrera": año y, a igual año, % de materias aprobadas.
const avanceParaOrden = (c) => {
  if (c.situacion === 'graduado') return 1000;
  return (c.anio_carrera ?? -1) * 100 + (c.porcentaje_materias_aprobadas ?? 0) / 100;
};

const OPCIONES_FILTRO_SITUACION = [
  { value: 'todas', label: 'Estudiantes y jóvenes profesionales' },
  { value: 'estudiante', label: 'Solo estudiantes' },
  { value: 'graduado', label: 'Solo jóvenes profesionales' },
];

const alternarEnLista = (lista, valor) => (lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]);

const ORDEN_CANDIDATOS_OPCIONES = [
  { value: 'matcheabilidad_desc', label: 'Matcheabilidad' },
  // Plan tradicional (2026-10-28): sin matcheabilidad, el orden por defecto es
  // el de "Me interesa" (el primero que lo marcó, arriba).
  { value: 'interes_asc', label: 'Orden de aplicación' },
  { value: 'alfabetico_asc', label: 'Alfabético (A-Z)' },
  { value: 'carrera_asc', label: 'Carrera' },
  { value: 'universidad_asc', label: 'Universidad' },
  { value: 'anio_carrera_desc', label: 'Año de carrera' },
];
// Ronda 52 (2026-09-15, pedido de Gonzalo): "Perfil + Experiencia laboral"
// (un solo slider desde la auditoría 2026-08-27) se separa de nuevo en dos
// criterios propios — "Perfil" (peso_perfil_buscado, acotado al perfil
// GENERAL del alumno) y "Experiencia laboral" (peso_experiencia, que ahora
// también suma la preferencia de "Experiencia laboral previa deseada" que
// antes sumaba a "Perfil") — y se agrega "Habilidades blandas"
// (peso_habilidades_blandas) como quinto criterio con prompt propio en la
// IA (antes "Habilidades blandas" era solo una etiqueta sobre el mismo
// contenido de "Experiencia" sin evaluarse aparte — ver
// app/services/matcheabilidad.py, _SYSTEM_PROMPT, para el detalle real de
// qué compara cada uno hoy). Orden pedido por Gonzalo: perfil, experiencia
// laboral, habilidades blandas, habilidades duras, académico. Mismos
// campos/orden que PESO_CAMPOS en PanelEmpresa.js — ver la nota de deuda
// técnica al principio de este archivo sobre por qué está duplicado acá.
// PESO_CAMPOS, PESO_TOTAL_OBJETIVO y sumaPesos vienen de CamposBusqueda.js (2026-11-11).
// Abreviaturas de los chips de filtro (RRHH, Ing., UBA...). "Relaciones del Trabajo"
// se deja completo: no tiene una abreviatura lógica.
const nombreCortoCarrera = (n) => (n === 'Relaciones del Trabajo' ? n : abreviarCarrera(n));

const formatUbicacion = (o) => {
  if (o.modalidad === 'remoto' && !o.localidad_trabajo) return 'Remoto';
  const partes = partesUbicacion(o.localidad_trabajo, o.provincia_trabajo);
  return partes.length ? partes.join(', ') : 'No especificada';
};


// El recorrido del encabezado (2026-11-23): reemplaza al embudo en letra
// chica. Cada número lleva a su pestaña o bloque.
function ContadoresBusqueda({ items }) {
  return (
    <div className="detalle-contadores" data-guia="busqueda-contadores">
      {items.map((it) => {
        const contenido = (
          <>
            <strong className="detalle-contador-valor">{it.valor}</strong>
            <span className="detalle-contador-texto">{it.texto}{it.detalle ? ` · ${it.detalle}` : ''}</span>
          </>
        );
        return it.onClick ? (
          <button key={it.clave} type="button" className="detalle-contador detalle-contador-link" onClick={it.onClick}>{contenido}</button>
        ) : (
          <div key={it.clave} className="detalle-contador">{contenido}</div>
        );
      })}
    </div>
  );
}

const extraerMensajeError = (data) => {
  if (!data) return 'Ocurrió un error.';
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) return data.detail.map((d) => d.msg).join(' ');
  return 'Ocurrió un error.';
};

function DetalleOfertaEmpresa() {
  const { ofertaId } = useParams();
  const navigate = useNavigate();
  const [oferta, setOferta] = useState(null);
  // Responsable de la búsqueda (Ronda 99): solo con más de una persona en el equipo.
  const equipo = useEquipo();
  const [cambiandoResponsable, setCambiandoResponsable] = useState(false);
  // Nombre de la empresa logueada, para el sidebar compartido con
  // PanelEmpresa.js (mismo endpoint que cargarEmpresa() usa ahí).
  const [empresa, setEmpresa] = useState(null);
  // Plan (2026-10-28, ver app/services/planes.py): en tradicional los pesos,
  // el filtro por matcheabilidad y el rescate se ven en gris.
  // Ronda 87: lo que cuenta es esta búsqueda (paga o gratis), no la cuenta.
  const esPremium = oferta ? !!oferta.premium : empresa?.plan === 'premium';
  const [renovando, setRenovando] = useState(false);
  const [pedidoHecho, setPedidoHecho] = useState(null);
  // "Ver como la ve un rookee" de la pestaña Búsqueda (2026-11-23).
  const [verComoRookee, setVerComoRookee] = useState(false);
  // Resumen de todas las búsquedas de la empresa, para comparar esta con las
  // otras en la pestaña Estadísticas (se pide solo al abrirla).
  const [ofertasEmpresa, setOfertasEmpresa] = useState([]);
  const [candidatos, setCandidatos] = useState([]); // aplican + no_aplican combinados, con flag `aplica`
  // Totales anónimos de las encuestas (2026-11-07, ver encuestaAgregada.js).
  const [encuesta, setEncuesta] = useState(null);
  // Pestañas internas (2026-11-07): Rookees | Búsqueda | Estadísticas, en la
  // URL (?pestana=) para que "atrás" vuelva a la anterior.
  const [searchParams, setSearchParams] = useSearchParams();
  // Desde el 2026-11-23: Aplicaron | Compatibles | Búsqueda | Estadísticas
  // ("rookees", de los links viejos, es Aplicaron).
  const pestana = ['compatibles', 'busqueda', 'estadisticas'].includes(searchParams.get('pestana')) ? searchParams.get('pestana') : 'aplicaron';
  const pestanaRookees = pestana === 'aplicaron' || pestana === 'compatibles';
  const cambiarPestana = (id) => {
    const nuevos = new URLSearchParams(searchParams);
    if (id === 'aplicaron') nuevos.delete('pestana'); else nuevos.set('pestana', id);
    setSearchParams(nuevos);
  };
  useEffect(() => {
    if (pestana !== 'estadisticas' || !esPremium) return;
    fetch(`${API_URL}/empresas/ofertas`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setOfertasEmpresa(Array.isArray(data?.ofertas) ? data.ofertas : []))
      .catch(() => {});
  }, [pestana, esPremium]);
  // Comparador (?comparar=1,2,3), igual que en la preselección: reemplaza a la
  // pantalla entera y funcionan "atrás" y recargar. En plan tradicional,
  // "Comparar" muestra el cartel.
  const idsComparar = (searchParams.get('comparar') || '').split(',').map(Number).filter(Boolean);
  const comparando = idsComparar.length > 0 && esPremium;
  const [verBloqueoComparar, setVerBloqueoComparar] = useState(false);
  const abrirComparacion = (ids) => {
    const nuevos = new URLSearchParams(searchParams);
    nuevos.set('comparar', ids.join(','));
    setSearchParams(nuevos);
  };
  const cerrarComparacion = () => {
    const nuevos = new URLSearchParams(searchParams);
    nuevos.delete('comparar');
    setSearchParams(nuevos);
  };
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');


  // Filtros de la lista de candidatos (pedido #8 del rediseño).
  const [filtroMatchMin, setFiltroMatchMin] = useState(0);
  // Ronda 54 (2026-09-17, pedido de Gonzalo): pasan a selección múltiple
  // con BuscadorMultiSelect — antes eran <select> nativos de una sola
  // opción, un formato distinto al resto de la plataforma (que usa este
  // mismo componente para carreras/universidades en todos lados) y sin
  // forma de filtrar por más de una carrera/universidad a la vez.
  const [filtroCarreras, setFiltroCarreras] = useState([]);
  const [filtroUniversidades, setFiltroUniversidades] = useState([]);
  // Bloques de la lista (2026-11-19, ver BLOQUES_ROOKEES).
  const [bloquesAbiertos, setBloquesAbiertos] = useState(leerBloquesAbiertos);
  const alternarBloque = (id) => setBloquesAbiertos((prev) => {
    const next = { ...prev, [id]: !prev[id] };
    try { localStorage.setItem(CLAVE_BLOQUES_ROOKEES, JSON.stringify(next)); } catch (e) { /* sin almacenamiento */ }
    return next;
  });
  // Estudiantes / graduados (Ronda 66): solo tiene sentido en una búsqueda
  // dirigida a ambos.
  const [filtroSituacion, setFiltroSituacion] = useState('todas'); // todas | estudiante | graduado

  // Panel de filtros + orden + modo selección (Ronda 54, 2026-09-17, pedido
  // de Gonzalo: "aplicá a la parte de candidatos este formato" — mismo
  // patrón que renderBloqueFiltros en PanelAlumno.js, ver
  // .filtro-caracteristicas/.filtro-toggle-btn/.orden-dropdown/
  // .seleccion-modo-btn en PanelAlumno.css, reusadas tal cual acá porque el
  // CSS no está scopeado por panel en este proyecto.
  // Desde 2026-11-09, "Filtros" y "Ordenar" son el mismo desplegable que en
  // las listas del rookee (FiltrosDesplegables.js): uno abierto a la vez.
  const [desplegable, alternarDesplegable, setDesplegable] = useDesplegable();
  const [orden, setOrden] = useState('matcheabilidad_desc');
  const [modoSeleccion, setModoSeleccion] = useState(false);
  const [modoComparar, setModoComparar] = useState(false);

  // Rescate individual/masivo (migrado tal cual desde PanelEmpresa.js). El
  // mismo Set de seleccionados ahora también alimenta las acciones masivas
  // nuevas de descartar/preseleccionar (Ronda 54) — antes el checkbox de
  // selección solo aparecía en candidatos "no aplican" (para el rescate);
  // ahora aparece en cualquier candidato cuando "Seleccionar" está activo.
  const [seleccionadosRescate, setSeleccionadosRescate] = useState(new Set());

  // Cambio de estado de la oferta (pausar/reanudar/marcar cubierta/cerrar/
  // reactivar) — movido acá desde PanelEmpresa.js (2026-08-26, Gonzalo pidió
  // sacar estos botones de la tarjeta de preview de "Mis Ofertas" y dejar
  // solo "Ver detalle"; la acción real ahora vive en esta página). Mismo
  // endpoint genérico que ya existía (PUT /empresas/ofertas/{id}/estado).
  const [cambiandoEstado, setCambiandoEstado] = useState(false);

  // Barra compacta al scrollear (prueba pedida por Gonzalo, 2026-09-20): el
  // encabezado completo (título + chips + botones) ya no queda fijo; cuando
  // sale de la pantalla por arriba, aparece una barra fija con solo el título
  // y "Editar"/"Ver preselección" a la derecha. Se detecta con un
  // IntersectionObserver sobre el encabezado, y la barra ocupa 0 de alto en
  // el flujo (solo cambia su visibilidad), así que no hay saltos de layout.
  // Para volver al comportamiento anterior: sacar la clase
  // oferta-detalle-header-estatico del encabezado y el bloque
  // .oferta-detalle-barra-compacta.
  const encabezadoRef = useRef(null);
  const [barraCompacta, setBarraCompacta] = useState(false);
  useEffect(() => {
    const el = encabezadoRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observador = new IntersectionObserver(([entrada]) => {
      setBarraCompacta(!entrada.isIntersecting && entrada.boundingClientRect.top < 0);
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, [cargando, error, !!oferta, comparando, verBloqueoComparar]);

  // Edición inline de la oferta, ACÁ MISMO (2026-08-26, pedido de Gonzalo,
  // punto 1) — mecanismo duplicado desde PanelEmpresa.js
  // (iniciarEdicionOferta/camposOferta/guardarEdicionOferta, ver el
  // comentario grande al principio del archivo). `editando` reemplaza al
  // `editandoOfertaId` de PanelEmpresa.js: acá solo hay UNA oferta posible
  // (la de la URL), así que alcanza con un booleano.
  const [editando, setEditando] = useState(false);
  const [formEdicion, setFormEdicion] = useState(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState('');

  const cargarTodo = async () => {
    setCargando(true);
    setError('');
    const token = localStorage.getItem('token');
    try {
      const [resOferta, resCand] = await Promise.all([
        fetch(`${API_URL}/empresas/ofertas/${ofertaId}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos?incluir_no_aplican=true`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const dataOferta = await resOferta.json().catch(() => null);
      if (!resOferta.ok) {
        setError(extraerMensajeError(dataOferta));
        setCargando(false);
        return;
      }
      if (dataOferta.es_programa) {
        // Programa de pasantías (Ronda 89): su detalle es el de sus perfiles.
        const primero = (dataOferta.perfiles || [])[0];
        if (primero) navigate(`/panel-empresa/ofertas/${primero.id}`, { replace: true });
        return;
      }
      setOferta(dataOferta);
      if (resCand.ok) {
        const dataCand = await resCand.json();
        const aplican = (dataCand.candidatos || []).map((c) => ({ ...c, aplica: true }));
        // De los que no cumplen un requisito excluyente solo quedan los que ya
        // tienen relación con la búsqueda (2026-11-19): sin el rescate masivo,
        // el resto no tiene nada que hacer en la lista. Un preseleccionado que
        // cambió su perfil y dejó de cumplir no puede desaparecer.
        const conRelacion = (c) => c.interes_label === 'interesado' || c.en_shortlist || c.descartado_por_empresa
          || c.en_chat || c.contacto_pedido;
        const noAplican = (dataCand.no_aplican || []).filter(conRelacion).map((c) => ({ ...c, aplica: false }));
        setCandidatos([...aplican, ...noAplican]);
        setEncuesta(dataCand.encuesta || null);
      }
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargarTodo(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ofertaId]);

  // Abrir la búsqueda reinicia el plazo de "¿sigue vigente?" (Ronda 74).
  useEffect(() => {
    fetch(`${API_URL}/empresas/ofertas/${ofertaId}/actividad`, {
      method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    }).catch(() => {});
  }, [ofertaId]);

  // Sin matcheabilidad (plan tradicional), el orden por defecto es el de "Me interesa".
  useEffect(() => {
    if (empresa && !esPremium) setOrden((o) => (o === 'matcheabilidad_desc' ? 'interes_asc' : o));
  }, [empresa, esPremium]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    fetch(`${API_URL}/empresas/mi-perfil`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setEmpresa(data))
      .catch((err) => console.error(err));
  }, []);

  const handleLogout = () => {
    limpiarSesion();
    window.location.href = '/ingresar';
  };

  // Sidebar completo (2026-08-26, pedido de Gonzalo, punto 4): ninguno de
  // los 6 tabs corresponde a esta página, así que se navega de vuelta a
  // PanelEmpresa.js con ?tab=<tab> (mismo query param que ya soporta ese
  // archivo desde el botón "Ir a rookee" de esta ronda anterior).
  const navegarATabPanel = (tabDestino) => navigate(`/panel-empresa?tab=${tabDestino}`);

  // Pedido #5 (original): ordenar por matcheabilidad de mayor a menor por
  // default. El backend ordena por "tier" de interés (interesados, sin
  // interacción, descartados) y dentro de cada tier por matcheabilidad —
  // no es el mismo orden que "matcheabilidad global descendente" que pide
  // este rediseño, así que acá se reordena explícitamente del lado del
  // cliente. Ronda 54 (2026-09-17, pedido de Gonzalo): se suman más
  // criterios de orden, elegibles desde el dropdown "Ordenar" — mismo
  // patrón que ORDEN_OPCIONES en PanelAlumno.js.
  const candidatosOrdenados = useMemo(() => {
    const copia = [...candidatos];
    const ordenados = (() => { switch (orden) {
      case 'alfabetico_asc':
        return copia.sort((a, b) => `${a.apellido} ${a.nombre}`.localeCompare(`${b.apellido} ${b.nombre}`, 'es'));
      case 'carrera_asc':
        return copia.sort((a, b) => (a.carrera || '').localeCompare(b.carrera || '', 'es'));
      case 'universidad_asc':
        return copia.sort((a, b) => (a.universidad || '').localeCompare(b.universidad || '', 'es'));
      case 'anio_carrera_desc':
        // Un profesional ya terminó la carrera: va arriba de todo.
        return copia.sort((a, b) => avanceParaOrden(b) - avanceParaOrden(a));
      case 'interes_asc':
        return copia.sort((a, b) => new Date(a.fecha_interaccion || 0) - new Date(b.fecha_interaccion || 0));
      case 'matcheabilidad_desc':
      default:
        return copia.sort((a, b) => (b.matcheabilidad ?? -1) - (a.matcheabilidad ?? -1));
    } })();
    // Los que no están buscando o no entran hace mucho van al final (Ronda 75).
    return [...ordenados.filter((c) => !ETIQUETA_DISPONIBILIDAD(c)), ...ordenados.filter((c) => ETIQUETA_DISPONIBILIDAD(c))];
  }, [candidatos, orden]);

  const carrerasDisponibles = useMemo(
    () => Array.from(new Set(candidatos.map((c) => c.carrera).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es')),
    [candidatos],
  );
  const universidadesDisponibles = useMemo(
    () => Array.from(new Set(candidatos.map((c) => c.universidad).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es')),
    [candidatos],
  );

  const candidatosFiltrados = useMemo(() => candidatosOrdenados.filter((c) => {
    if ((c.matcheabilidad ?? 0) < filtroMatchMin) return false;
    if (filtroCarreras.length > 0 && !filtroCarreras.includes(c.carrera)) return false;
    if (filtroUniversidades.length > 0 && !filtroUniversidades.includes(c.universidad)) return false;
    if (filtroSituacion !== 'todas' && (c.situacion || 'estudiante') !== filtroSituacion) return false;
    return true;
  }), [candidatosOrdenados, filtroMatchMin, filtroCarreras, filtroUniversidades, filtroSituacion]);

  // "Ordenar" vale dentro de cada bloque (la ordenación es estable).
  const bloquesRookees = useMemo(() => {
    const grupos = Object.fromEntries(BLOQUES_ROOKEES.map((b) => [b.id, []]));
    candidatosFiltrados.forEach((c) => {
      grupos[bloqueDe(c)].push(c);
      if (c.en_shortlist && !aplico(c)) grupos['compatibles-preseleccionados'].push(c);
    });
    const porInteres = (a, b) => Number(noLeInteresa(a)) - Number(noLeInteresa(b));
    // En entrevista primero (Ronda 95).
    grupos.preseleccionados.sort((a, b) => porInteres(a, b) || Number(!!b.en_entrevista) - Number(!!a.en_entrevista));
    grupos.compatibles.sort((a, b) => rangoCompatible(a) - rangoCompatible(b));
    return grupos;
  }, [candidatosFiltrados]);
  // Cantidades de las pestañas, sin filtros: los que aplicaron (lo mismo que
  // el contador del encabezado) y todos los que no, incluidos los que dijeron
  // que no les interesa y los descartados, para que las dos sumen los
  // compatibles (pedido de Gonzalo, 2026-11-23).
  const cuentaAplicaron = candidatos.filter(aplico).length;
  const cuentaCompatibles = candidatos.filter((c) => !aplico(c)).length;
  const sinRevisar = candidatos.filter((c) => aplico(c) && c.sin_revisar).length;
  // Una búsqueda gratis solo ve a los que aplicaron: sin pestaña Compatibles.
  const conCompatibles = esPremium;

  // ?bloque=preseleccionados (el número de preseleccionados de la tarjeta,
  // "Ver preselección", el modo revisión y los links viejos a la pantalla de
  // preselección): abre ese bloque y lo trae a la vista. Se usa una sola vez.
  useEffect(() => {
    const bloque = searchParams.get('bloque');
    if (!bloque || cargando) return;
    const nuevos = new URLSearchParams(searchParams);
    nuevos.delete('bloque');
    if (BLOQUES_ROOKEES.some((b) => b.id === bloque)) {
      setBloquesAbiertos((prev) => ({ ...prev, [bloque]: true }));
      // El bloque puede estar en la otra pestaña de rookees.
      if (pestanaDeBloque(bloque) === 'aplicaron') nuevos.delete('pestana'); else nuevos.set('pestana', pestanaDeBloque(bloque));
      setTimeout(() => {
        const el = document.getElementById(`bloque-${bloque}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
    setSearchParams(nuevos, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, cargando]);

  // Filtros aplicados, visibles siempre fuera del panel desplegable (con su
  // "✕" para sacarlos) más el botón "Limpiar filtros" (2026-09-20).
  const chipsFiltros = [];
  if (filtroMatchMin > 0) {
    chipsFiltros.push({ key: 'match', label: `Matcheabilidad ≥ ${filtroMatchMin}%`, onQuitar: () => setFiltroMatchMin(0) });
  }
  filtroCarreras.forEach((c) => chipsFiltros.push({
    key: `carrera-${c}`, label: nombreCortoCarrera(c), titulo: c,
    onQuitar: () => setFiltroCarreras((prev) => prev.filter((x) => x !== c)),
  }));
  filtroUniversidades.forEach((u) => chipsFiltros.push({
    key: `universidad-${u}`, label: abreviarUniversidad(u), titulo: u,
    onQuitar: () => setFiltroUniversidades((prev) => prev.filter((x) => x !== u)),
  }));
  if (filtroSituacion !== 'todas') {
    chipsFiltros.push({
      key: 'situacion', label: filtroSituacion === 'graduado' ? 'Jóvenes profesionales' : 'Estudiantes',
      onQuitar: () => setFiltroSituacion('todas'),
    });
  }
  const limpiarFiltros = () => {
    setFiltroMatchMin(0);
    setFiltroCarreras([]);
    setFiltroUniversidades([]);
    setFiltroSituacion('todas');
  };

  // Preseleccionar, descartar y la entrevista ya no están en la lista
  // (2026-11-23, pedido de Gonzalo: nadie decide con lo poco que muestra una
  // fila): se hacen desde el perfil del rookee o el modo revisión.

  // "Contactar preseleccionados" (2026-11-19, pedido de Gonzalo): en la cabecera del
  // bloque Preseleccionados, con dos o más. Es el momento típico de escribirles
  // a varios (invitarlos a una entrevista); a uno se le escribe desde su
  // detalle. `contactandoVarios` = { rookees, excluidos } mientras está abierto.
  const [contactandoVarios, setContactandoVarios] = useState(null);
  const [verBloqueoContactar, setVerBloqueoContactar] = useState(false);
  // Compartir la preselección con alguien sin cuenta (Ronda 96): solo paga.
  const [compartiendo, setCompartiendo] = useState(false);
  const [verBloqueoCompartir, setVerBloqueoCompartir] = useState(false);

  const toggleSeleccionRescate = (alumnoId) => {
    setSeleccionadosRescate((prev) => {
      const next = new Set(prev);
      if (next.has(alumnoId)) next.delete(alumnoId); else next.add(alumnoId);
      return next;
    });
  };

  // Activa/desactiva el modo selección (mismo patrón que toggleModoSeleccion
  // en PanelAlumno.js) — al salir se limpia la selección, para no dejar ids
  // "fantasma" sin checkbox visible para desmarcarlos.
  const toggleModoSeleccion = () => {
    setModoSeleccion((prev) => {
      if (prev) setSeleccionadosRescate(new Set());
      return !prev;
    });
    setModoComparar(false);
  };

  // "Comparar rookees" (2026-11-11): botón propio para que el comparador no
  // dependa de descubrir "Seleccionar rookees". Premium: entra al modo
  // selección con la indicación de cuántos elegir. Tradicional: cartel directo.
  const empezarComparacion = () => {
    if (!esPremium) { setVerBloqueoComparar(true); return; }
    setSeleccionadosRescate(new Set());
    setModoSeleccion(true);
    setModoComparar(true);
  };

  const cambiarEstadoOferta = async (nuevoEstado, mensajeError, cuerpo) => {
    setCambiandoEstado(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/estado?nuevo_estado=${nuevoEstado}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });
      if (res.ok) {
        setOferta((prev) => (prev ? { ...prev, estado: nuevoEstado, pausada_por_vencimiento: false } : prev));
        // El cambio mueve más cosas (fecha de cierre, contratados, plan,
        // avisos): se vuelve a pedir la búsqueda entera (2026-11-19).
        recargarOferta();
        return true;
      }
      const data = await res.json().catch(() => ({}));
      avisarError(data.detail || mensajeError);
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setCambiandoEstado(false);
    }
    return false;
  };

  // Solo los datos de la búsqueda, sin la pantalla de carga ni la lista de rookees.
  const recargarOferta = async () => {
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      if (res.ok) setOferta(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const reactivarOferta = () => cambiarEstadoOferta('activa', 'No se pudo reactivar la búsqueda.');

  // Pausar / marcar como cubierta / cerrar piden confirmación en un cartel
  // propio (2026-11-05, pedido de Gonzalo; antes era un window.confirm y
  // pausar no preguntaba nada). `confirmacionEstado` es el estado al que se
  // quiere pasar mientras el cartel está abierto.
  const [confirmacionEstado, setConfirmacionEstado] = useState(null);
  const CONFIRMACIONES_ESTADO = {
    pausada: {
      titulo: '¿Pausar la búsqueda?',
      texto: 'La búsqueda deja de mostrarse a rookees nuevos mientras esté pausada. Los rookees que ya aplicaron reciben un aviso. Podés reanudarla cuando quieras.',
      confirmar: 'Pausar búsqueda',
      procesando: 'Pausando...',
      error: 'No se pudo pausar la búsqueda.',
    },
    cubierta: {
      titulo: '¿Marcar la búsqueda como cubierta?',
      texto: 'Contanos a quién contrataste. Con eso le avisamos a cada rookee cómo terminó su postulación.',
      confirmar: 'Marcar como cubierta',
      procesando: 'Actualizando...',
      error: 'No se pudo marcar la búsqueda como cubierta.',
    },
    cerrada: {
      titulo: '¿Cerrar la búsqueda?',
      texto: 'La búsqueda deja de estar disponible y los rookees que aplicaron reciben un aviso. Podés reactivarla después.',
      confirmar: 'Cerrar búsqueda',
      procesando: 'Cerrando...',
      error: 'No se pudo cerrar la búsqueda.',
      peligro: true,
    },
  };
  // Respuesta a "¿A quién contrataste?" al marcarla cubierta (Ronda 74).
  const [cierreTipo, setCierreTipo] = useState('');
  const [cierreAlumnos, setCierreAlumnos] = useState([]);
  const [cierreError, setCierreError] = useState('');
  // También los que contactó por chat sin que aplicaran (2026-11-19): con
  // búsqueda paga es un caso típico.
  // Los que están en entrevista primero, después los preseleccionados (Ronda 95).
  const avanceCierre = (c) => (c.en_entrevista ? 0 : c.en_shortlist ? 1 : 2);
  const rookeesCierre = candidatos
    .filter((c) => c.estado_interaccion === 'interesado' || c.en_shortlist || c.contacto_pedido || c.en_chat)
    .sort((a, b) => avanceCierre(a) - avanceCierre(b));
  const confirmarCambioEstado = async () => {
    const conf = CONFIRMACIONES_ESTADO[confirmacionEstado];
    let cuerpo;
    if (confirmacionEstado === 'cubierta') {
      if (!cierreTipo) { setCierreError('Elegí una opción.'); return; }
      if (cierreTipo === 'rookee' && cierreAlumnos.length === 0) { setCierreError('Elegí al menos un rookee.'); return; }
      cuerpo = { tipo: cierreTipo, alumno_ids: cierreTipo === 'rookee' ? cierreAlumnos : [] };
    }
    const ok = await cambiarEstadoOferta(confirmacionEstado, conf.error, cuerpo);
    // Si falló, el cartel queda abierto con lo que se había elegido.
    if (!ok) return;
    setConfirmacionEstado(null);
    setCierreTipo(''); setCierreAlumnos([]); setCierreError('');
  };

  // "Vista" y "En evaluación" las decide la empresa (Ronda 74).
  const [confirmarAvance, setConfirmarAvance] = useState(false);
  const [guardandoAvance, setGuardandoAvance] = useState(false);
  const cambiarMostrarAvance = async () => {
    setGuardandoAvance(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/avance`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mostrar: !oferta.mostrar_avance }),
      });
      if (res.ok) setOferta((prev) => ({ ...prev, mostrar_avance: !prev.mostrar_avance }));
      else avisarError('No se pudo guardar el cambio.');
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setGuardandoAvance(false);
      setConfirmarAvance(false);
    }
  };

  // El descarte lo comunica la empresa cuando quiere; si no, el rookee se
  // entera al terminar la búsqueda (decisión de Gonzalo, Ronda 74).
  const [confirmarAvisarDescartes, setConfirmarAvisarDescartes] = useState(false);
  const [avisandoDescartes, setAvisandoDescartes] = useState(false);
  const descartesSinAvisar = candidatos.filter((c) => c.descartado_por_empresa && c.estado_interaccion === 'interesado' && !c.descarte_comunicado_en);
  const avisarDescartes = async () => {
    setAvisandoDescartes(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/comunicar-descartes`, {
        method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) {
        const ahora = new Date().toISOString();
        setCandidatos((prev) => prev.map((c) => (descartesSinAvisar.some((d) => d.alumno_id === c.alumno_id) ? { ...c, descarte_comunicado_en: ahora } : c)));
      } else avisarError('No se pudo avisar a los rookees.');
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setAvisandoDescartes(false);
      setConfirmarAvisarDescartes(false);
    }
  };

  // La tarjeta de la lista (TarjetaBusquedaEmpresa.js) lleva acá con
  // ?accion=cerrada|cubierta|comunicar-descartes para abrir el cartel de esa
  // acción, que necesita los rookees de la búsqueda. Se usa una sola vez.
  useEffect(() => {
    const accion = searchParams.get('accion');
    if (!accion || cargando || !oferta) return;
    const enCurso = oferta.estado === 'activa' || oferta.estado === 'pausada';
    if ((accion === 'cerrada' || accion === 'cubierta') && enCurso) setConfirmacionEstado(accion);
    else if (accion === 'comunicar-descartes' && descartesSinAvisar.length > 0) setConfirmarAvisarDescartes(true);
    const nuevos = new URLSearchParams(searchParams);
    nuevos.delete('accion');
    setSearchParams(nuevos, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, cargando, oferta]);

  // Acciones del menú de tres puntitos de la tarjeta (y de la barra compacta).
  // Eliminar una búsqueda histórica (cerrada o cubierta). Al terminar vuelve
  // a "Históricas".
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const eliminarOferta = async () => {
    setEliminando(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) {
        navigate('/panel-empresa?tab=historicas');
        return;
      }
      const data = await res.json().catch(() => ({}));
      avisarError(data.detail || 'No se pudo eliminar la búsqueda.');
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    }
    setEliminando(false);
    setConfirmarEliminar(false);
  };

  const historicaOferta = (o) => o.estado === 'cerrada' || o.estado === 'cubierta';
  const opcionesMenuOferta = (o) => [
    !historicaOferta(o) && { texto: 'Editar búsqueda', icono: 'i-pencil', onClick: () => iniciarEdicionOferta(o) },
    o.estado === 'activa' && { texto: 'Pausar búsqueda', icono: 'i-pause', onClick: () => setConfirmacionEstado('pausada') },
    o.estado === 'pausada' && !o.vencida && o.plan_busqueda !== 'pendiente' && { texto: 'Reanudar búsqueda', icono: 'i-play', onClick: reactivarOferta, disabled: cambiandoEstado },
    o.renovable && !o.renovacion_pedida && o.plan_busqueda !== 'pendiente' && (o.vencida || ofrecerRenovar(o)) && { texto: textoRenovar(o), icono: 'i-play', onClick: () => setRenovando(true) },
    !historicaOferta(o) && { texto: o.mostrar_avance ? 'Ocultar el avance a los rookees' : 'Mostrar el avance a los rookees', icono: 'i-eye', onClick: () => setConfirmarAvance(true) },
    (o.estado === 'activa' || o.estado === 'pausada') && { texto: 'Marcar como cubierta', icono: 'i-check-circle', onClick: () => setConfirmacionEstado('cubierta') },
    (o.estado === 'activa' || o.estado === 'pausada') && { texto: 'Cerrar búsqueda', icono: 'i-x', peligro: true, onClick: () => setConfirmacionEstado('cerrada') },
    historicaOferta(o) && !o.vencida && { texto: 'Reactivar búsqueda', icono: 'i-play', onClick: reactivarOferta, disabled: cambiandoEstado },
    puedePublicarParecida(o) && { texto: 'Publicar una parecida', icono: 'i-plus', onClick: () => navigate(`/panel-empresa?tab=crear&parecida=${o.id}`) },
    historicaOferta(o) && { texto: 'Eliminar búsqueda', icono: 'i-trash', peligro: true, onClick: () => setConfirmarEliminar(true) },
  ];

  // Encabezado (2026-11-23, boceto https://claude.ai/artifact/Q9mW1reapfqCs8ggqcze9y):
  // la misma próxima acción que la fila de la lista, para que el hilo no se
  // corte al entrar. Vencida o pendiente ya tienen su cartel con botones.
  const ventanaRevision = oferta && !historicaOferta(oferta) && !oferta.vencida && oferta.plan_busqueda !== 'pendiente';
  let accionEncabezado = null;
  if (ventanaRevision && sinRevisar > 0) {
    accionEncabezado = (
      <Link to={`/panel-empresa?tab=revisar&busqueda=${ofertaId}&desde=busqueda`} className="btn-primario" data-guia="busqueda-revisar">
        {/* Un solo botón al modo revisión en la pantalla (2026-11-23, pedido de
            Gonzalo: el del bloque "Sin revisar" repetía la misma acción). */}
        Revisión rápida · {sinRevisar} sin revisar
      </Link>
    );
  } else if (ventanaRevision && oferta.estado === 'pausada') {
    accionEncabezado = (
      <button type="button" className="btn-primario" onClick={reactivarOferta} disabled={cambiandoEstado}>
        {cambiandoEstado ? 'Reanudando...' : 'Reanudar'}
      </button>
    );
  }
  // Los números del recorrido llevan a su pestaña o bloque.
  const irABloque = (bloque) => {
    const nuevos = new URLSearchParams(searchParams);
    nuevos.set('bloque', bloque);
    setSearchParams(nuevos);
  };
  const cuentaPreseleccionados = candidatos.filter((c) => c.en_shortlist).length;
  const cuentaEntrevista = candidatos.filter((c) => c.en_shortlist && c.en_entrevista).length;
  const elegidos = (oferta?.contratados || []).length;
  const contadoresEncabezado = !oferta ? [] : [
    esPremium && { clave: 'compatibles', valor: candidatos.filter((c) => c.aplica).length, texto: 'compatibles', onClick: () => cambiarPestana('compatibles') },
    {
      clave: 'aplicaron', valor: cuentaAplicaron, texto: 'aplicaron',
      onClick: () => irABloque(sinRevisar > 0 ? 'sin-revisar' : 'preseleccionados'),
    },
    {
      clave: 'preseleccionados', valor: cuentaPreseleccionados, texto: cuentaPreseleccionados === 1 ? 'preseleccionado' : 'preseleccionados',
      detalle: cuentaEntrevista > 0 ? `${cuentaEntrevista} en entrevista` : null,
      onClick: cuentaPreseleccionados > 0 ? () => irABloque('preseleccionados') : null,
    },
    elegidos > 0
      ? { clave: 'elegidos', valor: elegidos, texto: elegidos === 1 ? 'elegido' : 'elegidos' }
      : !esPremium && !historicaOferta(oferta) && { clave: 'contactos', valor: `${oferta.contactos_pedidos || 0} de ${oferta.tope_contactos || 5}`, texto: 'contactos pedidos' },
  ].filter(Boolean);

  // --- Edición inline (duplicado desde PanelEmpresa.js — ver comentario
  // grande al principio del archivo) ------------------------------------

  // `paso`: la sección de la pestaña Búsqueda desde la que se tocó "Editar"
  // (PASOS_BUSQUEDA); el formulario se abre ahí.
  const iniciarEdicionOferta = (o, paso) => {
    const areaConocida = o.area ? (AREAS_DISPONIBLES.includes(o.area) || o.area === AREA_ROTATIVA) : true;
    setFormEdicion({
      titulo: o.titulo,
      descripcion: o.descripcion || '',
      // Un perfil de programa tiene su "qué va a hacer" (Ronda 91).
      ...(o.programa ? { tareas_perfil: o.tareas_perfil || '' } : {}),
      area: !o.area ? '' : (areaConocida ? o.area : OTRA_OPCION),
      area_otra: !o.area || areaConocida ? '' : o.area,
      carreras_aceptadas: o.carreras_aceptadas || [],
      universidades_aceptadas: o.universidades_aceptadas || [],
      porcentaje_minimo_materias: o.porcentaje_minimo_materias ?? '',
      promedio_minimo: o.promedio_minimo ?? '',
      franja_horaria_trabajo: o.franja_horaria_trabajo,
      modalidad: o.modalidad,
      localidad_trabajo: o.localidad_trabajo || '',
      provincia_trabajo: o.provincia_trabajo || '',
      ...remuneracionDesdeOferta(o),
      duracion_meses: o.duracion_meses ?? '',
      ...tipoPuestoDesdeOferta(o),
      fecha_inicio_estimada: o.fecha_inicio_estimada ? o.fecha_inicio_estimada.slice(0, 10) : '',
      habilidades_deseadas: o.habilidades_deseadas || '',
      beneficios: o.beneficios || '',
      prompt_perfil_buscado: o.prompt_perfil_buscado || '',
      anio_carrera_minimo: o.anio_carrera_minimo ?? '',
      fecha_egreso_tipo: o.fecha_egreso_tipo || '',
      fecha_egreso_referencia: o.fecha_egreso_referencia ? o.fecha_egreso_referencia.slice(0, 10) : '',
      filtro_duro_porcentaje_minimo: !!o.filtro_duro_porcentaje_minimo,
      filtro_duro_promedio_minimo: !!o.filtro_duro_promedio_minimo,
      filtro_duro_anio_carrera_minimo: !!o.filtro_duro_anio_carrera_minimo,
      filtro_duro_franja_horaria: !!o.filtro_duro_franja_horaria,
      filtro_duro_modalidad: !!o.filtro_duro_modalidad,
      filtro_duro_fecha_egreso: !!o.filtro_duro_fecha_egreso,
      peso_habilidades: o.peso_habilidades ?? 25,
      peso_experiencia: o.peso_experiencia ?? 20,
      peso_academico: o.peso_academico ?? 20,
      peso_perfil_buscado: o.peso_perfil_buscado ?? 20,
      peso_habilidades_blandas: o.peso_habilidades_blandas ?? 15,
      experiencia_laboral_deseada_modo: o.experiencia_laboral_deseada_modo || 'indiferente',
      experiencia_laboral_deseada_detalle: o.experiencia_laboral_deseada_detalle || '',
      carta_presentacion_modo: o.carta_presentacion_modo || 'no_incluida',
      preguntas_aplicar: preguntasDesdeOferta(o),
    });
    setErrorEdicion('');
    setEditando(true);
    cambiarPestana('busqueda');
    if (paso) {
      setTimeout(() => {
        const el = document.querySelector(`.cb-seccion[data-paso="${paso}"]`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  };

  const cancelarEdicionOferta = () => {
    setEditando(false);
    setFormEdicion(null);
    setErrorEdicion('');
  };

  const handleFormEdicionChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormEdicion((prev) => {
      const next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      // Fix 2026-09-15 (Gonzalo: "se puede tickear filtro duro a pesar de
      // que no se dé una fecha de referencia") — mismo fix que
      // handleFormEdicionChange en PanelEmpresa.js: "Fecha de egreso"
      // depende de DOS campos para considerarse un filtro con valor real;
      // si cualquiera queda vacío, se destilda el filtro duro.
      if ((name === 'fecha_egreso_tipo' || name === 'fecha_egreso_referencia') && !(next.fecha_egreso_tipo && next.fecha_egreso_referencia)) {
        next.filtro_duro_fecha_egreso = false;
      }
      return ajustarPorTipoPuesto(next, name);
    });
  };

  const handleCarrerasEdicionChange = (nuevaLista) => {
    setFormEdicion((prev) => ({ ...prev, carreras_aceptadas: nuevaLista }));
  };

  const handleUniversidadesEdicionChange = (nuevaLista) => {
    setFormEdicion((prev) => ({ ...prev, universidades_aceptadas: nuevaLista }));
  };

  const armarPayloadOferta = (datos) => ({
    titulo: datos.titulo,
    descripcion: datos.descripcion,
    area: (datos.area === OTRA_OPCION ? datos.area_otra : datos.area) || null,
    ...(datos.tareas_perfil !== undefined ? { tareas_perfil: datos.tareas_perfil.trim() || null } : {}),
    carreras_aceptadas: datos.carreras_aceptadas,
    universidades_aceptadas: datos.universidades_aceptadas || [],
    porcentaje_minimo_materias: datos.porcentaje_minimo_materias !== '' ? parseInt(datos.porcentaje_minimo_materias) : null,
    promedio_minimo: datos.promedio_minimo !== '' ? parseFloat(datos.promedio_minimo) : null,
    franja_horaria_trabajo: datos.franja_horaria_trabajo,
    modalidad: datos.modalidad,
    localidad_trabajo: datos.localidad_trabajo,
    provincia_trabajo: datos.provincia_trabajo,
    ...payloadTipoPuesto(datos),
    ...payloadRemuneracion(datos),
    duracion_meses: datos.duracion_meses !== '' ? parseInt(datos.duracion_meses) : null,
    fecha_inicio_estimada: datos.fecha_inicio_estimada || null,
    habilidades_deseadas: datos.habilidades_deseadas || null,
    beneficios: datos.beneficios || null,
    prompt_perfil_buscado: datos.prompt_perfil_buscado || null,
    anio_carrera_minimo: datos.anio_carrera_minimo !== '' ? parseInt(datos.anio_carrera_minimo) : null,
    fecha_egreso_tipo: datos.fecha_egreso_tipo && datos.fecha_egreso_referencia ? datos.fecha_egreso_tipo : null,
    fecha_egreso_referencia: datos.fecha_egreso_tipo && datos.fecha_egreso_referencia ? datos.fecha_egreso_referencia : null,
    filtro_duro_porcentaje_minimo: !!datos.filtro_duro_porcentaje_minimo,
    filtro_duro_promedio_minimo: !!datos.filtro_duro_promedio_minimo,
    filtro_duro_anio_carrera_minimo: !!datos.filtro_duro_anio_carrera_minimo,
    filtro_duro_franja_horaria: !!datos.filtro_duro_franja_horaria,
    filtro_duro_modalidad: !!datos.filtro_duro_modalidad,
    // && con tipo/referencia (no solo !!filtro_duro_fecha_egreso): mismo
    // motivo que en PanelEmpresa.js — defensa en profundidad además del
    // autoclear en handleFormEdicionChange.
    filtro_duro_fecha_egreso: !!(datos.filtro_duro_fecha_egreso && datos.fecha_egreso_tipo && datos.fecha_egreso_referencia),
    peso_habilidades: parseInt(datos.peso_habilidades, 10) || 0,
    peso_experiencia: parseInt(datos.peso_experiencia, 10) || 0,
    peso_academico: parseInt(datos.peso_academico, 10) || 0,
    peso_perfil_buscado: parseInt(datos.peso_perfil_buscado, 10) || 0,
    peso_habilidades_blandas: parseInt(datos.peso_habilidades_blandas, 10) || 0,
    experiencia_laboral_deseada_modo: datos.experiencia_laboral_deseada_modo || 'indiferente',
    experiencia_laboral_deseada_detalle:
      datos.experiencia_laboral_deseada_modo === 'si' && datos.experiencia_laboral_deseada_detalle
        ? datos.experiencia_laboral_deseada_detalle
        : null,
    carta_presentacion_modo: datos.carta_presentacion_modo || 'no_incluida',
    preguntas_aplicar: preguntasParaGuardar(datos.preguntas_aplicar),
  });

  // Devuelve si pudo guardar (lo usa también "Guardar y salir").
  const guardarEdicionOferta = async (e) => {
    e?.preventDefault?.();
    setErrorEdicion('');

    if (!formEdicion.titulo.trim()) {
      setErrorEdicion('Completá el título de la búsqueda.');
      return false;
    }
    if (!formEdicion.descripcion.trim()) {
      setErrorEdicion('Completá la descripción del puesto.');
      return false;
    }
    if (!formEdicion.provincia_trabajo) {
      setErrorEdicion('Seleccioná la provincia del puesto.');
      return false;
    }
    if (!formEdicion.localidad_trabajo.trim()) {
      setErrorEdicion('Completá la localidad del puesto.');
      return false;
    }
    if (formEdicion.carreras_aceptadas.length === 0) {
      setErrorEdicion('Elegí al menos una carrera aceptada.');
      return false;
    }
    if (errorTipoPuesto(formEdicion)) {
      setErrorEdicion(errorTipoPuesto(formEdicion));
      return false;
    }
    if (errorRemuneracion(formEdicion)) {
      setErrorEdicion(errorRemuneracion(formEdicion));
      return false;
    }
    if (errorPreguntas(formEdicion.preguntas_aplicar)) {
      setErrorEdicion(errorPreguntas(formEdicion.preguntas_aplicar));
      return false;
    }
    if (esPremium && sumaPesos(formEdicion) !== PESO_TOTAL_OBJETIVO) {
      setErrorEdicion('Los pesos de matcheabilidad tienen que sumar exactamente 100 puntos entre los 5 criterios.');
      return false;
    }

    setGuardandoEdicion(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(armarPayloadOferta(formEdicion)),
      });
      if (res.ok) {
        const data = await res.json();
        // Se actualiza el estado local con la respuesta del backend y se
        // vuelve a mostrar el detalle de solo lectura ACÁ MISMO — sin
        // navegar a ningún lado (pedido de Gonzalo, punto 1).
        setOferta(data);
        setEditando(false);
        setFormEdicion(null);
        // La matcheabilidad de los candidatos puede depender de los pesos
        // recién editados — se refresca la lista para que quede consistente
        // con la oferta recién guardada (mismo criterio que
        // guardarEdicionOferta en PanelEmpresa.js).
        cargarTodo();
        return true;
      } else {
        const data = await res.json().catch(() => null);
        setErrorEdicion(extraerMensajeError(data));
        return false;
      }
    } catch (err) {
      setErrorEdicion(ERROR_CONEXION);
      console.error(err);
      return false;
    } finally {
      setGuardandoEdicion(false);
    }
  };

  // Cambios sin guardar en la edición de la búsqueda: salir pregunta
  // (salidaSinGuardar.js).
  const edicionConCambios = useHuella(formEdicion);
  useGuardiaSalida(edicionConCambios, {
    titulo: '¿Guardás los cambios de la búsqueda?',
    texto: 'Estás editando la búsqueda y todavía no guardaste. Si salís sin guardar, se pierde lo que cambiaste.',
    guardar: () => guardarEdicionOferta(),
    descartar: cancelarEdicionOferta,
  });


  return (
    <div className="panel-container panel-container-empresa panel-marca">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-arrow-left" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></symbol>
        <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6L12 3Z" /></symbol>
        <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></symbol>
        <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /></symbol>
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-zap" viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" /></symbol>
        <symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 20V4M4 20h16" /><path d="M8 20v-6M13 20v-9M18 20v-4" /></symbol>
        <symbol id="i-pencil" viewBox="0 0 24 24"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></symbol>
        <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></symbol>
        <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></symbol>
        <symbol id="i-gauge" viewBox="0 0 24 24"><path d="M4 15a8 8 0 1 1 16 0" /><path d="M12 15l4.2-5.2" /><circle cx="12" cy="15" r="1.4" /></symbol>
        <symbol id="i-check-circle" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></symbol>
        <symbol id="i-check" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6" /></symbol>
        <symbol id="i-x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></symbol>
        <symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14" /></symbol>
        <symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5Z" /></symbol>
      </svg>
      <div className="app-shell">
      <AppTopbarEmpresa empresa={empresa} onNavegarPerfil={() => navegarATabPanel('perfil')} />
      <div className="panel-body">
        <SidebarEmpresa tab={null} onNavegarTab={navegarATabPanel} onLogout={handleLogout} />
        <div className="panel-main-area">
          <div className="panel-content">
            <main className="main-content">
              <div className="detalle-empresa-pagina-completa">
                {!comparando && !verBloqueoComparar && (
                  searchParams.get('desde') === 'estadisticas' ? (
                    // Llegó con "Ver la búsqueda" desde Estadísticas (2026-11-14).
                    <Link to={`/panel-empresa?tab=estadisticas&busqueda=${ofertaId}`} className="volver-btn"><svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>Volver a Estadísticas</Link>
                  ) : (
                    <Link to={`/panel-empresa?tab=${oferta && (oferta.estado === 'cerrada' || oferta.estado === 'cubierta') ? 'historicas' : 'mis-ofertas'}`} className="volver-btn"><svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>Volver a Búsquedas</Link>
                  )
                )}

                {cargando ? (
                  <Cargando texto="Cargando búsqueda" />
                ) : error ? (
                  <p className="error-message">{error}</p>
                ) : comparando ? (
                  <ComparadorRookees
                    ofertaId={ofertaId}
                    ids={idsComparar}
                    candidatos={candidatosFiltrados}
                    textoVolver="Volver a los rookees de la búsqueda"
                    onCambiarIds={abrirComparacion}
                    onVolver={cerrarComparacion}
                  />
                ) : verBloqueoComparar ? (
                  <ComparadorBloqueado
                    textoVolver="Volver a los rookees de la búsqueda"
                    onVolver={() => setVerBloqueoComparar(false)}
                    onVerPlan={() => navigate('/panel-empresa?tab=plan')}
                  />
                ) : oferta && (
                  <>
                    {/* Fuera de la tarjeta a propósito: un elemento sticky solo se
                        mantiene dentro de su contenedor, y la tarjeta termina antes
                        de la lista de candidatos y las estadísticas. Así la barra
                        acompaña a toda la página. */}
                    {confirmarEliminar && (
                      <ModalConfirmacion
                        titulo="¿Eliminar la búsqueda?"
                        textoConfirmar="Eliminar búsqueda"
                        textoProcesando="Eliminando..."
                        peligro
                        procesando={eliminando}
                        onConfirmar={eliminarOferta}
                        onCancelar={() => setConfirmarEliminar(false)}
                      >
                        <p>Se va a borrar <strong>{oferta.titulo}</strong> para siempre, con sus aplicaciones, su preselección y sus estadísticas. Esta acción no se puede deshacer.</p>
                      </ModalConfirmacion>
                    )}
                    {confirmacionEstado && (
                      <ModalConfirmacion
                        titulo={CONFIRMACIONES_ESTADO[confirmacionEstado].titulo}
                        textoConfirmar={CONFIRMACIONES_ESTADO[confirmacionEstado].confirmar}
                        textoProcesando={CONFIRMACIONES_ESTADO[confirmacionEstado].procesando}
                        peligro={CONFIRMACIONES_ESTADO[confirmacionEstado].peligro}
                        procesando={cambiandoEstado}
                        onConfirmar={confirmarCambioEstado}
                        onCancelar={() => { setConfirmacionEstado(null); setCierreError(''); }}
                      >
                        <p>{CONFIRMACIONES_ESTADO[confirmacionEstado].texto}</p>
                        {confirmacionEstado === 'cubierta' && (
                          <div className="cierre-opciones">
                            {[
                              ['rookee', 'A uno o más rookees de esta búsqueda'],
                              ['externo', 'A alguien de afuera de rookee'],
                              ['no_informa', 'Prefiero no decirlo'],
                            ].map(([valor, texto]) => (
                              <label key={valor} className="checkbox-option">
                                <input type="radio" name="cierre-tipo" value={valor} checked={cierreTipo === valor} onChange={() => { setCierreTipo(valor); setCierreError(''); }} />
                                {texto}
                              </label>
                            ))}
                            {cierreTipo === 'rookee' && (
                              rookeesCierre.length === 0 ? (
                                <p className="campo-ayuda">Todavía no hay aplicaciones ni preseleccionados en esta búsqueda.</p>
                              ) : (
                                <div className="cierre-rookees">
                                  {rookeesCierre.map((c) => (
                                    <label key={c.alumno_id} className="checkbox-option">
                                      <input
                                        type="checkbox"
                                        checked={cierreAlumnos.includes(c.alumno_id)}
                                        onChange={() => { setCierreError(''); setCierreAlumnos((prev) => (prev.includes(c.alumno_id) ? prev.filter((id) => id !== c.alumno_id) : [...prev, c.alumno_id])); }}
                                      />
                                      {c.nombre} {c.apellido}
                                      {c.en_entrevista && <span className="cierre-rookee-etapa"> · En entrevista</span>}
                                    </label>
                                  ))}
                                </div>
                              )
                            )}
                            {cierreError && <p className="error-message">{cierreError}</p>}
                          </div>
                        )}
                      </ModalConfirmacion>
                    )}
                    {confirmarAvance && (
                      <ModalConfirmacion
                        titulo={oferta.mostrar_avance ? '¿Ocultar el avance a los rookees?' : '¿Mostrar el avance a los rookees?'}
                        textoConfirmar={oferta.mostrar_avance ? 'Ocultar avance' : 'Mostrar avance'}
                        textoProcesando="Guardando..."
                        procesando={guardandoAvance}
                        onConfirmar={cambiarMostrarAvance}
                        onCancelar={() => setConfirmarAvance(false)}
                      >
                        <p>Los rookees que aplicaron ven si miraste su perfil y si están en evaluación. Sin avance ven solo "Enviada".</p>
                      </ModalConfirmacion>
                    )}
                    {confirmarAvisarDescartes && (
                      <ModalConfirmacion
                        titulo={`¿Avisarles a ${descartesSinAvisar.length} rookee${descartesSinAvisar.length === 1 ? '' : 's'} que no avanza${descartesSinAvisar.length === 1 ? '' : 'n'}?`}
                        textoConfirmar="Avisarles"
                        textoProcesando="Avisando..."
                        procesando={avisandoDescartes}
                        onConfirmar={avisarDescartes}
                        onCancelar={() => setConfirmarAvisarDescartes(false)}
                      >
                        <p>Le llega un aviso a cada uno de que no vas a avanzar con su postulación. Si no se lo avisás ahora, se enteran cuando termine la búsqueda.</p>
                      </ModalConfirmacion>
                    )}
                    {oferta.plan_busqueda === 'pendiente' && (
                      <div className="pb-cartel" role="status">
                        <div className="pb-cartel-texto">
                          <strong>Esta búsqueda espera que la activemos.</strong>
                          <span>Te escribimos para coordinar el pago y la publicamos en el día. Todavía no la ven los rookees: los 60 días empiezan al activarla.</span>
                        </div>
                      </div>
                    )}
                    {oferta.vencida && (oferta.estado === 'pausada' || oferta.estado === 'activa') && (
                      <div className="pb-cartel" role="status">
                        <div className="pb-cartel-texto">
                          <strong>Esta búsqueda venció y ya no la ven los rookees.</strong>
                          <span>Seguís viendo la lista, tus notas y la preselección. ¿La cubriste? Contanos para avisarles a los rookees.</span>
                          {oferta.cierre_por_vencimiento_el && (
                            <span>Si no elegís nada, el {formatFechaDMA(oferta.cierre_por_vencimiento_el)} se cierra sola y les avisamos a los que aplicaron que no avanzaron.</span>
                          )}
                          {oferta.renovacion_pedida && <span>Pediste renovarla: la activamos en el día.</span>}
                        </div>
                        <div className="pb-cartel-acciones">
                          <button type="button" className="btn-secundario-outline" onClick={() => setConfirmacionEstado('cerrada')}>Cerrar sin cubrir</button>
                          {oferta.renovable && !oferta.renovacion_pedida && (
                            <button type="button" className="btn-secundario-outline" onClick={() => setRenovando(true)}>{textoRenovar(oferta)}</button>
                          )}
                          <button type="button" className="btn-primario" onClick={() => setConfirmacionEstado('cubierta')}>Marcar como cubierta</button>
                        </div>
                      </div>
                    )}
                    {regaloPorVencer(oferta) && (
                      <RegaloPorVencer
                        oferta={oferta}
                        candidatos={candidatos}
                        onRenovar={(opcion) => setRenovando(opcion)}
                        onCubierta={() => setConfirmacionEstado('cubierta')}
                      />
                    )}
                    {pedidoHecho && <CartelPedido {...pedidoHecho} onCerrar={() => setPedidoHecho(null)} />}
                    {cambiandoResponsable && (
                      <CambiarResponsable
                        oferta={oferta}
                        onCerrar={() => setCambiandoResponsable(false)}
                        onCambiado={(responsable) => {
                          setOferta((prev) => ({ ...prev, responsable }));
                          setCambiandoResponsable(false);
                        }}
                      />
                    )}
                    {renovando && (
                      <RenovarBusqueda
                        oferta={oferta}
                        estadoPlan={empresa?.estado_plan}
                        inicial={typeof renovando === 'string' ? renovando : undefined}
                        onCerrar={() => setRenovando(false)}
                        onHecho={(mensaje, data) => {
                          setRenovando(false);
                          if (data?.pendiente) setPedidoHecho({ tipo: 'renovacion', titulo: oferta?.titulo });
                          else avisarOk(mensaje);
                          cargarTodo();
                        }}
                      />
                    )}
                    {oferta.pausada_por_vencimiento && !oferta.vencida && (
                      <div className="aviso-plan-restringido" role="status">
                        <svg className="icon-inline" aria-hidden="true"><use href="#i-pause" /></svg>
                        <span>Pausamos esta búsqueda porque no tuvo actividad y no confirmaste que siguiera vigente. Conservás todo y podés reanudarla cuando quieras.</span>
                      </div>
                    )}
                    <div className={`oferta-detalle-barra-compacta${barraCompacta ? ' visible' : ''}`}>
                      <div className="oferta-detalle-barra-compacta-contenido">
                        <h4>{oferta.titulo}</h4>
                        {!editando && (
                          <div className="oferta-detalle-barra-compacta-acciones">
                            <MenuPuntos opciones={opcionesMenuOferta(oferta)} etiqueta="Acciones de la búsqueda" />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="oferta-card oferta-detalle-pagina oferta-detalle-encabezado">
                      <div className="oferta-detalle-header-sticky oferta-detalle-header-estatico" ref={encabezadoRef}>
                        <div className="oferta-card-header">
                          <div className="oferta-titulo-bloque">
                            <h4>{oferta.titulo}</h4>
                            <span className="oferta-fecha-publicacion">
                              {lineaBusqueda(oferta, formatUbicacion(oferta)).join(' · ')}
                              {textoResponsable(oferta, equipo.varios) && (
                                <>
                                  {' · '}{textoResponsable(oferta, equipo.varios)}{' · '}
                                  <button type="button" className="link-btn" onClick={() => setCambiandoResponsable(true)}>Cambiar</button>
                                </>
                              )}
                            </span>
                          </div>
                          <div className="oferta-card-header-badges">
                            {/* Plan y estado en un solo chip, y solo cuando dice algo
                                distinto de "paga y activa" (2026-11-23); las
                                cerradas, cubiertas y las de antes de los planes
                                siguen con el chip de estado. */}
                            {chipPlanRelevante(oferta) ? (
                              <span className={`chip-plan ${chipPlanRelevante(oferta).clase}`}>{chipPlanRelevante(oferta).texto}</span>
                            ) : !chipPlanConEstado(oferta) && (
                              <span className={`badge-estado-oferta estado-${oferta.estado}`}>
                                <span className={`status-dot ${ESTADO_OFERTA_DOT[oferta.estado] || 'status-dot-gray'}`}></span>
                                {ESTADO_OFERTA_LABELS[oferta.estado] || oferta.estado}
                              </span>
                            )}
                            {/* La próxima acción y Editar a la vista (2026-11-23);
                                lo que se usa poco sigue en los tres puntitos. */}
                            {!editando && !historicaOferta(oferta) && (
                              <button type="button" className="btn-secundario-outline" onClick={() => iniciarEdicionOferta(oferta)}>Editar</button>
                            )}
                            {!editando && accionEncabezado}
                            {!editando && <MenuPuntos opciones={opcionesMenuOferta(oferta).filter((op) => op && op.texto !== 'Editar búsqueda')} etiqueta="Acciones de la búsqueda" />}
                          </div>
                        </div>

                        {!editando && (
                          <ContadoresBusqueda
                            items={contadoresEncabezado}
                          />
                        )}
                        {!editando && descartesSinAvisar.length > 0 && (
                          <div className="detalle-pendiente-linea" role="status">
                            <span className="detalle-pendiente-punto" aria-hidden="true" />
                            <span>
                              <strong>{descartesSinAvisar.length === 1 ? '1 descarte sin avisar.' : `${descartesSinAvisar.length} descartes sin avisar.`}</strong>{' '}
                              Si no {descartesSinAvisar.length === 1 ? 'le avisás, se entera' : 'les avisás, se enteran'} cuando termine la búsqueda.
                            </span>
                            <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setConfirmarAvisarDescartes(true)}>
                              {descartesSinAvisar.length === 1 ? 'Avisarle' : 'Avisarles'}
                            </button>
                          </div>
                        )}

                      </div>
                    </div>

                    {!editando && oferta.programa && <ProgramaPerfiles oferta={oferta} onCambio={cargarTodo} />}

                    {/* Filtros, Ordenar y Comparar en la misma línea que las
                        pestañas (2026-11-23, pedido de Gonzalo: menos ruido). */}
                    {!editando && (
                      <div className="detalle-pestanas-fila">
                      <PestanasInternas
                        guia="busqueda-pestanas"
                        etiqueta="Secciones de la búsqueda"
                        activa={pestana}
                        onCambiar={cambiarPestana}
                        pestanas={[
                          { id: 'aplicaron', texto: 'Aplicaron', cantidad: cuentaAplicaron },
                          ...(conCompatibles ? [{ id: 'compatibles', texto: 'No aplicaron', cantidad: cuentaCompatibles }] : []),
                          { id: 'busqueda', texto: 'Búsqueda' },
                          { id: 'estadisticas', texto: 'Estadísticas' },
                        ]}
                      />
                      {pestanaRookees && (
                        <div className="filtro-caracteristicas">
                          <div className="filtro-caracteristicas-header busquedas-controles">
                            {/* Sin la cantidad (2026-11-19): ya está en la pestaña
                                "Rookees" y en cada bloque. */}
                            <div className="busquedas-controles-acciones">
                            {chipsFiltros.length > 0 && (
                              <button type="button" className="filtro-limpiar-btn" onClick={limpiarFiltros}>
                                Borrar filtros
                              </button>
                            )}
                            <div className="orden-dropdown filtros-dropdown">
                              <button type="button" className={`filtro-toggle-btn ${chipsFiltros.length > 0 ? 'con-filtros' : ''}`} aria-expanded={desplegable === 'filtros'} onClick={() => alternarDesplegable('filtros')}>
                                Filtros{chipsFiltros.length > 0 ? ` (${chipsFiltros.length})` : ''} {desplegable === 'filtros' ? '▴' : '▾'}
                              </button>
                              <Flotante abierto={desplegable === 'filtros'} className="orden-lista filtros-lista">
                                  <CamposDesplegables
                                    campos={[
                                      {
                                        clave: 'matcheabilidad', titulo: 'Matcheabilidad', elegidos: filtroMatchMin > 0 ? 1 : 0, bloqueado: !esPremium,
                                        contenido: () => (
                                          <label className="filtros-rango">
                                            <span>Desde {filtroMatchMin}%</span>
                                            <input type="range" min={0} max={100} step={5} value={filtroMatchMin} onChange={(e) => setFiltroMatchMin(Number(e.target.value))} />
                                          </label>
                                        ),
                                      },
                                      {
                                        clave: 'carrera', titulo: 'Carrera', elegidos: filtroCarreras.length,
                                        contenido: () => (
                                          <OpcionesFiltro opciones={carrerasDisponibles.map((c) => ({ value: c, label: c }))} valores={filtroCarreras} onAlternar={(v) => setFiltroCarreras((prev) => alternarEnLista(prev, v))} />
                                        ),
                                      },
                                      {
                                        clave: 'universidad', titulo: 'Universidad', elegidos: filtroUniversidades.length,
                                        contenido: () => (
                                          <OpcionesFiltro opciones={universidadesDisponibles.map((u) => ({ value: u, label: u }))} valores={filtroUniversidades} onAlternar={(v) => setFiltroUniversidades((prev) => alternarEnLista(prev, v))} />
                                        ),
                                      },
                                      ...(oferta?.dirigida_a === 'ambos' ? [{
                                        clave: 'situacion', titulo: 'Situación', elegidos: filtroSituacion !== 'todas' ? 1 : 0,
                                        contenido: () => (
                                          <OpcionesFiltro unica opciones={OPCIONES_FILTRO_SITUACION} valores={[filtroSituacion]} onAlternar={setFiltroSituacion} />
                                        ),
                                      }] : []),
                                    ]}
                                  />
                                </Flotante>
                            </div>
                              {!modoSeleccion && (
                                <div className="orden-dropdown">
                                  <button type="button" className="filtro-toggle-btn" aria-expanded={desplegable === 'orden'} onClick={() => alternarDesplegable('orden')}>
                                    <span>Ordenar<span className="orden-actual">: {ORDEN_CANDIDATOS_OPCIONES.find((o) => o.value === orden)?.label}</span></span> {desplegable === 'orden' ? '▴' : '▾'}
                                  </button>
                                  <Flotante abierto={desplegable === 'orden'} como="ul" className="orden-lista">
                                      {ORDEN_CANDIDATOS_OPCIONES.map((o) => (
                                        <li key={o.value}>
                                          <button
                                            type="button"
                                            className={`orden-opcion-btn ${orden === o.value ? 'activa' : ''}${o.value === 'matcheabilidad_desc' && !esPremium ? ' bloque-premium-bloqueado' : ''}`}
                                            onClick={() => { setOrden(o.value); setDesplegable(null); }}
                                            disabled={o.value === 'matcheabilidad_desc' && !esPremium}
                                            title={o.value === 'matcheabilidad_desc' && !esPremium ? 'Solo en búsquedas pagas' : undefined}
                                          >
                                            {o.value === 'matcheabilidad_desc' && !esPremium && <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>}
                                            {o.label}
                                          </button>
                                        </li>
                                      ))}
                                    </Flotante>
                                </div>
                              )}
                              {!modoSeleccion && candidatos.length >= 2 && (
                                <button
                                  type="button"
                                  className="filtro-toggle-btn"
                                  onClick={empezarComparacion}
                                  title={!esPremium ? 'Solo en búsquedas pagas' : undefined}
                                  data-guia={esPremium ? 'rookees-comparar' : undefined}
                                >
                                  {!esPremium && <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>}
                                  Comparar rookees
                                </button>
                              )}
                              {/* Sin "Seleccionar rookees" (2026-11-19, pedido de
                                  Gonzalo): el modo selección solo se usa para
                                  comparar, y se sale con "Cancelar". */}
                              {modoSeleccion && (
                                <button type="button" className="filtro-toggle-btn seleccion-modo-btn activo" onClick={toggleModoSeleccion}>
                                  Cancelar
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                      </div>
                    )}

                    <Guia
                      clave="detalle-busqueda"
                      listo={!cargando && !!oferta && !editando && pestana === 'aplicaron' && !comparando && candidatosFiltrados.length > 0}
                    />

                    {!editando && pestana === 'busqueda' && (
                      <FichaBusqueda
                        oferta={oferta}
                        esPremium={esPremium}
                        onEditar={historicaOferta(oferta) ? null : (paso) => iniciarEdicionOferta(oferta, paso)}
                        onVerComoRookee={() => setVerComoRookee(true)}
                        onCambiarAvance={historicaOferta(oferta) ? null : () => setConfirmarAvance(true)}
                      />
                    )}
                    {verComoRookee && <VistaPreviaBusqueda oferta={oferta} empresa={empresa} onCerrar={() => setVerComoRookee(false)} />}

                    {editando && (
                    <div className="oferta-card oferta-detalle-pagina oferta-detalle-secciones">
                      {editando && (
                        <form className="oferta-form edicion-form" onSubmit={guardarEdicionOferta}>
                          <CamposBusqueda
                            datos={formEdicion}
                            onChange={handleFormEdicionChange}
                            onCarrerasChange={handleCarrerasEdicionChange}
                            onUniversidadesChange={handleUniversidadesEdicionChange}
                            esPremium={esPremium}
                            onVerPlan={() => navigate('/panel-empresa?tab=plan')}
                            sedes={empresa?.sedes}
                            esPerfil={!!oferta.programa}
                          />

                          {errorEdicion && <div className="error-message">{errorEdicion}</div>}

                          <div className="edicion-acciones">
                            <button type="submit" className="btn-primario" disabled={guardandoEdicion || (esPremium && sumaPesos(formEdicion) !== PESO_TOTAL_OBJETIVO)}>
                              {guardandoEdicion ? 'Guardando...' : 'Guardar cambios'}
                            </button>
                            <button type="button" className="btn-secundario-outline" onClick={cancelarEdicionOferta} disabled={guardandoEdicion}>
                              Cancelar
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                    )}

                    {!editando && pestana === 'estadisticas' && (
                      empresa && !esPremium ? (
                        <BloqueoPremium
                          compacto
                          titulo="Las estadísticas vienen con las búsquedas pagas"
                          texto="En una búsqueda paga ves el recorrido de tus rookees, cuánto tardás en responder y por qué les interesa (o no) tu búsqueda."
                          onVerPlan={() => navigate('/panel-empresa?tab=plan')}
                          alto="360px"
                        >
                          {(() => {
                            const ofertasMuestra = ofertasDemo();
                            const porOferta = candidatosDemoPorOferta(ofertasMuestra);
                            const encuestas = Object.fromEntries(Object.entries(porOferta).map(([id, lista]) => [id, agregarEncuestaLocal(lista)]));
                            return <EstadisticasEmpresa ofertas={ofertasMuestra} candidatosPorOferta={porOferta} encuestaPorOferta={encuestas} ofertaId={ofertasMuestra[0].id} />;
                          })()}
                        </BloqueoPremium>
                      ) : (
                        // Rediseño 2026-11-14: la misma pantalla que la
                        // pestaña Estadísticas del panel, fija en esta
                        // búsqueda y comparada con las otras de la empresa.
                        <EstadisticasEmpresa
                          ofertas={ofertasEmpresa.some((o) => String(o.id) === String(oferta.id)) ? ofertasEmpresa : [oferta, ...ofertasEmpresa]}
                          candidatosPorOferta={{ [oferta.id]: candidatos.filter((c) => c.aplica) }}
                          encuestaPorOferta={{ [oferta.id]: encuesta }}
                          ofertaId={oferta.id}
                          onRevisar={(id) => navigate(`/panel-empresa?tab=revisar&busqueda=${id}&desde=estadisticas-busqueda`)}
                        />
                      )
                    )}

                    {!editando && pestanaRookees && (
                      <div className="oferta-candidatos oferta-candidatos-pagina">
                        {/* El aviso de descartes sin avisar pasó al encabezado (2026-11-23). */}
                        {empresa && !esPremium && (
                          <p className="bloque-premium-etiqueta">
                            <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>
                            Con una búsqueda paga ves también a los compatibles que no aplicaron, la matcheabilidad y el chat.
                          </p>
                        )}

                        {/* Filtros/orden/selección (Ronda 54, 2026-09-17, pedido
                            de Gonzalo: "aplicá este formato" — mismo patrón que
                            renderBloqueFiltros en PanelAlumno.js, clases
                            .filtro-caracteristicas/.filtro-toggle-btn/
                            .orden-dropdown/.seleccion-modo-btn reusadas tal
                            cual (CSS no scopeado por panel en este proyecto). */}
                        {/* Línea liviana sobre la lista (2026-11-14): la misma de
                            las Búsquedas del rookee (.busquedas-controles de
                            marca.css), con la cantidad a la izquierda y los
                            controles como texto a la derecha. */}
                        {chipsFiltros.length > 0 && (
                              <div className="filtro-chips">
                                {chipsFiltros.map((chip) => (
                                  <span key={chip.key} className="filtro-chip" title={chip.titulo}>
                                    {chip.label}
                                    <span
                                      className="filtro-chip-quitar"
                                      role="button"
                                      aria-label={`Sacar filtro ${chip.titulo || chip.label}`}
                                      onClick={chip.onQuitar}
                                    >
                                      <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-x" /></svg>
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}

                        {modoComparar && seleccionadosRescate.size < 2 && (
                          <p className="comparar-indicacion">Elegí de 2 a {COMPARAR_MAXIMO} rookees y tocá "Comparar".</p>
                        )}


                        {modoSeleccion && seleccionadosRescate.size > 0 && (() => {
                          // Desde el 2026-11-19 el modo selección es solo para
                          // comparar (se sacaron las acciones en bloque y el
                          // rescate masivo de requisitos excluyentes).
                          const seleccionados = candidatos.filter((c) => seleccionadosRescate.has(c.alumno_id));
                          const { puede: puedeComparar, aviso: avisoComparar } = estadoComparar(seleccionados, esPremium);
                          return (
                            <div className="rescate-masivo-barra">
                              <span className="rescate-masivo-contador">{seleccionadosRescate.size} rookee{seleccionadosRescate.size === 1 ? '' : 's'} seleccionado{seleccionadosRescate.size === 1 ? '' : 's'}</span>
                              <button
                                type="button"
                                className="btn-primario btn-chico"
                                disabled={!puedeComparar}
                                onClick={() => (esPremium ? abrirComparacion(seleccionados.map((c) => c.alumno_id)) : setVerBloqueoComparar(true))}
                              >
                                {!esPremium && <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>}
                                Comparar
                              </button>
                              {avisoComparar && <span className="rescate-masivo-nota">{avisoComparar}</span>}
                              <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setSeleccionadosRescate(new Set())}>Deseleccionar todo</button>
                            </div>
                          );
                        })()}

                        {contactandoVarios && (
                          <ContactarVarios
                            ofertaId={ofertaId}
                            rookees={contactandoVarios.rookees}
                            excluidos={contactandoVarios.excluidos}
                            onCerrar={() => setContactandoVarios(null)}
                            onEnviado={() => {}}
                          />
                        )}
                        {compartiendo && <CompartirPreseleccion ofertaId={ofertaId} titulo={oferta?.titulo} onCerrar={() => setCompartiendo(false)} />}
                        {verBloqueoCompartir && (
                          <CartelFuncionPaga
                            funcion="Compartir la preselección"
                            texto="Le mandás un link a alguien de tu empresa sin cuenta: ve los perfiles y los CV, y te deja su opinión."
                            oferta={oferta}
                            estadoPlan={empresa?.estado_plan}
                            onPasarAPaga={() => { setVerBloqueoCompartir(false); setRenovando(true); }}
                            onVerPlan={() => { setVerBloqueoCompartir(false); navigate('/panel-empresa?tab=plan'); }}
                            onCerrar={() => setVerBloqueoCompartir(false)}
                          />
                        )}
                        {verBloqueoContactar && (
                          <CartelFuncionPaga
                            funcion="Escribirles por el chat"
                            texto="Les escribís a tus preseleccionados, de a uno o a todos a la vez."
                            sinChat
                            oferta={oferta}
                            estadoPlan={empresa?.estado_plan}
                            onPasarAPaga={() => { setVerBloqueoContactar(false); setRenovando(true); }}
                            onVerPlan={() => { setVerBloqueoContactar(false); navigate('/panel-empresa?tab=plan'); }}
                            onCerrar={() => setVerBloqueoContactar(false)}
                          />
                        )}

                        {BLOQUES_ROOKEES.every((b) => b.pestana !== pestana || bloquesRookees[b.id].length === 0) ? (
                          <p className="detalle-pestana-explicacion">
                            {chipsFiltros.length > 0
                              ? 'Ningún rookee cumple estos filtros.'
                              : pestana === 'compatibles'
                                ? 'Todos los rookees compatibles ya aplicaron o te respondieron.'
                                : 'Todavía no aplicó nadie a esta búsqueda.'}
                          </p>
                        ) : (
                          <div className="lista-bloques">
                            {BLOQUES_ROOKEES.filter((b) => b.pestana === pestana).map((b) => {
                              const lista = bloquesRookees[b.id];
                              if (lista.length === 0) return null;
                              const abierto = !!bloquesAbiertos[b.id];
                              // Solo en Preseleccionados: los demás bloques no mezclan.
                              const primerSinInteres = b.id === 'preseleccionados' ? lista.findIndex(noLeInteresa) : -1;
                              // A quiénes les llega "Contactar preseleccionados": los
                              // preseleccionados que se ven, salvo los que dijeron
                              // "No me interesa"; los de una facultad que restringió
                              // el chat se avisan aparte en el cartel.
                              const destinatarios = b.id === 'preseleccionados' ? lista.filter((c) => !noLeInteresa(c)) : [];
                              const conChat = destinatarios.filter((c) => c.plan_premium !== false);
                              const escribirles = () => {
                                if (!esPremium) { setVerBloqueoContactar(true); return; }
                                setContactandoVarios({
                                  rookees: conChat.map((c) => ({ alumno_id: c.alumno_id, nombre: c.nombre, nombreCompleto: `${c.nombre} ${c.apellido}` })),
                                  excluidos: destinatarios.filter((c) => c.plan_premium === false).map((c) => `${c.nombre} ${c.apellido}`),
                                });
                              };
                              return (
                                <section key={b.id} id={`bloque-${b.id}`} className={`lista-bloque lista-bloque-${b.id}${abierto ? ' abierto' : ''}`}>
                                  <div className="lista-bloque-cabecera-fila">
                                    <button
                                      type="button"
                                      className="lista-bloque-cabecera"
                                      aria-label={`${abierto ? 'Plegar' : 'Desplegar'} ${b.titulo}`}
                                      aria-expanded={abierto}
                                      aria-controls={`bloque-${b.id}-lista`}
                                      onClick={() => alternarBloque(b.id)}
                                    >
                                      <svg className="lista-bloque-flecha" aria-hidden="true"><use href="#i-chevron-down" /></svg>
                                      <span className="lista-bloque-titulo">{b.titulo}</span>
                                      <span className="lista-bloque-cantidad">{lista.length}</span>
                                    </button>
                                    {destinatarios.length >= 2 && (
                                      <button
                                        type="button"
                                        className="btn-secundario-outline btn-chico lista-bloque-boton"
                                        disabled={esPremium && conChat.length === 0}
                                        title={esPremium && conChat.length === 0 ? 'Su facultad no habilita el chat con tu empresa.' : undefined}
                                        onClick={escribirles}
                                      >
                                        {!esPremium && <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>}
                                        Contactar preseleccionados
                                      </button>
                                    )}
                                    {destinatarios.length >= 1 && (
                                      <button
                                        type="button"
                                        className="btn-secundario-outline btn-chico lista-bloque-boton"
                                        onClick={() => (esPremium ? setCompartiendo(true) : setVerBloqueoCompartir(true))}
                                      >
                                        {!esPremium && <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>}
                                        Compartir
                                      </button>
                                    )}
                                  </div>
                                  <Plegable abierto={abierto} interiorClassName="candidatos-preview-lista" id={`bloque-${b.id}-lista`}>
                                      {lista.map((c, i) => (
                                        <React.Fragment key={c.alumno_id}>
                                          {i === primerSinInteres && (
                                            <p className="lista-bloque-separador">
                                              {lista.length - i === 1 ? 'Dijo que no le interesa' : 'Dijeron que no les interesa'}
                                            </p>
                                          )}
                                          <CandidatoPreview
                                            c={c}
                                            ofertaId={ofertaId}
                                            seleccionable={modoSeleccion && seleccionableEnBloque(c)}
                                            seleccionado={seleccionadosRescate.has(c.alumno_id)}
                                            onToggleSeleccion={() => toggleSeleccionRescate(c.alumno_id)}
                                            enPreseleccion={b.id === 'preseleccionados'}
                                            sinChipRevisar={b.id === 'sin-revisar'}
                                            inerte={noLeInteresa(c)}
                                          />
                                        </React.Fragment>
                                      ))}
                                  </Plegable>
                                </section>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </main>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

export default DetalleOfertaEmpresa;
