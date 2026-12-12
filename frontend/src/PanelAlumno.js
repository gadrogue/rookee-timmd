import React, { useState, useEffect, useRef } from 'react';
import { AREA_ROTATIVA } from './data/areas';
import Guia from './Guia';
import useHiloMovil from './useHiloMovil';
import SelectorTema from './SelectorTema';
import CampanaAvisos from './CampanaAvisos';
import BotonAyuda from './BotonAyuda';
import PantallaMensajes from './PantallaMensajes';
import Cargando from './Cargando';
import PerfilEmpresaRookee from './PerfilEmpresaRookee';
import LogoRookee from './LogoRookee';
import InicioRookee, { CargaInicial, CargaBusquedas, esPrimeraVez } from './InicioRookee';
import ModoMatch from './ModoMatch';
import MenuLateral, { useMenuLateral } from './MenuLateral';
import MiCV from './MiCV';
import VisorArchivo from './VisorArchivo';
import ModalConfirmacion from './ModalConfirmacion';
import ReportarConversacion from './ReportarConversacion';
import { hayCambiosSinGuardar, pedirSalida, useGuardiaSalida } from './salidaSinGuardar';
import { limpiarSesion } from './sessionGuard';
import { useSearchParams } from 'react-router-dom';
import './PanelAlumno.css';
import './MiPerfil.css';
import BuscadorSelect from './BuscadorSelect';
import { PROVINCIAS, OTRA_OPCION } from './data/ubicaciones';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import { NACIONALIDADES_DISPONIBLES } from './data/nacionalidades';
import ExperienciaLaboralForm from './ExperienciaLaboralForm';
import EducacionForm from './EducacionForm';
import OtraExperienciaForm from './OtraExperienciaForm';
import HobbyForm from './HobbyForm';
import IdiomaForm from './IdiomaForm';
import HabilidadesForm from './HabilidadesForm';
import ResumenEntradas from './ResumenEntradas';
import AjustesAvisos from './AjustesAvisos';
import { formatFechaDMA, formatMesAnio } from './formatoFecha';
import { etiquetaVerificacion, claseVerificacion } from './verificacion';
import { DesgloseMatcheabilidad, ExplicacionMatcheabilidad } from './explicacionMatcheabilidad';
import TarjetaOferta from './TarjetaOferta';
import DetalleOfertaCuerpo, { ListaRequisitos, armarRequisitos } from './DetalleOfertaCuerpo';
import DetalleBusqueda from './DetalleBusqueda';
import FilaBusqueda, { ENCABEZADO_FILAS } from './FilaBusqueda';
import { gestosSwipe, segundosToken } from './swipeTarjeta';
import { Plegable, Flotante } from './Animado';
import { CartelAplicar, CartelNoMeInteresa } from './CartelRespuesta';
import InteresAutomatico from './InteresAutomatico';
import { CamposDesplegables, OpcionesFiltro, useDesplegable } from './FiltrosDesplegables';
import { API_URL, EXPLORAR_EMPRESAS } from './config';
import VistaPrevia from './VistaPrevia';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import { formatRemuneracion, remuneracionDeReferencia, remuneracionMaximaPosible } from './remuneracion';
import SelectorTiposBuscados, { tiposParaGuardar, formatTiposBuscados } from './SelectorTiposBuscados';
import { partesUbicacion } from './ubicacion';
import BajaCuenta from './BajaCuenta';
import { opcionesGenero, etiquetaGenero, AYUDA_GENERO } from './genero';
import { SITUACIONES, TIPOS_DOCUMENTO, DOCUMENTOS_GRADUADO, errorFechaEgreso, hoyISO, limiteEgresoISO, esGraduado, nacimientoMaximoISO } from './situacion';
import { TIPOS_PUESTO, etiquetaTipoPuesto, formatHorasCorto, formatModalidadCorta, tiposQueBusca, textoDejarDeVer } from './tipoPuesto';
import ExplorarEmpresas from './ExplorarEmpresas';
import CampoFecha from './CampoFecha';
import CampoMesAnio from './CampoMesAnio';
import { ERROR_CONEXION } from './textos';
import { avisarError } from './avisosFlotantes';

const FRANJAS_OPCIONES = ['MANANA', 'TARDE', 'NOCHE', 'FLEXIBLE'];
const MODALIDADES_OPCIONES = ['presencial', 'remoto', 'hibrido'];

// Gauge circular de matcheabilidad (reemplaza el chip de texto plano
// "Matcheabilidad: X%" — ver claude/diseno-rediseno-visual-paneles.md).
// El "tier" (alto/medio/bajo match) se resuelve con intensidad de azul
// (900 = alto, 500 = medio) y gris para bajo, en vez de semáforo
// verde/ámbar/rojo — paleta monocromática, misma lógica que el resto del
// rediseño. Sin valor todavía (matcheabilidad == null, la IA no corrió)
// el anillo queda gris clarito con "—" en vez de arriesgar un 0% engañoso.
function MatchGauge({ value, size = 56 }) {
  const stroke = size >= 48 ? 5 : 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value != null ? Math.max(0, Math.min(100, value)) : 0;
  const color = value == null
    ? 'var(--neutral-300)'
    : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-500)' : 'var(--neutral-500)';
  // El número, un tono más oscuro que el arco (2026-11-23): en celeste daba
  // menos de 3:1 de contraste con match bajo.
  const colorNumero = value == null
    ? 'var(--neutral-500)'
    : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-700)' : 'var(--neutral-700)';
  const dashoffset = circumference * (1 - pct / 100);
  return (
    <div className="match-gauge" style={{ width: size, height: size }} title={value != null ? `Qué tanto encaja tu perfil con esta búsqueda: ${value}%` : 'Todavía estamos calculando qué tanto encajás'}>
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
      <span className="match-gauge-value" style={{ color: colorNumero, fontSize: size >= 48 ? undefined : '11px' }}>
        {value != null ? `${value}%` : '—'}
      </span>
    </div>
  );
}

// Conversores entre el shape que devuelve/espera la API (mes/año como
// entero o null) y el shape que usan los <select> del formulario (string,
// '' cuando no hay valor) para las entradas estructuradas de "Experiencia
// laboral"/"Educación"/"Otras experiencias" (2026-08-18, ver
// claude/diseno-cv-automatico.md, sección de entradas estructuradas). Se
// escriben 3 pares dedicados (uno por entidad) en vez de un conversor
// genérico a propósito: cada entidad tiene su propio set de campos, y así
// no hay riesgo de mandarle a la API un campo que esa entidad no tiene.
const _mesAnioAForm = (v) => (v != null ? String(v) : '');
const _mesAnioAApi = (v) => (v !== '' && v != null ? parseInt(v, 10) : null);

const experienciaApiAForm = (e) => ({
  puesto: e.puesto || '', jerarquia: e.jerarquia || '', empresa: e.empresa || '',
  pais: e.pais || '', industria: e.industria || '', area: e.area || '',
  mes_inicio: _mesAnioAForm(e.mes_inicio), anio_inicio: _mesAnioAForm(e.anio_inicio),
  actualmente: !!e.actualmente,
  mes_fin: _mesAnioAForm(e.mes_fin), anio_fin: _mesAnioAForm(e.anio_fin),
  descripcion: e.descripcion || '',
});
const experienciaFormAApi = (e) => ({
  puesto: e.puesto, jerarquia: e.jerarquia || null, empresa: e.empresa,
  pais: e.pais || null, industria: e.industria || null, area: e.area || null,
  mes_inicio: _mesAnioAApi(e.mes_inicio), anio_inicio: _mesAnioAApi(e.anio_inicio),
  actualmente: !!e.actualmente,
  mes_fin: _mesAnioAApi(e.mes_fin), anio_fin: _mesAnioAApi(e.anio_fin),
  descripcion: e.descripcion || null,
});

const educacionApiAForm = (e) => ({
  titulo: e.titulo || '', pais: e.pais || '', institucion: e.institucion || '',
  area_estudio: e.area_estudio || '', nivel_estudio: e.nivel_estudio || '', estado_estudio: e.estado_estudio || '',
  mes_inicio: _mesAnioAForm(e.mes_inicio), anio_inicio: _mesAnioAForm(e.anio_inicio),
  actualmente: !!e.actualmente,
  mes_fin: _mesAnioAForm(e.mes_fin), anio_fin: _mesAnioAForm(e.anio_fin),
  descripcion: e.descripcion || '',
});
const educacionFormAApi = (e) => ({
  titulo: e.titulo, pais: e.pais || null, institucion: e.institucion || null,
  area_estudio: e.area_estudio || null, nivel_estudio: e.nivel_estudio || null, estado_estudio: e.estado_estudio || null,
  mes_inicio: _mesAnioAApi(e.mes_inicio), anio_inicio: _mesAnioAApi(e.anio_inicio),
  actualmente: !!e.actualmente,
  mes_fin: _mesAnioAApi(e.mes_fin), anio_fin: _mesAnioAApi(e.anio_fin),
  descripcion: e.descripcion || null,
});

const otraExperienciaApiAForm = (e) => ({
  titulo: e.titulo || '',
  mes_inicio: _mesAnioAForm(e.mes_inicio), anio_inicio: _mesAnioAForm(e.anio_inicio),
  actualmente: !!e.actualmente,
  mes_fin: _mesAnioAForm(e.mes_fin), anio_fin: _mesAnioAForm(e.anio_fin),
  descripcion: e.descripcion || '',
});
const otraExperienciaFormAApi = (e) => ({
  titulo: e.titulo,
  mes_inicio: _mesAnioAApi(e.mes_inicio), anio_inicio: _mesAnioAApi(e.anio_inicio),
  actualmente: !!e.actualmente,
  mes_fin: _mesAnioAApi(e.mes_fin), anio_fin: _mesAnioAApi(e.anio_fin),
  descripcion: e.descripcion || null,
});

// "Hobbies" (2026-09-18) — la entrada más simple de todas, sin fechas.
const hobbyApiAForm = (e) => ({ titulo: e.titulo || '', descripcion: e.descripcion || '' });
const hobbyFormAApi = (e) => ({ titulo: e.titulo, descripcion: e.descripcion || null });

// Idem para "Idiomas"/"Habilidades" (2026-08-19) — acá no hace falta
// convertir mes/año (no tienen fechas), pero se mantiene el mismo patrón
// de un par de conversores por entidad, por consistencia con el resto.
const idiomaApiAForm = (e) => ({ idioma: e.idioma || '', nivel: e.nivel || '' });
const idiomaFormAApi = (e) => ({ idioma: e.idioma, nivel: e.nivel || null });

const habilidadApiAForm = (e) => ({ habilidad: e.habilidad || '' });
const habilidadFormAApi = (e) => ({ habilidad: e.habilidad });

// Opciones del checkbox-group que se muestra al descartar una oferta (de a
// una o en bloque) o cambiar de opinión sobre una en la que ya se había
// marcado interés. motivo_descarte ya existía en la base (String libre, sin
// enum): el frontend arma un string separado por comas con las categorías
// tildadas (ej. "sueldo,horario"), no hace falta migración. Desde
// 2026-08-13 (ver claude/diseno-filtros-alumno.md §2) se pueden tildar
// varias a la vez, y el campo de texto libre reemplaza a la opción "Otro"
// que había antes.
const MOTIVOS_DESCARTE = [
  { value: 'sueldo', label: 'Remuneración' },
  { value: 'ubicacion', label: 'Ubicación' },
  { value: 'presencialidad', label: 'Modalidad' },
  { value: 'horario', label: 'Franja horaria' },
  { value: 'tipo_puesto', label: 'Tipo de puesto' }, // pasantía, part-time o full-time (2026-11-23)
  { value: 'area', label: 'Área del puesto' },
  { value: 'industria', label: 'Industria de la empresa' },
  { value: 'duracion', label: 'Duración' },
  { value: 'empresa', label: 'No me interesa la empresa' },
];
// Opciones de "¿Por qué te interesa?" (2026-09-18, pedido de Gonzalo): la
// misma lista que MOTIVOS_DESCARTE pero para el "Me interesa", con "Me
// interesa la empresa" en lugar de "No me interesa la empresa". Se guardan
// igual que los motivos de descarte (string separado por comas en
// InteraccionMatch.motivo_interes). El `value` 'empresa' coincide en las dos
// listas a propósito: cada una vive en su propia columna.
// Estado de la revisión de la facultad sobre un "Me interesa" (2026-10-28,
// InteraccionMatch.estado_mediacion) — se muestra en el chip de estado.
const MEDIACION_LABELS = {
  pendiente: 'Aplicación en revisión de tu facultad',
  aprobada: 'Aplicación aprobada por tu facultad',
  rechazada: 'Tu facultad no aprobó tu aplicación',
};
// Estado de la postulación (Ronda 74, app/services/postulaciones.py). "vista" y
// "en_evaluacion" solo salen si la empresa eligió mostrar el avance.
const POSTULACION_LABELS = {
  enviada: 'Aplicación enviada',
  vista: 'La empresa vio tu perfil',
  en_evaluacion: 'Aplicación en evaluación',
  // Ronda 95: se muestra aunque la empresa no muestre el avance.
  en_entrevista: 'En entrevista',
  contacto_pedido: 'La empresa pidió tu contacto',
  no_avanzo: 'Tu aplicación no avanzó',
  seleccionado: '¡Te eligieron!',
  eligieron_otra: 'Eligieron a otra persona',
};
const MOTIVOS_INTERES = [
  { value: 'sueldo', label: 'Remuneración' },
  { value: 'ubicacion', label: 'Ubicación' },
  { value: 'presencialidad', label: 'Modalidad' },
  { value: 'horario', label: 'Franja horaria' },
  { value: 'tipo_puesto', label: 'Tipo de puesto' }, // pasantía, part-time o full-time (2026-11-23)
  { value: 'area', label: 'Área del puesto' },
  { value: 'industria', label: 'Industria de la empresa' },
  { value: 'duracion', label: 'Duración' },
  { value: 'empresa', label: 'Me interesa la empresa' },
];
// Opciones de "¿Cómo conociste a la empresa?" (2026-09-13, pedido de
// Gonzalo): pantalla análoga a la de arriba pero para "Me interesa" en vez
// de "No me interesa" — se muestra una sola vez, en un interés nuevo (ver
// modalCarta/abrirModalCarta más abajo, que pasó a cubrir esta pregunta
// además de la carta de presentación). Selección única (radio), no
// checkbox — a diferencia de MOTIVOS_DESCARTE, acá tiene sentido una sola
// respuesta.
// Las dos pestañas de "Búsquedas" (2026-11-17): Activas (pendientes,
// aplicadas, pausadas y, plegadas, las descartadas) y Cerradas (las que la
// empresa cerró o cubrió). El id es la `vista` de la URL.
const LISTAS_BUSQUEDAS = [
  { id: 'ofertas', texto: 'Activas' },
  { id: 'historicas', texto: 'Cerradas' },
];
// Vistas de las cinco listas de antes: las usan los links de avisos y mails
// ya enviados y GET /alumnos/ofertas/{id}/seccion. Todas caen en Activas.
const ALIAS_VISTAS = { intereses: 'ofertas', activas: 'ofertas', 'no-interesan': 'ofertas' };
const normalizarVista = (v) => ALIAS_VISTAS[v] || v;
const COMO_CONOCIO_OPCIONES = [
  { value: 'redes_sociales', label: 'Redes sociales' },
  { value: 'sitio_busqueda_empleo', label: 'Sitio de empleo' },
  { value: 'recomendacion', label: 'Me la recomendaron' },
  { value: 'universidad', label: 'Mi universidad' },
  { value: 'busqueda_propia', label: 'La busqué yo' },
  { value: 'evento_feria', label: 'Feria o evento' },
  { value: 'no_conozco', label: 'No la conocía' },
  { value: 'otro', label: 'Otro' },
];
// Estado de una oferta no-activa, mostrado como badge tanto en "Históricas"
// como en las tarjetas inactivas de "Mis intereses"/"No me interesa" (ver
// renderBadgeActividad) — reutiliza los mismos labels y colores en las tres
// pestañas, es la misma información en los tres casos.
const ESTADO_OFERTA_HISTORICA_LABELS = {
  pausada: 'Pausada',
  cerrada: 'Cerrada',
  cubierta: 'Cubierta',
};
// Estructura inicial (y de "reset") del filtro de características, compartido
// por las 4 pestañas — ver claude/diseno-filtros-alumno.md §1. Se aplica
// 100% del lado del cliente sobre la lista que ya está en el estado de React
// de la pestaña activa, no pide nada nuevo al backend.
const FILTROS_INICIALES = {
  sueldoMinimo: '',
  provincias: [],
  modalidades: [],
  franjas: [],
  areas: [],
  duraciones: [],
  tiposPuesto: [],
  empresas: [],
  // ['si'] = solo las que cumplen las condiciones del interés automático.
  interesAuto: [],
};
// Categorías del desplegable de "Filtros" (rediseño 2026-09-11, pedido de
// Gonzalo): antes el panel mostraba los 9 grupos de filtro todos a la vez;
// ahora lista estas categorías como un acordeón — cada una se expande
// individualmente al tocarla (varias pueden estar abiertas a la vez, ver
// categoriasFiltroAbiertas) y recién ahí muestra sus opciones. Lo ya
// elegido se ve siempre como chips arriba del panel (renderFiltrosChips),
// sin depender de qué categoría esté abierta.
// "Carrera aceptada"/"Universidad aceptada" se sacaron (2026-09-11, pedido
// de Gonzalo: "no tiene sentido que el estudiante ponga esos filtros" — son
// requisitos que pone la empresa, no algo que el alumno tenga sentido de
// filtrar sobre sí mismo).
const CATEGORIAS_FILTRO = [
  { clave: 'tipo', titulo: 'Tipo de puesto' },
  { clave: 'sueldo', titulo: 'Remuneración' },
  { clave: 'ubicacion', titulo: 'Ubicación' },
  { clave: 'presencialidad', titulo: 'Modalidad' },
  { clave: 'horario', titulo: 'Horario' },
  { clave: 'area', titulo: 'Área' },
  { clave: 'duracion', titulo: 'Duración' },
  { clave: 'empresa', titulo: 'Empresa' },
  { clave: 'interes', titulo: 'Interés automático' },
];
// Opciones para ordenar las 4 listas de ofertas (pedido de Gonzalo,
// 2026-09-11) — 100% del lado del cliente, sobre la lista ya filtrada de
// cada pestaña (ver ordenarOfertas). "antigüedad" usa fecha_publicacion.
const ORDEN_OPCIONES = [
  { value: 'fecha_desc', label: 'Más nuevas primero' },
  { value: 'fecha_asc', label: 'Más antiguas primero' },
  { value: 'matcheabilidad_desc', label: 'Mayor matcheabilidad' },
  { value: 'remuneracion_desc', label: 'Mayor remuneración' },
  { value: 'alfabetico_asc', label: 'Alfabético (A-Z)' },
];
// Campos de CamposSugeridosCV (ver app/schemas/alumnos.py) que se agregaron
// en la ronda 23 pensando en el registro (Registro.js), donde todavía no
// existe cuenta con estos datos ya cargados. nombre/apellido/email siguen
// ignorados acá a propósito: no son parte de este formulario
// (ActualizarAlumnoInput no los tiene). telefono/provincia/localidad
// (pedido de Gonzalo, "sugerencias adicionales" del roadmap) SÍ se
// autocompletan desde acá desde esta ronda — antes se descartaban con la
// excusa de que Registro.js tenía un chequeo de lista curada que acá no
// existía; ver manejarSeleccionCV más abajo, que ahora replica el mismo
// chequeo (provincia contra PROVINCIAS, teléfono/localidad tal cual) en
// vez de solo saltearlos.
const CAMPOS_PERSONALES_CV_IGNORADOS = new Set(['nombre', 'apellido', 'email', 'provincia']);

// Áreas de una búsqueda para los filtros: un programa trae las de sus
// perfiles en `areas` (Ronda 91).
const areasDeOferta = (o) => (Array.isArray(o.areas) ? o.areas : (o.area ? [o.area] : []));

// "Programa · …" de la tarjeta.
const etiquetaProgramaRookee = (perfiles) => {
  if (perfiles.length === 1) return perfiles[0].area === AREA_ROTATIVA ? 'Programa · rota entre áreas' : 'Programa';
  return `Programa · ${perfiles.length} perfiles`;
};

export default function PanelAlumno() {
  const [alumno, setAlumno] = useState(null);
  const [ofertas, setOfertas] = useState([]);
  const [loading, setLoading] = useState(true);
  // La lista de búsquedas es lo lento (calcula la matcheabilidad): el panel se
  // dibuja con el perfil y cada pantalla que la usa espera por dentro
  // (2026-11-23; antes la pantalla de carga tapaba todo hasta tenerla).
  const [ofertasCargadas, setOfertasCargadas] = useState(false);
  const [error, setError] = useState('');
  const [editandoPerfil, setEditandoPerfil] = useState(false);
  // Mi Perfil (2026-11-12): qué sección se está editando en el lugar
  // ('personales' | 'educacion' | 'profesional' | 'todas', esta última al
  // completar con un CV), el campo al que hay que llevar el foco, y qué
  // "+ Agregar un certificado" está abierto.
  const [seccionEditando, setSeccionEditando] = useState(null);
  const [campoFoco, setCampoFoco] = useState(null);
  const [certificadoAbierto, setCertificadoAbierto] = useState(null);
  const inputFotoRef = useRef(null);
  const inputCVRef = useRef(null);
  const inputConstanciaRef = useRef(null);
  useEffect(() => {
    if (!campoFoco) return undefined;
    const id = requestAnimationFrame(() => {
      const raiz = document.querySelector('.mp-secciones');
      const esSeccion = campoFoco.startsWith('seccion:');
      const el = raiz && (esSeccion
        ? raiz.querySelector(`[data-seccion="${campoFoco.slice(8)}"]`)
        : raiz.querySelector(`[data-campo="${campoFoco}"]`));
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: esSeccion ? 'start' : 'center' });
        if (!esSeccion) {
          const control = el.querySelector('input:not([type="hidden"]):not([type="file"]), textarea, select, button');
          if (control) control.focus({ preventScroll: true });
        }
      }
      setCampoFoco(null);
    });
    return () => cancelAnimationFrame(id);
  }, [campoFoco]);
  // "Cómo te ve una empresa" (2026-11-07): perfil armado por el backend igual
  // que el detalle del candidato de la empresa (GET /alumnos/vista-empresa).
  const [vistaEmpresa, setVistaEmpresa] = useState(null); // null | 'cargando' | {datos} | {error}
  const abrirVistaEmpresa = async () => {
    setVistaEmpresa('cargando');
    try {
      const res = await fetch(`${API_URL}/alumnos/vista-empresa`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      if (!res.ok) throw new Error('fallo');
      setVistaEmpresa({ datos: await res.json() });
    } catch (err) {
      setVistaEmpresa({ error: 'No pudimos armar la vista previa. Probá de nuevo en un rato.' });
    }
  };
  const [formPerfil, setFormPerfil] = useState(null);
  const [guardandoPerfil, setGuardandoPerfil] = useState(false);
  const [errorPerfil, setErrorPerfil] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  // Pestaña activa: persiste en la URL (?vista=...) — auditoría 2026-08-27,
  // pedido de Gonzalo: "siempre que refresco la página me manda a 'Ofertas
  // disponibles'... si recargo desde 'Mi Perfil' quiero quedarme ahí".
  // Mismo criterio que PanelEmpresa.js: el estado inicial se toma de la
  // URL si ya trae una vista válida, y el useEffect de sincronización más
  // abajo mantiene la URL al día con cualquier cambio posterior, agregando
  // una entrada al historial por cada cambio de vista ("atrás" vuelve a la
  // vista anterior).
  const vistasValidas = ['inicio', 'matchear', 'ofertas', 'intereses', 'activas', 'no-interesan', 'historicas', 'mensajes', ...(EXPLORAR_EMPRESAS ? ['empresas'] : []), 'mi-cv', 'perfil', 'notificaciones'];
  const vistaDeUrl = searchParams.get('vista');
  const [vista, setVista] = useState(() => (vistasValidas.includes(vistaDeUrl) ? normalizarVista(vistaDeUrl) : 'inicio'));
  const esListaBusquedas = LISTAS_BUSQUEDAS.some((l) => l.id === vista);
  // En Activas las descartadas van plegadas al final.
  const [descartadasAbiertas, setDescartadasAbiertas] = useState(false);
  // Configuración del interés automático, abierta desde la ruedita de Búsquedas.
  const [configInteres, setConfigInteres] = useState(false);
  // Barra lateral minimizable (ver MenuLateral.js).
  const menuLateral = useMenuLateral();
  const [intereses, setIntereses] = useState([]);
  const [cargandoIntereses, setCargandoIntereses] = useState(false);
  const [aplicandoId, setAplicandoId] = useState(null);
  // Tarjetas que están saliendo de la lista: { [ofertaId]: { direccion, alto } }.
  const [salidas, setSalidas] = useState({});
  const [noMeInteresan, setNoMeInteresan] = useState([]);
  const [cargandoNoInteresan, setCargandoNoInteresan] = useState(false);
  const [descartandoId, setDescartandoId] = useState(null);
  // Pestaña "Históricas" (ver claude/diseno-filtros-alumno.md): ofertas con
  // las que el alumno interactuó y que ya salieron de vigencia (pausada,
  // cerrada o cubierta).
  const [historicas, setHistoricas] = useState([]);
  const [cargandoHistoricas, setCargandoHistoricas] = useState(false);
  const [errorHistoricas, setErrorHistoricas] = useState('');
  // "Explorar empresas" (2026-08-14, pedido de Gonzalo) — a diferencia de
  // las otras pestañas, esto no depende de ofertas ni de interacciones: es
  // el listado de todas las empresas verificadas, para que el alumno pueda
  // buscar/conocer empresas más allá de si tienen o no una oferta activa.
  const [empresas, setEmpresas] = useState([]);
  const [cargandoEmpresas, setCargandoEmpresas] = useState(false);
  const [errorEmpresas, setErrorEmpresas] = useState('');
  // Modal que pregunta el motivo. Se reusa para tres flujos (ver `modo`):
  // - 'individual': { modo, ofertaId, esCambioDeOpinion } → POST .../descarte
  // - 'bloque': { modo, ofertaIds } → POST .../descarte-masivo
  // - 'editar': { modo, ofertaId } → PUT .../motivo-descarte
  // Desde 2026-11-23 el cartel (CartelNoMeInteresa) guarda sus respuestas;
  // acá van solo las iniciales: { ..., motivos, comentario }.
  const [modalDescarte, setModalDescarte] = useState(null);
  const [descartandoMasivo, setDescartandoMasivo] = useState(false);
  const [editandoMotivoId, setEditandoMotivoId] = useState(null);
  const [errorModalDescarte, setErrorModalDescarte] = useState('');
  // Carteles de Aplicar (CartelAplicar, 2026-11-23): "Volver a aplicar"
  // después de un descarte (modalReconsiderar) y un aplicar nuevo
  // (modalCarta). Los dos son { ofertaId, cartaModo, preguntas }; las
  // respuestas las guarda el cartel.
  const [modalReconsiderar, setModalReconsiderar] = useState(null);
  const [modalCarta, setModalCarta] = useState(null);
  const [guardandoCartaId, setGuardandoCartaId] = useState(null);
  // Edición inline de "Tu carta de presentación" dentro del detalle de la
  // oferta (2026-09-13, pedido de Gonzalo: reemplaza al botón "Editar carta
  // de presentación" del preview, que abría el modal de arriba) — solo una
  // carta editándose a la vez, mismo criterio que ofertaDetalleAbiertaId.
  const [cartaEditandoId, setCartaEditandoId] = useState(null);
  const [cartaEditandoTexto, setCartaEditandoTexto] = useState('');

  // Selección múltiple de tarjetas (pestañas "Ofertas", "Mis intereses",
  // "No me interesa" e "Históricas") para acciones en bloque — ver
  // claude/diseno-filtros-alumno.md §1.3 y la actualización del 2026-08-13
  // (mover/restaurar de a varias a la vez).
  const [seleccionadas, setSeleccionadas] = useState([]);
  // Modo selección (rediseño 2026-09-11, pedido de Gonzalo): antes cada
  // tarjeta tenía su propio checkbox "Seleccionar" siempre visible. Ahora
  // hace falta activar este modo (botón al lado del toggle Todas/Activas/
  // Inactivas, o del botón "Filtros" en las pestañas sin ese toggle) para
  // que aparezcan los checkboxes a la izquierda de cada tarjeta y el botón
  // "Seleccionar todas". Al desactivarlo se limpia la selección.
  const [modoSeleccion, setModoSeleccion] = useState(false);
  // La búsqueda con el detalle abierto vive en la URL (?detalle=<id>,
  // 2026-11-12): se abre en un panel lateral (DetalleBusqueda.js) y el botón
  // atrás lo cierra. `detalleConPushRef` dice si abrirlo agregó una entrada al
  // historial, para que cerrarlo la saque en vez de sumar otra.
  const ofertaDetalleAbiertaId = Number(searchParams.get('detalle')) || null;
  const detalleConPushRef = useRef(false);
  // Lo que el panel de detalle necesita de la tarjeta abierta (renderTarjetaOferta).
  const detalleRef = useRef(null);
  const setOfertaDetalleAbiertaId = (id) => {
    if (id) {
      const reemplazar = !!ofertaDetalleAbiertaId;
      if (!reemplazar) detalleConPushRef.current = true;
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('detalle', String(id));
        return next;
      }, { replace: reemplazar });
      return;
    }
    if (!ofertaDetalleAbiertaId) return;
    if (detalleConPushRef.current) {
      detalleConPushRef.current = false;
      window.history.back();
      return;
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('detalle');
      return next;
    }, { replace: true });
  };
  // "Por qué matcheás" del detalle: plegado hasta que lo abran.
  const [matchDetalleAbierto, setMatchDetalleAbierto] = useState(false);
  useEffect(() => { setMatchDetalleAbierto(false); }, [ofertaDetalleAbiertaId]);
  // Oferta a la que lleva una notificación (?oferta=<id>): { id, vista }.
  const [ofertaAEnfocar, setOfertaAEnfocar] = useState(null);
  const [avisoOferta, setAvisoOferta] = useState('');
  // "Ver detalle" de una oferta dentro de "Ofertas activas a las que
  // aplicás" (perfil completo de una empresa) — 2026-09-11, pedido de
  // Gonzalo: antes cada oferta era un link que abría /panel-alumno/ofertas/
  // {id} en una pestaña nueva; ahora se expande inline, en la misma pestaña,
  // igual que "Ver detalle" en "Ofertas disponibles" (ver
  // toggleDetalleOferta/renderDetalleOferta). El resumen que ya tenemos acá
  // (ofertas_activas de EmpresaPerfilPublicoOutput) no trae todos los campos
  // que pide renderDetalleOferta, así que al abrir por primera vez se busca
  // el detalle completo con el mismo endpoint que usa DetalleOfertaAlumno.js
  // (GET /alumnos/mis-ofertas/{id}) y se cachea por id para no repetir el
  // pedido si se cierra y se vuelve a abrir.
  const [ofertaDetallePerfilAbiertaId, setOfertaDetallePerfilAbiertaId] = useState(null);
  const [ofertaDetallePerfilCache, setOfertaDetallePerfilCache] = useState({});
  const [cargandoDetallePerfilId, setCargandoDetallePerfilId] = useState(null);
  const [errorDetallePerfilId, setErrorDetallePerfilId] = useState({});
  // Filtro activas/inactivas dentro de "Mis intereses" y "No me interesa"
  // (2026-08-13, pedido de Gonzalo): desde que esas dos pestañas dejaron de
  // filtrar por oferta.estado en el backend, pueden convivir ofertas
  // activas e inactivas (mientras el alumno no las mueva a "Históricas", o
  // hasta que pasen 30 días) — este filtro, 100% del lado del cliente,
  // permite diferenciarlas. Se resetea a 'todas' al cambiar de pestaña.
  // Filtro de características, reutilizado en las 4 pestañas — ver
  // claude/diseno-filtros-alumno.md §1. Un solo estado compartido: cada
  // pestaña lo aplica sobre su propia lista ya cargada.
  const [filtros, setFiltros] = useState(FILTROS_INICIALES);
  // Desplegable abierto de la barra de filtros: 'filtros' | 'orden' | null. Uno
  // solo a la vez, y se cierra al tocar afuera o con Escape.
  const [desplegable, alternarDesplegable, setDesplegable] = useDesplegable();
  // Orden elegido para las listas de búsquedas — ver ORDEN_OPCIONES/ordenarOfertas.
  const [orden, setOrden] = useState('fecha_desc');

  // CV automático, Fase A (ver claude/diseno-cv-automatico.md §1.5): el
  // alumno sube un PDF, la IA sugiere campos, y se prellenan sobre el
  // formulario de "Editar perfil" — nada se guarda solo, el alumno revisa
  // y confirma con el botón "Guardar" de siempre.
  const [errorCV, setErrorCV] = useState('');
  const [resultadoCV, setResultadoCV] = useState(null); // { procesado, error, completados: [...] }
  // Cambio de archivo del CV desde "Editar perfil" (2026-09-19): el archivo se
  // sube al elegirlo, pero lo que la IA sugiere queda guardado acá hasta que el
  // alumno apriete "Actualizar información con nuevo CV cargado".
  const [subiendoCambioCV, setSubiendoCambioCV] = useState(false);
  const [errorCambioCV, setErrorCambioCV] = useState('');
  const [cvNuevoPendiente, setCvNuevoPendiente] = useState(null); // { procesado, error, sugeridos }
  const [visorCVAlumno, setVisorCVAlumno] = useState(null); // { url } (blob:) del PDF en el visor

  // Certificados de habilidades/idiomas (pedido de Gonzalo, 2026-08-13, ver
  // claude/roadmap-pendientes.md "Verificación de idiomas/habilidades vía
  // certificados"): a diferencia del CV, acá puede haber varios a la vez —
  // se suben/borran uno por uno, sin pasar por el formulario de edición.
  // Desde el 2026-09-28 la carga vive dentro de Habilidades e Idiomas (una por
  // sección), así que el estado va por tipo: 'habilidad' | 'idioma'.
  const [subiendoCertificado, setSubiendoCertificado] = useState(null);
  const [tituloCertificadoForm, setTituloCertificadoForm] = useState({ habilidad: '', idioma: '' });
  const [errorCertificados, setErrorCertificados] = useState(null); // { tipo, mensaje }
  const [subiendoConstancia, setSubiendoConstancia] = useState(false);
  const [errorConstancia, setErrorConstancia] = useState('');
  const [tipoDocumentoVerif, setTipoDocumentoVerif] = useState('titulo');
  const [borrandoCertificadoId, setBorrandoCertificadoId] = useState(null);

  // Foto de perfil subida desde "Editar perfil" (es la misma que usa el CV
  // generado y la que ve la empresa).
  const [subiendoFotoCV, setSubiendoFotoCV] = useState(false);
  const [errorFotoCV, setErrorFotoCV] = useState('');


  // Chat con empresas (2026-08-13, ver claude/diseno-chat-empresa-alumno.md).
  // Solo la empresa puede iniciar una conversación (botón "Contactar" en el
  // detalle del candidato, del lado de PanelEmpresa.js) — acá el alumno
  // únicamente ve las conversaciones que ya le escribieron y puede
  // responder, no puede arrancar una nueva de cero.
  const [conversacionesChat, setConversacionesChat] = useState([]);
  const [bandejaCargada, setBandejaCargada] = useState(false);
  const [conversacionChatAbiertaId, setConversacionChatAbiertaId] = useState(null);
  const volverDeHilo = useHiloMovil(Boolean(conversacionChatAbiertaId), () => setConversacionChatAbiertaId(null));
  const [mensajesChat, setMensajesChat] = useState([]);
  const [cargandoMensajesChat, setCargandoMensajesChat] = useState(false);
  const [textoNuevoMensajeChat, setTextoNuevoMensajeChat] = useState('');
  const [enviandoMensajeChat, setEnviandoMensajeChat] = useState(false);
  // Modal de perfil de la empresa, se abre al apretar su nombre dentro del
  // hilo de chat (2026-08-13, pedido de Gonzalo). null = cerrado.
  const [modalPerfilEmpresa, setModalPerfilEmpresa] = useState(null);

  // Bloqueo, reporte y borrado de mensajes (2026-08-23, "Sugerencias
  // adicionales" del roadmap) — ver el mismo bloque en PanelEmpresa.js para
  // el detalle de cada uno.
  const [actualizandoBloqueoChat, setActualizandoBloqueoChat] = useState(false);
  const [modalReporteChat, setModalReporteChat] = useState(null);
  // Menú de "..." del header del hilo (rediseño 2026-09-21) — ver el mismo
  // bloque en PanelEmpresa.js.

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      window.location.href = '/ingresar';
      return;
    }
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    const token = localStorage.getItem('token');
    const headers = { Authorization: `Bearer ${token}` };

    // Perfil y búsquedas a la vez; el panel aparece apenas llega el perfil.
    const pedirPerfil = (async () => {
      try {
        const resAlumno = await fetch(`${API_URL}/alumnos/mi-perfil`, { headers });
        if (resAlumno.ok) setAlumno(await resAlumno.json());
      } catch (err) {
        setError('Error al cargar datos');
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();

    const pedirOfertas = (async () => {
      try {
        const resOfertas = await fetch(`${API_URL}/alumnos/mis-ofertas`, { headers });
        if (resOfertas.ok) {
          const dataOfertas = await resOfertas.json();
          setOfertas(dataOfertas.ofertas || []);
          setError('');
        } else {
          const dataError = await resOfertas.json().catch(() => null);
          setOfertas([]);
          setError(dataError?.detail || 'No se pudieron cargar las búsquedas.');
        }
      } catch (err) {
        setError('Error al cargar datos');
        console.error(err);
      } finally {
        setOfertasCargadas(true);
      }
    })();

    await Promise.all([pedirPerfil, pedirOfertas]);
  };

  // Bandeja de "Mensajes": se consulta apenas se entra a la app (para poder
  // mostrar el badge de no leídos en la pestaña aunque el alumno esté
  // parado en otra) y, mientras la pestaña "mensajes" está abierta, cada 8s
  // — mismo criterio de polling simple (sin websockets) que el resto del
  // proyecto usa para "lo que no tiene scheduler real" (ver
  // roadmap-pendientes.md).
  // 2026-08-23 ("Sugerencias adicionales" del roadmap, optimización elegida
  // en vez de migrar a websockets): los dos intervalos de abajo se saltean
  // por completo mientras `document.hidden` es true (la pestaña del
  // navegador no está activa/visible) — no tiene sentido gastar pedidos de
  // red refrescando algo que nadie está mirando. Al volver a la pestaña
  // ("visibilitychange") se dispara un refresco inmediato, en vez de
  // esperar al próximo tick.
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    cargarConversacionesChat();
    const intervaloBandeja = setInterval(() => {
      if (!document.hidden) cargarConversacionesChat();
    }, 8000);
    const alVolverVisible = () => {
      if (!document.hidden) cargarConversacionesChat();
    };
    document.addEventListener('visibilitychange', alVolverVisible);
    return () => {
      clearInterval(intervaloBandeja);
      document.removeEventListener('visibilitychange', alVolverVisible);
    };
  }, []);

  useEffect(() => {
    if (vista !== 'mensajes' || !conversacionChatAbiertaId) return;
    cargarMensajesChat(conversacionChatAbiertaId);
    const intervaloHilo = setInterval(() => {
      if (!document.hidden) cargarMensajesChat(conversacionChatAbiertaId);
    }, 4000);
    const alVolverVisible = () => {
      if (!document.hidden) cargarMensajesChat(conversacionChatAbiertaId);
    };
    document.addEventListener('visibilitychange', alVolverVisible);
    return () => {
      clearInterval(intervaloHilo);
      document.removeEventListener('visibilitychange', alVolverVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, conversacionChatAbiertaId]);

  const cargarConversacionesChat = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) { setConversacionesChat(await res.json()); setBandejaCargada(true); }
    } catch (err) {
      console.error(err);
    }
  };

  const cargarMensajesChat = async (conversacionId, mostrarCargando) => {
    const token = localStorage.getItem('token');
    if (mostrarCargando) setCargandoMensajesChat(true);
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones/${conversacionId}/mensajes${mostrarCargando ? '?abrir=true' : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setMensajesChat(await res.json());
        // Abrir/refrescar el hilo marca leídos server-side — se refresca
        // también la bandeja para que el contador baje sin esperar el
        // próximo tick de los 8s.
        cargarConversacionesChat();
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (mostrarCargando) setCargandoMensajesChat(false);
    }
  };

  const abrirConversacionChat = (conversacionId) => {
    setConversacionChatAbiertaId(conversacionId);
    setMensajesChat([]);
    cargarMensajesChat(conversacionId, true);
  };

  // ?conversacion=<id> (Ronda 70): link de una notificación o de un mail
  // ("Responder"). Abre ese hilo y saca el parámetro de la URL.
  const conversacionDeUrl = searchParams.get('conversacion');
  useEffect(() => {
    if (!conversacionDeUrl) return;
    setModalPerfilEmpresa(null);
    abrirConversacionChat(Number(conversacionDeUrl));
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('conversacion');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversacionDeUrl]);


  // Perfil de la empresa al apretar su nombre dentro del hilo abierto — ver
  // GET /chat/alumno/empresa/{id}/perfil en app/routers/chat.py (solo
  // funciona si esa empresa ya te contactó, que siempre es el caso acá
  // porque el link solo aparece dentro de un hilo ya abierto).
  const abrirPerfilEmpresaChat = async (empresaId) => {
    setModalPerfilEmpresa({ cargando: true, error: '', datos: null });
    setOfertaDetallePerfilAbiertaId(null);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/alumno/empresa/${empresaId}/perfil`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setModalPerfilEmpresa({ cargando: false, error: '', datos: data });
      } else {
        setModalPerfilEmpresa({ cargando: false, error: extraerMensajeError(data), datos: null });
      }
    } catch (err) {
      console.error(err);
      setModalPerfilEmpresa({ cargando: false, error: ERROR_CONEXION, datos: null });
    }
  };

  // Refresca solo "ofertas_activas" del perfil de empresa abierto (si hay
  // uno) después de "Me interesa"/"No me interesa"/"Editar motivo" desde
  // ahí (2026-09-14, pedido de Gonzalo: sumar esos botones también en esa
  // vista) — sin esto, el botón quedaba desactualizado (seguía mostrando
  // "Me interesa" después de haberlo tocado) hasta cerrar y reabrir el
  // perfil, porque handleAplicar/handleDescartar/handleEditarMotivoDescarte
  // solo refrescan las 4 pestañas de ofertas, no este modal aparte. Mismo
  // endpoint sin importar si el perfil se abrió desde el chat o desde
  // "Explorar empresas" (abrirPerfilEmpresaDirecto) — los dos dejan
  // `datos.id` con el id de la empresa.
  const refrescarOfertasModalPerfilEmpresa = async () => {
    const empresaId = modalPerfilEmpresa?.datos?.id;
    if (!empresaId) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/alumno/empresa/${empresaId}/perfil`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setModalPerfilEmpresa((prev) => (prev ? { ...prev, datos: data } : prev));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const cerrarPerfilEmpresaChat = () => {
    setModalPerfilEmpresa(null);
    // Limpia el detalle de oferta que hubiera quedado expandido dentro del
    // perfil (ver toggleDetalleOfertaPerfil) para que no aparezca abierto
    // de nuevo si se entra a otro perfil de empresa después.
    setOfertaDetallePerfilAbiertaId(null);
  };

  // Abrir el mismo modal de perfil de empresa, pero desde "Explorar
  // empresas" — ahí ya tenemos los datos completos en memoria (vinieron de
  // GET /alumnos/empresas), así que no hace falta otro pedido al servidor.
  const abrirPerfilEmpresaDirecto = (empresaDatos) => {
    setModalPerfilEmpresa({ cargando: false, error: '', datos: empresaDatos });
    setOfertaDetallePerfilAbiertaId(null);
  };

  // `extra` (Ronda 81): { responde_a_id, cita } si es una respuesta, ver PantallaMensajes.js.
  const enviarMensajeChatAlumno = async (e, extra = {}) => {
    e.preventDefault();
    const texto = textoNuevoMensajeChat.trim();
    if (!texto || !conversacionChatAbiertaId) return;
    const token = localStorage.getItem('token');
    setEnviandoMensajeChat(true);
    // Burbuja optimista (rediseño 2026-09-21, "doble tilde de WhatsApp") —
    // ver el comentario largo de la función equivalente en PanelEmpresa.js.
    const idTemp = `temp-${Date.now()}`;
    setTextoNuevoMensajeChat('');
    setMensajesChat((prev) => [...prev, {
      id: idTemp, contenido: texto, es_propio: true, eliminado: false, leido: false,
      archivo_url: null, fecha_envio: new Date().toISOString(), _pendiente: true,
      responde_a: extra.cita || null,
    }]);
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones/${conversacionChatAbiertaId}/mensajes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contenido: texto, responde_a_id: extra.responde_a_id || null }),
      });
      if (res.ok) {
        await cargarMensajesChat(conversacionChatAbiertaId);
      } else {
        setMensajesChat((prev) => prev.filter((m) => m.id !== idTemp));
        setTextoNuevoMensajeChat(texto);
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || 'No se pudo enviar el mensaje.');
      }
    } catch (err) {
      console.error(err);
      setMensajesChat((prev) => prev.filter((m) => m.id !== idTemp));
      setTextoNuevoMensajeChat(texto);
      avisarError(ERROR_CONEXION);
    } finally {
      setEnviandoMensajeChat(false);
    }
  };

  const descargarAdjuntoMensajeAlumno = async (mensajeId, nombreOriginal) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(
        `${API_URL}/chat/alumno/conversaciones/${conversacionChatAbiertaId}/mensajes/${mensajeId}/adjunto`,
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

  // Bloqueo mutuo (2026-08-23) — ver el comentario largo de la función
  // equivalente en PanelEmpresa.js.
  // Reabrir una conversación que se cerró con "Ya no sigo en este proceso"
  // (Ronda 75; ya no se puede cerrar una nueva desde el 2026-11-23).
  const [cerrandoChat, setCerrandoChat] = useState(false);
  const accionCierreChat = async (accion, cuerpo) => {
    setCerrandoChat(true);
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones/${conversacionChatAbiertaId}/${accion}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setConversacionesChat((prev) => prev.map((c) => (c.id === data.id ? data : c)));
        cargarMensajesChat(conversacionChatAbiertaId, false);
      } else avisarError(data.detail || 'No se pudo actualizar la conversación.');
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setCerrandoChat(false);
    }
  };

  // ¿Sigue buscando? (Ronda 75): si no, las empresas dejan de verlo en sus listas.
  const cambiarEstadoBusqueda = async (estado) => {
    const anterior = alumno?.estado_busqueda;
    setAlumno((prev) => ({ ...prev, estado_busqueda: estado }));
    try {
      const res = await fetch(`${API_URL}/alumnos/estado-busqueda`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado }),
      });
      if (!res.ok) throw new Error('error');
    } catch (err) {
      console.error(err);
      setAlumno((prev) => ({ ...prev, estado_busqueda: anterior }));
      avisarError('No se pudo guardar el cambio.');
    }
  };

  // "Marcar como no leído": es personal, la otra parte sigue viendo que se
  // leyó. Primero se cierra el hilo, porque tenerlo abierto es estar leyéndolo.
  const marcarNoLeidaChat = async () => {
    const id = conversacionChatAbiertaId;
    if (!id) return;
    volverDeHilo();
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones/${id}/marcar-no-leida`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) {
        const data = await res.json();
        setConversacionesChat((prev) => prev.map((c) => (c.id === data.id ? data : c)));
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Bloquear pregunta antes con el cartel común (2026-11-23); desbloquear no.
  const [confirmarBloqueoChat, setConfirmarBloqueoChat] = useState(false);
  const alternarBloqueoConversacionAlumno = async (confirmado = false) => {
    if (!conversacionChatAbiertaId || !conversacionChatAbierta) return;
    const accion = conversacionChatAbierta.bloqueada ? 'desbloquear' : 'bloquear';
    if (accion === 'bloquear' && confirmado !== true) {
      setConfirmarBloqueoChat(true);
      return;
    }
    const token = localStorage.getItem('token');
    setActualizandoBloqueoChat(true);
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones/${conversacionChatAbiertaId}/${accion}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const actualizada = await res.json();
        setConversacionesChat((prev) => prev.map((c) => (c.id === actualizada.id ? actualizada : c)));
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(data.detail || 'No se pudo actualizar el bloqueo de la conversación.');
      }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoBloqueoChat(false);
    }
  };

  // Reportar abre ReportarConversacion.js (2026-11-23), que envía el reporte
  // y, si se elige, bloquea la conversación.
  const abrirModalReporteChat = () => setModalReporteChat(true);
  const cerrarModalReporteChat = () => setModalReporteChat(null);

  // Borrar un mensaje propio, "para ambos" (2026-08-23) — ver el comentario
  // largo de la función equivalente en PanelEmpresa.js.
  const eliminarMensajeChatAlumno = async (mensajeId) => {
    if (!conversacionChatAbiertaId) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/alumno/conversaciones/${conversacionChatAbiertaId}/mensajes/${mensajeId}`, {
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

  const totalNoLeidosChatAlumno = conversacionesChat.reduce((acc, c) => acc + (c.no_leidos || (c.marcada_no_leida ? 1 : 0)), 0);
  // Datos (nombre, empresa_id, etc.) de la conversación con el hilo abierto
  // — se usa para el header del hilo (nombre clickeable -> abre el perfil).
  const conversacionChatAbierta = conversacionesChat.find((c) => c.id === conversacionChatAbiertaId) || null;

  // Las pendientes son las que el rookee todavía no respondió: las demás
  // vienen de /mis-intereses y /no-me-interesan.
  const listaPendientes = ofertas.filter((o) => o.estado_interaccion !== 'interesado' && o.estado_interaccion !== 'descartado');

  // La tarjeta se va a la derecha con un halo verde (aplicó) o a la izquierda
  // con uno rojo (no le interesa); la duración sale de --t-salida. Devuelve
  // false si no había ninguna a la vista, como cuando la acción viene del
  // perfil de una empresa. En Activas la tarjeta sale de su grupo y aparece en
  // el otro cuando se recargan las listas.
  const animarSalida = async (ids, direccion) => {
    const nuevas = {};
    ids.forEach((id) => {
      const fila = document.getElementById(`oferta-${id}`)?.closest('.oferta-card-fila');
      if (fila) nuevas[id] = { direccion, alto: fila.offsetHeight };
    });
    if (Object.keys(nuevas).length === 0) return false;
    setSalidas((prev) => ({ ...prev, ...nuevas }));
    await new Promise((listo) => setTimeout(listo, segundosToken('--t-salida') * 1000));
    return true;
  };

  // Deslizar hace lo mismo que el botón de ese lado: si la tarjeta no tiene el
  // botón (ya aplicó, ya la descartó), no se mueve para ese lado.
  const accionesSwipe = (o, id) => {
    const aplico = estaInteresado(o);
    const descarto = esInteraccionDescartada(o);
    return {
      onDerecha: aplico ? null : () => (descarto ? abrirModalReconsiderar(id, o.carta_presentacion_modo, o.preguntas_aplicar) : abrirModalCarta(o)),
      onIzquierda: descarto ? null : () => abrirModalDescarte(id, aplico),
    };
  };

  const propsFilaOferta = (id, oferta, activa) => ({
    className: `oferta-card-fila ${modoSeleccion ? 'modo-seleccion' : ''}${salidas[id] ? ` saliendo saliendo-${salidas[id].direccion}` : ''}`,
    style: salidas[id] ? { '--alto-fila': `${salidas[id].alto}px` } : undefined,
    ...(activa && !modoSeleccion && !salidas[id] ? gestosSwipe(accionesSwipe(oferta, id)) : {}),
  });

  // Los botones según lo que ya respondió, para las listas que mezclan estados
  // ("Activas" y las ofertas del perfil de una empresa). Una descartada no
  // tiene botón de motivo: se edita con el lápiz al lado del chip.
  const renderAccionesOferta = (o) => {
    const yaInteresado = o.estado_interaccion === 'interesado';
    const yaDescartado = o.estado_interaccion === 'descartado';
    return (
      <>
        {!yaDescartado && (
          <button
            type="button"
            onClick={() => abrirModalDescarte(o.id, yaInteresado)}
            className="btn-secundario-outline btn-chico"
            disabled={descartandoId === o.id}
          >
            {descartandoId === o.id ? 'Enviando...' : yaInteresado ? 'Ya no me interesa' : 'No me interesa'}
          </button>
        )}
        {!yaInteresado && (
          <button
            type="button"
            onClick={() => (yaDescartado ? abrirModalReconsiderar(o.id, o.carta_presentacion_modo, o.preguntas_aplicar) : abrirModalCarta(o))}
            className={`${yaDescartado ? 'btn-secundario-outline' : 'btn-primario'} btn-chico`}
            disabled={aplicandoId === o.id}
          >
            {aplicandoId === o.id ? 'Enviando...' : 'Aplicar'}
          </button>
        )}
      </>
    );
  };

  // Aplicadas y descartadas, sin mostrar "Cargando" (la lista ya está en pantalla).
  const recargarRespondidas = () => {
    cargarIntereses(true);
    cargarNoInteresan(true);
  };

  // Después de responder: anima la salida, saca la oferta de su grupo y
  // recarga las listas para que aparezca en el otro.
  const sacarOfertasRespondidas = async (ids, estado) => {
    await animarSalida(ids, estado === 'interesado' ? 'derecha' : 'izquierda');
    setOfertas((prev) => prev.map((o) => (ids.includes(o.id) ? { ...o, estado_interaccion: estado } : o)));
    if (estado === 'interesado') setNoMeInteresan((prev) => prev.filter((i) => !ids.includes(i.oferta_id)));
    else setIntereses((prev) => prev.filter((i) => !ids.includes(i.oferta_id)));
    setSeleccionadas((prev) => prev.filter((id) => !ids.includes(id)));
    setSalidas((prev) => {
      const resto = { ...prev };
      ids.forEach((id) => { delete resto[id]; });
      return resto;
    });
    if (vista === 'ofertas') recargarRespondidas();
    cargarDatos();
    refrescarOfertasModalPerfilEmpresa();
  };

  const handleAplicar = async (ofertaId, comentarioReconsideracion, cartaPresentacion, comoConocioEmpresa, motivoInteres, respuestasPreguntas) => {
    const token = localStorage.getItem('token');
    setAplicandoId(ofertaId);

    try {
      const res = await fetch(`${API_URL}/alumnos/ofertas/${ofertaId}/interes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        // comentario_reconsideracion solo tiene sentido cuando esto viene de
        // "Me interesa después de todo" (reconsiderar un descarte previo);
        // en un "Me interesa" normal simplemente viaja en null.
        // carta_presentacion solo viaja si la oferta la pedía (optativa u
        // obligatoria) — ver modalCarta/modalReconsiderar más abajo. Si la
        // oferta la pide como obligatoria, el backend rechaza la request
        // igual si viene vacía (doble chequeo, no solo del lado cliente).
        // como_conocio_empresa (2026-09-13, pedido de Gonzalo) — ver
        // COMO_CONOCIO_OPCIONES más abajo; se pregunta tanto en modalCarta
        // (un "Me interesa" nuevo) como en modalReconsiderar ("Me interesa
        // después de todo", segunda vuelta del mismo pedido).
        body: JSON.stringify({
          comentario_reconsideracion: comentarioReconsideracion || null,
          carta_presentacion: cartaPresentacion || null,
          como_conocio_empresa: comoConocioEmpresa || null,
          motivo_interes: motivoInteres || null,
          respuestas_preguntas: respuestasPreguntas && Object.keys(respuestasPreguntas).length > 0 ? respuestasPreguntas : null,
        }),
      });

      if (res.ok) {
        await sacarOfertasRespondidas([ofertaId], 'interesado');
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(extraerMensajeError(data));
        // Si el rechazo fue porque la oferta ya se cerró (la empresa la dio
        // de baja después de que el alumno cargó la lista), refrescamos para
        // que el badge "cerrada" y la nota reemplacen al botón.
        if (vista === 'ofertas') recargarRespondidas();
      }
    } catch (err) {
      avisarError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setAplicandoId(null);
    }
  };

  const cargarIntereses = async (silencioso = false) => {
    if (!silencioso) setCargandoIntereses(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/mis-intereses`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setIntereses(data.intereses || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCargandoIntereses(false);
    }
  };

  const cargarNoInteresan = async (silencioso = false) => {
    if (!silencioso) setCargandoNoInteresan(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/no-me-interesan`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setNoMeInteresan(data.descartes || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCargandoNoInteresan(false);
    }
  };

  // Pestaña "Cerradas": las que respondió y la empresa cerró o cubrió.
  const cargarHistoricas = async (silencioso = false) => {
    if (!silencioso) setCargandoHistoricas(true);
    setErrorHistoricas('');
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/historicas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setHistoricas(data.historicas || []);
      } else {
        const data = await res.json().catch(() => null);
        setErrorHistoricas(extraerMensajeError(data));
      }
    } catch (err) {
      setErrorHistoricas(ERROR_CONEXION);
      console.error(err);
    } finally {
      setCargandoHistoricas(false);
    }
  };

  // Listado de empresas verificadas para "Explorar empresas" — ver
  // GET /alumnos/empresas en app/routers/alumnos.py. Se trae una vez por
  // apertura de pestaña y se filtra en el cliente (ExplorarEmpresas.js),
  // mismo patrón que el resto de los filtros del panel.
  const cargarEmpresas = async () => {
    setCargandoEmpresas(true);
    setErrorEmpresas('');
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/empresas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setEmpresas(data || []);
      } else {
        const data = await res.json().catch(() => null);
        setErrorEmpresas(extraerMensajeError(data));
      }
    } catch (err) {
      setErrorEmpresas(ERROR_CONEXION);
      console.error(err);
    } finally {
      setCargandoEmpresas(false);
    }
  };

  // Sube (o reemplaza) la foto de perfil — mismo patrón blob que
  // manejarSeleccionCertificado, sin abrir ningún formulario después.
  const manejarSeleccionFotoCV = async (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    setSubiendoFotoCV(true);
    setErrorFotoCV('');
    const token = localStorage.getItem('token');
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    try {
      const res = await fetch(`${API_URL}/alumnos/foto`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: cuerpo,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorFotoCV(data.detail || 'No se pudo subir la foto.');
        return;
      }
      await recargarPerfil();
    } catch (err) {
      setErrorFotoCV(ERROR_CONEXION);
    } finally {
      setSubiendoFotoCV(false);
    }
  };

  // Mantiene ?vista= en la URL sincronizado con cualquier cambio de `vista`
  // posterior al montaje inicial (ver useState de arriba). Historial del
  // navegador (2026-09-20, pedido de Gonzalo: "atrás" no volvía a la sección
  // anterior): cada cambio de vista agrega una entrada (push), salvo que la
  // URL no tuviera una vista válida todavía (carga inicial) — ahí se
  // reemplaza para no dejar una entrada vacía. La otra mitad es el efecto
  // que sigue a cambiarVista: al volver/avanzar, `vista` sigue a la URL.
  useEffect(() => {
    if (vistaDeUrl === vista) return;
    // Una vista vieja (?vista=intereses) se reemplaza por la nueva sin sumar
    // una entrada al historial ni cerrar el detalle.
    const alias = normalizarVista(vistaDeUrl) === vista;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('vista', vista);
      // El detalle abierto es de la pestaña que se deja.
      if (!alias) next.delete('detalle');
      return next;
    }, { replace: alias || !vistasValidas.includes(vistaDeUrl) });
    detalleConPushRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista]);

  // Cambios sin guardar (Mi CV, una sección de Mi Perfil, el interés
  // automático): salir pregunta con el cartel común de salidaSinGuardar.js y,
  // si elige salir, se vuelve a llamar a cambiarVista. Devuelve false si se
  // quedó (lo usa el efecto de atrás/adelante para volver la URL).
  const cambiarVista = (vistaPedida) => {
    const nuevaVista = normalizarVista(vistaPedida);
    if ((nuevaVista !== vista || configInteres) && hayCambiosSinGuardar()) {
      pedirSalida(() => cambiarVista(vistaPedida));
      return false;
    }
    setVista(nuevaVista);
    setAvisoOferta('');
    // Bug (2026-08-27, reportado por Gonzalo): si estabas viendo el perfil
    // completo de una empresa (abierto desde "Explorar empresas" o desde el
    // nombre de la empresa en una oferta/chat) y apretabas otra sección del
    // sidebar, la pantalla no cambiaba — `modalPerfilEmpresa` se sigue
    // renderizando por encima de `vista` sin importar cuál sea. Cerrarlo acá
    // asegura que cualquier navegación del sidebar salga de esa pantalla.
    setModalPerfilEmpresa(null);
    setOfertaDetallePerfilAbiertaId(null);
    // La selección en bloque es propia de cada pestaña — se limpia al
    // cambiar de vista para no arrastrar ids seleccionados que ni siquiera
    // se ven en la pestaña nueva.
    setSeleccionadas([]);
    setModoSeleccion(false);
    setDesplegable(null);
    setConfigInteres(false);
    cargarDatosDeVista(nuevaVista);
  };

  // Las dos pestañas de Búsquedas cargan las tres listas: las dos muestran
  // cuántas hay en cada una.
  const cargarDatosDeVista = (v) => {
    if (v === 'ofertas' || v === 'historicas') {
      cargarIntereses(v !== 'ofertas');
      cargarNoInteresan(v !== 'ofertas');
      cargarHistoricas(v !== 'historicas');
    } else if (v === 'mensajes') {
      cargarConversacionesChat();
    } else if (v === 'empresas') {
      cargarEmpresas();
    }
  };

  // Al entrar o recargar la página con ?vista= en la URL no se pasa por
  // cambiarVista, y esa pestaña quedaba vacía hasta volver a entrar desde el menú.
  useEffect(() => {
    cargarDatosDeVista(vista);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Atrás/adelante del navegador: la URL cambió sin pasar por cambiarVista,
  // así que se llama a cambiarVista con la vista de la URL (además de cambiar
  // `vista`, cierra perfiles abiertos y carga los datos de esa pestaña). Solo
  // depende de la URL para no pelearse con el efecto de sincronización cuando
  // el cambio lo origina un click.
  useEffect(() => {
    if (vistasValidas.includes(vistaDeUrl) && normalizarVista(vistaDeUrl) !== vista) {
      // Si el rookee eligió quedarse en "Mi CV" (cambios sin guardar), la
      // URL vuelve a "Mi CV".
      if (cambiarVista(vistaDeUrl) === false) {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('vista', vista);
          return next;
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistaDeUrl]);

  // ?oferta=<id>: link de una notificación o de un mail. El backend dice en qué
  // pestaña está esa oferta; se va ahí con su detalle abierto y sin filtros que
  // la oculten, y el parámetro sale de la URL.
  const ofertaDeUrl = searchParams.get('oferta');
  useEffect(() => {
    if (!ofertaDeUrl) return undefined;
    let cancelado = false;
    const id = Number(ofertaDeUrl);
    (async () => {
      let destino = null;
      try {
        const res = await fetch(`${API_URL}/alumnos/ofertas/${id}/seccion`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        });
        if (res.ok) destino = (await res.json()).vista;
      } catch (err) {
        console.error(err);
      }
      if (cancelado) return;
      if (destino === 'no-interesan') setDescartadasAbiertas(true);
      destino = destino && normalizarVista(destino);
      setModalPerfilEmpresa(null);
      setAvisoOferta(destino ? '' : 'No pudimos abrir esa búsqueda: puede que ya no esté disponible.');
      if (destino) {
        limpiarFiltros();
        setConfigInteres(false);
        setOfertaAEnfocar({ id, vista: destino });
        // Si la pestaña no cambia, nadie recarga la lista y la oferta puede ser
        // más nueva que lo que ya está cargado.
        if (destino === 'ofertas') cargarDatos();
        if (destino === vista) cargarDatosDeVista(destino);
      }
      detalleConPushRef.current = false;
      setSearchParams(destino ? { vista: destino, detalle: String(id) } : { vista }, { replace: true });
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofertaDeUrl]);

  // Lleva hasta la tarjeta apenas está dibujada. Sin dependencias a propósito:
  // aparece cuando termina de cargar la lista de la pestaña, sea cual sea.
  useEffect(() => {
    if (!ofertaAEnfocar || ofertaAEnfocar.vista !== vista) return;
    const tarjeta = document.getElementById(`oferta-${ofertaAEnfocar.id}`);
    if (!tarjeta) return;
    tarjeta.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setOfertaAEnfocar(null);
  });

  // esCambioDeOpinion = true cuando el alumno ya había marcado "me interesa"
  // y ahora se está bajando (título del modal: "¿Qué cambió?"). false cuando
  // es la primera vez que descarta la oferta (título: "¿Por qué no te
  // interesa?"). Hay que elegir al menos un motivo (ver confirmarModalDescarte);
  // cerrar el modal cancela del todo la acción.
  const abrirModalDescarte = (ofertaId, esCambioDeOpinion) => {
    setModalDescarte({ modo: 'individual', ofertaId, esCambioDeOpinion, motivos: [], comentario: '' });
    setErrorModalDescarte('');
  };

  // Descarte en bloque (ver claude/diseno-filtros-alumno.md §2): al abrir,
  // pre-tilda las categorías del motivo que correspondan a los filtros de
  // característica activos en ese momento — el alumno puede ajustarlas
  // antes de confirmar. Los filtros de empresa/carrera/universidad no
  // tienen categoría de motivo asociada, no pre-tildan nada.
  const abrirModalDescarteBloque = () => {
    const precarga = [];
    if (filtros.sueldoMinimo !== '') precarga.push('sueldo');
    if (filtros.provincias.length > 0) precarga.push('ubicacion');
    if (filtros.modalidades.length > 0) precarga.push('presencialidad');
    if (filtros.tiposPuesto.length > 0) precarga.push('tipo_puesto');
    if (filtros.franjas.length > 0) precarga.push('horario');
    if (filtros.areas.length > 0) precarga.push('area');
    if (filtros.duraciones.length > 0) precarga.push('duracion');
    setModalDescarte({ modo: 'bloque', ofertaIds: [...seleccionadas], motivos: precarga, comentario: '' });
    setErrorModalDescarte('');
  };

  // Editar el motivo de una oferta ya descartada (pestañas "No me interesa"
  // e "Históricas"): pre-carga las categorías tildadas a partir del string
  // guardado ("sueldo,horario") y el comentario libre actual.
  const abrirModalEditarMotivo = (item) => {
    const precarga = item.motivo_descarte
      ? item.motivo_descarte.split(',').map((v) => v.trim()).filter(Boolean)
      : [];
    setModalDescarte({ modo: 'editar', ofertaId: item.oferta_id, motivos: precarga, comentario: item.comentario_descarte || '' });
    setErrorModalDescarte('');
  };

  const cerrarModalDescarte = () => {
    setModalDescarte(null);
    setErrorModalDescarte('');
  };

  // "No mostrarme más búsquedas full-time" (2026-11-23): solo para una
  // búsqueda suelta y si al rookee le queda otro tipo de puesto que buscar.
  const tipoParaDejar = (ofertaId) => {
    const tipo = cabeceraDe(ofertaId)?.tipo;
    const busca = tiposQueBusca(alumno);
    return tipo && busca.includes(tipo) && busca.length > 1 ? tipo : null;
  };

  const dejarDeVerTipo = async (tipo) => {
    try {
      const res = await fetch(`${API_URL}/alumnos/tipos-puesto/dejar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ tipo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { avisarError(extraerMensajeError(data)); return; }
      setAlumno((prev) => (prev ? { ...prev, tipos_puesto_preferidos: data.tipos_puesto_preferidos } : prev));
      setAvisoOferta(`Listo: ya no vas a ver ${textoDejarDeVer(tipo)}. Lo podés cambiar en Mi Perfil.`);
      cargarDatos();
    } catch (err) {
      avisarError(ERROR_CONEXION);
      console.error(err);
    }
  };

  // El cartel ya exige al menos un motivo; el comentario es opcional.
  const confirmarModalDescarte = ({ motivos, comentario, dejarDeVer }) => {
    if (!modalDescarte) return;
    if (dejarDeVer && modalDescarte.modo !== 'bloque') {
      const tipo = tipoParaDejar(modalDescarte.ofertaId);
      if (tipo) dejarDeVerTipo(tipo);
    }
    // Los motivos se unen con coma en un solo string (formato de siempre de motivo_descarte).
    const motivo = motivos.length > 0 ? motivos.join(',') : null;
    const texto = comentario || null;
    if (modalDescarte.modo === 'bloque') {
      // No cerramos el cartel acá: handleDescarteMasivo lo cierra solo si
      // sale bien. Si falla, queda abierto con el error y lo elegido.
      handleDescarteMasivo(modalDescarte.ofertaIds, motivo, texto);
      return;
    }
    if (modalDescarte.modo === 'editar') {
      handleEditarMotivoDescarte(modalDescarte.ofertaId, motivo, texto);
      cerrarModalDescarte();
      return;
    }
    handleDescartar(modalDescarte.ofertaId, motivo, texto);
    cerrarModalDescarte();
  };

  const abrirModalReconsiderar = (ofertaId, cartaModo, preguntas) => {
    setModalReconsiderar({ ofertaId, cartaModo, preguntas: preguntas || [] });
  };
  const cerrarModalReconsiderar = () => setModalReconsiderar(null);

  // Lo que devuelve CartelAplicar: el cartel ya validó lo obligatorio.
  const aplicarConRespuestas = (ofertaId, r) => {
    handleAplicar(ofertaId, r.comentario || null, r.carta || null, r.como || null, r.motivos.length > 0 ? r.motivos.join(',') : null, r.respuestas);
  };
  const confirmarModalReconsiderar = (r) => {
    if (!modalReconsiderar) return;
    aplicarConRespuestas(modalReconsiderar.ofertaId, r);
    cerrarModalReconsiderar();
  };

  // Aplicar a una búsqueda nueva (no viene de reconsiderar un descarte).
  // Editar una carta ya cargada se hace inline en el detalle de la oferta
  // ("Tu carta de presentación", guardarCartaInline).
  const abrirModalCarta = (oferta) => {
    setModalCarta({ ofertaId: oferta.id, cartaModo: oferta.carta_presentacion_modo, preguntas: oferta.preguntas_aplicar || [] });
  };
  const cerrarModalCarta = () => setModalCarta(null);

  // Devuelve true/false según haya salido bien — el editor inline de "Tu
  // carta de presentación" lo usa para saber si puede cerrarse.
  const handleGuardarCarta = async (ofertaId, cartaPresentacion) => {
    const token = localStorage.getItem('token');
    setGuardandoCartaId(ofertaId);
    try {
      const res = await fetch(`${API_URL}/alumnos/ofertas/${ofertaId}/carta-presentacion`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ carta_presentacion: cartaPresentacion || null }),
      });
      if (res.ok) {
        if (vista === 'ofertas') { cargarDatos(); cargarIntereses(true); }
        return true;
      }
      const data = await res.json().catch(() => ({}));
      avisarError(extraerMensajeError(data));
      return false;
    } catch (err) {
      avisarError(ERROR_CONEXION);
      console.error(err);
      return false;
    } finally {
      setGuardandoCartaId(null);
    }
  };

  // Guarda la carta que se está editando inline en el detalle de la oferta
  // y cierra el editor si salió bien (si falló, se deja abierto con lo que
  // el alumno ya escribió para que no lo pierda).
  const guardarCartaInline = async (ofertaId) => {
    const ok = await handleGuardarCarta(ofertaId, cartaEditandoTexto.trim() || null);
    if (ok) setCartaEditandoId(null);
  };

  const confirmarModalCarta = (r) => {
    if (!modalCarta) return;
    aplicarConRespuestas(modalCarta.ofertaId, r);
    cerrarModalCarta();
  };

  // Título, empresa y logo de una búsqueda, para el encabezado de los carteles.
  const cabeceraDe = (ofertaId) => {
    const listas = [ofertas, intereses, noMeInteresan, historicas, modalPerfilEmpresa?.datos?.ofertas_activas || []];
    for (const lista of listas) {
      const o = (lista || []).find((x) => (x.oferta_id ?? x.id) === ofertaId);
      if (o) return { titulo: o.titulo, empresa: o.nombre_empresa, logo: o.logo_empresa ? `${API_URL}${o.logo_empresa}` : null, tipo: o.tipo_puesto || 'pasantia' };
    }
    return null;
  };

  const handleDescartar = async (ofertaId, motivoDescarte, comentarioDescarte) => {
    const token = localStorage.getItem('token');
    setDescartandoId(ofertaId);

    try {
      const res = await fetch(`${API_URL}/alumnos/ofertas/${ofertaId}/descarte`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          motivo_descarte: motivoDescarte || null,
          comentario: comentarioDescarte || null,
        }),
      });

      if (res.ok) {
        await sacarOfertasRespondidas([ofertaId], 'descartado');
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(extraerMensajeError(data));
        if (vista === 'ofertas') recargarRespondidas();
      }
    } catch (err) {
      avisarError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setDescartandoId(null);
    }
  };

  // Descarte en bloque (ver claude/diseno-filtros-alumno.md §2). A diferencia
  // del resto de las acciones de este panel, si falla NO cerramos el modal
  // ni limpiamos la selección — el alumno puede reintentar (ej. si alguna
  // oferta dejó de estar activa justo en el medio, 400/404).
  const handleDescarteMasivo = async (ofertaIds, motivoDescarte, comentario) => {
    const token = localStorage.getItem('token');
    setDescartandoMasivo(true);
    setErrorModalDescarte('');
    try {
      const res = await fetch(`${API_URL}/alumnos/ofertas/descarte-masivo`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ oferta_ids: ofertaIds, motivo_descarte: motivoDescarte, comentario }),
      });

      if (res.ok) {
        setSeleccionadas([]);
        cerrarModalDescarte();
        await sacarOfertasRespondidas(ofertaIds, 'descartado');
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorModalDescarte(extraerMensajeError(data));
      }
    } catch (err) {
      setErrorModalDescarte(ERROR_CONEXION);
      console.error(err);
    } finally {
      setDescartandoMasivo(false);
    }
  };

  // Editar el motivo de una oferta YA descartada (pestañas "No me interesa"
  // e "Históricas"), sin re-disparar el flujo de descarte normal.
  const handleEditarMotivoDescarte = async (ofertaId, motivoDescarte, comentario) => {
    const token = localStorage.getItem('token');
    setEditandoMotivoId(ofertaId);
    try {
      const res = await fetch(`${API_URL}/alumnos/ofertas/${ofertaId}/motivo-descarte`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ motivo_descarte: motivoDescarte, comentario }),
      });

      if (res.ok) {
        // vista === 'ofertas' (pedido de Gonzalo, 2026-09-14: sumar "Editar
        // motivo" también en "Ofertas disponibles") — sin este refresco, la
        // próxima vez que se abriera el modal ahí precargaba el motivo/
        // comentario viejo, no el recién editado.
        if (vista === 'ofertas') { cargarDatos(); cargarNoInteresan(true); }
        if (vista === 'historicas') cargarHistoricas(true);
        refrescarOfertasModalPerfilEmpresa();
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(extraerMensajeError(data));
      }
    } catch (err) {
      avisarError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setEditandoMotivoId(null);
    }
  };


  // Orden aplicado sobre la lista ya filtrada de cada pestaña — ver
  // ORDEN_OPCIONES. No muta la lista que recibe.
  const ordenarOfertas = (lista) => {
    const copia = [...lista];
    switch (orden) {
      case 'fecha_asc':
        return copia.sort((a, b) => new Date(a.fecha_publicacion || 0) - new Date(b.fecha_publicacion || 0));
      case 'matcheabilidad_desc':
        return copia.sort((a, b) => (b.matcheabilidad ?? -1) - (a.matcheabilidad ?? -1));
      case 'remuneracion_desc':
        return copia.sort((a, b) => (remuneracionDeReferencia(b) ?? -1) - (remuneracionDeReferencia(a) ?? -1));
      case 'alfabetico_asc':
        return copia.sort((a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es'));
      case 'fecha_desc':
      default:
        return copia.sort((a, b) => new Date(b.fecha_publicacion || 0) - new Date(a.fecha_publicacion || 0));
    }
  };

  // Opciones dinámicas del filtro de características, calculadas a partir de
  // los valores distintos presentes en la lista de la pestaña activa (no se
  // hardcodean provincias/áreas) — ver claude/diseno-filtros-alumno.md §1.
  // `provincias` (nombre de la clave interna, sin cambiar por no arrastrar
  // el rename a los otros ~8 lugares que la usan) en realidad ahora guarda
  // ubicaciones completas (localidad + provincia, o "Remoto"), no solo la
  // provincia — pedido de Gonzalo, 2026-09-13: el filtro "Ubicación" tiene
  // que tener en cuenta la localidad también, no solo la provincia.
  const obtenerOpcionesFiltro = (lista) => {
    const provincias = new Set();
    const areas = new Set();
    const empresas = new Set();
    const duraciones = new Set();
    lista.forEach((o) => {
      const ubicacion = formatUbicacion(o);
      if (ubicacion) provincias.add(ubicacion);
      // Un programa tiene las áreas de sus perfiles (Ronda 91); "Rota entre
      // áreas" no es una opción del filtro: pasa con cualquiera.
      areasDeOferta(o).forEach((a) => { if (a !== AREA_ROTATIVA) areas.add(a); });
      if (o.nombre_empresa) empresas.add(o.nombre_empresa);
      if (o.duracion_meses) duraciones.add(o.duracion_meses);
    });
    return {
      provincias: [...provincias].sort(),
      areas: [...areas].sort(),
      empresas: [...empresas].sort(),
      duraciones: [...duraciones].sort((x, y) => x - y),
    };
  };

  // Combina las opciones tildadas dentro de una misma característica con OR,
  // y las distintas características entre sí con AND.
  // Lista vacía por los filtros (entre ellos, "Interés automático").
  const renderSinCoincidencias = () => {
    if (filtros.interesAuto.length === 0) return <p>Ninguna búsqueda coincide con los filtros elegidos.</p>;
    if (!alumno?.interes_auto_activo) {
      return (
        <p>
          Activá el interés automático para que se marquen las búsquedas que cumplen tus condiciones.{' '}
          <button type="button" className="link-btn" onClick={() => { setOfertaDetalleAbiertaId(null); setConfigInteres(true); }}>Configurarlo</button>
        </p>
      );
    }
    return <p>Ninguna búsqueda cumple tus condiciones del interés automático con los filtros elegidos.</p>;
  };

  const ofertaPasaFiltros = (o) => {
    if (filtros.interesAuto.length > 0 && !o.interes_automatico) return false;
    if (
      filtros.sueldoMinimo !== '' &&
      (remuneracionMaximaPosible(o) == null || remuneracionMaximaPosible(o) < Number(filtros.sueldoMinimo))
    ) {
      return false;
    }
    if (filtros.provincias.length > 0 && !filtros.provincias.includes(formatUbicacion(o))) return false;
    if (filtros.modalidades.length > 0 && !filtros.modalidades.includes(o.modalidad)) return false;
    if (filtros.franjas.length > 0 && !filtros.franjas.includes(o.franja_horaria_trabajo)) return false;
    if (filtros.areas.length > 0) {
      const areas = areasDeOferta(o);
      if (!areas.includes(AREA_ROTATIVA) && !areas.some((a) => filtros.areas.includes(a))) return false;
    }
    if (filtros.duraciones.length > 0 && !filtros.duraciones.includes(o.duracion_meses)) return false;
    if (filtros.tiposPuesto.length > 0 && !filtros.tiposPuesto.includes(o.tipo_puesto || 'pasantia')) return false;
    if (filtros.empresas.length > 0 && !filtros.empresas.includes(o.nombre_empresa)) return false;
    return true;
  };

  const contarFiltrosActivos = () => {
    let n = 0;
    if (filtros.sueldoMinimo !== '') n++;
    if (filtros.provincias.length > 0) n++;
    if (filtros.modalidades.length > 0) n++;
    if (filtros.franjas.length > 0) n++;
    if (filtros.areas.length > 0) n++;
    if (filtros.duraciones.length > 0) n++;
    if (filtros.tiposPuesto.length > 0) n++;
    if (filtros.empresas.length > 0) n++;
    if (filtros.interesAuto.length > 0) n++;
    return n;
  };

  const toggleFiltroValor = (campo, valor) => {
    setFiltros((prev) => {
      const actual = prev[campo];
      const nuevo = actual.includes(valor) ? actual.filter((v) => v !== valor) : [...actual, valor];
      return { ...prev, [campo]: nuevo };
    });
  };

  const limpiarFiltros = () => setFiltros(FILTROS_INICIALES);

  // Motivo de descarte legible ("sueldo,horario" → "Asignación estímulo,
  // Horario / franja"). Un valor no reconocido (dato viejo) se muestra tal
  // cual, sin romper.
  const formatMotivoDescarte = (motivo) => {
    if (!motivo) return null;
    return motivo
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => MOTIVOS_DESCARTE.find((m) => m.value === v)?.label || v)
      .join(', ');
  };

  // Motivo de un descarte (2026-11-12): va en el mismo chip ("No te interesa
  // · Ubicación"), con el comentario como tooltip y un lápiz al lado para
  // editarlo. Antes era una caja con ícono de alerta y después una línea aparte.
  const textoMotivoDescarte = (o) => {
    const motivos = formatMotivoDescarte(o.motivo_descarte);
    return motivos ? motivos.split(', ').join(' · ') : '';
  };

  const botonEditarMotivo = (o) => {
    const ofertaId = o.oferta_id ?? o.id;
    return (
      <button
        type="button"
        className="tarjeta-chip-editar"
        onClick={() => abrirModalEditarMotivo({ oferta_id: ofertaId, motivo_descarte: o.motivo_descarte, comentario_descarte: o.comentario_descarte })}
        disabled={editandoMotivoId === ofertaId}
        title="Editar motivo"
        aria-label="Editar motivo"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-pencil" /></svg>
      </button>
    );
  };

  const MODALIDAD_LABELS = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };
  const FRANJA_LABELS = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche', FLEXIBLE: 'Flexible' };

  const formatModalidad = (m) => MODALIDAD_LABELS[m] || m;

  const formatFranja = (f) => FRANJA_LABELS[f] || f;

  const formatGenero = etiquetaGenero;

  // Pretensión salarial del rookee (la remuneración de las ofertas usa
  // formatRemuneracion de remuneracion.js).
  const formatSueldo = (monto) =>
    monto ? `$${Number(monto).toLocaleString('es-AR')} / mes` : 'A convenir';

  const formatUbicacion = (oferta) => {
    if (oferta.modalidad === 'remoto' && !oferta.localidad_trabajo) return 'Remoto';
    const partes = partesUbicacion(oferta.localidad_trabajo, oferta.provincia_trabajo);
    return partes.length ? partes.join(', ') : 'No especificada';
  };

  const formatUbicacionAlumno = (a) => {
    const partes = partesUbicacion(a?.localidad, a?.provincia);
    return partes.length ? partes.join(', ') : '—';
  };

  const formatFranjasAlumno = (a) => {
    const franjas = a?.franjas_disponibles;
    if (!franjas || franjas.length === 0) return '—';
    return franjas.map(formatFranja).join(', ');
  };

  const formatModalidadesAlumno = (a) => {
    const modalidades = a?.modalidades_disponibles;
    if (!modalidades || modalidades.length === 0) return '—';
    return modalidades.map(formatModalidad).join(', ');
  };

  // Todas las fechas de la plataforma van como dd/mm/aaaa (ver formatoFecha.js).
  const formatFecha = (fechaISO) => formatFechaDMA(fechaISO) || 'A definir';

  const formatFechaCorta = (fechaISO) => formatFechaDMA(fechaISO);

  // Info "extra" de una oferta que la empresa completó de forma opcional. Se muestra
  // solo si la empresa la pidió, para no saturar la tarjeta con campos vacíos.
  // Nota: el chip de matcheabilidad se había ocultado acá (ver
  // claude/diseno-filtros-alumno.md §0.4 y §5) porque el alumno podría inferir
  // cómo varía modificando su propio perfil — Gonzalo pidió volver atrás con
  // ese cambio (2026-08-13) y que el alumno vuelva a poder verla. El backend
  // nunca dejó de mandar `matcheabilidad`/`matcheabilidad_explicacion`, así
  // que alcanza con volver a renderizarlas acá.
  const toggleDetalleOferta = (id) => setOfertaDetalleAbiertaId(ofertaDetalleAbiertaId === id ? null : id);

  // Ver arriba (ofertaDetallePerfilAbiertaId) — mismo patrón que
  // toggleDetalleOferta, pero para las ofertas dentro de "Ver perfil
  // completo" de una empresa, que necesitan buscar el detalle completo la
  // primera vez que se abren.
  const toggleDetalleOfertaPerfil = async (ofertaId) => {
    if (ofertaDetallePerfilAbiertaId === ofertaId) {
      setOfertaDetallePerfilAbiertaId(null);
      return;
    }
    setOfertaDetallePerfilAbiertaId(ofertaId);
    if (ofertaDetallePerfilCache[ofertaId]) return;
    setCargandoDetallePerfilId(ofertaId);
    setErrorDetallePerfilId((prev) => ({ ...prev, [ofertaId]: '' }));
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/mis-ofertas/${ofertaId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setOfertaDetallePerfilCache((prev) => ({ ...prev, [ofertaId]: data }));
      } else {
        setErrorDetallePerfilId((prev) => ({ ...prev, [ofertaId]: extraerMensajeError(data) }));
      }
    } catch (err) {
      console.error(err);
      setErrorDetallePerfilId((prev) => ({ ...prev, [ofertaId]: ERROR_CONEXION }));
    } finally {
      setCargandoDetallePerfilId(null);
    }
  };

  // Cada pestaña expone el estado de interés con un campo distinto
  // (estado_interaccion en "Ofertas", fecha_interes en "Mis intereses",
  // tipo_interaccion/fecha_descarte en "No me interesa"/"Históricas") — ver
  // claude/diseno-filtros-alumno.md, pedido de Gonzalo del 2026-08-13.
  const esInteraccionDescartada = (o) => o.estado_interaccion === 'descartado' || o.tipo_interaccion === 'descartado' || !!o.fecha_descarte;
  const estaInteresado = (o) => o.estado_interaccion === 'interesado' || o.tipo_interaccion === 'interesado' || !!o.fecha_interes;

  // Lo que dice el chip de la tarjeta (2026-11-06): aparece solo si aporta algo,
  // "Activa" no se muestra porque es el caso normal de estas listas. Mediación y
  // postulación se suman al "Te interesa".
  // `sinMotivo`: en las filas (FilaBusqueda.js) la columna de estado es
  // angosta y el motivo no entraba (2026-11-23, pedido de Gonzalo): el chip
  // dice solo "No te interesa" y el motivo va en el tooltip.
  // Tooltip del chip de una aplicación sin novedades (revisión de textos,
  // 2026-11-23): si la empresa no muestra el avance, "Aplicación enviada"
  // puede no cambiar nunca y leerse como que nadie la miró.
  const tituloEnviada = (o, activa) => (
    activa && estaInteresado(o) && !o.estado_mediacion && (!o.estado_postulacion || o.estado_postulacion === 'enviada')
      ? 'Te avisamos cuando la empresa te escriba o cierre la búsqueda.'
      : undefined
  );

  const chipOferta = (o, activa, sinMotivo = false) => {
    const partes = [];
    if (!activa && o.estado_oferta) partes.push(ESTADO_OFERTA_HISTORICA_LABELS[o.estado_oferta] || o.estado_oferta);
    if (esInteraccionDescartada(o)) {
      const motivo = sinMotivo ? '' : textoMotivoDescarte(o);
      partes.push(motivo ? `No te interesa · ${motivo}` : 'No te interesa');
    }
    else if (estaInteresado(o)) {
      const detalle = POSTULACION_LABELS[o.estado_postulacion] || MEDIACION_LABELS[o.estado_mediacion];
      partes.push(detalle || 'Aplicaste');
    } else if (o.interes_automatico) {
      // Una sola marca: "Interés automático" solo si todavía no respondió.
      partes.push('Interés automático');
    }
    return partes.join(' · ') || null;
  };

  // Una sola tarjeta para todas las pestañas (componente TarjetaOferta); solo
  // cambian las acciones y lo que va entre la descripción y el pie (`extra`).
  // `opciones.abierta/onToggle/detalle` son para el perfil de empresa, que trae
  // el detalle aparte y lo despliega adentro de la tarjeta. En el resto de las
  // listas "Ver detalle" abre el panel lateral (DetalleBusqueda.js): la tarjeta
  // abierta deja en `detalleRef` lo que ese panel necesita (se dibuja después,
  // en el mismo render, a continuación de <main>).
  const renderTarjetaOferta = (o, opciones = {}) => {
    const id = opciones.id ?? o.id ?? o.oferta_id;
    const {
      activa = o.activa, acciones, extra, chip = chipOferta(o, activa),
      chipTenue = esInteraccionDescartada(o) || !activa,
      mostrarEmpresa = true, empresaClickeable = true,
    } = opciones;
    const enLinea = opciones.abierta !== undefined;
    const abierta = enLinea ? opciones.abierta : ofertaDetalleAbiertaId === id;
    const onToggle = opciones.onToggle || (() => toggleDetalleOferta(id));
    const logo = mostrarEmpresa ? (o.logo_empresa ? (
      <img src={`${API_URL}${o.logo_empresa}`} alt="" className="oferta-empresa-logo" />
    ) : (
      <span className="oferta-empresa-logo-placeholder" aria-hidden="true">{(o.nombre_empresa || '?').charAt(0).toUpperCase()}</span>
    )) : null;
    const onVerEmpresa = empresaClickeable && o.empresa_id ? () => abrirPerfilEmpresaChat(o.empresa_id) : null;
    const descartada = esInteraccionDescartada(o);
    if (abierta && !enLinea) {
      // El panel no repite lo que ya muestra la tarjeta (fecha, chip, sueldo y
      // datos, 2026-11-12): solo título, empresa, gauge y el cuerpo.
      // El panel lleva sus propias acciones (2026-11-23): en la lista solo las
      // pendientes tienen botones; "Ya no me interesa" y volver a aplicar a
      // una descartada se hacen desde el panel.
      detalleRef.current = { o, id, activa, acciones: opciones.accionesPanel ?? acciones, logo, onVerEmpresa, pendiente: !!opciones.pendiente };
    }
    if (opciones.fila) {
      // Búsquedas del rookee en filas (2026-11-23, FilaBusqueda.js).
      const programa = o.es_programa && Array.isArray(o.perfiles) ? etiquetaProgramaRookee(o.perfiles) : null;
      const modalidad = o.modalidad === 'hibrido'
        ? (o.esquema_hibrido ? `Híbrido ${o.esquema_hibrido}` : 'Híbrido')
        : formatModalidadCorta(o);
      return (
        <FilaBusqueda
          key={id}
          domId={`oferta-${id}`}
          titulo={o.titulo}
          nombreEmpresa={mostrarEmpresa ? o.nombre_empresa : null}
          logo={logo}
          onVerEmpresa={onVerEmpresa}
          lugar={[programa, formatUbicacion(o)].filter(Boolean).join(' · ')}
          sueldo={formatRemuneracion(o)}
          horario={[formatHorasCorto(o), modalidad].filter(Boolean).join(' · ')}
          chip={opciones.chip !== undefined ? chip : chipOferta(o, activa, true)}
          chipTenue={chipTenue}
          chipTitulo={descartada ? [
            textoMotivoDescarte(o) && `Motivo: ${textoMotivoDescarte(o).split(' · ').join(', ').toLowerCase()}`,
            o.comentario_descarte && `Tu comentario: "${o.comentario_descarte}"`,
          ].filter(Boolean).join('. ') || undefined : tituloEnviada(o, activa)}
          chipAccion={descartada ? botonEditarMotivo(o) : null}
          gauge={o.matcheabilidad != null ? <MatchGauge value={o.matcheabilidad} size={40} /> : null}
          acciones={acciones}
          pendiente={!!opciones.pendiente}
          tenue={!!opciones.tenue}
          seleccionada={abierta}
          onAbrir={modoSeleccion ? undefined : onToggle}
        />
      );
    }
    return (
      <TarjetaOferta
        key={id}
        domId={`oferta-${id}`}
        titulo={o.titulo}
        nombreEmpresa={mostrarEmpresa ? o.nombre_empresa : null}
        logo={logo}
        onVerEmpresa={onVerEmpresa}
        gauge={o.matcheabilidad != null ? <MatchGauge value={o.matcheabilidad} size={54} /> : null}
        destacado={formatRemuneracion(o)}
        // Sin fecha de publicación ni tipo de puesto (2026-11-19): van en el
        // detalle. Solo horas, modalidad corta y ubicación (un puesto virtual
        // sin localidad no repite "Remoto").
        datos={[
          o.es_programa && Array.isArray(o.perfiles) && etiquetaProgramaRookee(o.perfiles),
          formatHorasCorto(o),
          formatModalidadCorta(o),
          o.modalidad === 'remoto' && !o.localidad_trabajo ? null : formatUbicacion(o),
        ].filter(Boolean)}
        descripcion={o.descripcion}
        chip={chip}
        chipTenue={chipTenue}
        chipTitulo={descartada && o.comentario_descarte ? `Tu comentario: "${o.comentario_descarte}"` : tituloEnviada(o, activa)}
        chipAccion={descartada ? botonEditarMotivo(o) : null}
        abierta={abierta}
        seleccionada={abierta && !enLinea}
        onToggleDetalle={onToggle}
        abrirConClick={!modoSeleccion}
        acciones={acciones}
        extra={extra}
        detalle={enLinea ? opciones.detalle : null}
      />
    );
  };

  // Lo que más y lo que menos suma de la matcheabilidad, para el resumen de
  // una línea del bloque plegado.
  const resumenMatch = (detalle) => {
    const conPuntaje = (detalle || []).filter((d) => d.score != null && d.peso_efectivo);
    if (conPuntaje.length < 2) return '';
    const ordenados = [...conPuntaje].sort((a, b) => b.score - a.score);
    const mas = ordenados[0];
    const menos = ordenados[ordenados.length - 1];
    if (mas.score === menos.score) return '';
    return `Lo que más suma: ${mas.nombre.toLowerCase()}. Lo que menos: ${menos.nombre.toLowerCase()}.`;
  };

  // Cuerpo del detalle de una búsqueda: lo arma DetalleOfertaCuerpo.js
  // (rediseño 2026-11-23: ficha de condiciones arriba, una sola columna y
  // requisitos con tilde si el perfil los cumple). Acá se suman las partes que
  // dependen del estado del panel: perfiles de un programa, por qué matchea
  // (plegado) y la carta. Lo usan el panel lateral, las ofertas del perfil de
  // una empresa, Inicio y el modo match. La empresa ya está en el encabezado.
  // `conDescripcion`: el panel la muestra; en las tarjetas la descripción ya
  // está arriba.
  const renderDetalleOferta = (o, { conDescripcion = false } = {}) => {
    // El id de la oferta viene con nombre distinto según la pestaña ("id" en
    // "Pendientes", "oferta_id" en las otras) — hace falta acá para la
    // edición inline de la carta de presentación (guardarCartaInline).
    const ofertaId = o.id ?? o.oferta_id;
    const hayDesglose = o.matcheabilidad_detalle?.length > 0;
    const hayMatch = o.matcheabilidad != null && (hayDesglose || !!o.matcheabilidad_explicacion);
    const resumen = hayDesglose ? resumenMatch(o.matcheabilidad_detalle) : '';
    const cartaModo = o.carta_presentacion_modo && o.carta_presentacion_modo !== 'no_incluida' ? o.carta_presentacion_modo : null;
    // Programa de pasantías (Ronda 89): el rookee ve todos los perfiles; su
    // matcheabilidad es la del perfil donde más matchea.
    const perfilesPrograma = o.es_programa && Array.isArray(o.perfiles) ? o.perfiles : null;
    const mejorPerfil = perfilesPrograma
      ? perfilesPrograma.filter((p) => p.compatible && p.matcheabilidad != null).sort((a, b) => b.matcheabilidad - a.matcheabilidad)[0]
      : null;

    const programa = perfilesPrograma ? (
      <section className="dof-sec detalle-programa">
        <h3 className="dof-titulo">{perfilesPrograma.length === 1 ? 'El perfil' : 'Perfiles del programa'}</h3>
        <p className="dof-nota">
          Aplicás una sola vez: la empresa te tiene en cuenta en cada perfil para el que cumplís los requisitos.
        </p>
        <div className="detalle-programa-perfiles">
          {perfilesPrograma.map((p) => (
            <div key={p.id} className={`detalle-programa-perfil${p.compatible ? ' compatible' : ''}`}>
              <div className="detalle-programa-perfil-cabecera">
                <strong>{p.nombre}</strong>
                {p.area === AREA_ROTATIVA && <span className="detalle-programa-cupo">Rota entre áreas</span>}
                {p.cupo > 1 && <span className="detalle-programa-cupo">{p.cupo} lugares</span>}
                <span className="detalle-programa-estado">
                  {p.compatible
                    ? (p.matcheabilidad != null ? `Matcheás un ${Math.round(p.matcheabilidad)}%` : 'Cumplís los requisitos')
                    : 'No cumplís todos los requisitos'}
                </span>
              </div>
              {p.tareas && <p className="dof-texto"><strong>Qué vas a hacer:</strong> {p.tareas}</p>}
              {p.prompt_perfil_buscado && <p className="dof-texto">{p.prompt_perfil_buscado}</p>}
              <ListaRequisitos
                idBase={`perfil-${p.id}`}
                alumnoCarrera={alumno?.carrera}
                requisitos={armarRequisitos({
                  carreras_aceptadas: p.carreras, porcentaje_minimo_materias: p.porcentaje_minimo_materias,
                  promedio_minimo: p.promedio_minimo, anio_carrera_minimo: p.anio_carrera_minimo,
                }, alumno)}
              />
            </div>
          ))}
        </div>
      </section>
    ) : null;

    const match = hayMatch ? (
      <div className={`detalle-match${matchDetalleAbierto ? ' abierto' : ''}`}>
        <button
          type="button"
          className="detalle-match-boton"
          aria-expanded={matchDetalleAbierto}
          onClick={() => setMatchDetalleAbierto((v) => !v)}
        >
          <span className="detalle-match-textos">
            <strong>Por qué matcheás un {Math.round(o.matcheabilidad)}%{mejorPerfil && perfilesPrograma.length > 1 ? ` en ${mejorPerfil.nombre}` : ''}</strong>
            {resumen && <span className="detalle-match-resumen">{resumen}</span>}
          </span>
          <span className="detalle-match-ver">
            {matchDetalleAbierto ? 'Ocultar' : 'Ver los criterios'}
            <span className="detalle-match-flecha" aria-hidden="true">▾</span>
          </span>
        </button>
        <Plegable abierto={matchDetalleAbierto} interiorClassName="detalle-match-cuerpo">
          {hayDesglose ? (
            <DesgloseMatcheabilidad detalle={o.matcheabilidad_detalle} score={o.matcheabilidad} publicacion="oferta" />
          ) : (
            <ExplicacionMatcheabilidad texto={o.matcheabilidad_explicacion} />
          )}
        </Plegable>
      </div>
    ) : null;

    const carta = (cartaModo || o.carta_presentacion) ? (
      <>
        {cartaModo && (
          <p className="dof-nota">
            {cartaModo === 'obligatoria' ? 'Obligatoria para poder aplicar.' : 'Optativa: podés incluirla si querés.'}
          </p>
        )}
        {(o.carta_presentacion || (estaInteresado(o) && cartaModo)) && (
          cartaEditandoId === ofertaId ? (
            <div className="carta-presentacion-editor">
              <textarea
                className="carta-presentacion-textarea"
                value={cartaEditandoTexto}
                onChange={(e) => setCartaEditandoTexto(e.target.value)}
                rows={4}
                maxLength={3000}
                autoFocus
                aria-label="Tu carta de presentación"
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
              />
              <div className="carta-presentacion-editor-acciones">
                <button
                  type="button"
                  className="btn-primario btn-chico"
                  onClick={() => guardarCartaInline(ofertaId)}
                  disabled={guardandoCartaId === ofertaId}
                >
                  {guardandoCartaId === ofertaId ? 'Guardando...' : 'Guardar cambios'}
                </button>
                <button
                  type="button"
                  className="btn-secundario-outline btn-chico"
                  onClick={() => setCartaEditandoId(null)}
                  disabled={guardandoCartaId === ofertaId}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="dof-texto">{o.carta_presentacion || 'Todavía no cargaste una carta de presentación.'}</p>
              {estaInteresado(o) && cartaModo && (
                <button
                  type="button"
                  className="btn-secundario-outline btn-chico detalle-oferta-rookee-editar"
                  onClick={() => { setCartaEditandoId(ofertaId); setCartaEditandoTexto(o.carta_presentacion || ''); }}
                >
                  <svg className="icon-inline" aria-hidden="true"><use href="#i-pencil" /></svg>Editar
                </button>
              )}
            </>
          )
        )}
      </>
    ) : null;

    return (
      <DetalleOfertaCuerpo
        o={o}
        alumno={alumno}
        conDescripcion={conDescripcion}
        programa={programa}
        match={match}
        carta={carta}
      />
    );
  };

  const handleLogout = () => pedirSalida(() => {
    limpiarSesion();
    window.location.href = '/ingresar';
  });

  // `overridesCV` (opcional): campos que la IA sugirió a partir de un CV
  // subido, para superponer sobre los valores actuales del alumno — ver
  // manejarSeleccionCV más abajo. Ojo si se cambia el onClick del botón
  // "Editar perfil": tiene que seguir llamando a esta función SIN pasarle
  // el evento del click (`() => iniciarEdicionPerfil()`), porque un
  // SyntheticEvent acá adentro se spread-earía sobre formPerfil.
  const iniciarEdicionPerfil = (overridesCV = {}) => {
    const nacionalidadConocida = NACIONALIDADES_DISPONIBLES.includes(alumno.nacionalidad);
    // La carrera sugerida por la IA (o la ya guardada) puede no calzar
    // exacto con CARRERAS_DISPONIBLES (typos del CV, carreras nuevas que
    // el alumno cursa en otra universidad, etc.) — mismo patrón "Otra" que
    // ya usan nacionalidad/código de área/localidad más abajo.
    const carreraSugerida = overridesCV.carrera !== undefined ? overridesCV.carrera : alumno.carrera;
    const carreraConocida = CARRERAS_DISPONIBLES.includes(carreraSugerida);
    // Mismo patrón "Otra" para universidad (ver claude/roadmap-pendientes.md,
    // pedido de Gonzalo del 2026-08-11: pasa de texto libre a select porque
    // ahora también es un criterio de filtro en las ofertas, y el filtro
    // compara texto exacto).
    const universidadSugerida = overridesCV.universidad !== undefined ? overridesCV.universidad : alumno.universidad;
    const universidadConocida = UNIVERSIDADES_DISPONIBLES.includes(universidadSugerida);
    // experiencias_laborales/educaciones/otras_experiencias_lista: Fase A
    // (parseo de CV) ahora sugiere entradas estructuradas (2026-08-18, ver
    // claude/diseno-cv-automatico.md, sección de entradas estructuradas y
    // su seguimiento "autocompletar correctamente desde un PDF subido") —
    // vienen en el shape de la API (mes/año entero o null), así que hay
    // que pasarlas por los mismos conversores *ApiAForm que usa la carga
    // normal antes de meterlas en el estado del formulario (que usa
    // strings). manejarSeleccionCV más abajo ya se asegura de que estas 3
    // claves solo lleguen acá si la IA encontró al menos una entrada — si
    // no encontró nada, no vienen en overridesCV y se cae al array ya
    // guardado del alumno (mismo criterio que carrera/universidad arriba).
    const {
      carrera: _carreraOverride, universidad: _universidadOverride,
      experiencias_laborales: experienciasLaboralesOverride,
      educaciones: educacionesOverride,
      otras_experiencias_lista: otrasExperienciasListaOverride,
      idiomas_lista: idiomasListaOverride,
      habilidades_lista: habilidadesListaOverride,
      ...restoOverridesCV
    } = overridesCV;
    setFormPerfil({
      fecha_nacimiento: alumno.fecha_nacimiento || '',
      nacionalidadSeleccion: alumno.nacionalidad ? (nacionalidadConocida ? alumno.nacionalidad : 'Otra') : '',
      nacionalidadOtroTexto: alumno.nacionalidad && !nacionalidadConocida ? alumno.nacionalidad : '',
      genero: alumno.genero || '',
      situacion: alumno.situacion || 'estudiante',
      // [] en el backend = todos: en el formulario se muestran todos marcados.
      tipos_puesto_preferidos: alumno.tipos_puesto_preferidos?.length ? alumno.tipos_puesto_preferidos : ['pasantia', 'part_time', 'full_time'],
      porcentaje_materias_aprobadas: alumno.porcentaje_materias_aprobadas ?? 0,
      promedio: alumno.promedio ?? '',
      anio_carrera: alumno.anio_carrera ?? '',
      fecha_egreso_estimada: alumno.fecha_egreso_estimada || '',
      disponible_desde: alumno.disponible_desde || '',
      franjas_disponibles: alumno.franjas_disponibles || [],
      modalidades_disponibles: alumno.modalidades_disponibles || [],
      provincia: alumno.provincia || '',
      localidad: alumno.localidad || '',
      intereses: alumno.intereses || '',
      presentacion_personal: alumno.presentacion_personal || '',
      linkedin_url: alumno.linkedin_url || '',
      portfolio_url: alumno.portfolio_url || '',
      pretension_salarial: alumno.pretension_salarial ?? '',
      // Entradas estructuradas (2026-08-18) — reemplazan a los viejos
      // campos de texto libre experiencia_laboral/otras_experiencias/
      // educacion para la edición (esos 3 quedan sin migrar, ver el
      // comentario largo en Alumno.experiencias_laborales del backend).
      // Si Fase A sugirió entradas nuevas (overrides, ver arriba), esas
      // tienen prioridad sobre lo ya guardado — mismo criterio que
      // carrera/universidad.
      experiencias_laborales: (experienciasLaboralesOverride || alumno.experiencias_laborales || []).map(experienciaApiAForm),
      educaciones: (educacionesOverride || alumno.educaciones || []).map(educacionApiAForm),
      otras_experiencias_lista: (otrasExperienciasListaOverride || alumno.otras_experiencias_lista || []).map(otraExperienciaApiAForm),
      // "Hobbies" (2026-09-18) — sin sugerencia de la IA (no forma parte
      // del parseo de CV), siempre se parte de lo ya guardado.
      hobbies_lista: (alumno.hobbies_lista || []).map(hobbyApiAForm),
      // Idiomas/Habilidades (2026-08-19) — mismo criterio que las tres de
      // arriba: si Fase A sugirió entradas nuevas, tienen prioridad sobre
      // lo ya guardado.
      idiomas_lista: (idiomasListaOverride || alumno.idiomas_lista || []).map(idiomaApiAForm),
      habilidades_lista: (habilidadesListaOverride || alumno.habilidades_lista || []).map(habilidadApiAForm),
      referencias: alumno.referencias || '',
      proyectos_destacados: alumno.proyectos_destacados || '',
      universidadSeleccion: universidadSugerida ? (universidadConocida ? universidadSugerida : OTRA_OPCION) : '',
      universidadOtroTexto: universidadSugerida && !universidadConocida ? universidadSugerida : '',
      carreraSeleccion: carreraSugerida ? (carreraConocida ? carreraSugerida : OTRA_OPCION) : '',
      carreraOtroTexto: carreraSugerida && !carreraConocida ? carreraSugerida : '',
      // Tri-estado: '' = sin especificar (null en la base), 'si'/'no' = el
      // alumno lo cargó explícitamente. La IA nunca sugiere este campo (ver
      // claude/diseno-cv-automatico.md §1.6 — siempre manual, un CV viejo
      // no dice si sigue trabajando ahí hoy).
      trabaja_actualmente: alumno.trabaja_actualmente === true ? 'si' : alumno.trabaja_actualmente === false ? 'no' : '',
      ...restoOverridesCV,
    });
    setErrorPerfil('');
    setEditandoPerfil(true);
  };

  const cancelarEdicionPerfil = () => {
    setEditandoPerfil(false);
    setSeccionEditando(null);
    setCampoFoco(null);
    setFormPerfil(null);
    setErrorPerfil('');
    setResultadoCV(null);
    setErrorCV('');
    setCvNuevoPendiente(null);
    setErrorCambioCV('');
  };

  // Convierte lo que la IA sugirió a partir de un CV en los `overrides` que
  // entiende el formulario de "Editar perfil" + la lista de campos completados.
  // Lo usa completarPerfilConCV ("Completar mi perfil" después de subir un CV:
  // abre el formulario con los datos aplicados o, si ya estaba abierto, los
  // suma sin perder lo que el alumno venía editando).
  const calcularOverridesCV = (sugeridos) => {
    const overrides = {};
    const completados = [];
    for (const [campo, valor] of Object.entries(sugeridos)) {
      // nombre/apellido/email/telefono/provincia/localidad se agregaron a
      // CamposSugeridosCV en la ronda 23 pensando en el registro (ver
      // Registro.js), donde todavía no existe una cuenta con estos datos
      // ya cargados. Acá, en "Editar perfil", los descartamos a
      // propósito: nombre/apellido/email no son parte de este formulario
      // (ActualizarAlumnoInput no los tiene), y provincia/localidad/
      // teléfono no tienen el mismo chequeo "¿está en la lista?" que sí
      // implementamos en Registro.js — mejor que el alumno los revise a
      // mano acá que pisar el <select> con un valor crudo de la IA.
      if (CAMPOS_PERSONALES_CV_IGNORADOS.has(campo)) continue;
      // experiencias_laborales/educaciones/otras_experiencias_lista
      // (2026-08-18) vienen como array — una lista vacía significa "la IA
      // no encontró nada de esto en el PDF", no "encontró una entrada
      // vacía". Tratarla como "sin valor" (igual que null/undefined/'')
      // evita que se pise sin querer lo que el alumno ya tenía cargado
      // en esa sección con una lista en blanco.
      const esListaVacia = Array.isArray(valor) && valor.length === 0;
      if (valor !== null && valor !== undefined && valor !== '' && !esListaVacia) {
        overrides[campo] = valor;
        completados.push(campo);
      }
    }
    // Provincia: se resuelve aparte del loop genérico de arriba (ver
    // CAMPOS_PERSONALES_CV_IGNORADOS) para chequearla contra la lista curada.
    // Localidad es texto libre, así que sí entra por el loop genérico.
    if (sugeridos.provincia) {
      const matchProvincia = PROVINCIAS.find(
        (p) => p.toLowerCase() === sugeridos.provincia.trim().toLowerCase()
      );
      if (matchProvincia) {
        overrides.provincia = matchProvincia;
        completados.push('provincia');
      }
    }
    return { overrides, completados };
  };

  // Aplica `overrides` (salida de calcularOverridesCV) sobre el formulario que
  // ya está abierto, respetando los mismos conversores/patrón "Otra" que
  // iniciarEdicionPerfil — pero sin reconstruirlo desde `alumno`, para no perder
  // cambios sin guardar.
  const aplicarOverridesCVAlForm = (prev, overridesCV) => {
    const {
      carrera, universidad,
      experiencias_laborales: experienciasLaborales, educaciones,
      otras_experiencias_lista: otrasExperienciasLista,
      idiomas_lista: idiomasLista, habilidades_lista: habilidadesLista,
      ...resto
    } = overridesCV;
    const siguiente = { ...prev, ...resto };
    if (carrera !== undefined) {
      const conocida = CARRERAS_DISPONIBLES.includes(carrera);
      siguiente.carreraSeleccion = conocida ? carrera : OTRA_OPCION;
      siguiente.carreraOtroTexto = conocida ? '' : carrera;
    }
    if (universidad !== undefined) {
      const conocida = UNIVERSIDADES_DISPONIBLES.includes(universidad);
      siguiente.universidadSeleccion = conocida ? universidad : OTRA_OPCION;
      siguiente.universidadOtroTexto = conocida ? '' : universidad;
    }
    if (experienciasLaborales) siguiente.experiencias_laborales = experienciasLaborales.map(experienciaApiAForm);
    if (educaciones) siguiente.educaciones = educaciones.map(educacionApiAForm);
    if (otrasExperienciasLista) siguiente.otras_experiencias_lista = otrasExperienciasLista.map(otraExperienciaApiAForm);
    if (idiomasLista) siguiente.idiomas_lista = idiomasLista.map(idiomaApiAForm);
    if (habilidadesLista) siguiente.habilidades_lista = habilidadesLista.map(habilidadApiAForm);
    return siguiente;
  };

  // Descarga de nuevo el CV activo (ronda 23, pedido de Gonzalo: poder ver
  // y volver a descargar el archivo que se subió). GET /alumnos/cv/{id}/
  // descargar requiere sesión, así que no alcanza con un <a href> plano —
  // hay que pedirlo con fetch+Authorization y armar la descarga a mano con
  // un blob.
  const descargarCV = async (archivoCvId, nombreOriginal) => {
    setErrorCV('');
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/cv/${archivoCvId}/descargar`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErrorCV('No se pudo descargar el CV.');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreOriginal || 'cv.pdf';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorCV(ERROR_CONEXION);
    }
  };

  // Cambio de archivo del CV desde "Editar perfil" (2026-09-19, pedido de
  // Gonzalo): sube el PDF nuevo (pasa a ser el CV activo, igual que siempre) pero
  // NO toca el formulario — lo que la IA sugiere queda en cvNuevoPendiente hasta
  // que el alumno apriete "Actualizar información con nuevo CV cargado".
  const manejarCambioCVEdicion = async (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    setSubiendoCambioCV(true);
    setErrorCambioCV('');
    setErrorCV('');
    setCvNuevoPendiente(null);
    const token = localStorage.getItem('token');
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    try {
      const res = await fetch(`${API_URL}/alumnos/cv`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: cuerpo,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorCambioCV(data.detail || 'No se pudo subir el CV.');
        return;
      }
      setCvNuevoPendiente({ procesado: data.procesado, error: data.error, sugeridos: data.campos_sugeridos || {} });
      await recargarPerfil();
    } catch (err) {
      setErrorCambioCV(ERROR_CONEXION);
    } finally {
      setSubiendoCambioCV(false);
    }
  };

  // Visor del CV sobre la pantalla (modal) — mismo pedido con blob que descargarCV.
  const verCVAlumno = async (archivoCvId) => {
    setErrorCV('');
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/cv/${archivoCvId}/descargar`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErrorCV('No se pudo abrir el CV.');
        return;
      }
      const blob = new Blob([await res.blob()], { type: 'application/pdf' });
      setVisorCVAlumno({ url: window.URL.createObjectURL(blob) });
    } catch (err) {
      setErrorCV(ERROR_CONEXION);
    }
  };

  const cerrarVisorCVAlumno = () => {
    if (visorCVAlumno) window.URL.revokeObjectURL(visorCVAlumno.url);
    setVisorCVAlumno(null);
  };

  // Trae de nuevo /alumnos/mi-perfil y actualiza `alumno` en el estado —
  // usado después de subir/borrar un certificado para que la lista se
  // refresque al toque, sin depender de que el alumno guarde el formulario
  // de edición de perfil (que no tiene nada que ver con esto).
  const recargarPerfil = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/mi-perfil`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setAlumno(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  // Certificados de habilidades/idiomas (pedido de Gonzalo, 2026-08-13):
  // subir un PDF nuevo, con un título opcional para identificarlo (ej.
  // "Inglés - First Certificate (FCE)"). A diferencia del CV, no dispara
  // ningún análisis de IA ni prellena el formulario — es solo un respaldo
  // que la empresa puede revisar.
  const manejarSeleccionCertificado = async (e, tipo) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    setSubiendoCertificado(tipo);
    setErrorCertificados(null);
    const token = localStorage.getItem('token');
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    const titulo = tituloCertificadoForm[tipo].trim();
    if (titulo) cuerpo.append('titulo', titulo);
    cuerpo.append('tipo', tipo);
    try {
      const res = await fetch(`${API_URL}/alumnos/certificados`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: cuerpo,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorCertificados({ tipo, mensaje: data.detail || 'No se pudo subir el certificado.' });
        return;
      }
      setTituloCertificadoForm((prev) => ({ ...prev, [tipo]: '' }));
      await recargarPerfil();
    } catch (err) {
      setErrorCertificados({ tipo, mensaje: ERROR_CONEXION });
    } finally {
      setSubiendoCertificado(null);
    }
  };

  // Constancia de alumno regular (2026-09-14): fallback de verificación de
  // estudiante para email personal — mismo patrón que
  // manejarSeleccionCertificado, sin título. Deja la cuenta en
  // PENDIENTE_REVISION, no autoverifica.
  const manejarSeleccionConstancia = async (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    setSubiendoConstancia(true);
    setErrorConstancia('');
    const token = localStorage.getItem('token');
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    // Ronda 65: un graduado sube su título/analítico; el backend lo pasa
    // por la pre-revisión con IA en background.
    cuerpo.append('tipo_documento', esGraduado(alumno) ? tipoDocumentoVerif : 'constancia_alumno_regular');
    try {
      const res = await fetch(`${API_URL}/alumnos/constancia`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: cuerpo,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorConstancia(data.detail || 'No se pudo subir la constancia.');
        return;
      }
      await recargarPerfil();
      // La pre-revisión con IA corre en background: se vuelve a pedir el
      // perfil un rato después para mostrar el resultado.
      setTimeout(recargarPerfil, 12000);
    } catch (err) {
      setErrorConstancia(ERROR_CONEXION);
    } finally {
      setSubiendoConstancia(false);
    }
  };

  // Mismo patrón blob + <a> temporal que descargarCV — el endpoint requiere
  // sesión, no alcanza con un <a href> plano.
  const descargarCertificado = async (certificadoId, nombreOriginal, tipo) => {
    setErrorCertificados(null);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/certificados/${certificadoId}/descargar`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErrorCertificados({ tipo, mensaje: 'No se pudo descargar el certificado.' });
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreOriginal || 'certificado.pdf';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorCertificados({ tipo, mensaje: ERROR_CONEXION });
    }
  };

  // Borrar un certificado pregunta antes con el cartel común (2026-11-23).
  const [certificadoABorrar, setCertificadoABorrar] = useState(null);
  const borrarCertificado = async (certificadoId, tipo) => {
    setCertificadoABorrar(null);
    setBorrandoCertificadoId(certificadoId);
    setErrorCertificados(null);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/alumnos/certificados/${certificadoId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await recargarPerfil();
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorCertificados({ tipo, mensaje: data.detail || 'No se pudo borrar el certificado.' });
      }
    } catch (err) {
      setErrorCertificados({ tipo, mensaje: ERROR_CONEXION });
    } finally {
      setBorrandoCertificadoId(null);
    }
  };

  // Certificados dentro de "Habilidades" / "Idiomas" de Mi Perfil (2026-09-28,
  // pedido de Gonzalo): misma ubicación que esas secciones tienen en el
  // registro y que la empresa ve en el detalle del candidato. Los
  // certificados viejos sin tipo se muestran con las habilidades. Desde el
  // rediseño de Mi Perfil (2026-11-12) el campo para subir uno aparece recién
  // al tocar "+ Agregar un certificado".
  const renderCertificadosSeccion = (tipo) => {
    const lista = (alumno?.certificados || []).filter((c) => (tipo === 'idioma' ? c.tipo === 'idioma' : c.tipo !== 'idioma'));
    const subiendo = subiendoCertificado === tipo;
    const abierto = certificadoAbierto === tipo;
    return (
      <div className="perfil-certificados">
        {lista.length > 0 && (
          <ul className="certificados-lista">
            {lista.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="perfil-link-archivo"
                  onClick={() => descargarCertificado(c.id, c.nombre_original, tipo)}
                >
                  <svg className="icon-inline" aria-hidden="true"><use href="#i-paperclip" /></svg>{c.titulo || c.nombre_original}
                </button>
                <button
                  type="button"
                  className="certificado-borrar-btn"
                  onClick={() => setCertificadoABorrar({ id: c.id, tipo, nombre: c.titulo || c.nombre_original })}
                  disabled={borrandoCertificadoId === c.id}
                  title="Borrar certificado"
                  aria-label="Borrar certificado"
                >
                  {borrandoCertificadoId === c.id ? 'Borrando...' : <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-trash" /></svg>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {abierto ? (
          <div className="certificado-upload-row">
            <input
              type="text"
              aria-label={tipo === 'idioma' ? 'Título del certificado de idioma (opcional)' : 'Título del certificado (opcional)'}
              placeholder={tipo === 'idioma' ? 'Título (opcional, ej: Inglés - First Certificate)' : 'Título (opcional, ej: Excel avanzado - Coursera)'}
              value={tituloCertificadoForm[tipo]}
              onChange={(e) => { const valor = e.target.value; setTituloCertificadoForm((prev) => ({ ...prev, [tipo]: valor })); }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
              className="certificado-titulo-input"
              disabled={subiendo}
            />
            <label className={`cv-upload-btn btn-chico${subiendo ? ' disabled' : ''}`}>
              {subiendo ? 'Subiendo...' : <><svg className="icon-inline" aria-hidden="true"><use href="#i-paperclip" /></svg>Elegir PDF</>}
              <input
                type="file"
                accept="application/pdf"
                onChange={async (e) => { await manejarSeleccionCertificado(e, tipo); setCertificadoAbierto(null); }}
                disabled={subiendo}
                style={{ display: 'none' }}
              />
            </label>
            <button type="button" className="link-btn" onClick={() => setCertificadoAbierto(null)} disabled={subiendo}>Cancelar</button>
          </div>
        ) : (
          <button type="button" className="link-btn mp-agregar-certificado" onClick={() => setCertificadoAbierto(tipo)}>
            + Agregar un certificado
          </button>
        )}
        {errorCertificados?.tipo === tipo && <div className="error-message">{errorCertificados.mensaje}</div>}
      </div>
    );
  };

  // ---------------------------------------------------------------------
  // Mi Perfil (rediseño 2026-11-12, boceto aprobado
  // https://claude.ai/artifact/Ubu5XecDfWbPieka2XZYzo): encabezado como lo ve
  // la empresa, "Completá tu perfil" con lo que falta, y cada sección se
  // edita en el lugar con su propio "Editar". Por detrás sigue siendo un solo
  // formulario (formPerfil) y un solo PUT con todo: las otras secciones
  // viajan con lo que ya estaba guardado.
  // ---------------------------------------------------------------------

  // Abre una sección en edición; `campo` (data-campo del form-group) lleva el
  // foco y el scroll a ese campo — lo usan los "+ Agregar …".
  const abrirEdicionSeccion = (seccion, campo = null) => {
    if (!editandoPerfil) iniciarEdicionPerfil();
    setSeccionEditando(seccion);
    setCampoFoco(campo || `seccion:${seccion}`);
  };

  // Lo que la IA sacó de un CV recién subido se vuelca al formulario recién
  // cuando el rookee lo pide; abre las tres secciones juntas porque el CV
  // puede tocar cualquiera.
  const completarPerfilConCV = () => {
    if (!cvNuevoPendiente) return;
    const { overrides, completados } = calcularOverridesCV(cvNuevoPendiente.sugeridos);
    if (editandoPerfil) setFormPerfil((prev) => aplicarOverridesCVAlForm(prev, overrides));
    else iniciarEdicionPerfil(overrides);
    setSeccionEditando('todas');
    setCampoFoco('seccion:personales');
    setResultadoCV({ procesado: true, error: null, completados });
    setCvNuevoPendiente(null);
  };

  const edadDe = (iso) => {
    if (!iso) return null;
    const [a, m, d] = iso.split('-').map(Number);
    if (!a || !m || !d) return null;
    const hoy = new Date();
    let edad = hoy.getFullYear() - a;
    if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) edad -= 1;
    return edad;
  };

  // Un dato de la ficha. Si no hay valor no se dibuja: lo que falta se ofrece
  // como "+ Agregar …" (renderAgregar), nunca como "—".
  const renderDato = (etiqueta, valor, { full = false } = {}) => {
    if (valor === null || valor === undefined || valor === '' || valor === '—') return null;
    return (
      <div className={`perfil-item${full ? ' perfil-item-full' : ''}`}>
        <span className="perfil-label">{etiqueta}</span>
        <span className="perfil-value">{valor}</span>
      </div>
    );
  };

  const renderAgregar = (texto, seccion, campo) => (
    <button key={campo} type="button" className="mp-agregar" onClick={() => abrirEdicionSeccion(seccion, campo)}>
      + {texto}
    </button>
  );

  const renderFilaAgregar = (botones) => {
    const visibles = botones.filter(Boolean);
    if (visibles.length === 0) return null;
    return <div className="mp-agregar-fila">{visibles}</div>;
  };

  const renderLecturaPersonales = () => (
    <div className="perfil-grid">
      {renderDato('Ubicación', formatUbicacionAlumno(alumno))}
      {renderDato('Tipos de puesto que buscás', formatTiposBuscados(alumno?.tipos_puesto_preferidos, alumno?.situacion))}
      {renderDato('Modalidades disponibles', formatModalidadesAlumno(alumno))}
      {renderDato('Franjas horarias disponibles', formatFranjasAlumno(alumno))}
      {renderDato('Fecha de nacimiento', formatFechaCorta(alumno?.fecha_nacimiento))}
      {renderDato('Nacionalidad', alumno?.nacionalidad)}
      {renderDato('Email', alumno?.email)}
      {alumno?.genero && renderDato(<>Género <span className="mp-solo-vos">· solo lo ves vos</span></>, formatGenero(alumno.genero))}
    </div>
  );

  const renderLecturaEducacion = () => {
    const graduado = esGraduado(alumno);
    const situacion = graduado
      ? 'Profesional'
      : `Estudiante${alumno?.anio_carrera ? ` · ${alumno.anio_carrera}.º año` : ''}`;
    const tieneEducaciones = (alumno?.educaciones || []).length > 0;
    return (
      <>
        <div className="perfil-grid">
          {renderDato('Universidad', alumno?.universidad)}
          {renderDato('Carrera', alumno?.carrera)}
          {renderDato('Situación', situacion)}
          {!graduado && renderDato('Materias aprobadas', (
            <span className="perfil-avance">
              <span className="perfil-avance-barra" aria-hidden="true">
                <span style={{ width: `${Math.min(100, Math.max(0, alumno?.porcentaje_materias_aprobadas || 0))}%` }} />
              </span>
              {alumno?.porcentaje_materias_aprobadas ?? 0}%
            </span>
          ))}
          {renderDato('Promedio', alumno?.promedio != null ? String(alumno.promedio).replace('.', ',') : null)}
          {renderDato('Año de ingreso', alumno?.año_ingreso)}
          {renderDato(graduado ? 'Fecha de finalización' : 'Egreso estimado', graduado ? formatMesAnio(alumno?.fecha_egreso_estimada) : formatFechaCorta(alumno?.fecha_egreso_estimada))}
          {renderDato('Disponible a partir de', formatFechaCorta(alumno?.disponible_desde))}
        </div>
        {tieneEducaciones && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Otra formación</span>
            <ResumenEntradas entradas={alumno.educaciones} tipo="educacion" />
          </div>
        )}
        {renderFilaAgregar([
          alumno?.promedio == null && renderAgregar('Agregar promedio', 'educacion', 'promedio'),
          !graduado && alumno?.anio_carrera == null && renderAgregar('Agregar año de carrera', 'educacion', 'anio_carrera'),
          graduado && !alumno?.fecha_egreso_estimada && renderAgregar('Agregar fecha de finalización', 'educacion', 'fecha_egreso_estimada'),
          !tieneEducaciones && renderAgregar('Agregar otra formación (colegio, cursos…)', 'educacion', 'educaciones'),
        ])}
      </>
    );
  };

  const renderLecturaProfesional = () => {
    const tiene = (lista) => (lista || []).length > 0;
    const certificados = alumno?.certificados || [];
    const hayCertIdioma = certificados.some((c) => c.tipo === 'idioma');
    const hayCertHabilidad = certificados.some((c) => c.tipo !== 'idioma');
    const mostrarHabilidades = tiene(alumno?.habilidades_lista) || hayCertHabilidad;
    const mostrarIdiomas = tiene(alumno?.idiomas_lista) || hayCertIdioma;
    return (
      <>
        <div className="perfil-grid perfil-descripcion">
          {renderDato('Presentación personal', alumno?.presentacion_personal, { full: true })}
          {alumno?.trabaja_actualmente != null && renderDato('¿Trabaja actualmente?', alumno.trabaja_actualmente ? 'Sí' : 'No')}
          {renderDato('Referencias', alumno?.referencias)}
          {renderDato('Proyectos destacados', alumno?.proyectos_destacados)}
        </div>

        {tiene(alumno?.experiencias_laborales) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Experiencia laboral</span>
            <ResumenEntradas entradas={alumno.experiencias_laborales} tipo="experiencia" />
          </div>
        )}

        {(mostrarHabilidades || mostrarIdiomas) && (
          <div className="perfil-grid perfil-grid-secciones">
            {mostrarHabilidades ? (
              <div className="resumen-entrada-seccion">
                <span className="perfil-label">Habilidades</span>
                {tiene(alumno?.habilidades_lista) && <ResumenEntradas entradas={alumno.habilidades_lista} tipo="habilidad" />}
                {renderCertificadosSeccion('habilidad')}
              </div>
            ) : <div />}
            {mostrarIdiomas ? (
              <div className="resumen-entrada-seccion">
                <span className="perfil-label">Idiomas</span>
                {tiene(alumno?.idiomas_lista) && <ResumenEntradas entradas={alumno.idiomas_lista} tipo="idioma" />}
                {renderCertificadosSeccion('idioma')}
              </div>
            ) : <div />}
          </div>
        )}

        {tiene(alumno?.otras_experiencias_lista) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Otras experiencias</span>
            <ResumenEntradas entradas={alumno.otras_experiencias_lista} tipo="otra" />
          </div>
        )}

        {/* Hobbies e intereses en una sola sección (2026-11-23): para quien
            completa eran lo mismo. El texto libre `intereses` ya no se ofrece;
            el de quien ya lo tenía se muestra debajo y se puede borrar. */}
        {(tiene(alumno?.hobbies_lista) || alumno?.intereses) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Hobbies e intereses</span>
            {tiene(alumno?.hobbies_lista) && <ResumenEntradas entradas={alumno.hobbies_lista} tipo="hobby" />}
            {alumno?.intereses && <p className="perfil-value perfil-intereses-texto">{alumno.intereses}</p>}
          </div>
        )}

        <div className="perfil-grid">
          {renderDato('LinkedIn', alumno?.linkedin_url && <a href={alumno.linkedin_url} target="_blank" rel="noopener noreferrer">Ver perfil</a>)}
          {renderDato('Portfolio / GitHub', alumno?.portfolio_url && <a href={alumno.portfolio_url} target="_blank" rel="noopener noreferrer">Ver enlace</a>)}
          {renderDato('Pretensión salarial', formatSueldo(alumno?.pretension_salarial))}
        </div>

        {renderFilaAgregar([
          !alumno?.presentacion_personal && renderAgregar('Presentación personal', 'profesional', 'presentacion_personal'),
          !tiene(alumno?.experiencias_laborales) && renderAgregar('Experiencia laboral', 'profesional', 'experiencias_laborales'),
          !mostrarHabilidades && renderAgregar('Habilidades', 'profesional', 'habilidades_lista'),
          !mostrarIdiomas && renderAgregar('Idiomas', 'profesional', 'idiomas_lista'),
          !alumno?.linkedin_url && renderAgregar('LinkedIn', 'profesional', 'linkedin_url'),
          !alumno?.portfolio_url && renderAgregar('Portfolio / GitHub', 'profesional', 'portfolio_url'),
          !tiene(alumno?.otras_experiencias_lista) && renderAgregar('Otras experiencias', 'profesional', 'otras_experiencias_lista'),
          !tiene(alumno?.hobbies_lista) && !alumno?.intereses && renderAgregar('Hobbies e intereses', 'profesional', 'hobbies_lista'),
        ])}
      </>
    );
  };

  const renderCamposPersonales = () => (
    <>
                    <div className="form-group">
                      <label>Nacionalidad *</label>
                      <BuscadorSelect
                        opciones={NACIONALIDADES_DISPONIBLES}
                        valor={formPerfil.nacionalidadSeleccion}
                        onChange={(v) => handleFormPerfilChange({ target: { name: 'nacionalidadSeleccion', value: v } })}
                        placeholder="Buscar nacionalidad..."
                        opcionExtra="Otra"
                      />
                    </div>

                    {formPerfil.nacionalidadSeleccion === 'Otra' && (
                      <div className="form-group">
                        <label>¿Cuál? *</label>
                        <input
                          type="text"
                          name="nacionalidadOtroTexto"
                          value={formPerfil.nacionalidadOtroTexto}
                          onChange={handleFormPerfilChange}
                          placeholder="ej: Alemana"
                          required
                        />
                      </div>
                    )}

                    <div className="form-group">
                      <label>Provincia *</label>
                      <BuscadorSelect
                        opciones={PROVINCIAS}
                        valor={formPerfil.provincia}
                        onChange={(v) => handleFormPerfilChange({ target: { name: 'provincia', value: v } })}
                        placeholder="Buscar provincia..."
                      />
                    </div>

                    <div className="form-group">
                      <label>Localidad *</label>
                      <input
                        type="text"
                        name="localidad"
                        value={formPerfil.localidad}
                        onChange={handleFormPerfilChange}
                        placeholder="ej: Villa Gesell"
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Fecha de nacimiento *</label>
                      <CampoFecha
                        name="fecha_nacimiento"
                        value={formPerfil.fecha_nacimiento}
                        onChange={handleFormPerfilChange}
                        max={nacimientoMaximoISO()}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Género (opcional)</label>
                      <select
                        name="genero"
                        value={formPerfil.genero}
                        onChange={handleFormPerfilChange}
                      >
                        <option value="">Elegí una opción</option>
                        {opcionesGenero(formPerfil.genero).map((g) => (
                          <option key={g.value} value={g.value}>{g.label}</option>
                        ))}
                      </select>
                      <p className="campo-ayuda">{AYUDA_GENERO}</p>
                    </div>

                    <div className="form-group" data-campo="tipos_puesto_preferidos">
                      <label>Tipos de puesto que buscás (elegí uno o más) *</label>
                      <SelectorTiposBuscados
                        situacion={formPerfil.situacion}
                        valores={formPerfil.tipos_puesto_preferidos}
                        onChange={(v) => setFormPerfil((prev) => ({ ...prev, tipos_puesto_preferidos: v }))}
                      />
                      <p className="campo-ayuda">Solo vas a ver ofertas de estos tipos{formPerfil.situacion === 'graduado' ? ' (las pasantías son solo para estudiantes)' : ''}.</p>
                    </div>

                    <div className="form-group" data-campo="modalidades_disponibles">
                      <label>Modalidad de trabajo disponible (elegí una o más) *</label>
                      <div className="checkbox-group">
                        {MODALIDADES_OPCIONES.map((m) => (
                          <label key={m} className="checkbox-option">
                            <input
                              type="checkbox"
                              checked={formPerfil.modalidades_disponibles.includes(m)}
                              onChange={() => toggleModalidadPerfil(m)}
                            />
                            {formatModalidad(m)}
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="form-group" data-campo="franjas_disponibles">
                      <label>Franjas horarias disponibles para trabajar *</label>
                      <div className="checkbox-group">
                        {FRANJAS_OPCIONES.map((f) => (
                          <label key={f} className="checkbox-option">
                            <input
                              type="checkbox"
                              checked={formPerfil.franjas_disponibles.includes(f)}
                              onChange={() => toggleFranjaPerfil(f)}
                            />
                            {formatFranja(f)}
                          </label>
                        ))}
                      </div>
                    </div>
    </>
  );

  const renderCamposEducacion = () => (
    <>
                    <div className="form-group">
                      <label>Universidad *</label>
                      <BuscadorSelect
                        opciones={UNIVERSIDADES_DISPONIBLES}
                        valor={formPerfil.universidadSeleccion === OTRA_OPCION ? 'Otra' : formPerfil.universidadSeleccion}
                        onChange={(v) => handleFormPerfilChange({ target: { name: 'universidadSeleccion', value: v === 'Otra' ? OTRA_OPCION : v } })}
                        placeholder="Buscar universidad..."
                        opcionExtra="Otra"
                      />
                    </div>
                    {formPerfil.universidadSeleccion === OTRA_OPCION && (
                      <div className="form-group">
                        <label>¿Cuál?</label>
                        <input
                          type="text"
                          name="universidadOtroTexto"
                          value={formPerfil.universidadOtroTexto}
                          onChange={handleFormPerfilChange}
                          required
                        />
                      </div>
                    )}

                    <div className="form-group">
                      <label>Carrera *</label>
                      <BuscadorSelect
                        opciones={CARRERAS_DISPONIBLES}
                        valor={formPerfil.carreraSeleccion === OTRA_OPCION ? 'Otra' : formPerfil.carreraSeleccion}
                        onChange={(v) => handleFormPerfilChange({ target: { name: 'carreraSeleccion', value: v === 'Otra' ? OTRA_OPCION : v } })}
                        placeholder="Buscar carrera..."
                        opcionExtra="Otra"
                      />
                    </div>
                    {formPerfil.carreraSeleccion === OTRA_OPCION && (
                      <div className="form-group">
                        <label>¿Cuál?</label>
                        <input
                          type="text"
                          name="carreraOtroTexto"
                          value={formPerfil.carreraOtroTexto}
                          onChange={handleFormPerfilChange}
                          required
                        />
                      </div>
                    )}

                    {/* Estudiante o graduado/a (Ronda 65). Al cambiar, la
                        cuenta pasa a verificarse con otro documento
                        (constancia de alumno regular o título). */}
                    <div className="form-group">
                      <label>Situación *</label>
                      <div className="checkbox-group">
                        {SITUACIONES.map((op) => (
                          <label key={op.value} className="checkbox-option">
                            <input type="radio" name="situacion" value={op.value} checked={formPerfil.situacion === op.value} onChange={handleFormPerfilChange} />
                            {op.label}
                          </label>
                        ))}
                      </div>
                      {formPerfil.situacion !== (alumno?.situacion || 'estudiante') && (
                        <p className="campo-ayuda">
                          {formPerfil.situacion === 'graduado'
                            ? 'Vas a ver puestos part-time y full-time (las pasantías son solo para estudiantes).'
                            : 'Vas a ver pasantías y puestos para estudiantes.'}
                        </p>
                      )}
                    </div>

                    {!(formPerfil.situacion === 'graduado') && (
                      <div className="form-group">
                        <label>% materias aprobadas *</label>
                        <input
                          type="number"
                          name="porcentaje_materias_aprobadas"
                          value={formPerfil.porcentaje_materias_aprobadas}
                          onChange={handleFormPerfilChange}
                          min="0"
                          max="100"
                          required
                        />
                      </div>
                    )}

                    <div className="form-group" data-campo="promedio">
                      <label>Promedio</label>
                      <input
                        type="number"
                        name="promedio"
                        value={formPerfil.promedio}
                        onChange={handleFormPerfilChange}
                        min="0"
                        max="10"
                        step="0.01"
                      />
                    </div>

                    {!(formPerfil.situacion === 'graduado') && (
                      <div className="form-group" data-campo="anio_carrera">
                        <label>Año de carrera</label>
                        <input
                          type="number"
                          name="anio_carrera"
                          value={formPerfil.anio_carrera}
                          onChange={handleFormPerfilChange}
                          min="1"
                          max="10"
                          placeholder="ej: 4"
                        />
                      </div>
                    )}

                    <div className="form-group" data-campo="fecha_egreso_estimada">
                      {formPerfil.situacion === 'graduado' ? (
                        <>
                          {/* Mes y año, y opcional (2026-11-27), como en el registro. */}
                          <label>Fecha de finalización</label>
                          <CampoMesAnio
                            name="fecha_egreso_estimada"
                            value={formPerfil.fecha_egreso_estimada}
                            onChange={handleFormPerfilChange}
                            min={limiteEgresoISO()}
                            max={hoyISO()}
                          />
                        </>
                      ) : (
                        <>
                          <label>Fecha de finalización de carrera estimada *</label>
                          <CampoFecha
                            name="fecha_egreso_estimada"
                            value={formPerfil.fecha_egreso_estimada}
                            onChange={handleFormPerfilChange}
                            required
                          />
                        </>
                      )}
                    </div>

                    <div className="form-group" data-campo="disponible_desde">
                      <label>Disponible a partir de</label>
                      <CampoFecha
                        name="disponible_desde"
                        value={formPerfil.disponible_desde}
                        onChange={handleFormPerfilChange}
                      />
                      <p className="campo-ayuda">Desde cuándo podés empezar a trabajar.</p>
                    </div>

                    <div className="form-group entradas-seccion" data-campo="educaciones">
                      <label>Educación (colegio, cursos, otras carreras, etc.)</label>
                      <EducacionForm
                        entradas={formPerfil.educaciones}
                        onChange={(nuevas) => setFormPerfil((prev) => ({ ...prev, educaciones: nuevas }))}
                      />
                    </div>
    </>
  );

  const renderCamposProfesional = () => (
    <>
                    <div className="form-group" data-campo="presentacion_personal">
                      <label>Presentación personal</label>
                      <textarea
                        name="presentacion_personal"
                        value={formPerfil.presentacion_personal}
                        onChange={handleFormPerfilChange}
                        placeholder="Quién sos, qué buscás y qué te interesa."
                        rows={3}
                        ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
                      />
                    </div>

                    <div className="form-group entradas-seccion" data-campo="experiencias_laborales">
                      <label>Experiencia laboral</label>
                      <ExperienciaLaboralForm
                        entradas={formPerfil.experiencias_laborales}
                        onChange={(nuevas) => setFormPerfil((prev) => ({ ...prev, experiencias_laborales: nuevas }))}
                      />
                    </div>

                    <div className="form-group entradas-seccion" data-campo="habilidades_lista">
                      <label>Habilidades</label>
                      <HabilidadesForm
                        entradas={formPerfil.habilidades_lista}
                        onChange={(nuevas) => setFormPerfil((prev) => ({ ...prev, habilidades_lista: nuevas }))}
                      />
                    </div>

                    <div className="form-group entradas-seccion" data-campo="idiomas_lista">
                      <label>Idiomas</label>
                      <IdiomaForm
                        entradas={formPerfil.idiomas_lista}
                        onChange={(nuevas) => setFormPerfil((prev) => ({ ...prev, idiomas_lista: nuevas }))}
                      />
                    </div>

                    {/* LinkedIn/Portfolio antes de "Otras experiencias"
                        (pedido de Gonzalo 2026-09-18). */}
                    <div className="form-group" data-campo="linkedin_url">
                      <label>LinkedIn</label>
                      <input
                        type="text"
                        name="linkedin_url"
                        value={formPerfil.linkedin_url}
                        onChange={handleFormPerfilChange}
                        placeholder="ej: linkedin.com/in/tu-usuario"
                      />
                    </div>

                    <div className="form-group" data-campo="portfolio_url">
                      <label>Portfolio / GitHub</label>
                      <input
                        type="text"
                        name="portfolio_url"
                        value={formPerfil.portfolio_url}
                        onChange={handleFormPerfilChange}
                        placeholder="ej: github.com/tu-usuario"
                      />
                    </div>

                    <div className="form-group entradas-seccion" data-campo="otras_experiencias_lista">
                      <label>Otras experiencias (viajes, voluntariados, etc.)</label>
                      <OtraExperienciaForm
                        entradas={formPerfil.otras_experiencias_lista}
                        onChange={(nuevas) => setFormPerfil((prev) => ({ ...prev, otras_experiencias_lista: nuevas }))}
                      />
                    </div>

                    {/* "Hobbies e intereses" (2026-11-23; antes "Hobbies" y un
                        campo de texto "Intereses" aparte, que para quien
                        completa eran lo mismo). El texto viejo solo aparece
                        si ya lo tenía, para poder corregirlo o borrarlo. */}
                    <div className="form-group entradas-seccion" data-campo="hobbies_lista">
                      <label>Hobbies e intereses</label>
                      <HobbyForm
                        entradas={formPerfil.hobbies_lista}
                        onChange={(nuevas) => setFormPerfil((prev) => ({ ...prev, hobbies_lista: nuevas }))}
                      />
                      {alumno?.intereses && (
                        <textarea
                          name="intereses"
                          className="perfil-intereses-viejo"
                          aria-label="Otros intereses"
                          value={formPerfil.intereses}
                          onChange={handleFormPerfilChange}
                          rows={2}
                          ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
                        />
                      )}
                    </div>

                    <div className="form-group">
                      <label>¿Trabaja actualmente?</label>
                      <select name="trabaja_actualmente" value={formPerfil.trabaja_actualmente} onChange={handleFormPerfilChange}>
                        <option value="">Prefiero no especificar</option>
                        <option value="si">Sí</option>
                        <option value="no">No</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Referencias (laborales o académicas)</label>
                      <textarea
                        name="referencias"
                        value={formPerfil.referencias}
                        onChange={handleFormPerfilChange}
                        placeholder="ej: Juan Pérez, jefe en Cajero XYZ, juan@email.com"
                        rows={2}
                        ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
                      />
                    </div>

                    <div className="form-group">
                      <label>Proyectos destacados</label>
                      <textarea
                        name="proyectos_destacados"
                        value={formPerfil.proyectos_destacados}
                        onChange={handleFormPerfilChange}
                        placeholder="ej: App de gestión de turnos (proyecto final de carrera), sitio web para un emprendimiento familiar"
                        rows={2}
                        ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
                      />
                    </div>

                    <div className="form-group" data-campo="pretension_salarial">
                      <label>Pretensión salarial (ARS)</label>
                      <input
                        type="number"
                        name="pretension_salarial"
                        value={formPerfil.pretension_salarial}
                        onChange={handleFormPerfilChange}
                        min="0"
                        placeholder="ej: 400000"
                      />
                    </div>
    </>
  );

  const renderAccionesEdicion = () => (
    <>
      {errorPerfil && <div className="error-message">{errorPerfil}</div>}
      <div className="mp-acciones">
        <button type="button" className="btn-secundario-outline" onClick={cancelarEdicionPerfil} disabled={guardandoPerfil}>
          Cancelar
        </button>
        <button type="submit" className="btn-primario" disabled={guardandoPerfil}>
          {guardandoPerfil ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </>
  );

  const renderSeccionPerfil = (id, titulo, renderLectura, renderCampos) => {
    const editando = editandoPerfil && (seccionEditando === id || seccionEditando === 'todas');
    const apagada = editandoPerfil && !editando;
    return (
      <section
        data-seccion={id}
        className={`mp-seccion${editando ? ' mp-seccion-editando' : ''}${apagada ? ' mp-seccion-apagada' : ''}`}
        inert={apagada ? true : undefined}
      >
        <div className="mp-seccion-cabecera">
          <h3 className="mp-seccion-titulo">{titulo}</h3>
          {!editandoPerfil && (
            <button type="button" className="link-btn mp-editar" onClick={() => abrirEdicionSeccion(id)} data-guia="rk-editar-seccion">
              <svg className="icon-inline" aria-hidden="true"><use href="#i-pencil" /></svg>Editar
            </button>
          )}
          {editando && seccionEditando !== 'todas' && <span className="mp-editando">Editando</span>}
        </div>
        {editando ? renderCampos() : renderLectura()}
        {editando && seccionEditando !== 'todas' && renderAccionesEdicion()}
      </section>
    );
  };

  // Verificación de estudiante/profesional en una línea debajo del nombre
  // (antes era un cartel azul a todo el ancho).
  const renderVerificacionLinea = () => {
    const estado = alumno?.estado_verificacion_estudiante || 'sin_verificar';
    const graduado = esGraduado(alumno);
    const constancia = alumno?.constancia_activa;
    const nombreDoc = (TIPOS_DOCUMENTO[constancia?.tipo_documento] || 'documento').toLowerCase();
    // Verificado con un documento que vence (2026-12-02): hasta cuándo vale y,
    // en el último mes, el botón para subir el nuevo.
    // Ronda 104: la verificación a mano (facultad o admin) sin un documento
    // vigente también vence; `verificacion_vence_el` dice hasta cuándo, venga
    // de donde venga.
    const vence = alumno?.verificacion_vence_el;
    const docVigente = constancia?.vence_el && constancia.vence_el === vence;
    const queVence = docVigente ? `Tu ${nombreDoc}` : 'Tu verificación';
    let porVencer = false;
    if (estado !== 'sin_verificar' && estado !== 'pendiente_revision') {
      if (!vence) return null;
      const dias = (new Date(`${vence}T00:00:00`) - new Date()) / 86400000;
      porVencer = dias <= 30;
      if (!porVencer) {
        return <div className="mp-verificacion"><p>{queVence} vale hasta el {formatFechaDMA(vence)}.</p></div>;
      }
    }
    let texto;
    if (porVencer) {
      texto = docVigente
        ? `Tu ${nombreDoc} vence el ${formatFechaDMA(vence)}. Subí una nueva para que tu perfil siga mostrando la verificación.`
        : `Tu verificación vence el ${formatFechaDMA(vence)}. Subí tu constancia de alumno regular para que tu perfil la siga mostrando.`;
    } else if (estado === 'sin_verificar') {
      // Sin párrafo (2026-11-24): el chip "Sin certificado" y el botón ya lo
      // dicen; el párrafo ocupaba tres renglones en el celular.
      texto = alumno?.certificado_vencido && vence
        ? `Venció el ${formatFechaDMA(vence)}.`
        : null;
    } else if (!constancia?.revision_ia_estado) {
      texto = `Estamos revisando tu ${nombreDoc} automáticamente. En unos segundos actualizá la página.`;
    } else if (constancia.revision_ia_estado === 'a_revisar') {
      texto = 'La revisión automática no lo pudo aprobar: lo va a revisar una persona. Si el error está en tu perfil, corregilo.';
    } else {
      texto = `Ya subiste tu ${nombreDoc}: queda pendiente de revisión manual.`;
    }
    const textoBoton = subiendoConstancia
      ? 'Subiendo...'
      : (porVencer || alumno?.certificado_vencido) && constancia
        ? 'Subir la nueva'
        : graduado
        ? (estado === 'pendiente_revision' ? 'Volver a subir documento' : 'Subir documento')
        : (estado === 'pendiente_revision' ? 'Volver a subir constancia' : 'Subir constancia de alumno regular');
    return (
      <div className="mp-verificacion">
        {texto && <p>{texto}</p>}
        {constancia?.revision_ia_estado === 'a_revisar' && constancia.revision_ia_detalle && (
          <p className="verificacion-detalle-ia">{constancia.revision_ia_detalle}</p>
        )}
        <div className="mp-verificacion-acciones">
          {graduado && (
            <select
              className="verificacion-tipo-documento"
              value={tipoDocumentoVerif}
              onChange={(e) => setTipoDocumentoVerif(e.target.value)}
              aria-label="Tipo de documento"
            >
              {DOCUMENTOS_GRADUADO.map((t) => <option key={t} value={t}>{TIPOS_DOCUMENTO[t]}</option>)}
            </select>
          )}
          <button type="button" className="link-btn" onClick={() => inputConstanciaRef.current?.click()} disabled={subiendoConstancia}>
            {textoBoton}
          </button>
          <input ref={inputConstanciaRef} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={manejarSeleccionConstancia} hidden />
        </div>
        {errorConstancia && <div className="error-message">{errorConstancia}</div>}
      </div>
    );
  };

  // Lo más importante que le falta al perfil, en una franja arriba de las
  // secciones; desaparece cuando está todo. Cada pastilla lleva a cargarlo.
  const faltantesPerfil = () => {
    if (!alumno) return [];
    // Foto y CV no van: ya se piden en el encabezado ("Foto" y "Tu CV"), y
    // en el celular se veían dos o tres veces seguidas (2026-11-24).
    return [
      !alumno.presentacion_personal && { id: 'presentacion_personal', texto: 'Presentación personal', onClick: () => abrirEdicionSeccion('profesional', 'presentacion_personal') },
      !(alumno.habilidades_lista || []).length && { id: 'habilidades_lista', texto: 'Habilidades', onClick: () => abrirEdicionSeccion('profesional', 'habilidades_lista') },
      !(alumno.idiomas_lista || []).length && { id: 'idiomas_lista', texto: 'Idiomas', onClick: () => abrirEdicionSeccion('profesional', 'idiomas_lista') },
      !alumno.linkedin_url && { id: 'linkedin_url', texto: 'LinkedIn', onClick: () => abrirEdicionSeccion('profesional', 'linkedin_url') },
    ].filter(Boolean);
  };

  const handleFormPerfilChange = (e) => {
    const { name, value } = e.target;
    setFormPerfil((prev) => ({ ...prev, [name]: value }));
  };

  const toggleFranjaPerfil = (franja) => {
    setFormPerfil((prev) => {
      const actual = prev.franjas_disponibles;
      const nueva = actual.includes(franja) ? actual.filter((f) => f !== franja) : [...actual, franja];
      return { ...prev, franjas_disponibles: nueva };
    });
  };

  const toggleModalidadPerfil = (modalidad) => {
    setFormPerfil((prev) => {
      const actual = prev.modalidades_disponibles;
      const nueva = actual.includes(modalidad) ? actual.filter((m) => m !== modalidad) : [...actual, modalidad];
      return { ...prev, modalidades_disponibles: nueva };
    });
  };

  const extraerMensajeError = (data) => {
    const detail = data?.detail;
    if (!detail) return 'Ocurrió un error. Intentá de nuevo.';
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail.map((e) => e.msg || JSON.stringify(e)).join(' | ');
    }
    return 'Ocurrió un error. Intentá de nuevo.';
  };

  // Devuelve si pudo guardar (lo usa también "Guardar y salir").
  const guardarPerfil = async (e) => {
    e?.preventDefault?.();
    if (formPerfil.franjas_disponibles.length === 0) {
      setErrorPerfil('Elegí al menos una franja horaria en la que estés disponible.');
      return false;
    }
    if (formPerfil.modalidades_disponibles.length === 0) {
      setErrorPerfil('Elegí al menos una modalidad de trabajo disponible.');
      return false;
    }
    if (!formPerfil.universidadSeleccion) {
      setErrorPerfil('Seleccioná tu universidad.');
      return false;
    }
    if (!formPerfil.carreraSeleccion) {
      setErrorPerfil('Seleccioná tu carrera.');
      return false;
    }
    if (!formPerfil.nacionalidadSeleccion) {
      setErrorPerfil('Seleccioná tu nacionalidad.');
      return false;
    }
    if (!formPerfil.provincia) {
      setErrorPerfil('Seleccioná tu provincia.');
      return false;
    }
    if (tiposParaGuardar(formPerfil.situacion, formPerfil.tipos_puesto_preferidos).length === 0) {
      setErrorPerfil('Elegí al menos un tipo de puesto que te interese.');
      return false;
    }
    if (formPerfil.situacion === 'graduado' && errorFechaEgreso(formPerfil.fecha_egreso_estimada)) {
      setErrorPerfil(errorFechaEgreso(formPerfil.fecha_egreso_estimada));
      return false;
    }
    setGuardandoPerfil(true);
    setErrorPerfil('');
    const token = localStorage.getItem('token');
    const nacionalidad = formPerfil.nacionalidadSeleccion === 'Otra'
      ? formPerfil.nacionalidadOtroTexto
      : formPerfil.nacionalidadSeleccion;
    const carreraFinal = formPerfil.carreraSeleccion === OTRA_OPCION
      ? formPerfil.carreraOtroTexto
      : formPerfil.carreraSeleccion;
    const universidadFinal = formPerfil.universidadSeleccion === OTRA_OPCION
      ? formPerfil.universidadOtroTexto
      : formPerfil.universidadSeleccion;
    const trabajaActualmente = formPerfil.trabaja_actualmente === 'si'
      ? true
      : formPerfil.trabaja_actualmente === 'no'
        ? false
        : null;

    try {
      const res = await fetch(`${API_URL}/alumnos/mi-perfil`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fecha_nacimiento: formPerfil.fecha_nacimiento || null,
          nacionalidad: nacionalidad || null,
          genero: formPerfil.genero || null,
          situacion: formPerfil.situacion || 'estudiante',
          tipos_puesto_preferidos: tiposParaGuardar(formPerfil.situacion, formPerfil.tipos_puesto_preferidos),
          porcentaje_materias_aprobadas: formPerfil.situacion === 'graduado' ? 100 : parseFloat(formPerfil.porcentaje_materias_aprobadas),
          promedio: formPerfil.promedio !== '' ? parseFloat(formPerfil.promedio) : null,
          anio_carrera: formPerfil.situacion === 'graduado' || formPerfil.anio_carrera === '' ? null : parseInt(formPerfil.anio_carrera, 10),
          fecha_egreso_estimada: formPerfil.fecha_egreso_estimada
            ? (formPerfil.situacion === 'graduado' ? `${formPerfil.fecha_egreso_estimada.slice(0, 8)}01` : formPerfil.fecha_egreso_estimada)
            : null,
          disponible_desde: formPerfil.disponible_desde || null,
          franjas_disponibles: formPerfil.franjas_disponibles,
          modalidades_disponibles: formPerfil.modalidades_disponibles,
          localidad: formPerfil.localidad || null,
          provincia: formPerfil.provincia || null,
          intereses: formPerfil.intereses || null,
          presentacion_personal: formPerfil.presentacion_personal || null,
          linkedin_url: formPerfil.linkedin_url || null,
          portfolio_url: formPerfil.portfolio_url || null,
          pretension_salarial: formPerfil.pretension_salarial !== '' ? parseFloat(formPerfil.pretension_salarial) : null,
          experiencias_laborales: formPerfil.experiencias_laborales.map(experienciaFormAApi),
          educaciones: formPerfil.educaciones.map(educacionFormAApi),
          otras_experiencias_lista: formPerfil.otras_experiencias_lista.map(otraExperienciaFormAApi),
          hobbies_lista: formPerfil.hobbies_lista.map(hobbyFormAApi),
          idiomas_lista: formPerfil.idiomas_lista.map(idiomaFormAApi),
          habilidades_lista: formPerfil.habilidades_lista.map(habilidadFormAApi),
          referencias: formPerfil.referencias || null,
          proyectos_destacados: formPerfil.proyectos_destacados || null,
          universidad: universidadFinal,
          carrera: carreraFinal,
          trabaja_actualmente: trabajaActualmente,
        }),
      });

      if (res.ok) {
        const dataActualizada = await res.json();
        setAlumno(dataActualizada);
        setEditandoPerfil(false);
        setSeccionEditando(null);
        setFormPerfil(null);
        setResultadoCV(null);
        setErrorCV('');
        cargarDatos();
        return true;
      }
      const data = await res.json().catch(() => null);
      setErrorPerfil(extraerMensajeError(data));
      return false;
    } catch (err) {
      setErrorPerfil(ERROR_CONEXION);
      console.error(err);
      return false;
    } finally {
      setGuardandoPerfil(false);
    }
  };

  // Cambios sin guardar en una sección de Mi Perfil: salir de "Mi Perfil"
  // pregunta (salidaSinGuardar.js). Se compara con el formulario como estaba
  // al abrir la edición.
  const formPerfilInicialRef = useRef(null);
  useEffect(() => {
    if (!formPerfil) formPerfilInicialRef.current = null;
    else if (formPerfilInicialRef.current === null) formPerfilInicialRef.current = JSON.stringify(formPerfil);
  }, [formPerfil]);
  const perfilConCambios = vista === 'perfil' && editandoPerfil && !!formPerfil
    && formPerfilInicialRef.current !== null && JSON.stringify(formPerfil) !== formPerfilInicialRef.current;
  useGuardiaSalida(perfilConCambios, {
    titulo: '¿Guardás los cambios de tu perfil?',
    texto: 'Estás editando tu perfil y todavía no guardaste. Si salís sin guardar, se pierde lo que cambiaste.',
    guardar: () => guardarPerfil(),
    descartar: cancelarEdicionPerfil,
  });

  // Bloque de filtro por características, reutilizado en las 4 pestañas —
  // ver claude/diseno-filtros-alumno.md §1. `listaCompleta` es la lista sin
  // filtrar de la pestaña activa, usada solo para poblar las opciones
  // dinámicas (provincia/área/carrera/universidad); el filtrado en sí se
  // aplica en cada pestaña con `ofertaPasaFiltros`.
  // Contenido de cada categoría del acordeón de "Filtros" — separado de
  // CATEGORIAS_FILTRO (arriba, fuera del componente) porque necesita
  // `opciones` (calculadas por pestaña, ver obtenerOpcionesFiltro) y los
  // setters de `filtros`.
  const renderValoresFiltro = (campo, valores, etiqueta = (v) => v) => {
    return (
      <OpcionesFiltro
        opciones={valores.map((v) => ({ value: v, label: etiqueta(v) }))}
        valores={filtros[campo]}
        onAlternar={(v) => toggleFiltroValor(campo, v)}
      />
    );
  };

  const renderContenidoCategoriaFiltro = (clave, opciones) => {
    switch (clave) {
      case 'sueldo':
        return (
          <input className="filtros-campo" type="number" min="0" placeholder="Monto mínimo" aria-label="Monto mínimo" value={filtros.sueldoMinimo} onChange={(e) => setFiltros((prev) => ({ ...prev, sueldoMinimo: e.target.value }))} />
        );
      case 'ubicacion': return renderValoresFiltro('provincias', opciones.provincias);
      case 'presencialidad': return renderValoresFiltro('modalidades', MODALIDADES_OPCIONES, formatModalidad);
      case 'horario': return renderValoresFiltro('franjas', FRANJAS_OPCIONES, formatFranja);
      case 'area': return renderValoresFiltro('areas', opciones.areas);
      case 'tipo': return renderValoresFiltro('tiposPuesto', TIPOS_PUESTO.map((t) => t.value), etiquetaTipoPuesto);
      case 'duracion': return renderValoresFiltro('duraciones', opciones.duraciones, (d) => `${d} meses`);
      case 'empresa': return renderValoresFiltro('empresas', opciones.empresas);
      case 'interes': return renderValoresFiltro('interesAuto', ['si'], () => 'Solo las que cumplen tus condiciones');
      default: return null;
    }
  };

  // Chips de filtros ya aplicados (rediseño 2026-09-11, pedido de Gonzalo:
  // mismo patrón visual que los chips de "Carreras aceptadas"/"Universidades
  // aceptadas" en BuscadorMultiSelect.js) — siempre visibles, sin depender
  // de si el panel de "Filtros" está abierto o cerrado ni de qué categoría
  // esté expandida. Cada chip se puede sacar individualmente con su "✕".
  const renderFiltrosChips = () => {
    const chips = [];
    if (filtros.sueldoMinimo !== '') {
      chips.push({ key: 'sueldoMinimo', label: `Remuneración mín.: $${filtros.sueldoMinimo}`, onQuitar: () => setFiltros((prev) => ({ ...prev, sueldoMinimo: '' })) });
    }
    filtros.provincias.forEach((p) => chips.push({ key: `provincia-${p}`, label: `Ubicación: ${p}`, onQuitar: () => toggleFiltroValor('provincias', p) }));
    filtros.modalidades.forEach((m) => chips.push({ key: `modalidad-${m}`, label: `Modalidad: ${formatModalidad(m)}`, onQuitar: () => toggleFiltroValor('modalidades', m) }));
    filtros.franjas.forEach((f) => chips.push({ key: `franja-${f}`, label: `Horario: ${formatFranja(f)}`, onQuitar: () => toggleFiltroValor('franjas', f) }));
    filtros.areas.forEach((a) => chips.push({ key: `area-${a}`, label: `Área: ${a}`, onQuitar: () => toggleFiltroValor('areas', a) }));
    filtros.tiposPuesto.forEach((t) => chips.push({ key: `tipo-${t}`, label: `Tipo: ${etiquetaTipoPuesto(t)}`, onQuitar: () => toggleFiltroValor('tiposPuesto', t) }));
    filtros.duraciones.forEach((d) => chips.push({ key: `duracion-${d}`, label: `Duración: ${d} meses`, onQuitar: () => toggleFiltroValor('duraciones', d) }));
    filtros.empresas.forEach((e) => chips.push({ key: `empresa-${e}`, label: `Empresa: ${e}`, onQuitar: () => toggleFiltroValor('empresas', e) }));
    if (filtros.interesAuto.length > 0) chips.push({ key: 'interes-auto', label: 'Interés automático', onQuitar: () => setFiltros((prev) => ({ ...prev, interesAuto: [] })) });
    if (chips.length === 0) return null;
    return (
      <div className="filtro-chips">
        {chips.map((chip) => (
          <span key={chip.key} className="filtro-chip">
            {chip.label}
            <span
              className="filtro-chip-quitar"
              role="button"
              aria-label={`Sacar filtro ${chip.label}`}
              onClick={chip.onQuitar}
            >
              <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-x" /></svg>
            </span>
          </span>
        ))}
      </div>
    );
  };

  // Barra de cada lista: "Filtros" y "Ordenar" son el mismo tipo de desplegable.
  // `idsVisibles` (ids ya filtrados de la lista) es para "Seleccionar todas".
  // Sin "Seleccionar" desde el 2026-11-12 (decisión de Gonzalo: no tiene
  // sentido para las búsquedas); el modo selección queda sin forma de entrar.
  // `izquierda`/`derecha`: lo que va en la misma línea en vez de la cantidad
  // y después de Ordenar (en Búsquedas, Activas | Cerradas y la ruedita).
  const renderBloqueFiltros = (listaCompleta, idsVisibles = [], { izquierda = null, derecha = null } = {}) => {
    const opciones = obtenerOpcionesFiltro(listaCompleta);
    const activos = contarFiltrosActivos();
    const elegidosPorCategoria = {
      tipo: filtros.tiposPuesto.length, sueldo: filtros.sueldoMinimo !== '' ? 1 : 0, ubicacion: filtros.provincias.length,
      presencialidad: filtros.modalidades.length, horario: filtros.franjas.length, area: filtros.areas.length,
      duracion: filtros.duraciones.length, empresa: filtros.empresas.length, interes: filtros.interesAuto.length,
    };
    const cantidad = idsVisibles.length;
    // Con la lista vacía y sin filtros puestos, Filtros y Ordenar no tienen
    // sobre qué actuar (2026-11-23): queda solo la ruedita.
    const sinLista = listaCompleta.length === 0 && activos === 0;
    // Línea liviana sobre la lista (2026-11-12): la cantidad a la izquierda y
    // los controles como texto a la derecha, para que no compitan con las
    // listas de arriba ni con las tarjetas (.busquedas-controles).
    return (
      <div className="filtro-caracteristicas">
        <div className="filtro-caracteristicas-header busquedas-controles">
          {izquierda || <span className="busquedas-cantidad">{cantidad} {cantidad === 1 ? 'búsqueda' : 'búsquedas'}</span>}
          <div className="busquedas-controles-acciones">
          {activos > 0 && (
            <button type="button" className="filtro-limpiar-btn" onClick={limpiarFiltros}>Borrar filtros</button>
          )}
          {!sinLista && (<>
          <div className="orden-dropdown filtros-dropdown">
            <button type="button" className={`filtro-toggle-btn ${activos > 0 ? 'con-filtros' : ''}`} aria-expanded={desplegable === 'filtros'} onClick={() => alternarDesplegable('filtros')}>
              Filtros{activos > 0 ? ` (${activos})` : ''} {desplegable === 'filtros' ? '▴' : '▾'}
            </button>
            <Flotante abierto={desplegable === 'filtros'} className="orden-lista filtros-lista">
                <CamposDesplegables
                  campos={CATEGORIAS_FILTRO.map((cat) => ({
                    ...cat,
                    elegidos: elegidosPorCategoria[cat.clave],
                    contenido: () => renderContenidoCategoriaFiltro(cat.clave, opciones),
                  }))}
                />
              </Flotante>
          </div>
          <div className="orden-dropdown">
            <button type="button" className="filtro-toggle-btn" aria-expanded={desplegable === 'orden'} onClick={() => alternarDesplegable('orden')}>
              {/* Un solo span: el botón es flex con gap y separaba "Ordenar" de los dos puntos. */}
              <span>Ordenar<span className="orden-actual">: {ORDEN_OPCIONES.find((o) => o.value === orden)?.label}</span></span> {desplegable === 'orden' ? '▴' : '▾'}
            </button>
            <Flotante abierto={desplegable === 'orden'} como="ul" className="orden-lista">
                {ORDEN_OPCIONES.map((o) => (
                  <li key={o.value}>
                    <button
                      type="button"
                      className={`orden-opcion-btn ${orden === o.value ? 'activa' : ''}`}
                      onClick={() => { setOrden(o.value); setDesplegable(null); }}
                    >
                      {o.label}
                    </button>
                  </li>
                ))}
              </Flotante>
          </div>
          </>)}
          {derecha}
          </div>
        </div>

        {renderFiltrosChips()}
      </div>
    );
  };


  // Búsquedas en una sola columna (2026-11-17, boceto
  // https://claude.ai/artifact/9sjdfm2VudnKiGcunxiogV): arriba Activas | Cerradas
  // y, a la derecha, Filtros, Ordenar y la ruedita del interés automático.
  // Activas: primero las que faltan responder (fondo celeste y chip "Sin
  // responder"), después las que aplicó, las pausadas y, plegadas y en gris, las descartadas. Cerradas: las
  // que la empresa cerró o cubrió. Ordenar vale dentro de cada grupo.
  const renderListaBusquedas = () => {
    const enCerradas = vista === 'historicas';
    const idDe = (o) => o.oferta_id ?? o.id;
    const activas = [...listaPendientes, ...intereses, ...noMeInteresan];
    const listaCompleta = enCerradas ? historicas : activas;
    const visibles = listaCompleta.filter(ofertaPasaFiltros);

    // Activas como pastilla y Cerradas al lado, como palabra suelta en gris
    // (2026-11-17, pedido de Gonzalo: que pese poco).
    const selector = (
      <div className="busquedas-estado" role="group" aria-label="Qué búsquedas ver" data-guia="rk-listas">
        {LISTAS_BUSQUEDAS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`busquedas-estado-${l.id === 'historicas' ? 'cerradas' : 'activas'} ${vista === l.id ? 'activo' : ''}`}
            aria-pressed={vista === l.id}
            onClick={() => cambiarVista(l.id)}
          >
            {l.texto}
            {/* Sin las pendientes todavía, la cantidad de Activas saldría corta. */}
            {(l.id === 'historicas' || ofertasCargadas) && (
              <span className="busquedas-estado-num">{l.id === 'historicas' ? historicas.length : activas.length}</span>
            )}
          </button>
        ))}
      </div>
    );
    const ruedita = (
      <button
        type="button"
        className={`busquedas-config-btn ${alumno?.interes_auto_activo ? 'encendido' : ''}`}
        title="Configurar el interés automático"
        aria-label={`Configurar el interés automático (${alumno?.interes_auto_activo ? 'activado' : 'desactivado'})`}
        data-guia="rk-interes-auto"
        onClick={() => { setDesplegable(null); setOfertaDetalleAbiertaId(null); setConfigInteres(true); }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-ajustes" /></svg>
      </button>
    );
    const sinResponder = listaPendientes.length;
    const izquierda = (
      <>
        {selector}
        {!enCerradas && sinResponder > 0 && (
          <span className="busquedas-sin-responder">{sinResponder} sin responder</span>
        )}
      </>
    );
    const controles = renderBloqueFiltros(listaCompleta, visibles.map(idDe), { izquierda, derecha: ruedita });

    if (enCerradas) {
      let cuerpo;
      if (cargandoHistoricas && historicas.length === 0) cuerpo = <Cargando />;
      else if (errorHistoricas) cuerpo = <p className="aviso-perfil">{errorHistoricas}</p>;
      else if (historicas.length === 0) cuerpo = <p>Todavía no tenés búsquedas cerradas. Acá aparecen las que respondiste y la empresa cerró o cubrió.</p>;
      else if (visibles.length === 0) cuerpo = renderSinCoincidencias();
      else {
        cuerpo = (
          <div className="ofertas-list busquedas-filas">
            {ENCABEZADO_FILAS}
            {ordenarOfertas(visibles).map((item) => (
              <div key={item.oferta_id} className="oferta-card-fila">
                {renderTarjetaOferta(item, {
                  fila: true,
                  activa: false,
                  empresaClickeable: false,
                  chipTenue: true,
                  chip: [
                    ESTADO_OFERTA_HISTORICA_LABELS[item.estado_oferta] || item.estado_oferta,
                    POSTULACION_LABELS[item.estado_postulacion] || (item.tipo_interaccion === 'interesado' ? 'Aplicaste' : 'No te interesaba'),
                  ].filter(Boolean).join(' · '),
                })}
              </div>
            ))}
          </div>
        );
      }
      return <>{controles}{cuerpo}</>;
    }

    const cargandoRespondidas = (cargandoIntereses && intereses.length === 0) || (cargandoNoInteresan && noMeInteresan.length === 0);
    const pendientes = ordenarOfertas(listaPendientes.filter(ofertaPasaFiltros));
    const aplicadas = ordenarOfertas(intereses.filter((i) => i.estado_oferta !== 'pausada' && ofertaPasaFiltros(i)));
    const pausadas = ordenarOfertas(intereses.filter((i) => i.estado_oferta === 'pausada' && ofertaPasaFiltros(i)));
    const descartadas = ordenarOfertas(noMeInteresan.filter(ofertaPasaFiltros));
    // Si el detalle abierto (o el link de un aviso) es de una descartada, la
    // franja se despliega: si no, el panel no tendría tarjeta de donde salir.
    const verDescartadas = descartadasAbiertas || descartadas.some((i) => i.oferta_id === ofertaDetalleAbiertaId);

    // Lista en filas (2026-11-23, boceto https://claude.ai/artifact/Bu5SeBmLhR4ParKqibBKsx):
    // solo las pendientes llevan botones en la fila; "Ya no me interesa" y
    // volver a aplicar a una descartada van solo en el pie del panel.
    const filaRespondida = (item, accionesPanel, tenue = false) => (
      <div key={item.oferta_id} {...propsFilaOferta(item.oferta_id, item, item.activa)}>
        {renderTarjetaOferta(item, { fila: true, acciones: null, accionesPanel, tenue })}
      </div>
    );
    const botonYaNoMeInteresa = (item) => (
      <button
        type="button"
        onClick={() => abrirModalDescarte(item.oferta_id, true)}
        className="btn-secundario-outline"
        disabled={descartandoId === item.oferta_id}
      >
        {descartandoId === item.oferta_id ? 'Enviando...' : 'Ya no me interesa'}
      </button>
    );
    const botonesPendiente = (oferta, chico) => (
      <>
        <button
          type="button"
          onClick={() => abrirModalDescarte(oferta.id, false)}
          className={`btn-secundario-outline${chico ? ' btn-chico' : ''}`}
          disabled={descartandoId === oferta.id}
        >
          {descartandoId === oferta.id ? 'Enviando...' : 'No me interesa'}
        </button>
        <button
          type="button"
          onClick={() => abrirModalCarta(oferta)}
          className={`btn-primario${chico ? ' btn-chico' : ''}`}
          disabled={aplicandoId === oferta.id}
        >
          {aplicandoId === oferta.id ? 'Enviando...' : 'Aplicar'}
        </button>
      </>
    );

    let cuerpo;
    if (!ofertasCargadas) cuerpo = <CargaBusquedas />;
    else if (activas.length === 0 && cargandoRespondidas) cuerpo = <Cargando />;
    else if (activas.length === 0) cuerpo = error ? null : (
      // Sin búsquedas: lo útil mientras tanto es dejar listo el CV
      // (2026-11-27, pedido de Gonzalo).
      <div className="busquedas-vacio">
        <p className="busquedas-vacio-titulo">Todavía no hay búsquedas compatibles con vos.</p>
        <p>Te avisaremos cuando aparezca una. Mientras tanto, dejá tu CV listo para cuando llegue.</p>
        <div className="busquedas-vacio-acciones">
          <button type="button" className="btn-primario" onClick={() => cambiarVista('mi-cv')}>Armar mi CV</button>
          <button type="button" className="btn-secundario-outline" onClick={() => cambiarVista('perfil')}>Ampliar lo que busco</button>
        </div>
      </div>
    );
    else if (visibles.length === 0) cuerpo = renderSinCoincidencias();
    else {
      const hayFilas = pendientes.length + aplicadas.length + pausadas.length > 0;
      cuerpo = (
        <>
          <div className={`ofertas-list busquedas-filas${pendientes.length > 0 ? ' con-acciones' : ''}`}>
            {hayFilas && ENCABEZADO_FILAS}
            {pendientes.map((oferta) => (
              <div key={oferta.id} {...propsFilaOferta(oferta.id, oferta, true)}>
                {renderTarjetaOferta(oferta, {
                  fila: true,
                  activa: true,
                  pendiente: true,
                  // El punto y la negrita ya dicen "sin responder": el chip solo
                  // marca el interés automático.
                  chip: oferta.interes_automatico ? 'Interés automático' : null,
                  acciones: botonesPendiente(oferta, true),
                  accionesPanel: botonesPendiente(oferta, false),
                })}
              </div>
            ))}
            {aplicadas.map((item) => filaRespondida(item, botonYaNoMeInteresa(item)))}
            {pausadas.map((item) => filaRespondida(item, null, true))}

            {cargandoRespondidas && <Cargando />}

            {descartadas.length > 0 && (
              <button
                type="button"
                className={`busquedas-descartadas-toggle ${verDescartadas ? 'abierto' : ''}`}
                aria-expanded={verDescartadas}
                onClick={() => setDescartadasAbiertas(!verDescartadas)}
              >
                <svg aria-hidden="true"><use href="#i-chevron-down" /></svg>
                <span>{descartadas.length === 1 ? '1 búsqueda que descartaste' : `${descartadas.length} búsquedas que descartaste`}</span>
                <span className="busquedas-descartadas-accion">{verDescartadas ? 'Ocultar' : 'Mostrar'}</span>
              </button>
            )}
            <Plegable abierto={verDescartadas}>{descartadas.map((item) => filaRespondida(item, item.activa ? (
              <button
                type="button"
                onClick={() => abrirModalReconsiderar(item.oferta_id, item.carta_presentacion_modo, item.preguntas_aplicar)}
                className="btn-primario"
                disabled={aplicandoId === item.oferta_id}
              >
                {aplicandoId === item.oferta_id ? 'Enviando...' : 'Aplicar'}
              </button>
            ) : null, true))}</Plegable>
          </div>
        </>
      );
    }
    return (
      <>
        {controles}
        {error && <p className="aviso-perfil">{error}</p>}
        {cuerpo}
      </>
    );
  };

  if (loading) return <CargaInicial />;

  // La tarjeta con el detalle abierto lo vuelve a cargar en este render; si ya
  // no está en la lista (aplicó, la descartó, la filtró), el panel se cierra.
  detalleRef.current = null;

  // Lo que Inicio y el modo match reusan de las tarjetas de búsqueda.
  const ayudasOferta = {
    gauge: (o, size) => (o.matcheabilidad != null ? <MatchGauge value={o.matcheabilidad} size={size} /> : null),
    sueldo: formatRemuneracion,
    // Mismo formato corto que las filas de Búsquedas ("4 hs/día · Híbrido 3x2"),
    // más el tipo de puesto, que en el Inicio y el modo match no está en
    // ningún otro lado (2026-11-23; antes "20 hs semanales · Híbrido (3 días…").
    datos: (o) => [
      etiquetaTipoPuesto(o.tipo_puesto),
      formatHorasCorto(o),
      o.modalidad === 'hibrido' ? (o.esquema_hibrido ? `Híbrido ${o.esquema_hibrido}` : 'Híbrido') : formatModalidadCorta(o),
      o.modalidad === 'remoto' && !o.localidad_trabajo ? null : formatUbicacion(o),
    ].filter(Boolean),
    detalle: renderDetalleOferta,
  };

  return (
    <div className="panel-container panel-container-alumno panel-marca">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-home" viewBox="0 0 24 24"><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" /><path d="M10 20v-6h4v6" /></symbol>
        <symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="i-gauge" viewBox="0 0 24 24"><path d="M4 15a8 8 0 1 1 16 0" /><path d="M12 15l4.2-5.2" /><circle cx="12" cy="15" r="1.4" /></symbol>
        <symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-4 4V5Z" /><path d="M8 9h8M8 12.5h5" /></symbol>
        <symbol id="i-archive" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="4" rx="1" /><rect x="5" y="8" width="14" height="12" rx="1" /><path d="M10 12h4" /></symbol>
        <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6L12 3Z" /></symbol>
        <symbol id="i-ban" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M5.5 5.5l13 13" /></symbol>
        <symbol id="i-check" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6" /></symbol>
        <symbol id="i-ajustes" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></symbol>
        <symbol id="i-check-circle" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></symbol>
        <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 4 2 20h20L12 4Z" /><path d="M12 10v4M12 17h.01" /></symbol>
        <symbol id="i-arrow-left" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></symbol>
        <symbol id="i-arrow-up" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></symbol>
        {/* "Bajar" de las entradas del perfil (*Form.js), reloj de la
            verificación en revisión y candado del LinkedIn bloqueado en
            "Cómo te ve una empresa" (2026-11-23: faltaban y se veían vacíos). */}
        <symbol id="i-arrow-down" viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6" /></symbol>
        <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></symbol>
        <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></symbol>
        {/* Chevron puro (sin el "palito" vertical de una flecha completa) a
            propósito, usado solo por .sidebar-chevron-icon (ver más abajo):
            con el path de una flecha completa (M12 5v14M6 13l6 6 6-6, la
            versión vieja de este símbolo), el "centro de masa" visual del
            ícono no coincide con el centro geométrico de rotación (50% 50%
            del box) — el trazo vertical suma peso hacia arriba en un
            sentido y la punta de flecha hacia el otro, así que al rotar
            180° (ver .abierto más abajo en PanelAlumno.css) el ícono se
            percibía "corrido" un par de px en vez de rotar en el lugar
            (pedido de Gonzalo: "que rote sobre su propio eje nomás"). Este
            chevron (M6 9l6 6 6-6, sin el palito) sí es simétrico respecto
            al centro de su propio bounding box — rota en el lugar sin
            ningún corrimiento visual. */}
        <symbol id="i-chevron-down" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></symbol>
        <symbol id="i-undo" viewBox="0 0 24 24"><path d="M4 10h9a5 5 0 0 1 0 10h-2" /><path d="M8 5 4 10l4 5" /></symbol>
        <symbol id="i-pencil" viewBox="0 0 24 24"><path d="M4 16.5V20h3.5L18.5 9 15 5.5 4 16.5Z" /><path d="M13 7.5 16.5 11" /></symbol>
        <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 4v16M4 12h16" /></symbol>
        <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /></symbol>
        <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M4 19h16" /></symbol>
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></symbol>
        <symbol id="i-cv" viewBox="0 0 24 24"><rect x="4.5" y="3" width="15" height="18" rx="2" /><circle cx="9.5" cy="9" r="2" /><path d="M7 14h10M7 17.5h6M13.5 8h3.5M13.5 10.5h3.5" /></symbol>
        <symbol id="i-paperclip" viewBox="0 0 24 24"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></symbol>
        <symbol id="i-dots-vertical" viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></symbol>
        <symbol id="i-check-double" viewBox="0 0 24 24"><path d="M2 12.5l5 5L17 7" /><path d="M9 12.5l5 5L24 7" /></symbol>
        <symbol id="i-image" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.6" /><path d="M4 17l5-5 4 4 3-3 4 4" /></symbol>
        <symbol id="i-maletin" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M9 8V5h6v3" /></symbol>
        <symbol id="i-empresa" viewBox="0 0 24 24"><path d="M5 21V4h9v17M14 10h5v11M3 21h18M8 8h3M8 12h3M8 16h3" /></symbol>
        <symbol id="i-building" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01" /></symbol>
        <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></symbol>
        <symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.6-9.5 9-9.5 9Z" /></symbol>
        {/* Logos de redes sociales para "Redes" del perfil de empresa que
            ve el alumno (2026-09-18) — idénticos a los de PanelEmpresa.js
            (cada archivo tiene su propia copia del sprite, ver CLAUDE.md). */}
        <symbol id="i-brand-linkedin" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124zM7.114 20.452H3.558V9h3.556v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" /></symbol>
        <symbol id="i-brand-instagram" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" /></symbol>
        <symbol id="i-brand-tiktok" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7v-6.3a7.431 7.431 0 0 0 4.33 1.4V7.08s-1.92.09-3.27-1.26z" /></symbol>
        <symbol id="i-brand-youtube" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></symbol>
        <symbol id="i-brand-facebook" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" /></symbol>
        <symbol id="i-brand-x" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></symbol>
        <symbol id="i-thumbs-down" viewBox="0 0 24 24"><path d="M7 14V4" /><path d="M7 14l2.5 6a1.5 1.5 0 0 0 2.8-.9L11 15h5.5a2 2 0 0 0 2-2.4l-1.4-7A2 2 0 0 0 15.1 4H7" /></symbol>
      </svg>
      {visorCVAlumno && (
        <VisorArchivo
          titulo="Tu CV"
          archivo={alumno?.cv_activo?.nombre_original}
          fecha={alumno?.cv_activo?.fecha_subida}
          url={visorCVAlumno.url}
          onDescargar={() => alumno?.cv_activo && descargarCV(alumno.cv_activo.id, alumno.cv_activo.nombre_original)}
          onCerrar={cerrarVisorCVAlumno}
        />
      )}
      {/* Barra superior de ancho completo (ronda de layout 2026-08-28,
          "izq sangrado + topbar" — ver claude/ronda-layout-topbar-sticky.md):
          logo de rookee a la izquierda de todo, avatar+nombre a la derecha
          de todo, alineados. "Salir" pasó al pie de la barra lateral
          (MenuLateral.js, 2026-11-04). */}
<div className="app-shell">
      <header className="app-topbar">
        <button type="button" className="app-topbar-logo app-topbar-logo-btn" aria-label="Ir al inicio" data-salida data-actual={vista === 'inicio' ? '' : undefined} onClick={() => cambiarVista('inicio')}>
          <LogoRookee variante="color" className="marca-logo-topbar" chico />
        </button>
        <div className="app-topbar-right">
          <BotonAyuda />
          <CampanaAvisos rutaAjustes="/panel-alumno?vista=notificaciones" />
          <SelectorTema />
          {alumno && (
            <button type="button" className="app-topbar-user-btn" data-actual={vista === 'perfil' ? '' : undefined} onClick={() => cambiarVista('perfil')}>
              {alumno.foto_url ? (
                <img src={`${API_URL}${alumno.foto_url}`} alt="" className="app-topbar-avatar-img" />
              ) : (
                <span className="app-topbar-avatar">{(alumno.nombre || '?').charAt(0).toUpperCase()}</span>
              )}
              <span className="sidebar-user">{alumno.nombre}</span>
            </button>
          )}
        </div>
      </header>
      {/* Sidebar + Main */}
      <div className="panel-body">
        <MenuLateral menu={menuLateral} onSalir={handleLogout}>
            <button
              type="button"
              className={`sidebar-item ${vista === 'inicio' || vista === 'matchear' ? 'active' : ''}`}
              onClick={() => cambiarVista('inicio')}
            >
              <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-home" /></svg></span>
              <span className="sidebar-item-texto">Inicio</span>
            </button>
            <button
              type="button"
              className={`sidebar-item ${esListaBusquedas ? 'active' : ''}`}
              onClick={() => cambiarVista('ofertas')}
            >
              <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-maletin" /></svg></span>
              <span className="sidebar-item-texto">Búsquedas</span>
            </button>
            <button
              type="button"
              className={`sidebar-item ${vista === 'mensajes' ? 'active' : ''}`}
              onClick={() => cambiarVista('mensajes')}
            >
              <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-chat" /></svg></span>
              <span className="sidebar-item-texto">Mensajes</span>
              {totalNoLeidosChatAlumno > 0 && (
                <span className="sidebar-badge" aria-label={`${totalNoLeidosChatAlumno} mensajes sin leer`}>{totalNoLeidosChatAlumno > 99 ? '99+' : totalNoLeidosChatAlumno}</span>
              )}
            </button>
            {EXPLORAR_EMPRESAS && (
              <button
                type="button"
                className={`sidebar-item ${vista === 'empresas' ? 'active' : ''}`}
                onClick={() => cambiarVista('empresas')}
              >
                <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-empresa" /></svg></span>
                <span className="sidebar-item-texto">Explorar Empresas</span>
              </button>
            )}
            <button
              type="button"
              className={`sidebar-item ${vista === 'mi-cv' ? 'active' : ''}`}
              onClick={() => cambiarVista('mi-cv')}
            >
              <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-cv" /></svg></span>
              <span className="sidebar-item-texto">Mi CV</span>
            </button>
        </MenuLateral>

        {/* Main Content */}
        <div className="panel-main-area">
        <main className={`main-content ${vista === 'mensajes' ? 'main-content-mensajes' : ''}`}>
          {avisoOferta && <p className="aviso-perfil">{avisoOferta}</p>}
          {modalPerfilEmpresa ? (
            // "Ver perfil completo" (2026-08-15, pedido de Gonzalo): antes
            // esto era un cartel/modal chico; ahora es una pantalla propia
            // dentro del panel — como `vista` no cambia al abrirlo, "←
            // Volver" simplemente lo cierra y aparece de nuevo, tal cual
            // estaba, la pestaña de la que vino (Mensajes, Explorar
            // empresas, o cualquiera de las 4 pestañas de ofertas).
            <div className="perfil-empresa-rookee-pagina">
              <button type="button" className="volver-btn" onClick={cerrarPerfilEmpresaChat}><svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>{esListaBusquedas ? 'Volver a Búsquedas' : ({
                empresas: 'Volver a Explorar Empresas', mensajes: 'Volver a Mensajes',
              })[vista] || 'Volver'}</button>
              {modalPerfilEmpresa.cargando ? (
                <Cargando texto="Cargando perfil" />
              ) : modalPerfilEmpresa.error ? (
                <p className="error-message">{modalPerfilEmpresa.error}</p>
              ) : modalPerfilEmpresa.datos && (
                // Perfil de la empresa para el rookee (Ronda 86, 2026-11-15):
                // ver PerfilEmpresaRookee.js. Las ofertas se siguen
                // desplegando adentro de la tarjeta (toggleDetalleOfertaPerfil
                // trae y cachea el detalle completo).
                <PerfilEmpresaRookee
                  datos={modalPerfilEmpresa.datos}
                  cantidadCompatibles={(modalPerfilEmpresa.datos.ofertas_activas || []).length}
                  ofertas={(modalPerfilEmpresa.datos.ofertas_activas || []).length > 0 ? (
                    <div className="ofertas-list perfil-completo-ofertas-lista">
                      {modalPerfilEmpresa.datos.ofertas_activas.map((o) => {
                        const abierta = ofertaDetallePerfilAbiertaId === o.id;
                        const detalleCompleto = ofertaDetallePerfilCache[o.id];
                        const cargandoDetalle = cargandoDetallePerfilId === o.id;
                        const errorDetalle = errorDetallePerfilId[o.id];
                        return renderTarjetaOferta(o, {
                          activa: true,
                          mostrarEmpresa: false,
                          abierta,
                          onToggle: () => toggleDetalleOfertaPerfil(o.id),
                          detalle: cargandoDetalle ? (
                            <Cargando texto="Cargando detalle" />
                          ) : errorDetalle ? (
                            <p className="error-message">{errorDetalle}</p>
                          ) : detalleCompleto ? (
                            renderDetalleOferta(detalleCompleto)
                          ) : null,
                          acciones: renderAccionesOferta(o),
                        });
                      })}
                    </div>
                  ) : (
                    <p className="pe-texto">Esta empresa no tiene ofertas activas compatibles con vos en este momento.</p>
                  )}
                />
              )}
            </div>
          ) : (
          <>
          {vista === 'mensajes' && (
            <PantallaMensajes
              rol="alumno"
              conversaciones={conversacionesChat}
              bandejaCargada={bandejaCargada}
              abiertaId={conversacionChatAbiertaId}
              abierta={conversacionChatAbierta}
              mensajes={mensajesChat}
              cargandoMensajes={cargandoMensajesChat}
              onAbrir={abrirConversacionChat}
              onVolver={volverDeHilo}
              texto={textoNuevoMensajeChat}
              onTexto={setTextoNuevoMensajeChat}
              onEnviar={enviarMensajeChatAlumno}
              enviando={enviandoMensajeChat}
              onEliminarMensaje={eliminarMensajeChatAlumno}
              onDescargarAdjunto={descargarAdjuntoMensajeAlumno}
              actualizandoBloqueo={actualizandoBloqueoChat}
              onAlternarBloqueo={alternarBloqueoConversacionAlumno}
              procesandoCierre={cerrandoChat}
              onAccionCierre={accionCierreChat}
              onReportar={abrirModalReporteChat}
              onMarcarNoLeida={marcarNoLeidaChat}
              onVerPerfilCompleto={(c) => abrirPerfilEmpresaChat(c.empresa_id)}
              onVerBusqueda={(ofertaId) => setSearchParams({ oferta: String(ofertaId) })}
              onIrABusquedas={() => cambiarVista('ofertas')}
            />
          )}

{confirmarBloqueoChat && conversacionChatAbierta && (
            <ModalConfirmacion
              titulo={`¿Bloquear la conversación con ${conversacionChatAbierta.otra_parte_nombre || 'la empresa'}?`}
              textoConfirmar="Bloquear"
              textoProcesando="Bloqueando..."
              peligro
              onConfirmar={() => { setConfirmarBloqueoChat(false); alternarBloqueoConversacionAlumno(true); }}
              onCancelar={() => setConfirmarBloqueoChat(false)}
            >
              <p>Mientras esté bloqueada, ninguno de los dos puede mandar mensajes. Podés desbloquearla cuando quieras desde el mismo menú.</p>
            </ModalConfirmacion>
          )}
          {certificadoABorrar && (
            <ModalConfirmacion
              titulo="¿Borrar este certificado?"
              textoConfirmar="Borrar certificado"
              peligro
              onConfirmar={() => borrarCertificado(certificadoABorrar.id, certificadoABorrar.tipo)}
              onCancelar={() => setCertificadoABorrar(null)}
            >
              <p><strong>{certificadoABorrar.nombre}</strong></p>
              <p>Las empresas dejan de verlo en tu perfil. No se puede deshacer.</p>
            </ModalConfirmacion>
          )}
          {modalReporteChat && conversacionChatAbierta && (
            <ReportarConversacion
              rol="alumno"
              conversacion={conversacionChatAbierta}
              onCerrar={cerrarModalReporteChat}
              onBloqueada={(c) => setConversacionesChat((prev) => prev.map((x) => (x.id === c.id ? c : x)))}
            />
          )}

          {vista === 'inicio' && alumno && !ofertasCargadas && <CargaBusquedas />}
          {vista === 'inicio' && alumno && ofertasCargadas && (
            <InicioRookee
              alumno={alumno} ofertas={ofertas} error={error} conversaciones={conversacionesChat} ayudas={ayudasOferta}
              onIr={cambiarVista} onEmpezar={() => cambiarVista('matchear')} onReanudar={() => cambiarEstadoBusqueda('activo')}
              onAbrirConversacion={(id) => { cambiarVista('mensajes'); abrirConversacionChat(id); }} recargar={cargarDatos}
              onEditarPerfil={() => { cambiarVista('perfil'); abrirEdicionSeccion('personales', 'tipos_puesto_preferidos'); }} onVerComoEmpresa={() => { cambiarVista('perfil'); abrirVistaEmpresa(); }}
            />
          )}
          {vista === 'matchear' && !ofertasCargadas && <CargaBusquedas />}
          {vista === 'matchear' && ofertasCargadas && (
            <ModoMatch
              ofertas={ofertas} ayudas={ayudasOferta} primeraVez={esPrimeraVez(alumno, ofertas)}
              motivosInteres={MOTIVOS_INTERES} motivosDescarte={MOTIVOS_DESCARTE} comoConocio={COMO_CONOCIO_OPCIONES}
              onRespondida={(id, estado) => setOfertas((prev) => prev.map((o) => (o.id === id ? { ...o, estado_interaccion: estado } : o)))}
              onSalir={() => { cambiarVista('inicio'); cargarDatos(); }}
              onVerAplicaciones={() => { cambiarVista('intereses'); cargarDatos(); }}
            />
          )}
          {esListaBusquedas && (
            <div className="ofertas-section">
              <h2>Búsquedas</h2>
              <Guia clave="busquedas-rookee" listo={!configInteres && !loading && ofertasCargadas} />
              {configInteres && alumno && (
                <>
                  <button type="button" className="volver-btn" onClick={() => pedirSalida(() => setConfigInteres(false))}>
                    <svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>Volver a {LISTAS_BUSQUEDAS.find((l) => l.id === vista)?.texto}
                  </button>
                  <InteresAutomatico
                    alumno={alumno}
                    opcionesModalidad={MODALIDADES_OPCIONES.map((value) => ({ value, label: formatModalidad(value) }))}
                    opcionesFranja={FRANJAS_OPCIONES.map((value) => ({ value, label: formatFranja(value) }))}
                    onGuardado={() => { cargarDatos(); cargarDatosDeVista(vista); }}
                  />
                </>
              )}
              {!configInteres && renderListaBusquedas()}
            </div>
          )}

          {vista === 'empresas' && (
            <div className="empresas-section">
              <h2>Explorar Empresas</h2>
              {cargandoEmpresas ? (
                <Cargando texto="Cargando empresas" />
              ) : errorEmpresas ? (
                <p className="error-message">{errorEmpresas}</p>
              ) : (
                <ExplorarEmpresas empresas={empresas} onAbrirEmpresa={abrirPerfilEmpresaDirecto} />
              )}
            </div>
          )}

          {vista === 'mi-cv' && <MiCV alumno={alumno} onIrAPerfil={() => cambiarVista('perfil')} />}

          {/* Notificaciones (Ronda 70): se llega desde la campanita o desde
              el pie de los mails; sin ítem en el menú. */}
          {vista === 'notificaciones' && (
            <div className="perfil-section">
              <h2>Notificaciones</h2>
              <AjustesAvisos />
            </div>
          )}

          {vista === 'perfil' && alumno && (() => {
            const estadoVerif = alumno.estado_verificacion_estudiante || 'sin_verificar';
            const graduado = esGraduado(alumno);
            const verificado = estadoVerif === 'verificado_automatico' || estadoVerif === 'verificado_manual';
            const edad = edadDe(alumno.fecha_nacimiento);
            const ubicacion = formatUbicacionAlumno(alumno);
            const subtitulo = [
              alumno.carrera,
              alumno.universidad,
              edad != null ? `${edad} años` : null,
              ubicacion !== '—' ? ubicacion : null,
            ].filter(Boolean).join(' · ');
            const faltan = faltantesPerfil();
            const completadosCV = cvNuevoPendiente?.procesado ? calcularOverridesCV(cvNuevoPendiente.sugeridos).completados.length : 0;
            return (
            <div className="perfil-section mi-perfil">
              <h2>Mi Perfil</h2>
              <Guia clave="perfil-rookee" listo={!editandoPerfil} />

              {/* Encabezado: foto, nombre y verificación como lo ve la empresa;
                  debajo, si está buscando y su CV. */}
              <div className="mp-encabezado">
                <div className="mp-identidad">
                  <button
                    type="button"
                    className={`mp-foto${alumno.foto_url ? '' : ' mp-foto-vacia'}`}
                    onClick={() => inputFotoRef.current?.click()}
                    disabled={subiendoFotoCV}
                    aria-label={alumno.foto_url ? 'Cambiar foto de perfil' : 'Subir foto de perfil'}
                    title={alumno.foto_url ? 'Cambiar foto' : 'Subir foto'}
                  >
                    {alumno.foto_url ? (
                      <img src={`${API_URL}${alumno.foto_url}`} alt="" />
                    ) : (
                      <>
                        <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-image" /></svg>
                        <span>{subiendoFotoCV ? 'Subiendo…' : 'Foto'}</span>
                      </>
                    )}
                  </button>
                  <input ref={inputFotoRef} type="file" accept="image/jpeg,image/png" onChange={manejarSeleccionFotoCV} hidden />

                  <div className="mp-identidad-texto">
                    <div className="mp-nombre-fila">
                      <h3 className="mp-nombre">{alumno.nombre} {alumno.apellido}</h3>
                      <span className={`badge badge-verificacion-${claseVerificacion(estadoVerif)}`}>
                        {verificado && <svg className="icon-inline" aria-hidden="true"><use href="#i-check-circle" /></svg>}
                        {estadoVerif === 'pendiente_revision' && <svg className="icon-inline" aria-hidden="true"><use href="#i-clock" /></svg>}
                        {etiquetaVerificacion(estadoVerif, alumno.situacion, alumno.certificado_vencido)}
                      </span>
                    </div>
                    {subtitulo && <p className="mp-subtitulo">{subtitulo}</p>}
                    {renderVerificacionLinea()}
                  </div>

                  <div className="perfil-encabezado-acciones">
                    <button type="button" className="btn-secundario-outline" onClick={abrirVistaEmpresa} disabled={vistaEmpresa === 'cargando'} data-guia="rk-vista-empresa">
                      <svg className="icon-inline" aria-hidden="true"><use href="#i-eye" /></svg>
                      {vistaEmpresa === 'cargando' ? 'Armando...' : 'Cómo te ve una empresa'}
                    </button>
                  </div>
                </div>
                {errorFotoCV && <div className="error-message">{errorFotoCV}</div>}

                <div className="mp-fila-estado">
                  <div className="mp-estado-busqueda" data-guia="rk-estado-busqueda">
                    <span className="mp-fila-rotulo" id="mp-estado-busqueda-rotulo">¿Estás buscando?</span>
                    <div className="selector-pastillas" role="radiogroup" aria-labelledby="mp-estado-busqueda-rotulo">
                      {[['activo', 'Sí'], ['pausado', 'No por ahora'], ['no_disponible', 'Ya conseguí trabajo']].map(([valor, texto]) => (
                        <button
                          key={valor}
                          type="button"
                          role="radio"
                          aria-checked={alumno.estado_busqueda === valor}
                          className={alumno.estado_busqueda === valor ? 'activo' : ''}
                          onClick={() => { if (alumno.estado_busqueda !== valor) cambiarEstadoBusqueda(valor); }}
                        >
                          {texto}
                        </button>
                      ))}
                    </div>
                  </div>
                  <span className="mp-fila-divisor" aria-hidden="true" />
                  <div className="mp-cv">
                    <span className="mp-fila-rotulo">Tu CV</span>
                    {alumno.cv_activo ? (
                      <>
                        <button type="button" className="perfil-link-archivo" onClick={() => verCVAlumno(alumno.cv_activo.id)} title="Ver CV">
                          <svg className="icon-inline" aria-hidden="true"><use href="#i-doc" /></svg>{alumno.cv_activo.nombre_original}
                        </button>
                        <button type="button" className="link-btn" onClick={() => inputCVRef.current?.click()} disabled={subiendoCambioCV}>
                          {subiendoCambioCV ? 'Subiendo y analizando...' : 'Cambiar'}
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="mp-cv-vacio">Todavía no subiste ninguno.</span>
                        <button type="button" className="mp-agregar" onClick={() => inputCVRef.current?.click()} disabled={subiendoCambioCV}>
                          {subiendoCambioCV ? 'Subiendo y analizando...' : '+ Subir CV'}
                        </button>
                      </>
                    )}
                    <input ref={inputCVRef} type="file" accept="application/pdf" onChange={manejarCambioCVEdicion} hidden />
                  </div>
                </div>
                {alumno.estado_busqueda && alumno.estado_busqueda !== 'activo' && (
                  <p className="campo-ayuda">Las empresas dejan de verte y no te mandamos búsquedas nuevas. Si aplicás a una, vuelve a "Sí".</p>
                )}

                {/* CV recién subido: lo que sacó la IA se ofrece, no se aplica solo. */}
                {cvNuevoPendiente && (
                  <div className="mp-aviso-cv" role="status">
                    {cvNuevoPendiente.procesado && completadosCV > 0 ? (
                      <>
                        <p><strong>Guardamos tu CV.</strong> ¿Querés completar tu perfil con lo que sacamos de él? Vas a poder revisar todo antes de guardar.</p>
                        <div className="mp-aviso-cv-acciones">
                          <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setCvNuevoPendiente(null)}>Ahora no</button>
                          <button type="button" className="btn-primario btn-chico" onClick={completarPerfilConCV}>Completar mi perfil</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p>
                          <strong>Guardamos tu CV.</strong>{' '}
                          {cvNuevoPendiente.procesado
                            ? 'No encontramos datos nuevos para sumar a tu perfil.'
                            : `No pudimos leerlo automáticamente (${cvNuevoPendiente.error || 'motivo desconocido'}).`}
                        </p>
                        <div className="mp-aviso-cv-acciones">
                          <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setCvNuevoPendiente(null)}>Entendido</button>
                        </div>
                      </>
                    )}
                  </div>
                )}
                {(errorCambioCV || errorCV) && <div className="error-message">{errorCambioCV || errorCV}</div>}
              </div>

                {vistaEmpresa && vistaEmpresa !== 'cargando' && (
                  <VistaPrevia
                    titulo="Así te ve una empresa"
                    aclaracion="No ve tu email, tu nacionalidad, tu fecha de nacimiento ni tu género."
                    onCerrar={() => setVistaEmpresa(null)}
                  >
                    {vistaEmpresa.error ? (
                      <p className="error-message">{vistaEmpresa.error}</p>
                    ) : (
                      <div className="vista-previa-hoja candidato-detalle-pagina">
                        <div className="vista-previa-encabezado-rookee">
                          {vistaEmpresa.datos.foto_url ? (
                            <img src={`${API_URL}${vistaEmpresa.datos.foto_url}`} alt="" className="vista-previa-foto" />
                          ) : (
                            <span className="vista-previa-foto vista-previa-foto-inicial" aria-hidden="true">
                              {(vistaEmpresa.datos.nombre || '?').charAt(0)}{(vistaEmpresa.datos.apellido || '').charAt(0)}
                            </span>
                          )}
                          <div>
                            <h4>{vistaEmpresa.datos.nombre} {vistaEmpresa.datos.apellido}</h4>
                            <p>{[vistaEmpresa.datos.carrera, vistaEmpresa.datos.universidad, vistaEmpresa.datos.edad != null ? `${vistaEmpresa.datos.edad} años` : null].filter(Boolean).join(' · ')}</p>
                          </div>
                        </div>
                        <PerfilEstudianteSecciones c={vistaEmpresa.datos} desde={1} ocultarSensibles />
                      </div>
                    )}
                  </VistaPrevia>
                )}


              {!editandoPerfil && faltan.length > 0 && (
                <div className="mp-faltan">
                  <div className="mp-faltan-texto">
                    <span className="mp-faltan-titulo">Completá tu perfil</span>
                    <span className="mp-faltan-bajada">Es lo que mira una empresa antes de decidir.</span>
                  </div>
                  <div className="mp-agregar-fila">
                    {faltan.map((f) => (
                      <button key={f.id} type="button" className="mp-agregar mp-agregar-claro" onClick={f.onClick}>
                        + {f.texto}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form
                className={`mp-secciones perfil-form${editandoPerfil ? ' mp-secciones-editando' : ''}`}
                onSubmit={(e) => { if (!editandoPerfil) { e.preventDefault(); return; } guardarPerfil(e); }}
              >
                {editandoPerfil && seccionEditando === 'todas' && resultadoCV && (
                  <div className="cv-resultado-ok mp-resultado-cv">
                    <p>
                      <svg className="icon-inline" aria-hidden="true"><use href="#i-check-circle" /></svg>
                      Completamos {resultadoCV.completados.length} {resultadoCV.completados.length === 1 ? 'campo' : 'campos'} con tu CV. Revisá que esté todo bien antes de guardar: todavía no se guardó nada.
                    </p>
                  </div>
                )}
                {renderSeccionPerfil('personales', '1. Datos personales', renderLecturaPersonales, renderCamposPersonales)}
                {renderSeccionPerfil('educacion', '2. Educación', renderLecturaEducacion, renderCamposEducacion)}
                {renderSeccionPerfil('profesional', '3. Perfil profesional', renderLecturaProfesional, renderCamposProfesional)}
                {editandoPerfil && seccionEditando === 'todas' && (
                  <div className="mp-acciones-todas">{renderAccionesEdicion()}</div>
                )}
              </form>

              <BajaCuenta rol="alumno" />
            </div>
            );
          })()}
          </>
          )}
        </main>
        {/* Panel de detalle de la búsqueda abierta (DetalleBusqueda.js). Va
            después de <main> a propósito: las tarjetas ya cargaron detalleRef. */}
        {detalleRef.current && (() => {
          const d = detalleRef.current;
          const lista = LISTAS_BUSQUEDAS.find((l) => l.id === vista);
          const cerrar = () => setOfertaDetalleAbiertaId(null);
          const nombreEmpresa = d.o.nombre_empresa;
          return (
            <>
              <div className="detalle-busqueda-fondo" onClick={cerrar} aria-hidden="true" />
              <DetalleBusqueda
                pendiente={d.pendiente}
                titulo={d.o.titulo}
                nombreEmpresa={nombreEmpresa}
                logo={d.logo}
                onVerEmpresa={d.onVerEmpresa}
                gauge={d.o.matcheabilidad != null ? <MatchGauge value={d.o.matcheabilidad} size={60} /> : null}
                acciones={d.acciones}
                volverTexto={lista ? `Volver a ${lista.texto}` : 'Volver'}
                onCerrar={cerrar}
              >
                {renderDetalleOferta(d.o, { conDescripcion: true })}
              </DetalleBusqueda>
            </>
          );
        })()}
        </div>
      </div>
      </div>

      {(() => {
        if (seleccionadas.length === 0) return null;
        if (vista !== 'ofertas') return null;
        return (
          <div className="barra-seleccion-sticky">
            <span>{seleccionadas.length} búsqueda{seleccionadas.length === 1 ? '' : 's'} seleccionada{seleccionadas.length === 1 ? '' : 's'}</span>
            <button type="button" className="btn-secundario-outline" onClick={abrirModalDescarteBloque}>
              No me interesa ({seleccionadas.length})
            </button>
          </div>
        );
      })()}

      {modalDescarte && (
        <CartelNoMeInteresa
          cabecera={modalDescarte.modo === 'bloque' ? null : cabeceraDe(modalDescarte.ofertaId)}
          modo={modalDescarte.modo}
          cantidad={modalDescarte.ofertaIds?.length || 0}
          esCambioDeOpinion={!!modalDescarte.esCambioDeOpinion}
          motivosIniciales={modalDescarte.motivos}
          comentarioInicial={modalDescarte.comentario}
          opciones={MOTIVOS_DESCARTE}
          dejarDeVer={modalDescarte.modo !== 'bloque' && tipoParaDejar(modalDescarte.ofertaId) ? textoDejarDeVer(tipoParaDejar(modalDescarte.ofertaId)) : null}
          enviando={modalDescarte.modo === 'bloque' && descartandoMasivo}
          error={errorModalDescarte}
          onCancelar={cerrarModalDescarte}
          onConfirmar={confirmarModalDescarte}
        />
      )}

      {modalReconsiderar && (
        <CartelAplicar
          volver
          cabecera={cabeceraDe(modalReconsiderar.ofertaId)}
          cartaModo={modalReconsiderar.cartaModo}
          preguntas={modalReconsiderar.preguntas}
          motivosOpciones={MOTIVOS_INTERES}
          comoOpciones={COMO_CONOCIO_OPCIONES}
          onCancelar={cerrarModalReconsiderar}
          onConfirmar={confirmarModalReconsiderar}
        />
      )}

      {modalCarta && (
        <CartelAplicar
          cabecera={cabeceraDe(modalCarta.ofertaId)}
          cartaModo={modalCarta.cartaModo}
          preguntas={modalCarta.preguntas}
          motivosOpciones={MOTIVOS_INTERES}
          comoOpciones={COMO_CONOCIO_OPCIONES}
          onCancelar={cerrarModalCarta}
          onConfirmar={confirmarModalCarta}
        />
      )}

    </div>
  );
}
