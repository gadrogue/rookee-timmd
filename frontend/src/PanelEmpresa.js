import React, { useState, useEffect } from 'react';
import useHiloMovil from './useHiloMovil';
import { limpiarSesion } from './sessionGuard';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import './PanelEmpresa.css';
import SidebarEmpresa from './SidebarEmpresa';
import AppTopbarEmpresa from './AppTopbarEmpresa';
import Guia from './Guia';
import { OTRA_OPCION } from './data/ubicaciones';
import { AREAS_DISPONIBLES } from './data/areas';
import { API_URL } from './config';
import { REMUNERACION_INICIAL, remuneracionDesdeOferta, payloadRemuneracion, errorRemuneracion } from './remuneracion';
import { abreviarCarrera, abreviarUniversidad } from './data/abreviaturas';
import { formatFechaDMA } from './formatoFecha';
import AjustesAvisos from './AjustesAvisos';
import BloqueoPremium from './BloqueoPremium';
import TarjetaBusquedaEmpresa, { ordenarPorAtencion } from './TarjetaBusquedaEmpresa';
import CambiarResponsable, { textoResponsable } from './CambiarResponsable';
import useEquipo from './useEquipo';
import MenuPuntos from './MenuPuntos';
import ModalConfirmacion from './ModalConfirmacion';
import { hayCambiosSinGuardar, pedirSalida, useGuardiaSalida, useHuella } from './salidaSinGuardar';
import PantallaMensajes from './PantallaMensajes';
import CamposBusqueda, { PESO_TOTAL_OBJETIVO, sumaPesos } from './CamposBusqueda';
import CrearBusqueda from './CrearBusqueda';
import { ajustarPorTipoPuesto, errorTipoPuesto, payloadTipoPuesto, tipoPuestoDesdeOferta, TEXTOS_MERCADO } from './tipoPuesto';
import { ofertasDemo, candidatosDemoPorOferta, mercadoDemo } from './demoEstadisticas';
import InicioEmpresa from './InicioEmpresa';
import ModoRevision from './ModoRevision';
import { partesUbicacion } from './ubicacion';
import PerfilEmpresaPanel from './PerfilEmpresaPanel';
import Cargando from './Cargando';
import PestanasInternas from './PestanasInternas';
import EstadisticasEmpresa from './EstadisticasEmpresa';
import { agregarEncuestaLocal } from './encuestaAgregada';
import ElegirPublicacion from './ElegirPublicacion';
import { programaInicial, armarPerfiles, carrerasDelPrograma, validarPrograma } from './CamposPrograma';
import RenovarBusqueda from './RenovarBusqueda';
import { MAX_CARRERAS_GRATIS, PRECIO_BUSQUEDA, PRECIO_RENOVACION_30, PACKS, formatoPesos, porBusqueda } from './planBusqueda';
import './PlanBusqueda.css';
import { datosParaParecida, puedePublicarParecida } from './busquedaParecida';
import { preguntasParaGuardar, preguntasDesdeOferta, errorPreguntas } from './PreguntasAplicar';
import { ERROR_CONEXION } from './textos';
import { avisarError, avisarOk } from './avisosFlotantes';
import CartelPedido from './CartelPedido';
import ReportarConversacion from './ReportarConversacion';

// Abrevia el "carrera · universidad" que arma el backend para el preview y
// el header del chat (Alumno.otra_parte_subtitulo, ver app/services/chat.py)
// con las mismas siglas que ya se usan en los gráficos de "Inicio" (rediseño
// de Mensajes 2026-09-21, pedido de Gonzalo). Si el string no tiene la forma
// esperada ("carrera · universidad") se devuelve sin tocar.
const abreviarSubtituloChat = (subtitulo) => {
  if (!subtitulo) return subtitulo;
  const partes = subtitulo.split(' · ');
  if (partes.length !== 2) return subtitulo;
  return `${abreviarCarrera(partes[0])} · ${abreviarUniversidad(partes[1])}`;
};

// Gauge circular de matcheabilidad (reemplaza el chip de texto plano
// "Matcheabilidad: X%" — ver claude/diseno-rediseno-visual-paneles.md).
// El "tier" (alto/medio/bajo match) se resuelve con intensidad de azul
// (900 = alto, 500 = medio) y gris para bajo, en vez de semáforo
// verde/ámbar/rojo — paleta monocromática, misma lógica que el resto del
// rediseño. Sin valor todavía (matcheabilidad == null, la IA no corrió)
// el anillo queda gris clarito con "—" en vez de arriesgar un 0% engañoso.
// Duplicado a propósito de PanelAlumno.js (no hay componente compartido
// entre paneles todavía, ver nota de deuda técnica en el doc de diseño).
function MatchGauge({ value, size = 56 }) {
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value != null ? Math.max(0, Math.min(100, value)) : 0;
  const color = value == null
    ? 'var(--neutral-300)'
    : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-500)' : 'var(--neutral-500)';
  // El número, un tono más oscuro que el arco (2026-11-24, igual que el del
  // rookee): en celeste o gris daba menos de 3:1 de contraste con match bajo.
  const colorNumero = value == null ? 'var(--neutral-500)' : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-700)' : 'var(--neutral-700)';
  const dashoffset = circumference * (1 - pct / 100);
  return (
    <div className="match-gauge" style={{ width: size, height: size }} title={value != null ? `Matcheabilidad: ${value}%` : 'Matcheabilidad pendiente (IA)'}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--neutral-200)" strokeWidth={stroke} />
        {value != null && (
          <circle
            cx={size / 2} cy={size / 2} r={radius} fill="none"
            stroke={color} strokeWidth={stroke} strokeLinecap="round"
            className="gauge-arco" style={{ '--gauge-c': circumference }} strokeDasharray={circumference} strokeDashoffset={dashoffset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <span className="match-gauge-value" style={{ color: colorNumero }}>
        {value != null ? `${value}%` : '—'}
      </span>
    </div>
  );
}

// Selector de la pantalla "Búsquedas" (2026-11-14; reemplazó a las pestañas
// Activas / Preselecciones / Históricas). Vive en ?estado= de la URL.
const ESTADOS_LISTA_BUSQUEDAS = [
  { id: 'activas', texto: 'Activas' },
  { id: 'cerradas', texto: 'Cerradas' },
  { id: 'todas', texto: 'Todas' },
];
const esBusquedaEnCurso = (o) => o.estado === 'activa' || o.estado === 'pausada';

// Piezas del dashboard "Inicio": todas las tarjetas comparten el mismo
// esqueleto (título + subtítulo corto + cuerpo) para que se vean iguales.
// `vacio`: si es un string, se muestra ese mensaje en lugar del contenido.
function InicioSeccion({ titulo, children }) {
  return (
    <section className="inicio-seccion">
      <h3 className="inicio-seccion-titulo">{titulo}</h3>
      {children}
    </section>
  );
}

function InicioCard({ titulo, subtitulo, vacio, className = '', children }) {
  return (
    <div className={`inicio-card ${className}`.trim()}>
      {titulo && (
        <div className="inicio-card-cabecera">
          <h4 className="inicio-card-titulo">{titulo}</h4>
          {subtitulo && <p className="inicio-card-subtitulo">{subtitulo}</p>}
        </div>
      )}
      <div className="inicio-card-cuerpo">
        {vacio ? <p className="inicio-card-vacio">{vacio}</p> : children}
      </div>
    </div>
  );
}

const formatPesos = (monto) => `$${Math.round(monto).toLocaleString('es-AR')}`;
// Eje x de los histogramas: en miles de pesos, solo el número ("260").
const formatMiles = (monto) => (monto / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 });

// Título de la tarjeta de asignaciones por industria: "industria energética".
// Mapa sobre INDUSTRIAS_DISPONIBLES (más "Tecnología", valor viejo que puede
// seguir guardado); una industria fuera del mapa cae en "industria (Nombre)".
const ADJETIVO_INDUSTRIA = {
  'Tecnología / Software': 'tecnológica',
  Tecnología: 'tecnológica',
  'Finanzas / Banca': 'financiera',
  Salud: 'de la salud',
  Educación: 'educativa',
  'Retail / Comercio': 'comercial',
  'Manufactura / Industria': 'manufacturera',
  Construcción: 'de la construcción',
  'Alimentos y bebidas': 'alimenticia',
  'Servicios profesionales': 'de servicios profesionales',
  Agro: 'agropecuaria',
  Energía: 'energética',
  'Turismo / Hotelería': 'turística',
  'Medios / Comunicación': 'de medios y comunicación',
  'Logística / Transporte': 'logística',
  'Arte y cultura': 'cultural',
  Automotriz: 'automotriz',
  'Consumo masivo': 'de consumo masivo',
  Deportes: 'deportiva',
  'Espectáculos / Entretenimiento': 'del entretenimiento',
  'Farmacéutica / Biotecnología': 'farmacéutica',
  Gastronomía: 'gastronómica',
  Inmobiliaria: 'inmobiliaria',
  Minería: 'minera',
  'Moda / Textil': 'textil',
  'ONG / Tercer sector': 'del tercer sector',
  'Publicidad / Marketing': 'publicitaria',
  'Sector público': 'del sector público',
  Seguros: 'aseguradora',
  Telecomunicaciones: 'de las telecomunicaciones',
};

// Histograma de asignaciones estímulo (dashboard "Inicio", 2026-09-19): una
// barra por intervalo de monto (los calcula el backend, ver
// GET /empresas/mercado/asignaciones) y una línea vertical por cada promedio
// a comparar. `marcadores`: [{ clave, etiqueta, valor, tipo: 'referencia' |
// 'empresa' }] — los que no tienen valor no se dibujan.
function HistogramaAsignaciones({ intervalos, conteos, etiquetaY, marcadores, tipo = 'pasantia' }) {
  const textos = TEXTOS_MERCADO[tipo];
  const maximo = Math.max(1, ...conteos);
  // Ticks enteros (son conteos de ofertas): todos si hay pocos, si no 3.
  const ticks = maximo <= 4 ? Array.from({ length: maximo + 1 }, (_, i) => i) : [0, Math.round(maximo / 2), maximo];
  const inicio = intervalos[0].desde;
  const fin = intervalos[intervalos.length - 1].hasta;
  const limites = [inicio, ...intervalos.map((iv) => iv.hasta)];
  const saltearEtiquetas = intervalos.length > 9 ? 2 : 1;
  const posicion = (valor) => `${Math.max(0, Math.min(100, ((valor - inicio) / (fin - inicio)) * 100))}%`;
  const visibles = marcadores.filter((m) => m.valor != null);
  const resumen = intervalos.map((iv, i) => `${formatMiles(iv.desde)} a ${formatMiles(iv.hasta)} miles de pesos: ${conteos[i]}`).join('; ');
  return (
    <div className="histograma" role="img" aria-label={`${etiquetaY} por ${textos.eje.toLowerCase()}. ${resumen}`}>
      <div className="histograma-titulo-y">{etiquetaY}</div>
      <div className="histograma-cuerpo">
        <div className="histograma-eje-y">
          {ticks.map((t) => <span key={t} style={{ bottom: `${(t / maximo) * 100}%` }}>{t}</span>)}
        </div>
        <div className="histograma-area">
          {ticks.map((t) => <div key={t} className="histograma-grid" style={{ bottom: `${(t / maximo) * 100}%` }} />)}
          <div className="histograma-barras">
            {intervalos.map((iv, i) => (
              <div
                className="histograma-barra-col"
                key={iv.desde}
                title={`${formatPesos(iv.desde)} a ${formatPesos(iv.hasta)}: ${textos.activas(conteos[i])}`}
              >
                <div className="histograma-barra" style={{ height: `${(conteos[i] / maximo) * 100}%`, minHeight: conteos[i] > 0 ? 2 : 0 }} />
              </div>
            ))}
          </div>
          {visibles.map((m) => (
            <div
              key={m.clave}
              className={`histograma-marcador histograma-marcador-${m.tipo}`}
              style={{ left: posicion(m.valor) }}
              title={`${m.etiqueta}: ${formatPesos(m.valor)}`}
            />
          ))}
        </div>
      </div>
      <div className="histograma-eje-x">
        {limites.map((v, i) => (i % saltearEtiquetas === 0
          ? <span key={v} style={{ left: `${(i / intervalos.length) * 100}%` }}>{formatMiles(v)}</span>
          : null))}
      </div>
      <div className="histograma-titulo-x">{textos.eje} (miles de AR$)</div>
      {visibles.length > 0 && (
        <ul className="histograma-leyenda">
          {visibles.map((m) => (
            <li key={m.clave}>
              <span className={`histograma-leyenda-linea histograma-marcador-${m.tipo}`} />
              {m.etiqueta}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Cuerpo de las tarjetas de asignación estímulo del dashboard: primero los
// dos promedios y la frase de comparación, después el histograma. `grupo` es
// la respuesta del backend para el mercado o el rubro ({ total, promedio,
// conteos }); `empresa`, { total, promedio } propio. La comparación usa el
// promedio de las ofertas ACTIVAS de la empresa contra el del grupo — mismo
// universo que el histograma (el backend solo cuenta ofertas activas con
// asignación).
function GraficoAsignaciones({ intervalos, grupo, empresa, etiquetaY, etiquetaGrupo, tipo }) {
  const promedioGrupo = grupo.promedio;
  const promedioEmpresa = empresa.promedio;
  let comparacion;
  let tono = 'neutro';
  if (promedioEmpresa == null) {
    comparacion = `Tus búsquedas activas de ${TEXTOS_MERCADO[tipo || 'pasantia'].plural} no tienen remuneración cargada.`;
  } else {
    const diferencia = promedioEmpresa - promedioGrupo;
    const porcentaje = Math.round((Math.abs(diferencia) / promedioGrupo) * 100);
    if (porcentaje < 2) {
      comparacion = `En línea con el promedio ${etiquetaGrupo}.`;
    } else {
      tono = diferencia > 0 ? 'arriba' : 'abajo';
      comparacion = `${porcentaje}% ${diferencia > 0 ? 'por encima' : 'por debajo'} del promedio ${etiquetaGrupo} (${diferencia > 0 ? '+' : '−'}${formatPesos(Math.abs(diferencia))}).`;
    }
  }
  return (
    <div className="inicio-asignaciones">
      <div className="inicio-asignaciones-resumen">
        <div className="inicio-asignaciones-dato">
          <span className="inicio-asignaciones-etiqueta">Promedio {etiquetaGrupo}</span>
          <span className="inicio-asignaciones-valor">{formatPesos(promedioGrupo)}</span>
        </div>
        <div className="inicio-asignaciones-dato">
          <span className="inicio-asignaciones-etiqueta">Tu promedio</span>
          <span className="inicio-asignaciones-valor">{promedioEmpresa != null ? formatPesos(promedioEmpresa) : '—'}</span>
        </div>
      </div>
      <p className={`inicio-asignaciones-comparacion inicio-asignaciones-comparacion-${tono}`}>{comparacion}</p>
      <HistogramaAsignaciones
        intervalos={intervalos}
        conteos={grupo.conteos}
        etiquetaY={etiquetaY}
        tipo={tipo}
        marcadores={[
          { clave: 'grupo', etiqueta: `Promedio ${etiquetaGrupo}`, valor: promedioGrupo, tipo: 'referencia' },
          { clave: 'empresa', etiqueta: 'Tu promedio', valor: promedioEmpresa, tipo: 'empresa' },
        ]}
      />
    </div>
  );
}

const formDataInicial = {
  titulo: '',
  descripcion: '',
  area: '',
  area_otra: '',
  carreras_aceptadas: [],
  // Opcional, a diferencia de carreras_aceptadas — vacío = acepta alumnos
  // de cualquier universidad (ver claude/roadmap-pendientes.md, pedido de
  // Gonzalo del 2026-08-11).
  universidades_aceptadas: [],
  porcentaje_minimo_materias: '',
  promedio_minimo: '',
  franja_horaria_trabajo: 'MANANA',
  modalidad: 'hibrido',
  localidad_trabajo: '',
  provincia_trabajo: '',
  tipo_puesto: 'pasantia',
  dirigida_a: 'estudiantes',
  horas_diarias: '',
  esquema_hibrido: '',
  ...REMUNERACION_INICIAL,
  duracion_meses: '',
  fecha_inicio_estimada: '',
  habilidades_deseadas: '',
  // Beneficios y perfil buscado (2026-08-15, Ronda 34): `beneficios` vivía
  // antes en el perfil de la empresa, ahora es un campo más de la oferta.
  // `prompt_perfil_buscado` es nuevo — texto libre que la IA cruza con el
  // perfil del alumno para sumar a la matcheabilidad (ver peso_perfil_buscado).
  beneficios: '',
  prompt_perfil_buscado: '',
  anio_carrera_minimo: '',
  fecha_egreso_tipo: '',
  fecha_egreso_referencia: '',
  filtro_duro_porcentaje_minimo: false,
  filtro_duro_promedio_minimo: false,
  filtro_duro_anio_carrera_minimo: false,
  filtro_duro_franja_horaria: false,
  filtro_duro_modalidad: false,
  filtro_duro_fecha_egreso: false,
  // Pesos de la matcheabilidad IA (ver claude/diseno-matcheabilidad-ia.md
  // §1). Mismos defaults que el backend (app/schemas/empresas.py) — suman
  // 100 de arranque, y la UI exige que se mantengan en 100 (ver sumaPesos).
  // Reacomodados en la Ronda 35 al sacarse peso_disponibilidad de la
  // fórmula, y de nuevo en la Ronda 52 (pedido de Gonzalo: separar "Perfil +
  // Experiencia laboral" en dos sliders propios y sumar "Habilidades
  // blandas" como quinto criterio).
  peso_perfil_buscado: 20,
  peso_experiencia: 20,
  peso_habilidades_blandas: 15,
  peso_habilidades: 25,
  peso_academico: 20,
  // Experiencia laboral previa deseada (auditoría 2026-08-27, pedido de
  // Gonzalo) — indiferente (default) no afecta la matcheabilidad; con "sí"
  // se habilita el campo de texto de abajo para describir qué tipo de
  // experiencia se busca. Se suma al criterio "Experiencia laboral" (ver
  // PESO_CAMPOS más arriba y app/services/matcheabilidad.py; hasta la Ronda
  // 52 se sumaba a "Perfil + Experiencia laboral").
  experiencia_laboral_deseada_modo: 'indiferente',
  experiencia_laboral_deseada_detalle: '',
  // Carta de presentación (2026-08-13, pedido de Gonzalo — ver
  // claude/diseno-filtros-alumno.md): no_incluida (default) no le muestra el
  // campo al alumno, optativa se lo muestra pero puede dejarlo vacío,
  // obligatoria bloquea "me interesa" sin texto.
  carta_presentacion_modo: 'no_incluida',
  // Preguntas propias al aplicar (Ronda 94, PreguntasAplicar.js).
  preguntas_aplicar: [],
};

// Pesos de matcheabilidad: PESO_CAMPOS, sumaPesos y las opciones armadas
// viven en CamposBusqueda.js (2026-11-11).

export default function PanelEmpresa() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Pestaña activa: persiste en la URL (?tab=...) — auditoría 2026-08-27,
  // pedido de Gonzalo: "siempre que refresco la página me manda a
  // 'Publicar oferta'... si recargo desde 'Perfil de la Empresa' quiero
  // quedarme ahí". El estado inicial se toma de la URL si ya trae un tab
  // válido (por ej. tras un F5); el useEffect de sincronización más abajo
  // mantiene la URL al día con cualquier cambio posterior de `tab` (click
  // en el sidebar, "Ver candidatos", volver de una edición, etc.). Cada
  // cambio agrega una entrada al historial, así "atrás" vuelve a la pestaña
  // anterior (ver los efectos de sincronización más abajo).
  const tabsValidos = ['inicio', 'revisar', 'estadisticas', 'crear', 'mis-ofertas', 'historicas', 'carpetas', 'mensajes', 'perfil', 'plan', 'notificaciones', 'equipo'];
  const tabDeUrl = searchParams.get('tab');
  const [tab, setTab] = useState(() => (tabsValidos.includes(tabDeUrl) ? tabDeUrl : 'inicio'));
  const [formData, setFormData] = useState(formDataInicial);
  const [ofertas, setOfertas] = useState([]);
  const [ofertasListas, setOfertasListas] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Crear búsqueda (2026-11-07): después del primer intento de crearla se
  // marcan todos los campos con problemas (no de a uno), y se recalculan en
  // cada cambio, así el error se va solo al corregirlo.
  // Borrador (2026-11-07): lo que se va cargando en "Nueva Búsqueda" se
  // guarda en este navegador y vuelve al entrar de nuevo, hasta crearla o
  // descartarlo. `borradorRecuperado` = fecha del borrador que se cargó.
  const [borradorRecuperado, setBorradorRecuperado] = useState(null);
  // "Publicar una parecida" (?tab=crear&parecida=<id>, busquedaParecida.js):
  // { titulo, quitados } de la búsqueda cerrada que se copió, para el aviso.
  const [parecidaDe, setParecidaDe] = useState(null);
  // Si GET /empresas/ofertas falla (ej. error del servidor), antes
  // cargarOfertas simplemente no actualizaba `ofertas` y no se avisaba de
  // nada — "Mis Ofertas" se veía igual que "no tenés ofertas todavía",
  // indistinguible de un error real (2026-08-14, reportado por Gonzalo:
  // publicar una oferta decía éxito pero no aparecía en la lista). Ahora se
  // guarda el mensaje acá para mostrarlo en vez de la lista vacía.
  const [errorOfertas, setErrorOfertas] = useState('');
  const [empresa, setEmpresa] = useState(null);
  // Plan de la empresa (2026-10-28, ver app/services/planes.py): en
  // tradicional los pesos de matcheabilidad se muestran en gris, sin editar.
  const esPremium = empresa?.plan === 'premium';
  // Búsqueda paga (Ronda 87, ver planBusqueda.js): la cuenta es premium
  // mientras tenga una búsqueda paga vigente; el chat sigue 7 días más
  // (`chat_hasta`). Con premium manual no se elige cómo publicar.
  const estadoPlan = empresa?.estado_plan || {};
  const planManual = !!estadoPlan.premium_manual;
  const chatAbierto = esPremium || !!estadoPlan.chat_hasta;
  const [modoPublicacion, setModoPublicacion] = useState(null);
  // Programa de pasantías (Ronda 89): perfiles y requisitos por perfil.
  const [programa, setPrograma] = useState(programaInicial);
  const esPrograma = modoPublicacion === 'programa';
  const [renovando, setRenovando] = useState(null);
  // Responsable de cada búsqueda (Ronda 99): solo con más de una persona en el equipo.
  const equipo = useEquipo();
  const [cambiandoResponsable, setCambiandoResponsable] = useState(null);
  const [soloMias, setSoloMias] = useState(() => localStorage.getItem('rookee-busquedas-mias') === 'si');
  const elegirSoloMias = (valor) => {
    setSoloMias(valor);
    localStorage.setItem('rookee-busquedas-mias', valor ? 'si' : 'no');
  };
  const premiumAlCrear = planManual || (!!modoPublicacion && modoPublicacion !== 'gratis');
  // Salir de "Nueva búsqueda" olvida cómo se iba a publicar: volver a entrar
  // siempre arranca en la pantalla de elegir (antes reabría el último modo).
  useEffect(() => {
    if (tab !== 'crear') { setModoPublicacion(null); setParecidaDe(null); }
  }, [tab]);

  // "Inicio" (dashboard/centro del panel, pedido de Gonzalo 2026-08-28):
  // agrega candidatos de TODAS las ofertas de la empresa para poder armar
  // estadísticas agregadas (resumen, funnel de conversión, interés del
  // alumno, descarte general, matcheabilidad promedio, distribución por
  // carrera/universidad, antigüedad y ofertas que necesitan atención) —
  // sin ningún endpoint nuevo, ver cargarDatosInicio más abajo. Solo se
  // pide una vez por entrada a la pestaña (no hay polling: a diferencia de
  // "Mensajes", estos números no necesitan sentirse "en vivo" segundo a
  // segundo).
  const [datosInicio, setDatosInicio] = useState({ candidatosPorOferta: {}, encuestaPorOferta: {}, cargando: false, error: '', cargado: false });
  // Distribución de asignaciones estímulo del mercado y del rubro (2026-09-19,
  // GET /empresas/mercado/asignaciones) — a diferencia del resto de "Inicio",
  // esto SÍ necesita un endpoint propio: son datos de otras empresas.
  const [mercadoInicio, setMercadoInicio] = useState({ datos: null, cargando: false, error: '' });

  const [editandoOfertaId, setEditandoOfertaId] = useState(null);
  // Cartel de "Pedimos la activación" después de un pedido (CartelPedido.js).
  const [pedidoHecho, setPedidoHecho] = useState(null);
  const [formEdicion, setFormEdicion] = useState(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState('');
  const [cambiandoEstadoId, setCambiandoEstadoId] = useState(null);


  // Chat con alumnos (2026-08-13, ver claude/diseno-chat-empresa-alumno.md).
  // `conversaciones` es la bandeja de la pestaña "Mensajes" (lista de
  // hilos, con el último mensaje y no leídos de cada uno — mismo shape que
  // devuelve GET /chat/empresa/conversaciones). `conversacionAbiertaId`
  // controla qué hilo se muestra a la derecha; `mensajes` son los mensajes
  // de ESE hilo puntual.
  const [conversaciones, setConversaciones] = useState([]);
  const [bandejaCargada, setBandejaCargada] = useState(false);
  const [conversacionAbiertaId, setConversacionAbiertaId] = useState(null);
  const volverDeHilo = useHiloMovil(Boolean(conversacionAbiertaId), () => setConversacionAbiertaId(null));
  const [mensajesChat, setMensajesChat] = useState([]);
  // Menú contextual (click derecho) para eliminar un mensaje propio —
  // reemplaza al botón de tacho siempre visible (auditoría 2026-08-27,
  // ronda 7, pedido de Gonzalo: "para eliminar hay que hacer click derecho").
  const [cargandoMensajesChat, setCargandoMensajesChat] = useState(false);
  // Texto del campo de redactar.
  const [textoNuevoMensaje, setTextoNuevoMensaje] = useState('');
  const [enviandoMensaje, setEnviandoMensaje] = useState(false);

  // Bloqueo, reporte y borrado de mensajes (2026-08-23, "Sugerencias
  // adicionales" del roadmap). `actualizandoBloqueo` deshabilita el botón de
  // bloquear/desbloquear (evita doble click); `modalReporte` es el modal de
  // "Reportar conversación" (null = cerrado, sino {motivo, detalle}).
  const [actualizandoBloqueo, setActualizandoBloqueo] = useState(false);
  const [modalReporte, setModalReporte] = useState(null);
  // Menú de "..." (tres puntos) del header del hilo — reemplaza a los
  // botones Bloquear/Reportar siempre visibles (rediseño 2026-09-21,
  // pedido de Gonzalo). true = abierto.

  // Búsquedas (2026-11-14): redirección de las pestañas que se sacaron
  // (?tab=historicas y ?tab=carpetas sin una preselección). Desde el
  // 2026-11-19 la preselección es un bloque de la lista de rookees del detalle
  // de la búsqueda: ?preseleccion=<id> redirige ahí (ver más abajo).
  useEffect(() => {
    if (tab === 'equipo') {
      // El equipo es una sección de Perfil Empresa (2026-11-22).
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'perfil');
        next.set('seccion', 'equipo');
        return next;
      }, { replace: true });
    } else if (tab === 'historicas') {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'mis-ofertas');
        next.set('estado', 'cerradas');
        return next;
      }, { replace: true });
    } else if (tab === 'carpetas' && !searchParams.get('preseleccion')) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'mis-ofertas');
        return next;
      }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, searchParams]);

  useEffect(() => {
    cargarEmpresa();
    cargarOfertas();
  }, []);

  // Volver de DetalleOfertaEmpresa.js con "Editar" (?editar=<ofertaId> en la
  // URL, ver botón "Editar" de esa página): en cuanto la lista de ofertas ya
  // está cargada, buscamos esa oferta y abrimos el form de edición inline
  // como si la empresa hubiera tocado "Editar" acá mismo. Se limpia el query
  // param enseguida para que un refresh de la página no lo vuelva a abrir.
  useEffect(() => {
    const ofertaIdAEditar = searchParams.get('editar');
    if (!ofertaIdAEditar || ofertas.length === 0) return;
    const oferta = ofertas.find((o) => String(o.id) === String(ofertaIdAEditar));
    if (oferta) {
      setTab('mis-ofertas');
      iniciarEdicionOferta(oferta);
      const tarjeta = document.getElementById(`oferta-card-${oferta.id}`);
      if (tarjeta) tarjeta.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('editar');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofertas, searchParams]);

  // Volver de DetalleOfertaEmpresa.js / DetalleCandidatoEmpresa.js con
  // "Ir a rookee" (?tab=<seccion> en la URL, pedido de Gonzalo,
  // 2026-08-26) sigue funcionando igual: el estado inicial de `tab` ya lo
  // lee directo de la URL (ver useState de arriba). Este efecto es la otra
  // mitad — mantiene ?tab= en la URL sincronizado con cualquier cambio de
  // `tab` que pase DESPUÉS del montaje inicial, para que un refresh en
  // cualquier pestaña (no solo al volver de una oferta) se quede ahí en
  // vez de resetear a "Publicar oferta".
  //
  // Historial del navegador (2026-09-20, pedido de Gonzalo: la flecha "atrás"
  // no volvía a la sección anterior): cada cambio de pestaña agrega una
  // entrada al historial (push), salvo que la URL todavía no tuviera un tab
  // válido (carga inicial) — ahí se reemplaza, para no dejar una entrada
  // vacía a la que "atrás" volvería sin hacer nada. La otra mitad es el
  // efecto de más abajo: al volver/avanzar, la URL cambia y `tab` la sigue.
  useEffect(() => {
    if (tabDeUrl === tab) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      // ?busqueda= es de la pestaña que se deja (modo revisión o el filtro de
      // Estadísticas) y ?estado= es de Búsquedas: no se arrastran a la nueva.
      next.delete('busqueda');
      if (tab !== 'mis-ofertas') next.delete('estado');
      return next;
    }, { replace: !tabsValidos.includes(tabDeUrl) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Atrás/adelante del navegador: la URL cambió sin que pasara por
  // cambiarTab, así que se alinea `tab` con ella. Solo depende de la URL
  // (no de `tab`) para no pelearse con el efecto de arriba cuando el cambio
  // lo origina un click.
  // Con cambios sin guardar pregunta antes y, si se queda, la URL vuelve a
  // la pestaña en la que estaba (como cambiarVista del rookee).
  useEffect(() => {
    if (tabsValidos.includes(tabDeUrl) && tabDeUrl !== tab) {
      if (cambiarTab(tabDeUrl) === false) {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', tab);
          return next;
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabDeUrl]);

  // El colapso responsive del sidebar (ResizeObserver sobre el nav) se
  // extrajo a SidebarEmpresa.js junto con el resto del sidebar (2026-08-26,
  // pedido de Gonzalo, punto 4) — ver ese archivo para el detalle.

  // Bandeja de mensajes: se refresca al entrar a la pestaña y, mientras
  // sigue abierta, cada 8s — mismo criterio "sin scheduler real, barrido
  // periódico" que el resto del proyecto (ver roadmap-pendientes.md), acá
  // resuelto del lado del cliente porque no hay nada que persistir. Con
  // esto el conteo de no leídos y la lista de conversaciones se sienten
  // "en vivo" sin necesidad de websockets.
  //
  // 2026-08-23 ("Sugerencias adicionales" del roadmap, optimización elegida
  // en vez de migrar a websockets): el intervalo se saltea por completo
  // mientras `document.hidden` es true (la pestaña del navegador no está
  // activa/visible) — no tiene sentido gastar pedidos de red refrescando
  // algo que nadie está mirando. Al volver a la pestaña (evento
  // "visibilitychange") se dispara un refresco inmediato para que lo
  // primero que se vea ya esté al día, en vez de esperar hasta el próximo
  // tick del intervalo.
  useEffect(() => {
    if (tab !== 'mensajes') return;
    cargarConversacionesEmpresa();
    const intervalo = setInterval(() => {
      if (!document.hidden) cargarConversacionesEmpresa();
    }, 8000);
    const alVolverVisible = () => {
      if (!document.hidden) cargarConversacionesEmpresa();
    };
    document.addEventListener('visibilitychange', alVolverVisible);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolverVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Inicio (2026-11-19): la franja "X te respondió" y la fila de mensajes sin
  // leer salen de la bandeja, que antes solo se pedía al entrar a Mensajes o a
  // Estadísticas. Se pide una vez al llegar al Inicio, sin polling.
  useEffect(() => {
    if (tab !== 'inicio' || !empresa || !chatAbierto) return;
    cargarConversacionesEmpresa();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, empresa, chatAbierto]);

  // Hilo abierto: se refresca cada 4s mientras esté abierto, más seguido
  // que la bandeja porque es la parte que se está mirando activamente.
  // Mismo criterio de pausa en pestaña oculta que la bandeja, arriba.
  useEffect(() => {
    if (tab !== 'mensajes' || !conversacionAbiertaId) return;
    cargarMensajesChat(conversacionAbiertaId);
    const intervalo = setInterval(() => {
      if (!document.hidden) cargarMensajesChat(conversacionAbiertaId);
    }, 4000);
    const alVolverVisible = () => {
      if (!document.hidden) cargarMensajesChat(conversacionAbiertaId);
    };
    document.addEventListener('visibilitychange', alVolverVisible);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolverVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, conversacionAbiertaId]);

  // Pestaña "Inicio": carga (o recarga) las estadísticas agregadas al
  // entrar. Depende de `ofertas` además de `tab` porque el estado inicial
  // de la pestaña por default ES "inicio" — si `ofertas` todavía no
  // terminó de llegar del useEffect de montaje (cargarOfertas), este efecto
  // corre de nuevo apenas lo hace. Sin polling — ver el comentario de
  // cargarDatosInicio.
  useEffect(() => {
    if (tab !== 'estadisticas') return;
    cargarDatosInicio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, ofertas, ofertasListas, esPremium]);

  // Mercado/rubro: no depende de `ofertas` (es del backend, no se arma a
  // partir de la lista local), así que solo se pide al entrar a la pestaña.
  useEffect(() => {
    if (tab !== 'estadisticas' || !esPremium) return;
    cargarMercadoInicio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, esPremium]);



  const cargarConversacionesEmpresa = async () => {
    // Sin búsqueda paga vigente (ni los 7 días de gracia): sin chat, el backend devuelve 403.
    if (empresa && !chatAbierto) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) { setConversaciones(await res.json()); setBandejaCargada(true); }
    } catch (err) {
      console.error(err);
    }
  };

  // Trae (y, del lado del servidor, marca como leídos) los mensajes de un
  // hilo puntual. Se llama tanto al abrir el hilo como en cada tick del
  // polling de arriba, así que no muestra un spinner en cada refresco
  // silencioso — solo la primera vez (cargandoMensajesChat).
  const cargarMensajesChat = async (conversacionId, mostrarCargando) => {
    const token = localStorage.getItem('token');
    if (mostrarCargando) setCargandoMensajesChat(true);
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones/${conversacionId}/mensajes${mostrarCargando ? '?abrir=true' : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setMensajesChat(await res.json());
        // El hilo abierto puede haber tenido mensajes sin leer del alumno
        // (se marcan leídos server-side al pedir este endpoint) — se
        // refresca también la bandeja para que el contador baje sin
        // esperar al próximo tick de los 8s.
        cargarConversacionesEmpresa();
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (mostrarCargando) setCargandoMensajesChat(false);
    }
  };

  const abrirConversacion = (conversacionId) => {
    setConversacionAbiertaId(conversacionId);
    setMensajesChat([]);
    cargarMensajesChat(conversacionId, true);
  };

  // "Contactar" desde DetalleCandidatoEmpresa.js (2026-09-21, pedido de
  // Gonzalo: "no quiero que salte un cartelito... quiero que lo envíe
  // directamente a la pantalla de mensajes"): esa página standalone ya
  // navega acá con ?tab=mensajes (leído por el estado inicial de `tab`) y
  // la conversación recién creada/reabierta en location.state — este efecto
  // la agrega a la bandeja si todavía no está, abre el hilo, igual que contactarCandidato hace cuando "Contactar"
  // se aprieta desde acá mismo. Se limpia el state al toque para que un
  // refresh no lo vuelva a disparar.
  useEffect(() => {
    const conv = location.state && location.state.abrirConversacionChat;
    if (!conv) return;
    setConversaciones((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    abrirConversacion(conv.id);
    setTextoNuevoMensaje('');
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // ?conversacion=<id> (Ronda 70): link de una notificación o de un mail
  // ("Responder"). Abre ese hilo y saca el parámetro de la URL.
  const conversacionDeUrl = searchParams.get('conversacion');
  useEffect(() => {
    if (!conversacionDeUrl) return;
    abrirConversacion(Number(conversacionDeUrl));
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('conversacion');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversacionDeUrl]);

  // Perfil del alumno al apretar su nombre dentro del hilo abierto (rediseño
  // 2026-09-21, pedido de Gonzalo: "tendría que ser exactamente igual al que
  // se ve cuando se ve 'detalle de candidato'"): en vez de un perfil aparte
  // y más pobre (el viejo AlumnoPerfilPublicoOutput, con los campos de texto
  // libre deprecados), navega directo a la página real de detalle de
  // candidato — misma que "Ver detalle de candidato" desde "Mis Ofertas".
  // Esa página es por-oferta, así que hace falta el oferta_id de la
  // conversación (agregado a ConversacionResumen en esta misma ronda, ver
  // app/services/chat.py); `?desdeChat=1` le indica a esa página que oculte
  // el botón "Contactar" (no tiene sentido contactar a alguien con quien ya
  // se está chateando).
  const abrirPerfilAlumnoChat = (alumnoId, ofertaId) => {
    if (!ofertaId) {
      avisarError('Esta conversación no quedó asociada a ninguna búsqueda, así que no se puede ver el detalle completo del rookee desde acá.');
      return;
    }
    navigate(`/panel-empresa/ofertas/${ofertaId}/candidatos/${alumnoId}?desdeChat=1`);
  };

  // Con cambios sin guardar (Perfil Empresa, editar una búsqueda) cambiar de
  // pestaña pregunta antes (salidaSinGuardar.js).
  // Devuelve false si se quedó (lo usa el efecto de atrás/adelante).
  const cambiarTab = (nuevoTab) => {
    if (nuevoTab !== tab && hayCambiosSinGuardar()) {
      pedirSalida(() => setTab(nuevoTab));
      return false;
    }
    setTab(nuevoTab);
    return true;
  };

  // `extra` (Ronda 81): { responde_a_id, cita } si es una respuesta, ver PantallaMensajes.js.
  const enviarMensajeChat = async (e, extra = {}) => {
    e.preventDefault();
    const texto = textoNuevoMensaje.trim();
    if (!texto || !conversacionAbiertaId) return;
    const token = localStorage.getItem('token');
    setEnviandoMensaje(true);
    // Burbuja optimista (rediseño 2026-09-21, "doble tilde de WhatsApp"): se
    // agrega de una con `_pendiente: true` para mostrar el primer tilde
    // ("Enviando") mientras el POST todavía no volvió; cargarMensajesChat
    // más abajo la reemplaza por la real (con id de verdad) apenas el
    // servidor confirma, o se saca sola si el envío falla.
    const idTemp = `temp-${Date.now()}`;
    setTextoNuevoMensaje('');
    setMensajesChat((prev) => [...prev, {
      id: idTemp, contenido: texto, es_propio: true, eliminado: false, leido: false,
      archivo_url: null, fecha_envio: new Date().toISOString(), _pendiente: true,
      responde_a: extra.cita || null,
    }]);
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones/${conversacionAbiertaId}/mensajes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contenido: texto, responde_a_id: extra.responde_a_id || null }),
      });
      if (res.ok) {
        await cargarMensajesChat(conversacionAbiertaId);
      } else {
        setMensajesChat((prev) => prev.filter((m) => m.id !== idTemp));
        setTextoNuevoMensaje(texto);
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || 'No se pudo enviar el mensaje.');
      }
    } catch (err) {
      console.error(err);
      setMensajesChat((prev) => prev.filter((m) => m.id !== idTemp));
      setTextoNuevoMensaje(texto);
      avisarError(ERROR_CONEXION);
    } finally {
      setEnviandoMensaje(false);
    }
  };

  // Descarga el adjunto de un mensaje puntual — mismo patrón blob + <a>
  // temporal que descargarCertificadoCandidato (el endpoint requiere
  // sesión, no alcanza con un <a href> plano).
  const descargarAdjuntoMensaje = async (mensajeId, nombreOriginal) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(
        `${API_URL}/chat/empresa/conversaciones/${conversacionAbiertaId}/mensajes/${mensajeId}/adjunto`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        avisarError('No se pudo descargar el adjunto.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreOriginal || 'adjunto';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      avisarError('No pudimos descargar el adjunto. Probá de nuevo en un rato.');
    }
  };

  // Bloqueo mutuo (2026-08-23): mientras la conversación esté bloqueada,
  // ninguna de las dos partes puede mandar mensajes nuevos. Solo quien
  // bloqueó puede desbloquear — el backend devuelve 403 si se intenta desde
  // el otro lado (no debería pasar acá, el botón de desbloquear solo se
  // muestra si `bloqueada_por_mi` es true).
  // Reabrir una conversación que se cerró con "Ya no sigo en este proceso"
  // (Ronda 75; ya no se puede cerrar una nueva desde el 2026-11-23).
  const [cerrandoChat, setCerrandoChat] = useState(false);
  const accionCierreChat = async (accion, cuerpo) => {
    setCerrandoChat(true);
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones/${conversacionAbiertaId}/${accion}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setConversaciones((prev) => prev.map((c) => (c.id === data.id ? data : c)));
        cargarMensajesChat(conversacionAbiertaId, false);
      } else avisarError(data.detail || 'No se pudo actualizar la conversación.');
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setCerrandoChat(false);
    }
  };

  // "Marcar como no leído": es personal, la otra parte sigue viendo que se
  // leyó. Primero se cierra el hilo, porque tenerlo abierto es estar leyéndolo.
  const marcarNoLeidaChat = async () => {
    const id = conversacionAbiertaId;
    if (!id) return;
    volverDeHilo();
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones/${id}/marcar-no-leida`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) {
        const data = await res.json();
        setConversaciones((prev) => prev.map((c) => (c.id === data.id ? data : c)));
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Bloquear pregunta antes con el cartel común (2026-11-23); desbloquear no.
  const [confirmarBloqueo, setConfirmarBloqueo] = useState(false);
  const alternarBloqueoConversacion = async (confirmado = false) => {
    if (!conversacionAbiertaId || !conversacionAbierta) return;
    const accion = conversacionAbierta.bloqueada ? 'desbloquear' : 'bloquear';
    if (accion === 'bloquear' && confirmado !== true) {
      setConfirmarBloqueo(true);
      return;
    }
    const token = localStorage.getItem('token');
    setActualizandoBloqueo(true);
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones/${conversacionAbiertaId}/${accion}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const actualizada = await res.json();
        setConversaciones((prev) => prev.map((c) => (c.id === actualizada.id ? actualizada : c)));
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || 'No se pudo actualizar el bloqueo de la conversación.');
      }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoBloqueo(false);
    }
  };

  // Reportar abre ReportarConversacion.js (2026-11-23), que envía el reporte
  // y, si se elige, bloquea la conversación.
  const abrirModalReporte = () => setModalReporte(true);
  const cerrarModalReporte = () => setModalReporte(null);

  // Borrar un mensaje propio, "para ambos" (2026-08-23, confirmado con
  // Gonzalo): el mensaje pasa a mostrarse como "Este mensaje fue eliminado"
  // para las dos partes, no solo de este lado.
  const eliminarMensajeChat = async (mensajeId) => {
    if (!conversacionAbiertaId) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/empresa/conversaciones/${conversacionAbiertaId}/mensajes/${mensajeId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const actualizado = await res.json();
        setMensajesChat((prev) => prev.map((m) => (m.id === actualizado.id ? actualizado : m)));
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || 'No se pudo eliminar el mensaje.');
      }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    }
  };

  const totalNoLeidosEmpresa = conversaciones.reduce((acc, c) => acc + (c.no_leidos || (c.marcada_no_leida ? 1 : 0)), 0);
  // Datos (nombre, alumno_id, etc.) de la conversación con el hilo abierto
  // — se usa para el header del hilo (nombre clickeable -> abre el perfil).
  const conversacionAbierta = conversaciones.find((c) => c.id === conversacionAbiertaId) || null;

  const cargarEmpresa = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/mi-perfil`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setEmpresa(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const cargarOfertas = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOfertas(data.ofertas || []);
        setOfertasListas(true);
        setErrorOfertas('');
      } else {
        // Antes, si esto fallaba, "Mis Ofertas" se quedaba mostrando la
        // lista vacía de siempre — se veía igual que "todavía no publicaste
        // nada", sin ningún aviso de que en realidad hubo un error al
        // traerlas (ej. publicar una oferta decía "¡Oferta publicada!" pero
        // después no aparecía en ningún lado). Ahora se guarda el motivo
        // para mostrarlo en la pestaña en vez de la lista vacía.
        const data = await res.json().catch(() => ({}));
        setErrorOfertas(extraerMensajeError(data));
      }
    } catch (err) {
      console.error(err);
      setErrorOfertas(ERROR_CONEXION);
    }
  };

  // Cambia el estado de una oferta reutilizando el endpoint genérico que ya
  // existía en el backend (PUT /empresas/ofertas/{id}/estado). Usado tanto
  // para dar de baja (-> cerrada) como para reactivar (-> activa) una
  // oferta. Al cerrar, el backend además dispara notificaciones a los
  // alumnos que estaban interesados.
  // Eliminar una búsqueda histórica (cerrada o cubierta), desde el menú de
  // tres puntitos de su tarjeta (2026-11-05). Pide confirmación.
  const [ofertaAEliminar, setOfertaAEliminar] = useState(null);
  const [eliminandoOferta, setEliminandoOferta] = useState(false);
  const eliminarOferta = async () => {
    setEliminandoOferta(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaAEliminar.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) {
        setOfertaAEliminar(null);
        await cargarOfertas();
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || 'No se pudo eliminar la búsqueda.');
      }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setEliminandoOferta(false);
    }
  };

  const cambiarEstadoOferta = async (ofertaId, nuevoEstado, mensajeError) => {
    const token = localStorage.getItem('token');
    setCambiandoEstadoId(ofertaId);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/estado?nuevo_estado=${nuevoEstado}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await cargarOfertas();
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || mensajeError);
      }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setCambiandoEstadoId(null);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      // Fix 2026-09-15 (Gonzalo: "se puede tickear filtro duro a pesar de
      // que no se dé una fecha de referencia"): "Fecha de egreso" depende
      // de DOS campos (fecha_egreso_tipo + fecha_egreso_referencia) para
      // considerarse un filtro con valor real. Si cualquiera de los dos
      // queda vacío, se destilda el filtro duro en vez de dejarlo prendido
      // "en el fondo" detrás de un checkbox deshabilitado.
      if ((name === 'fecha_egreso_tipo' || name === 'fecha_egreso_referencia') && !(next.fecha_egreso_tipo && next.fecha_egreso_referencia)) {
        next.filtro_duro_fecha_egreso = false;
      }
      return ajustarPorTipoPuesto(next, name);
    });
  };

  // Antes recibían el evento sintético de un <select multiple> nativo
  // (e.target.options); BuscadorMultiSelect.js (2026-08-14) emite
  // directamente la lista nueva de valores elegidos.
  const handleCarrerasChange = (nuevaLista) => {
    setFormData((prev) => ({ ...prev, carreras_aceptadas: nuevaLista }));
  };

  const handleUniversidadesChange = (nuevaLista) => {
    setFormData((prev) => ({ ...prev, universidades_aceptadas: nuevaLista }));
  };

  const armarPayloadOferta = (datos) => ({
    titulo: datos.titulo,
    descripcion: datos.descripcion,
    area: (datos.area === OTRA_OPCION ? datos.area_otra : datos.area) || null,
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
    // && con tipo/referencia (no solo !!filtro_duro_fecha_egreso): defensa
    // en profundidad además del autoclear en handleInputChange/
    // handleFormEdicionChange — evita que una oferta vieja con esta
    // combinación inconsistente ya guardada (de antes del fix) se
    // reenvíe tal cual al reeditarla sin tocar estos campos.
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

  // Todos los problemas del formulario de una vez, en el orden en que
  // aparecen los campos ({campo: mensaje}).
  // Programa: lo común se valida como una búsqueda, con las carreras de todos
  // los perfiles; los perfiles, aparte (CamposPrograma.js).
  const validarCreacion = (datos) => {
    if (!esPrograma) return validarOferta(datos);
    const errores = validarOferta({ ...datos, carreras_aceptadas: carrerasDelPrograma(datos, programa) });
    delete errores.carreras_aceptadas;
    return { ...errores, ...validarPrograma(datos, programa) };
  };

  const validarOferta = (datos) => {
    const errores = {};
    if (errorTipoPuesto(datos)) errores.tipo_puesto = errorTipoPuesto(datos);
    if (!datos.titulo.trim()) errores.titulo = 'Completá el título de la búsqueda.';
    if (!datos.descripcion.trim()) errores.descripcion = 'Completá la descripción del puesto.';
    if (datos.carreras_aceptadas.length === 0) errores.carreras_aceptadas = 'Elegí al menos una carrera aceptada.';
    else if (modoPublicacion === 'gratis' && !planManual && datos.carreras_aceptadas.length > MAX_CARRERAS_GRATIS) {
      errores.carreras_aceptadas = `La búsqueda gratis llega hasta ${MAX_CARRERAS_GRATIS} carreras: sacá ${datos.carreras_aceptadas.length - MAX_CARRERAS_GRATIS} o pasala a paga.`;
    }
    if (!datos.provincia_trabajo) errores.provincia_trabajo = 'Seleccioná la provincia del puesto.';
    if (!datos.localidad_trabajo.trim()) errores.localidad_trabajo = 'Completá la localidad del puesto.';
    if (premiumAlCrear && sumaPesos(datos) !== PESO_TOTAL_OBJETIVO) {
      errores.pesos = 'Los pesos de matcheabilidad tienen que sumar exactamente 100 puntos entre los 5 criterios.';
    }
    if (errorRemuneracion(datos)) errores.remuneracion = errorRemuneracion(datos);
    if (errorPreguntas(datos.preguntas_aplicar)) errores.preguntas_aplicar = errorPreguntas(datos.preguntas_aplicar);
    return errores;
  };

  const claveBorrador = empresa ? `rookee-borrador-busqueda-${empresa.id}` : null;
  const formularioVacio = (datos) => JSON.stringify(datos) === JSON.stringify(formDataInicial);
  const descartarBorrador = () => {
    try { if (claveBorrador) localStorage.removeItem(claveBorrador); } catch (err) { /* sin almacenamiento */ }
    setBorradorRecuperado(null);
    setParecidaDe(null);
    setFormData(formDataInicial);
    setError('');
  };
  // Recuperar el borrador al entrar a "Nueva Búsqueda".
  useEffect(() => {
    if (tab !== 'crear' || !claveBorrador || !formularioVacio(formData)) return;
    try {
      const guardado = JSON.parse(localStorage.getItem(claveBorrador) || 'null');
      if (guardado?.datos) {
        setFormData({ ...formDataInicial, ...guardado.datos });
        setBorradorRecuperado(guardado.fecha || null);
      }
    } catch (err) { /* borrador ilegible o sin almacenamiento: se ignora */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, claveBorrador]);
  // Guardarlo mientras se escribe.
  useEffect(() => {
    if (tab !== 'crear' || !claveBorrador) return;
    try {
      if (formularioVacio(formData)) localStorage.removeItem(claveBorrador);
      else localStorage.setItem(claveBorrador, JSON.stringify({ datos: formData, fecha: new Date().toISOString() }));
    } catch (err) { /* sin almacenamiento: no hay borrador */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, tab, claveBorrador]);
  // "Publicar una parecida": va después de recuperar el borrador para que lo
  // copiado le gane. La búsqueda sale de la lista si ya está, si no se pide.
  const parecidaDeUrl = searchParams.get('parecida');
  useEffect(() => {
    if (!parecidaDeUrl || !empresa) return;
    // Sin cancelar al limpiar: el parámetro se borra enseguida y el pedido
    // tiene que poder terminar igual.
    const aplicar = (o) => {
      if (!puedePublicarParecida(o)) return;
      const { datos, quitados } = datosParaParecida(o);
      setFormData({ ...formDataInicial, ...datos });
      setBorradorRecuperado(null);
      setParecidaDe({ titulo: o.titulo, quitados });
      setError('');
    };
    const enLista = ofertas.find((o) => String(o.id) === String(parecidaDeUrl));
    if (enLista) aplicar(enLista);
    else {
      fetch(`${API_URL}/empresas/ofertas/${parecidaDeUrl}`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((o) => o && aplicar(o))
        .catch(() => {});
    }
    setTab('crear');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('parecida');
      next.set('tab', 'crear');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parecidaDeUrl, empresa]);

  const handleCrearOferta = async (e) => {
    e.preventDefault();
    setError('');
    const errores = validarCreacion(formData);
    const campos = Object.keys(errores);
    if (campos.length > 0) {
      setError(campos.length === 1 ? errores[campos[0]] : `Hay ${campos.length} campos para corregir: están marcados en rojo.`);
      // Llevar a la persona al primer campo con problemas.
      requestAnimationFrame(() => {
        const grupo = document.querySelector(`.oferta-form [data-campo="${campos[0]}"]`);
        if (grupo) {
          grupo.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const control = grupo.querySelector('input:not([type=hidden]):not([type=checkbox]), textarea, select, button');
          if (control) control.focus({ preventScroll: true });
        }
      });
      return;
    }

    setLoading(true);

    const token = localStorage.getItem('token');

    try {
      // Un programa no tiene área: es de cada perfil (Ronda 91).
      const comun = esPrograma
        ? { ...formData, area: '', area_otra: '', carreras_aceptadas: carrerasDelPrograma(formData, programa) }
        : formData;
      const res = await fetch(`${API_URL}/empresas/${esPrograma ? 'programas' : 'ofertas'}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(esPrograma
          ? { oferta: armarPayloadOferta(comun), perfiles: armarPerfiles(formData, programa) }
          : { ...armarPayloadOferta(formData), modo_publicacion: planManual ? null : modoPublicacion }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        // Pedido de búsqueda paga: cartel con lo que sigue; si no, aviso flotante.
        if (data.pendiente) setPedidoHecho({ tipo: esPrograma ? 'programa' : 'busqueda', titulo: formData.titulo, detalle: data.mensaje });
        else {
          avisarOk(esPrograma ? 'Publicaste el programa.' : 'Publicaste la búsqueda.', data.oferta_id ? {
            accion: { texto: esPrograma ? 'Ver programa' : 'Ver búsqueda', onClick: () => navigate(`/panel-empresa/ofertas/${data.perfil_id || data.oferta_id}`) },
          } : undefined);
        }
        if (esPrograma) setPrograma(programaInicial());
        try { if (claveBorrador) localStorage.removeItem(claveBorrador); } catch (err) { /* sin almacenamiento */ }
        setBorradorRecuperado(null);
        setParecidaDe(null);
        setFormData(formDataInicial);
        setModoPublicacion(null);
        cargarOfertas();
        cargarEmpresa();
        setTab('mis-ofertas');
      } else {
        const data = await res.json();
        setError(extraerMensajeError(data));
      }
    } catch (err) {
      setError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // FastAPI puede devolver `detail` como string (HTTPException) o como array
  // de objetos de validación de Pydantic {type, loc, msg, input, ctx} en un 422.
  // Si se renderiza ese array/objeto directo en JSX, React tira
  // "Objects are not valid as a React child". Acá lo convertimos siempre a texto.
  const extraerMensajeError = (data) => {
    const detail = data?.detail;
    if (!detail) return 'Ocurrió un error. Revisá los datos e intentá de nuevo.';
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail.map((e) => e.msg || JSON.stringify(e)).join(' | ');
    }
    return 'Ocurrió un error. Revisá los datos e intentá de nuevo.';
  };

  const handleLogout = () => {
    limpiarSesion();
    window.location.href = '/ingresar';
  };

  // Etiquetas del badge de estado de una oferta (4 valores posibles desde
  // que se agregó "cubierta"). Se usan tanto en "Mis Ofertas" como en
  // "Históricas" — mismo badge, mismas clases CSS "estado-<valor>".
  const ESTADO_OFERTA_LABELS = {
    activa: 'Activa',
    pausada: 'Pausada',
    cerrada: 'Cerrada',
    cubierta: 'Cubierta',
  };

  // Color del puntito dentro del chip de estado (mismo patrón visual que
  // .status-dot en "Ofertas disponibles" del lado alumno, ver
  // PanelAlumno.js) — verde para la única activa, gris para pausada/
  // cubierta (neutras), rojo para cerrada (estado final "negativo").
  const ESTADO_OFERTA_DOT = {
    activa: 'status-dot-green',
    pausada: 'status-dot-gray',
    cerrada: 'status-dot-red',
    cubierta: 'status-dot-gray',
  };

  const formatUbicacion = (oferta) => {
    if (oferta.modalidad === 'remoto' && !oferta.localidad_trabajo) return 'Remoto';
    const partes = partesUbicacion(oferta.localidad_trabajo, oferta.provincia_trabajo);
    return partes.length ? partes.join(', ') : 'No especificada';
  };

  // Las fechas "solo fecha" (ej: fecha_egreso_estimada del alumno, "2027-12-01")
  // hay que parsearlas como hora local (agregando T00:00:00): si no, new Date()
  // las toma como UTC y el día se corre hacia atrás en husos horarios negativos
  // como el de Argentina. Mismo fix que ya se usa en PanelAlumno.js.

  // Trae, en paralelo, los candidatos que APLICAN (incluir_no_aplican=false,
  // mismo criterio que ya usan las estadísticas de descarte por oferta) de
  // TODAS las ofertas de la empresa — es lo que arma cada estadística de
  // "Inicio". Costo a tener en cuenta: son N pedidos en paralelo (uno por
  // oferta) cada vez que se entra a la pestaña, en vez de uno solo — no hay
  // endpoint agregado del lado del backend todavía (alcance de esta primera
  // versión, ver claude/roadmap-pendientes.md). Con la cantidad de ofertas
  // que maneja hoy la empresa esto no debería notarse; si en algún momento
  // se vuelve lento, la solución de fondo es un endpoint de agregación en
  // el backend, no seguir optimizando esto del lado del cliente.
  const cargarDatosInicio = async () => {
    // Plan tradicional (2026-10-28): las estadísticas son premium; "Inicio"
    // muestra datos de muestra detrás del bloqueo (ver demoEstadisticas.js).
    if (empresa && !esPremium) return;
    // Hasta que llegan las búsquedas, `ofertas` está vacía: tomarla como
    // "no hay nada" dejaba la pantalla dibujada con ceros (2026-11-24).
    if (!ofertasListas) return;
    if (ofertas.length === 0) {
      setDatosInicio({ candidatosPorOferta: {}, encuestaPorOferta: {}, cargando: false, error: '', cargado: true });
      return;
    }
    setDatosInicio((prev) => ({ ...prev, cargando: true, error: '' }));
    const token = localStorage.getItem('token');
    try {
      const resultados = await Promise.all(
        ofertas.map(async (oferta) => {
          try {
            const res = await fetch(
              `${API_URL}/empresas/ofertas/${oferta.id}/candidatos?incluir_no_aplican=false`,
              { headers: { Authorization: `Bearer ${token}` } },
            );
            if (!res.ok) return [oferta.id, [], null];
            const data = await res.json();
            return [oferta.id, data.candidatos || [], data.encuesta || null];
          } catch (err) {
            console.error(err);
            return [oferta.id, [], null];
          }
        }),
      );
      const candidatosPorOferta = {};
      const encuestaPorOferta = {};
      resultados.forEach(([ofertaId, lista, encuesta]) => { candidatosPorOferta[ofertaId] = lista; encuestaPorOferta[ofertaId] = encuesta; });
      setDatosInicio({ candidatosPorOferta, encuestaPorOferta, cargando: false, error: '', cargado: true });
      // La actividad de mensajes ("Inicio") reusa la misma bandeja que
      // "Mensajes" — sin polling acá, solo se refresca al entrar a la
      // pestaña (igual que el resto de "Inicio").
      cargarConversacionesEmpresa();
    } catch (err) {
      console.error(err);
      setDatosInicio((prev) => ({ ...prev, cargando: false, error: 'No se pudieron cargar las estadísticas. Verificá tu conexión.' }));
    }
  };

  const cargarMercadoInicio = async () => {
    setMercadoInicio((prev) => ({ ...prev, cargando: true, error: '' }));
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/mercado/asignaciones`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMercadoInicio({ datos: await res.json(), cargando: false, error: '' });
    } catch (err) {
      console.error(err);
      setMercadoInicio((prev) => ({ ...prev, cargando: false, error: 'No se pudo cargar la comparación con el mercado.' }));
    }
  };

  // Links viejos a la preselección de una búsqueda
  // (?tab=carpetas&preseleccion=<ofertaId>, de mails, avisos o el historial):
  // desde el 2026-11-19 la preselección es el primer bloque de la lista de
  // rookees del detalle de la búsqueda. Una comparación abierta se conserva.
  const preseleccionDeUrl = searchParams.get('preseleccion');
  useEffect(() => {
    if (!preseleccionDeUrl) return;
    const comparar = searchParams.get('comparar');
    navigate(
      `/panel-empresa/ofertas/${preseleccionDeUrl}?${comparar ? `comparar=${comparar}` : 'bloque=preseleccionados'}`,
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preseleccionDeUrl]);

  const iniciarEdicionOferta = (oferta) => {
    setEditandoOfertaId(oferta.id);
    // El área quedó guardada como texto libre en ofertas creadas antes de
    // este cambio (2026-08-14), así que puede no coincidir con ninguna
    // opción de la lista curada — en ese caso se precarga como "Otra" con
    // el texto original, mismo criterio que ya usa Registro.js al
    // precargar universidad/carrera sugeridas por el análisis de CV.
    const areaConocida = oferta.area ? AREAS_DISPONIBLES.includes(oferta.area) : true;
    setFormEdicion({
      titulo: oferta.titulo,
      descripcion: oferta.descripcion || '',
      area: !oferta.area ? '' : (areaConocida ? oferta.area : OTRA_OPCION),
      area_otra: !oferta.area || areaConocida ? '' : oferta.area,
      carreras_aceptadas: oferta.carreras_aceptadas || [],
      universidades_aceptadas: oferta.universidades_aceptadas || [],
      porcentaje_minimo_materias: oferta.porcentaje_minimo_materias ?? '',
      promedio_minimo: oferta.promedio_minimo ?? '',
      franja_horaria_trabajo: oferta.franja_horaria_trabajo,
      modalidad: oferta.modalidad,
      localidad_trabajo: oferta.localidad_trabajo || '',
      provincia_trabajo: oferta.provincia_trabajo || '',
      ...remuneracionDesdeOferta(oferta),
      duracion_meses: oferta.duracion_meses ?? '',
      ...tipoPuestoDesdeOferta(oferta),
      fecha_inicio_estimada: oferta.fecha_inicio_estimada ? oferta.fecha_inicio_estimada.slice(0, 10) : '',
      habilidades_deseadas: oferta.habilidades_deseadas || '',
      beneficios: oferta.beneficios || '',
      prompt_perfil_buscado: oferta.prompt_perfil_buscado || '',
      anio_carrera_minimo: oferta.anio_carrera_minimo ?? '',
      fecha_egreso_tipo: oferta.fecha_egreso_tipo || '',
      fecha_egreso_referencia: oferta.fecha_egreso_referencia ? oferta.fecha_egreso_referencia.slice(0, 10) : '',
      filtro_duro_porcentaje_minimo: !!oferta.filtro_duro_porcentaje_minimo,
      filtro_duro_promedio_minimo: !!oferta.filtro_duro_promedio_minimo,
      filtro_duro_anio_carrera_minimo: !!oferta.filtro_duro_anio_carrera_minimo,
      filtro_duro_franja_horaria: !!oferta.filtro_duro_franja_horaria,
      filtro_duro_modalidad: !!oferta.filtro_duro_modalidad,
      filtro_duro_fecha_egreso: !!oferta.filtro_duro_fecha_egreso,
      peso_habilidades: oferta.peso_habilidades ?? 25,
      peso_experiencia: oferta.peso_experiencia ?? 20,
      peso_academico: oferta.peso_academico ?? 20,
      peso_perfil_buscado: oferta.peso_perfil_buscado ?? 20,
      peso_habilidades_blandas: oferta.peso_habilidades_blandas ?? 15,
      experiencia_laboral_deseada_modo: oferta.experiencia_laboral_deseada_modo || 'indiferente',
      experiencia_laboral_deseada_detalle: oferta.experiencia_laboral_deseada_detalle || '',
      carta_presentacion_modo: oferta.carta_presentacion_modo || 'no_incluida',
      preguntas_aplicar: preguntasDesdeOferta(oferta),
    });
    setErrorEdicion('');
  };

  const cancelarEdicionOferta = () => {
    setEditandoOfertaId(null);
    setFormEdicion(null);
    setErrorEdicion('');
  };

  const handleFormEdicionChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormEdicion((prev) => {
      const next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      // Mismo fix que handleInputChange — ver el comentario ahí.
      if ((name === 'fecha_egreso_tipo' || name === 'fecha_egreso_referencia') && !(next.fecha_egreso_tipo && next.fecha_egreso_referencia)) {
        next.filtro_duro_fecha_egreso = false;
      }
      return ajustarPorTipoPuesto(next, name);
    });
  };

  // Mismo cambio que handleCarrerasChange/handleUniversidadesChange de
  // arriba: ahora reciben la lista nueva directo, no un evento sintético.
  const handleCarrerasEdicionChange = (nuevaLista) => {
    setFormEdicion((prev) => ({ ...prev, carreras_aceptadas: nuevaLista }));
  };

  const handleUniversidadesEdicionChange = (nuevaLista) => {
    setFormEdicion((prev) => ({ ...prev, universidades_aceptadas: nuevaLista }));
  };

  // Devuelve si pudo guardar (lo usa también "Guardar y salir").
  const guardarEdicionOferta = async (e) => {
    e?.preventDefault?.();
    setErrorEdicion('');

    // Mismo criterio que handleCrearOferta — ver comentario ahí.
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

    const ofertaEditada = ofertas.find((o) => o.id === editandoOfertaId);
    if ((ofertaEditada?.premium ?? esPremium) && sumaPesos(formEdicion) !== PESO_TOTAL_OBJETIVO) {
      setErrorEdicion('Los pesos de matcheabilidad tienen que sumar exactamente 100 puntos entre los 5 criterios.');
      return false;
    }

    setGuardandoEdicion(true);
    const token = localStorage.getItem('token');
    const ofertaIdEditada = editandoOfertaId;

    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaIdEditada}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(armarPayloadOferta(formEdicion)),
      });

      if (res.ok) {
        setEditandoOfertaId(null);
        setFormEdicion(null);
        cargarOfertas();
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

  // "Mis Ofertas" (activa/pausada) e "Históricas" (cerrada/cubierta) muestran
  // exactamente la misma tarjeta — solo cambia qué subconjunto del array
  // `ofertas` se le pasa a cada una (ver los filtros más abajo). Se factoriza
  // acá para no duplicar los ~200 renglones de JSX de la tarjeta.
  const renderOfertaCard = (oferta) => {
    const editando = editandoOfertaId === oferta.id;
    const historica = oferta.estado === 'cerrada' || oferta.estado === 'cubierta';
    const chipEstado = (
      <span className={`badge-estado-oferta estado-${oferta.estado}`}>
        <span className={`status-dot ${ESTADO_OFERTA_DOT[oferta.estado] || 'status-dot-gray'}`}></span>
        {ESTADO_OFERTA_LABELS[oferta.estado] || oferta.estado}
      </span>
    );
    const opcionParecida = puedePublicarParecida(oferta) && {
      texto: 'Publicar una parecida', icono: 'i-plus',
      onClick: () => setSearchParams({ tab: 'crear', parecida: String(oferta.id) }),
    };
    // Activas y pausadas: solo lo que no está ya en la tarjeta (tocarla abre
    // el detalle, pero el menú lo repite para que no quede con una sola opción).
    const opcionResponsable = equipo.varios && {
      texto: 'Cambiar responsable', icono: 'i-user', onClick: () => setCambiandoResponsable(oferta),
    };
    const opcionesVigente = [opcionParecida, opcionResponsable].filter(Boolean);
    const menuVigente = !historica && opcionesVigente.length > 0 && (
      <MenuPuntos
        etiqueta="Acciones de la búsqueda"
        opciones={[
          { texto: 'Ver detalle', icono: 'i-eye', onClick: () => navigate(`/panel-empresa/ofertas/${oferta.id}`) },
          ...opcionesVigente,
        ]}
      />
    );
    const menuHistorica = historica && (
      <MenuPuntos
        etiqueta="Acciones de la búsqueda"
        opciones={[
          { texto: 'Ver detalle', icono: 'i-eye', onClick: () => navigate(`/panel-empresa/ofertas/${oferta.id}`) },
          {
            texto: 'Reactivar búsqueda', icono: 'i-play', disabled: cambiandoEstadoId === oferta.id,
            onClick: () => cambiarEstadoOferta(oferta.id, 'activa', 'No se pudo reactivar la búsqueda.'),
          },
          {
            texto: `Ver preselección (${oferta.shortlist_count || 0})`, icono: 'i-star', disabled: !oferta.shortlist_count,
            onClick: () => navigate(`/panel-empresa/ofertas/${oferta.id}?bloque=preseleccionados`),
          },
          opcionParecida,
          opcionResponsable,
          { texto: 'Eliminar búsqueda', icono: 'i-trash', peligro: true, onClick: () => setOfertaAEliminar(oferta) },
        ].filter(Boolean)}
      />
    );
    if (!editando) {
      return (
        <TarjetaBusquedaEmpresa
          key={oferta.id}
          oferta={oferta}
          premium={oferta.premium ?? esPremium}
          ubicacion={formatUbicacion(oferta)}
          chipEstado={chipEstado}
          responsable={textoResponsable(oferta, equipo.varios)}
          menu={menuHistorica || menuVigente}
          procesando={cambiandoEstadoId === oferta.id}
          onReanudar={() => cambiarEstadoOferta(oferta.id, 'activa', 'No se pudo reanudar la búsqueda.')}
          onRenovar={() => setRenovando(oferta)}
        />
      );
    }
    return (
      <div key={oferta.id} id={`oferta-card-${oferta.id}`} className="oferta-card oferta-card-mis-ofertas tarjeta-oferta">
        <div className="tarjeta-cab">
          <div className="tarjeta-titulos">
            <h4 className="tarjeta-titulo">{oferta.titulo}</h4>
          </div>
          <div className="oferta-card-header-badges">{chipEstado}</div>
        </div>

        <form className="oferta-form edicion-form" onSubmit={guardarEdicionOferta}>
          <CamposBusqueda
            datos={formEdicion}
            onChange={handleFormEdicionChange}
            onCarrerasChange={handleCarrerasEdicionChange}
            onUniversidadesChange={handleUniversidadesEdicionChange}
            esPremium={oferta.premium ?? esPremium}
            onVerPlan={() => cambiarTab('plan')}
            sedes={empresa?.sedes}
          />

          {errorEdicion && <div className="error-message">{errorEdicion}</div>}

          <div className="edicion-acciones">
            <button
              type="submit"
              className="btn-primario"
              disabled={guardandoEdicion || ((oferta.premium ?? esPremium) && sumaPesos(formEdicion) !== PESO_TOTAL_OBJETIVO)}
            >
              {guardandoEdicion ? 'Guardando...' : 'Guardar cambios'}
            </button>
            <button type="button" className="btn-secundario-outline" onClick={cancelarEdicionOferta} disabled={guardandoEdicion}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    );
  };

  // Pantalla "Búsquedas" (2026-11-14): una sola lista con el selector
  // Activas | Cerradas | Todas. Las pestañas Preselecciones e Históricas se
  // sacaron: la preselección de cada búsqueda se abre desde su tarjeta (el
  // número de preseleccionados del embudo) o desde su detalle, y los links
  // viejos (?tab=historicas, ?tab=carpetas) se redirigen acá.
  const estadoLista = ['cerradas', 'todas'].includes(searchParams.get('estado')) ? searchParams.get('estado') : 'activas';
  const cambiarEstadoLista = (estado) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (estado === 'activas') next.delete('estado'); else next.set('estado', estado);
      return next;
    });
  };

  // En curso: primero lo que necesita algo de la empresa. Cerradas: la que
  // terminó más recién primero. "Todas" = las dos, en ese orden.
  // "Las mías" (Ronda 99): solo las búsquedas a cargo de quien está mirando.
  const filtrarMias = soloMias && equipo.varios;
  const ofertasDelFiltro = filtrarMias ? ofertas.filter((o) => o.responsable?.soy_yo) : ofertas;
  const ofertasEnCurso = ordenarPorAtencion(ofertasDelFiltro.filter(esBusquedaEnCurso));
  const ofertasHistoricas = ofertasDelFiltro
    .filter((o) => !esBusquedaEnCurso(o))
    .sort((a, b) => new Date(b.fecha_cierre || b.fecha_publicacion || 0) - new Date(a.fecha_cierre || a.fecha_publicacion || 0));
  const ofertasDeLista = estadoLista === 'activas' ? ofertasEnCurso
    : estadoLista === 'cerradas' ? ofertasHistoricas : [...ofertasEnCurso, ...ofertasHistoricas];
  const ofertasVisibles = ofertasDeLista;
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  const encabezadoBusquedas = (
    <div className="section-header">
      <h2>Búsquedas</h2>
      <button type="button" className="btn-primario busquedas-nueva-btn" onClick={() => cambiarTab('crear')}>
        <svg className="icon-inline" aria-hidden="true"><use href="#i-plus" /></svg>Nueva búsqueda
      </button>
    </div>
  );

  // Franja de arriba (2026-11-23, boceto https://claude.ai/artifact/Q9mW1reapfqCs8ggqcze9y):
  // la cuenta de lo que espera en todas las búsquedas, y un botón a la que más
  // espera hace más tiempo (la primera fila, ordenarPorAtencion).
  const conPendientes = ofertasEnCurso.filter((o) => o.aplicaciones_sin_revisar > 0 && o.plan_busqueda !== 'pendiente' && !o.vencida);
  const totalSinRevisar = conPendientes.reduce((n, o) => n + o.aplicaciones_sin_revisar, 0);
  const totalDescartes = ofertasEnCurso.reduce((n, o) => n + (o.descartes_sin_comunicar || 0), 0);
  const masPendiente = conPendientes[0];
  const franjaBusquedas = totalSinRevisar > 0 && (
    <div className="busquedas-franja" role="status">
      <p>
        <strong>
          {plural(totalSinRevisar, 'aplicación espera', 'aplicaciones esperan')}
          {conPendientes.length > 1 ? ` en ${conPendientes.length === ofertasEnCurso.length ? 'tus ' : ''}${conPendientes.length} búsquedas` : ''}
        </strong>
        <span>
          {conPendientes.length > 1 ? `La que espera hace más tiempo: ${masPendiente.titulo} (${masPendiente.aplicaciones_sin_revisar}).` : `En ${masPendiente.titulo}.`}
          {totalDescartes > 0 ? ` También hay ${plural(totalDescartes, 'descarte sin avisar', 'descartes sin avisar')}.` : ''}
        </span>
      </p>
      {/* Con borde (2026-11-23, pedido de Gonzalo): el único botón relleno
          de la pantalla es "Nueva búsqueda". */}
      <button type="button" className="btn-secundario-outline" onClick={() => navigate(`/panel-empresa?tab=revisar&busqueda=${masPendiente.id}&desde=busquedas`)}>
        {conPendientes.length > 1 ? 'Empezar por esa' : 'Revisar'}
      </button>
    </div>
  );

  const vacioBusquedas = estadoLista === 'activas' ? 'No tenés búsquedas activas o pausadas en este momento.'
      : estadoLista === 'cerradas' ? 'Todavía no tenés búsquedas cerradas o cubiertas.'
        : 'Todavía no publicaste ninguna búsqueda.';

  // ------------------------------------------------------------------
  // "Estadísticas" (rediseño 2026-11-14, ver EstadisticasEmpresa.js): el
  // componente calcula todo sobre la lista de rookees de cada búsqueda
  // (cargarDatosInicio) y los totales de las encuestas; acá solo se arma la
  // comparación con el mercado, que usa su propio endpoint.
  // Plan tradicional (2026-10-28): se arma con datos de muestra
  // (demoEstadisticas.js) y se dibuja recortado detrás del cartel de
  // BloqueoPremium — nunca con las estadísticas reales de la empresa.
  const inicioDemo = !!empresa && !esPremium;
  const ofertasInicio = inicioDemo ? ofertasDemo() : ofertas;
  const candidatosPorOfertaInicio = inicioDemo ? candidatosDemoPorOferta(ofertasInicio) : datosInicio.candidatosPorOferta;
  const encuestaPorOfertaInicio = inicioDemo
    ? Object.fromEntries(Object.entries(candidatosPorOfertaInicio).map(([id, lista]) => [id, agregarEncuestaLocal(lista)]))
    : datosInicio.encuestaPorOferta;
  const mercadoInicioVista = inicioDemo ? { datos: mercadoDemo(empresa.industria), cargando: false, error: '' } : mercadoInicio;
  const busquedaEstadisticas = inicioDemo ? null : searchParams.get('busqueda');

  const mercadoEstadisticas = (
              <>
                {/* Una comparación por cada tipo de puesto que la empresa
                    publicó (Ronda 65): pasantías, part-time y/o full-time —
                    ver GET /empresas/mercado/asignaciones. */}
                <InicioSeccion titulo="Cómo pagás frente al mercado">
                  {mercadoInicioVista.error || !mercadoInicioVista.datos ? (
                    <div className="inicio-grid">
                      <InicioCard titulo="Remuneración: mercado completo" subtitulo="Búsquedas activas de la plataforma" vacio={mercadoInicioVista.error || 'Cargando...'} />
                    </div>
                  ) : (
                    mercadoInicioVista.datos.por_tipo.map((comp) => {
                      const tipo = comp.tipo_puesto;
                      const textos = TEXTOS_MERCADO[tipo];
                      const plural = textos.plural;
                      const pluralMayus = plural.charAt(0).toUpperCase() + plural.slice(1);
                      const titulo = textos.titulo;
                      const subtituloTotal = (total, donde) => `${textos.activas(total)}${donde}${total < 5 ? ' (muestra chica)' : ''}`;
                      return (
                        <div className="inicio-grid inicio-grid-mercado" key={tipo}>
                          <InicioCard
                            titulo={`${titulo}: mercado completo`}
                            subtitulo={comp.mercado ? subtituloTotal(comp.mercado.total, ' en la plataforma') : `${pluralMayus} de la plataforma`}
                            vacio={!comp.mercado && `Todavía no hay ${plural} con remuneración cargada.`}
                          >
                            {comp.mercado && (
                              <GraficoAsignaciones
                                intervalos={comp.intervalos}
                                grupo={comp.mercado}
                                empresa={comp.empresa}
                                etiquetaY={`${pluralMayus} en el mercado`}
                                etiquetaGrupo="del mercado"
                                tipo={tipo}
                              />
                            )}
                          </InicioCard>
                          <InicioCard
                            titulo={comp.industria ? `${titulo}: industria ${ADJETIVO_INDUSTRIA[comp.industria.nombre] || `(${comp.industria.nombre})`}` : `${titulo}: tu industria`}
                            subtitulo={comp.industria?.total ? subtituloTotal(comp.industria.total, ' en tu industria') : `${pluralMayus} de tu industria`}
                            vacio={
                              !comp.mercado
                                ? `Todavía no hay ${plural} con remuneración cargada.`
                                : !comp.industria
                                  ? 'Completá la industria en tu perfil para ver esta comparación.'
                                  : comp.industria.total === 0 && `Todavía no hay ${plural} con remuneración cargada en tu rubro.`
                            }
                          >
                            {comp.industria?.total > 0 && (
                              <GraficoAsignaciones
                                intervalos={comp.intervalos}
                                grupo={comp.industria}
                                empresa={comp.empresa}
                                etiquetaY={`${pluralMayus} en ${comp.industria.nombre}`}
                                etiquetaGrupo="del rubro"
                                tipo={tipo}
                              />
                            )}
                          </InicioCard>
                        </div>
                      );
                    })
                  )}
                </InicioSeccion>
              </>
  );

  const dashboardInicio = (
    <EstadisticasEmpresa
      ofertas={ofertasInicio}
      candidatosPorOferta={candidatosPorOfertaInicio}
      encuestaPorOferta={encuestaPorOfertaInicio}
      ofertaId={busquedaEstadisticas}
      onCambiarBusqueda={inicioDemo ? null : (id) => {
        const nuevos = new URLSearchParams(searchParams);
        if (id) nuevos.set('busqueda', id); else nuevos.delete('busqueda');
        setSearchParams(nuevos);
      }}
      onAbrirBusqueda={(id) => navigate(`/panel-empresa/ofertas/${id}?desde=estadisticas`)}
      onRevisar={(id) => navigate(`/panel-empresa?tab=revisar&busqueda=${id}&desde=estadisticas`)}
      mercado={busquedaEstadisticas ? null : mercadoEstadisticas}
      guia={!inicioDemo}
    />
  );

  return (
    <div className="panel-container panel-container-empresa panel-marca">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="i-gauge" viewBox="0 0 24 24"><path d="M4 15a8 8 0 1 1 16 0" /><path d="M12 15l4.2-5.2" /><circle cx="12" cy="15" r="1.4" /></symbol>
        <symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 20V4M4 20h16" /><path d="M8 20v-6M13 20v-9M18 20v-4" /></symbol>
        <symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-4 4V5Z" /><path d="M8 9h8M8 12.5h5" /></symbol>
        <symbol id="i-folder" viewBox="0 0 24 24"><path d="M4 6a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6Z" /></symbol>
        <symbol id="i-archive" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="4" rx="1" /><rect x="5" y="8" width="14" height="12" rx="1" /><path d="M10 12h4" /></symbol>
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6L12 3Z" /></symbol>
        <symbol id="i-ban" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M5.5 5.5l13 13" /></symbol>
        <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 4 2 20h20L12 4Z" /><path d="M12 10v4M12 17h.01" /></symbol>
        <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /></symbol>
        <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></symbol>
        <symbol id="i-check" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6" /></symbol>
        <symbol id="i-check-circle" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></symbol>
        <symbol id="i-arrow-left" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></symbol>
        <symbol id="i-pencil" viewBox="0 0 24 24"><path d="M4 16.5V20h3.5L18.5 9 15 5.5 4 16.5Z" /><path d="M13 7.5 16.5 11" /></symbol>
        <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></symbol>
        <symbol id="i-x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></symbol>
        <symbol id="i-paperclip" viewBox="0 0 24 24"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></symbol>
        <symbol id="i-building" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01" /></symbol>
        <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></symbol>
        <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></symbol>
        <symbol id="i-zap" viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" /></symbol>
        <symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14" /></symbol>
        <symbol id="i-play" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8V4Z" /></symbol>
        <symbol id="i-dots-vertical" viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></symbol>
        {/* Doble tilde estilo WhatsApp para "Enviado"/"Visto" (rediseño
            2026-09-21) — dos checks superpuestos con un pequeño offset. */}
        <symbol id="i-check-double" viewBox="0 0 24 24"><path d="M2 12.5l5 5L17 7" /><path d="M9 12.5l5 5L24 7" /></symbol>
        {/* Logos de redes sociales para "Redes" en Perfil de Empresa
            (2026-09-18) — versión outline/stroke, mismo criterio que el
            resto del set de íconos (sin relleno, un solo color heredado). */}
        {/* LinkedIn/YouTube/Facebook/X (2026-09-18, segunda vuelta —
            "quedaban flojos"): pasan a insignia rellena en azul (fill:
            currentColor, hereda de .perfil-empresa-red-logo) con el glifo
            en blanco encima, más parecido al logo real que la versión
            outline anterior — a diferencia del resto del set de íconos de
            la app (stroke, sin relleno), estos SÍ llevan fill a propósito.
            Instagram/TikTok se dejan como estaban (outline), no se
            quejaron de esos dos. */}
        <symbol id="i-brand-linkedin" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124zM7.114 20.452H3.558V9h3.556v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></symbol>
        <symbol id="i-brand-instagram" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" /></symbol>
        <symbol id="i-brand-tiktok" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7v-6.3a7.431 7.431 0 0 0 4.33 1.4V7.08s-1.92.09-3.27-1.26z" /></symbol>
        <symbol id="i-brand-youtube" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></symbol>
        <symbol id="i-brand-facebook" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" /></symbol>
        <symbol id="i-brand-x" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></symbol>
      </svg>
      <div className="app-shell">
      <AppTopbarEmpresa empresa={empresa} enPerfil={tab === 'perfil'} onNavegarPerfil={() => cambiarTab('perfil')} enInicio={tab === 'inicio'} onNavegarInicio={() => cambiarTab('inicio')} />
      <div className="panel-body">
        <SidebarEmpresa
          tab={tab}
          onNavegarTab={cambiarTab}
          totalNoLeidos={totalNoLeidosEmpresa}
          onLogout={handleLogout}
        />

        <div className="panel-main-area">
      <div className={`panel-content ${tab === 'mensajes' ? 'panel-content-mensajes' : ''}`}>
        {/* Restricción de una facultad (2026-10-28, ver
            app/services/planes.py): con sus estudiantes la empresa funciona
            como plan tradicional aunque tenga premium. */}
        {empresa?.facultades_que_restringen?.length > 0 && tab !== 'mensajes' && (
          <div className="aviso-plan-restringido" role="status">
            <svg className="icon-inline" aria-hidden="true"><use href="#i-alert" /></svg>
            <span>
              <strong>{empresa.facultades_que_restringen.join(', ')}</strong>{' '}
              {empresa.facultades_que_restringen.length === 1 ? 'limitó' : 'limitaron'} tu acceso a
              sus estudiantes y jóvenes profesionales: con ellos tus búsquedas funcionan como gratis
              {' '}(solo los ves cuando aplican, sin matcheabilidad ni chat).
            </span>
          </div>
        )}
        {(tab === 'inicio' || (tab === 'revisar' && !searchParams.get('busqueda'))) && (
          <InicioEmpresa
            empresa={empresa} ofertas={ofertas} ofertasListas={ofertasListas} errorOfertas={errorOfertas} conversaciones={conversaciones}
            onIr={cambiarTab} onAbrirConversacion={(id) => { cambiarTab('mensajes'); abrirConversacion(id); }} recargar={cargarOfertas}
          />
        )}
        {tab === 'revisar' && searchParams.get('busqueda') && (
          <ModoRevision
            key={searchParams.get('busqueda')}
            ofertaId={searchParams.get('busqueda')}
            desde={searchParams.get('desde')}
            gauge={(c) => (c.matcheabilidad != null ? <MatchGauge value={c.matcheabilidad} size={72} /> : null)}
            onSalir={(ruta) => { cargarOfertas(); navigate(ruta || '/panel-empresa?tab=inicio'); }}
          />
        )}
        {tab === 'estadisticas' && (
          <div className="inicio-section">
            <div className="section-header">
              <h2>Estadísticas</h2>
            </div>
            {errorOfertas && (
              <div className="error-message">
                No se pudieron cargar tus búsquedas: {errorOfertas}{' '}
                <button type="button" className="link-btn" onClick={cargarOfertas}>Reintentar</button>
              </div>
            )}
            {datosInicio.error && (
              <div className="error-message">
                {datosInicio.error}{' '}
                <button type="button" className="link-btn" onClick={cargarDatosInicio}>Reintentar</button>
              </div>
            )}
            {inicioDemo ? (
              <BloqueoPremium
                titulo="Las estadísticas vienen con las búsquedas pagas"
                texto="Con una búsqueda paga ves cómo responden los rookees, la matcheabilidad de cada uno y cómo se compara tu remuneración con el mercado."
                onVerPlan={() => cambiarTab('plan')}
                alto="min(680px, calc(100vh - 230px))"
              >
                {dashboardInicio}
              </BloqueoPremium>
            ) : ofertasListas && ofertas.length === 0 && !errorOfertas ? (
              <p>Todavía no publicaste ninguna búsqueda. Cuando lo hagas, acá vas a ver tus estadísticas.</p>
            ) : errorOfertas && !ofertasListas ? null : !datosInicio.cargado && !datosInicio.error ? (
              <Cargando texto="Cargando tus estadísticas" />
            ) : (
              dashboardInicio
            )}
          </div>
        )}

        {tab === 'crear' && empresa && !planManual && !modoPublicacion && (
          <div className="form-section crear-busqueda">
            <div className="section-header">
              <h2>Nueva Búsqueda</h2>
            </div>
            <ElegirPublicacion
              estadoPlan={estadoPlan}
              puedePedir={(empresa?.usuario_actual?.rol || 'administrador') === 'administrador'}
              onElegir={setModoPublicacion}
              onPedirCreditos={async (cantidad) => {
                const res = await fetch(`${API_URL}/empresas/creditos/pedido`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
                  body: JSON.stringify({ cantidad }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.detail || 'No se pudo enviar el pedido.');
                cargarEmpresa();
                return data.mensaje;
              }}
            />
          </div>
        )}

        {tab === 'crear' && (planManual || modoPublicacion) && (
          <CrearBusqueda
            datos={formData}
            onChange={handleInputChange}
            onCarrerasChange={handleCarrerasChange}
            onUniversidadesChange={handleUniversidadesChange}
            validar={validarCreacion}
            armarPayload={armarPayloadOferta}
            programa={esPrograma ? programa : null}
            onPrograma={setPrograma}
            empresa={empresa}
            esPremium={premiumAlCrear}
            onVerPlan={() => setModoPublicacion(null)}
            // Sin pastilla del modo (2026-11-19, pedido de Gonzalo): para
            // cambiar cómo se publica está "Cancelar", que vuelve a elegir.
            // Solo el premium manual, que no pasa por esa pantalla, la conserva
            // para ir y volver entre búsqueda y programa.
            encabezadoPlan={planManual ? (
              <p className="pb-modo-pastilla">
                {esPrograma ? 'Programa' : 'Búsqueda'}
                {' · '}
                <button type="button" className="link-btn" onClick={() => setModoPublicacion(esPrograma ? null : 'programa')}>
                  {esPrograma ? 'Volver a una búsqueda' : 'Armar un programa'}
                </button>
              </p>
            ) : null}
            onPublicar={() => handleCrearOferta({ preventDefault: () => {} })}
            onCancelar={() => (planManual ? cambiarTab('mis-ofertas') : setModoPublicacion(null))}
            loading={loading}
            error={error}
            borradorRecuperado={borradorRecuperado}
            parecidaDe={parecidaDe}
            onDescartarBorrador={descartarBorrador}
            hayBorrador={!formularioVacio(formData)}
          />
        )}

        {tab === 'mis-ofertas' && (
          <div className="ofertas-section">
            {encabezadoBusquedas}
            {errorOfertas && (
              <div className="error-message">
                No se pudieron cargar tus búsquedas: {errorOfertas}{' '}
                <button type="button" className="link-btn" onClick={cargarOfertas}>Reintentar</button>
              </div>
            )}
            {/* Lo que espera en todas las búsquedas, sumado (2026-11-23). */}
            {ofertasListas && estadoLista !== 'cerradas' && franjaBusquedas}
            <div className="busquedas-pestanas-fila">
              <PestanasInternas
                guia="busquedas-estado"
                etiqueta="Qué búsquedas mostrar"
                activa={estadoLista}
                onCambiar={cambiarEstadoLista}
                pestanas={ESTADOS_LISTA_BUSQUEDAS.map((e) => ({
                  ...e,
                  cantidad: ofertasListas ? { activas: ofertasEnCurso.length, cerradas: ofertasHistoricas.length, todas: ofertasDelFiltro.length }[e.id] : null,
                }))}
              />
              {equipo.varios && (
                <div className="selector-pastillas busquedas-mias" role="group" aria-label="De quién">
                  <button type="button" className={!soloMias ? 'activo' : ''} aria-pressed={!soloMias} onClick={() => elegirSoloMias(false)}>Todas</button>
                  <button type="button" className={soloMias ? 'activo' : ''} aria-pressed={soloMias} onClick={() => elegirSoloMias(true)}>Las mías</button>
                </div>
              )}
            </div>
            <Guia clave="busquedas" listo={ofertasVisibles.length > 0} />
            {!ofertasListas && !errorOfertas ? (
              // Antes, mientras cargaba, decía "No tenés búsquedas" (2026-11-23).
              <Cargando texto="Cargando búsquedas" />
            ) : ofertasVisibles.length === 0 ? (
              <p>{errorOfertas ? '' : vacioBusquedas}</p>
            ) : (
              <div className="filas-busquedas" role="list">
                <div className="fila-busqueda fila-busqueda-cabecera" aria-hidden="true">
                  <span>Búsqueda</span>
                  <span>{estadoLista === 'cerradas' ? 'Cómo terminó' : 'Para revisar'}</span>
                  <span>Recorrido</span>
                  <span />
                </div>
                {ofertasVisibles.map((oferta) => renderOfertaCard(oferta))}
              </div>
            )}
            {ofertaAEliminar && (
              <ModalConfirmacion
                titulo="¿Eliminar la búsqueda?"
                textoConfirmar="Eliminar búsqueda"
                textoProcesando="Eliminando..."
                peligro
                procesando={eliminandoOferta}
                onConfirmar={eliminarOferta}
                onCancelar={() => setOfertaAEliminar(null)}
              >
                <p>Se va a borrar <strong>{ofertaAEliminar.titulo}</strong> para siempre, con sus aplicaciones, su preselección y sus estadísticas. Esta acción no se puede deshacer.</p>
              </ModalConfirmacion>
            )}
          </div>
        )}

        {tab === 'mensajes' && empresa && !chatAbierto && (
          <div className="mensajes-section">
            <div className="section-header">
              <h2>Mensajes</h2>
            </div>
            <BloqueoPremium
              titulo="El chat viene con las búsquedas pagas"
              texto="Con una búsqueda paga les escribís a los rookees compatibles, sin esperar a que apliquen."
              onVerPlan={() => cambiarTab('plan')}
            />
          </div>
        )}

        {/* Notificaciones (Ronda 70): se llega desde la campanita de la
            barra superior o desde el pie de los mails; sin ítem en el menú. */}
        {tab === 'notificaciones' && (
          <div className="perfil-section">
            <div className="section-header">
              <h2>Notificaciones</h2>
            </div>
            <AjustesAvisos />
          </div>
        )}

        {tab === 'plan' && (
          <div className="plan-section">
            <div className="section-header">
              <h2>Búsquedas pagas</h2>
            </div>
            <p className="plan-actual">
              {planManual
                ? 'Tu cuenta tiene el plan premium activado por rookee.'
                : estadoPlan.premium_hasta
                  ? `Tenés una búsqueda paga vigente hasta el ${formatFechaDMA(estadoPlan.premium_hasta)}.`
                  : 'Hoy no tenés búsquedas pagas vigentes.'}
              {!planManual && estadoPlan.creditos > 0 && ` Te quedan ${estadoPlan.creditos} ${estadoPlan.creditos === 1 ? 'búsqueda' : 'búsquedas'} para usar.`}
            </p>
            <div className="plan-comparacion">
              <div className="plan-columna">
                <h3>Gratis</h3>
                <p className="plan-precio">$0</p>
                <ul>
                  <li>Una búsqueda cada 6 meses, activa 60 días.</li>
                  <li>Hasta {MAX_CARRERAS_GRATIS} carreras.</li>
                  <li>Ves el perfil de cada rookee cuando aplica a tu búsqueda.</li>
                  <li>Pedís el contacto de hasta 5 rookees. Hasta pedirlo, su CV y su LinkedIn quedan bloqueados.</li>
                </ul>
              </div>
              <div className="plan-columna plan-columna-destacada">
                <h3>Búsqueda paga</h3>
                <p className="plan-precio">{formatoPesos(PRECIO_BUSQUEDA)} + IVA</p>
                <ul>
                  <li>Activa 60 días. La renovás por 60 días más o por 30 a {formatoPesos(PRECIO_RENOVACION_30)}.</li>
                  <li>Lista de rookees compatibles apenas publicás, ordenada por matcheabilidad.</li>
                  <li>Sin límite de carreras ni de universidades.</li>
                  <li>Chat, comparador, modo revisión y estadísticas mientras tengas una búsqueda paga vigente.</li>
                  {PACKS.map((p) => <li key={p.cantidad}>{p.cantidad} búsquedas: {formatoPesos(p.total)} + IVA ({porBusqueda(p)} cada una), para usar en 12 meses.</li>)}
                </ul>
              </div>
            </div>
            {!planManual && (
              <p className="plan-nota">
                Todavía no hay pago online: elegís la búsqueda paga al crear una búsqueda nueva, te escribimos para coordinar el pago y la activamos en el día.
              </p>
            )}
            <button type="button" className="btn-primario" onClick={() => cambiarTab('crear')}>Nueva búsqueda</button>
            {/* Disp. 954/2025: los botones también donde se contrata (revisión legal 2026-11-24). */}
            <p className="plan-nota">
              <a href="/arrepentimiento" target="_blank" rel="noopener noreferrer">Botón de arrepentimiento</a>
              {' · '}
              <a href="/baja-servicio" target="_blank" rel="noopener noreferrer">Botón de baja</a>
            </p>
          </div>
        )}

        {tab === 'mensajes' && (!empresa || chatAbierto) && (
          <PantallaMensajes
            rol="empresa"
            avisoCierre={!esPremium && estadoPlan.chat_hasta ? (
              <>
                <strong>El chat se cierra el {formatFechaDMA(estadoPlan.chat_hasta)}.</strong> Tu última búsqueda paga venció: hasta entonces seguís con las conversaciones que ya tenés, pero no podés empezar nuevas. Después quedan para leer.
              </>
            ) : null}
            conversaciones={conversaciones}
            bandejaCargada={bandejaCargada}
            abiertaId={conversacionAbiertaId}
            abierta={conversacionAbierta}
            mensajes={mensajesChat}
            cargandoMensajes={cargandoMensajesChat}
            onAbrir={abrirConversacion}
            onVolver={volverDeHilo}
            texto={textoNuevoMensaje}
            onTexto={setTextoNuevoMensaje}
            onEnviar={enviarMensajeChat}
            enviando={enviandoMensaje}
            onEliminarMensaje={eliminarMensajeChat}
            onDescargarAdjunto={descargarAdjuntoMensaje}
            actualizandoBloqueo={actualizandoBloqueo}
            onAlternarBloqueo={alternarBloqueoConversacion}
            procesandoCierre={cerrandoChat}
            onAccionCierre={accionCierreChat}
            onReportar={abrirModalReporte}
            onMarcarNoLeida={marcarNoLeidaChat}
            onVerPerfilCompleto={(c) => abrirPerfilAlumnoChat(c.alumno_id, c.oferta_id)}
            onVerBusqueda={(ofertaId) => navigate(`/panel-empresa/ofertas/${ofertaId}`)}
            onIrABusquedas={() => cambiarTab('mis-ofertas')}
            formatoSubtitulo={abreviarSubtituloChat}
          />
        )}

        {cambiandoResponsable && (
          <CambiarResponsable
            oferta={cambiandoResponsable}
            onCerrar={() => setCambiandoResponsable(null)}
            onCambiado={(responsable) => {
              // En un programa vale para todos sus perfiles.
              const programa = cambiandoResponsable.programa?.id;
              setOfertas((prev) => prev.map((o) => (
                o.id === cambiandoResponsable.id || (programa && o.programa?.id === programa) ? { ...o, responsable } : o
              )));
              setCambiandoResponsable(null);
            }}
          />
        )}
        {renovando && (
          <RenovarBusqueda
            oferta={renovando}
            estadoPlan={estadoPlan}
            onCerrar={() => setRenovando(null)}
            onHecho={(mensaje, data) => {
              const titulo = renovando?.titulo;
              setRenovando(null);
              if (data?.pendiente) setPedidoHecho({ tipo: 'renovacion', titulo });
              else avisarOk(mensaje);
              cargarOfertas(); cargarEmpresa();
            }}
          />
        )}

{confirmarBloqueo && conversacionAbierta && (
          <ModalConfirmacion
            titulo={`¿Bloquear la conversación con ${conversacionAbierta.otra_parte_nombre || 'el rookee'}?`}
            textoConfirmar="Bloquear"
            textoProcesando="Bloqueando..."
            peligro
            onConfirmar={() => { setConfirmarBloqueo(false); alternarBloqueoConversacion(true); }}
            onCancelar={() => setConfirmarBloqueo(false)}
          >
            <p>Mientras esté bloqueada, ninguno de los dos puede mandar mensajes. Podés desbloquearla cuando quieras desde el mismo menú.</p>
          </ModalConfirmacion>
        )}
        {pedidoHecho && <CartelPedido {...pedidoHecho} onCerrar={() => setPedidoHecho(null)} />}
        {modalReporte && conversacionAbierta && (
          <ReportarConversacion
            rol="empresa"
            conversacion={conversacionAbierta}
            onCerrar={cerrarModalReporte}
            onBloqueada={(c) => setConversaciones((prev) => prev.map((x) => (x.id === c.id ? c : x)))}
          />
        )}

        {tab === 'perfil' && (
          <div className="perfil-section">
            <div className="section-header">
              <h2>Perfil de la Empresa</h2>
            </div>
            {!empresa ? (
              <Cargando texto="Cargando perfil" />
            ) : (
              // Reorganizado el 2026-11-15: ver PerfilEmpresaPanel.js.
              <PerfilEmpresaPanel
                empresa={empresa}
                esPremium={esPremium}
                onActualizado={setEmpresa}
                onVerPlan={() => cambiarTab('plan')}
                abrirEquipo={searchParams.get('seccion') === 'equipo'}
                onVerificada={() => {
                  avisarOk('Verificamos tu empresa: ya podés publicar búsquedas.');
                }}
              />
            )}
          </div>
        )}
      </div>
        </div>
      </div>
      </div>

    </div>
  );
}
