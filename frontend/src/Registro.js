import React, { useState, useEffect, useRef } from 'react';
import LogoRookee from './LogoRookee';
import { Link, useNavigate } from 'react-router-dom';
import './Registro.css';
import AceptacionLegal, { errorAceptacionLegal } from './AceptacionLegal';
import CampoFecha from './CampoFecha';
import CampoMesAnio from './CampoMesAnio';
import BuscadorSelect from './BuscadorSelect';
import { PROVINCIAS, OTRA_OPCION } from './data/ubicaciones';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import ExperienciaLaboralForm from './ExperienciaLaboralForm';
import EducacionForm from './EducacionForm';
import OtraExperienciaForm from './OtraExperienciaForm';
import IdiomaForm from './IdiomaForm';
import HabilidadesForm from './HabilidadesForm';
import { API_URL } from './config';
import MfaPaso from './MfaPaso';
import ConfirmarEmail from './ConfirmarEmail';
import ModalConfirmacion from './ModalConfirmacion';
import { guardarConfianza } from './sessionGuard';
import GoogleSignInButton from './GoogleSignInButton';
import { tiposParaGuardar, tiposDisponibles } from './SelectorTiposBuscados';
import { SITUACIONES, TIPOS_DOCUMENTO, DOCUMENTOS_GRADUADO, errorFechaEgreso, hoyISO, limiteEgresoISO, ANIOS_GRADUADO_RECIENTE, nacimientoMaximoISO, MENSAJE_MENOR_DE_EDAD } from './situacion';
import { ERROR_CONEXION, AYUDA_CONTRASENA } from './textos';
import { claseGrupo, ErrorCampo, resumenErrores, llevarAlPrimero, errorContrasena, errorEmail } from './erroresFormulario';

// "Flexible" sacada de las opciones (pedido de Gonzalo, 2026-09-14, cuarta
// ronda) — quedan solo las 3 franjas horarias concretas.
const FRANJAS_OPCIONES = ['MANANA', 'TARDE', 'NOCHE'];
const FRANJA_LABELS = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche' };
const MODALIDADES_OPCIONES = ['hibrido', 'presencial', 'remoto'];
const MODALIDAD_LABELS = { hibrido: 'Híbrido', presencial: 'Presencial', remoto: 'Remoto' };

// Conversores entre el shape de la API (mes/año entero o null) y el shape
// de los <select> del formulario (string, '' cuando no hay valor) para las
// entradas estructuradas de "Experiencia laboral"/"Educación" — copia
// exacta de los mismos conversores en PanelAlumno.js (2026-08-19,
// extensión al registro de las tarjetas repetibles que ya existían en
// "Editar perfil" desde el 2026-08-18, ver claude/diseno-cv-automatico.md,
// sección de entradas estructuradas). Se duplican acá a propósito, mismo
// criterio que ya usa el proyecto para no acoplar Registro.js (sin sesión)
// a PanelAlumno.js.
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

// Idiomas/Habilidades (2026-08-19) — mismo criterio de duplicación exacta
// de los conversores de PanelAlumno.js que el resto de este bloque.
const idiomaApiAForm = (e) => ({ idioma: e.idioma || '', nivel: e.nivel || '' });
const idiomaFormAApi = (e) => ({ idioma: e.idioma, nivel: e.nivel || null });

const habilidadApiAForm = (e) => ({ habilidad: e.habilidad || '' });
const habilidadFormAApi = (e) => ({ habilidad: e.habilidad });

// "Otras experiencias" (2026-09-18: pasó de textarea a tarjetas repetibles,
// mismo criterio que Experiencia laboral/Educación) — mismos conversores
// que PanelAlumno.js, duplicados acá a propósito.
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

const FORM_INICIAL = {
  acepta_terminos: false,
  acepta_datos: false,
  nombre: '',
  apellido: '',
  email: '',
  email_confirmacion: '',
  password: '',
  password_confirmacion: '',
  // Universidad/carrera pasaron de texto libre a select + "Otra" (mismo
  // patrón que "Editar perfil" en PanelAlumno.js) — el matching compara
  // texto exacto contra data/universidades.js y data/carreras.js, así que
  // conviene que ya desde el registro se carguen valores consistentes.
  universidadSeleccion: '',
  universidadOtroTexto: '',
  carreraSeleccion: '',
  carreraOtroTexto: '',
  // Nacionalidad: mismo patrón select + "Otra" que universidad/carrera,
  // pero con una lista de países mucho más completa (ver
  // data/nacionalidades.js) — pedido de Gonzalo del 2026-08-12: faltaba
  // este campo en el registro y la lista anterior (la de "Editar perfil")
  // solo cubría Latinoamérica + España + México.
  nacionalidadSeleccion: '',
  nacionalidadOtroTexto: '',
  // Obligatoria (2026-09-19): de acá se calcula la edad que ve la empresa.
  fecha_nacimiento: '',
  genero: '',
  // Estudiante o graduado/a (Ronda 65): un graduado puede usar un email
  // personal, no carga % de materias ni año de carrera, y sube su título.
  situacion: 'estudiante',
  // Tipos de puesto que busca (Ronda 66); arranca con todos marcados.
  tipos_puesto_preferidos: ['pasantia', 'part_time', 'full_time'],
  porcentaje_materias_aprobadas: '',
  promedio: '',
  modalidades_disponibles: [],
  provincia: '',
  localidad: '',
  franjas_disponibles: [],
  // Campos opcionales agregados junto con el autocompletado por CV: todos
  // los que la IA puede llegar a inferir de un PDF (ver
  // app/schemas/alumnos.py::CamposSugeridosCV) tienen que tener dónde caer
  // ya en el registro, si no el botón de CV completaría datos que se
  // pierden hasta que el alumno entre a "Editar perfil".
  anio_carrera: '',
  anio_ingreso: '',
  fecha_egreso_estimada: '',
  // Experiencia laboral, Educación, Idiomas y Habilidades pasaron de
  // input/textarea único a entradas repetibles (Experiencia/Educación:
  // 2026-08-19, extensión al registro; Idiomas/Habilidades: 2026-08-19,
  // pedido nuevo de Gonzalo — ver comentario de más abajo) — mismo shape
  // ([] de entradas) que sus equivalentes en PanelAlumno.js.
  experiencias_laborales: [],
  educaciones: [],
  idiomas_lista: [],
  habilidades_lista: [],
  // "Otras experiencias" pasó de textarea a tarjetas repetibles (2026-09-18,
  // pedido de Gonzalo: "dale la posibilidad de agregar experiencias al
  // igual que en experiencia laboral"), mismo shape que sus equivalentes de
  // arriba. "Hobbies" es sección nueva, mismo criterio.
  otras_experiencias_lista: [],
  hobbies_lista: [],
  presentacion_personal: '',
  linkedin_url: '',
  portfolio_url: '',
};

// Campos que puede sugerir el análisis de CV (POST /auth/analizar-cv) y que
// se cargan tal cual en el form — universidad/carrera/email/
// provincia/localidad se manejan aparte más abajo, cada uno con su propia
// lógica (select + "Otra", copiar a los dos campos de confirmación, etc.
// — ver manejarSeleccionCV).
// experiencia_laboral/otras_experiencias (2026-08-18): la IA sugiere
// "Experiencia laboral", "Educación" y "Otras experiencias" como listas de
// entradas estructuradas (experiencias_laborales/educaciones/
// otras_experiencias_lista en CamposSugeridosCV — ver
// app/services/cv_parser.py). Las tres se procesan aparte más abajo (ver
// ExperienciaLaboralForm/EducacionForm/OtraExperienciaForm y
// manejarSeleccionCV), no van en este set de campos "directos". "Otras
// experiencias" pasó de texto libre a tarjetas repetibles en la ronda
// 2026-09-18 (antes, entre el 2026-08-19 y esa fecha, seguía siendo un
// textarea a propósito — ver el historial de este archivo si hace falta
// ese detalle). "Hobbies" es sección nueva de esa misma ronda, sin
// sugerencia de la IA (no forma parte del parseo de CV).
// "habilidades"/"idiomas" se sacaron de este set (2026-08-19): pasaron de
// campos de texto libre a listas de entradas estructuradas
// (habilidades_lista/idiomas_lista) — se procesan aparte más abajo, mismo
// tratamiento que experiencias_laborales/educaciones.
const CAMPOS_CV_DIRECTOS = new Set([
  'nombre', 'apellido',
  'anio_carrera', 'promedio', 'porcentaje_materias_aprobadas',
  'fecha_egreso_estimada',
  'presentacion_personal',
  'linkedin_url', 'portfolio_url',
]);

const ETIQUETAS_CAMPOS_CV = {
  nombre: 'Nombre',
  apellido: 'Apellido',
  email: 'Email',
  provincia: 'Provincia',
  localidad: 'Localidad',
  universidad: 'Universidad',
  carrera: 'Carrera',
  anio_carrera: 'Año de carrera',
  promedio: 'Promedio',
  porcentaje_materias_aprobadas: '% materias aprobadas',
  fecha_egreso_estimada: 'Fecha de finalización estimada',
  presentacion_personal: 'Presentación personal',
  linkedin_url: 'LinkedIn',
  portfolio_url: 'Portfolio / GitHub',
  experiencias_laborales: 'Experiencia laboral',
  educaciones: 'Educación',
  idiomas_lista: 'Idiomas',
  habilidades_lista: 'Habilidades',
  otras_experiencias_lista: 'Otras experiencias',
};

// Grupo de opciones como pastillas (varias a la vez), con su error debajo.
function PastillasRegistro({ campo, etiqueta, opciones, valores, onToggle, errores }) {
  return (
    <fieldset className={claseGrupo(errores, campo, 'registro-empresa-grupo')} data-campo={campo}>
      <legend>{etiqueta}</legend>
      <div className="registro-empresa-pastillas">
        {opciones.map((o) => (
          <button
            key={o.value}
            type="button"
            className={valores.includes(o.value) ? 'activo' : ''}
            aria-pressed={valores.includes(o.value)}
            onClick={() => onToggle(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      <ErrorCampo errores={errores} campo={campo} />
    </fieldset>
  );
}

export default function Registro() {
  const navigate = useNavigate();
  const [form, setForm] = useState(FORM_INICIAL);
  // Link de una facultad (/registro?f=<id>, Ronda 101): llega con su
  // universidad elegida y la lista de carreras acotada a las suyas.
  const [facultadLink, setFacultadLink] = useState(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('f');
    if (!id || !/^\d+$/.test(id)) return;
    fetch(`${API_URL}/facultades/registro/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setFacultadLink(d);
        const conocida = UNIVERSIDADES_DISPONIBLES.includes(d.universidad);
        setForm((f) => (f.universidadSeleccion ? f : {
          ...f, universidadSeleccion: conocida ? d.universidad : OTRA_OPCION, universidadOtroTexto: conocida ? '' : d.universidad,
        }));
      })
      .catch(() => {});
  }, []);
  const carrerasOpciones = facultadLink && !facultadLink.todas_las_carreras && facultadLink.carreras.length
    && form.universidadSeleccion === facultadLink.universidad ? facultadLink.carreras : CARRERAS_DISPONIBLES;
  const [mostrarPassword, setMostrarPassword] = useState(false);
  // Registro en dos pasos (2026-11-11): 1 = tu cuenta, 2 = qué buscás.
  const [paso, setPaso] = useState(1);
  const [error, setError] = useState('');
  // Pasos que ya se intentaron enviar: desde ahí los errores se marcan en
  // cada campo y se van apagando a medida que se corrigen.
  const [intentados, setIntentados] = useState({});
  const [loading, setLoading] = useState(false);

  // Autocompletado por CV (ver claude/diseno-cv-automatico.md): igual que en
  // "Editar perfil" de PanelAlumno.js, nada se guarda solo — el PDF se
  // analiza contra POST /auth/analizar-cv (sin sesión, todavía no existe
  // la cuenta) y el resultado solo prellena estos mismos campos del
  // formulario para que el alumno los revise antes de crear la cuenta.
  const [subiendoCV, setSubiendoCV] = useState(false);
  // Consentimiento para que la IA lea el CV antes de crear la cuenta: la
  // casilla de datos del final todavía no se marcó (revisión legal 2026-11-24).
  const [aceptaCVIA, setAceptaCVIA] = useState(false);
  const [errorCV, setErrorCV] = useState('');
  const [resultadoCV, setResultadoCV] = useState(null);
  // Guarda el propio archivo (no solo el nombre) para poder volver a
  // subirlo una vez creada la cuenta — ver handleSubmit. POST
  // /auth/analizar-cv (sin sesión) nunca persiste el PDF, así que sin
  // esto el alumno se quedaba sin forma de descargar el CV que acababa
  // de usar para autocompletar el registro (pedido de Gonzalo del
  // 2026-08-12: "aparece el nombre del archivo que cargó, pero no
  // aparece para descargarlo nuevamente").
  const [archivoCV, setArchivoCV] = useState(null);

  // Graduados (Ronda 65): título / analítico / título en trámite. Se sube
  // recién cuando existe la cuenta (completarRegistro), igual que el CV.
  const [documentoGraduado, setDocumentoGraduado] = useState(null);
  const [tipoDocumentoGraduado, setTipoDocumentoGraduado] = useState('titulo');
  const [mfaPendiente, setMfaPendiente] = useState(null);
  // Después de crear la cuenta: el código que confirma el email (sin él no
  // hay sesión). { confirmar_token, email } + `password` si viene de
  // "Continuar ese registro" (reemplaza a la contraseña de ese registro).
  const [confirmacion, setConfirmacion] = useState(null);
  // El email ya tiene un registro sin confirmar: cartel para continuarlo.
  const [sinConfirmar, setSinConfirmar] = useState(false);
  const [continuando, setContinuando] = useState(false);
  // Email que ya tiene una cuenta confirmada (lo dice el backend en el paso 1).
  const [emailOcupado, setEmailOcupado] = useState('');

  // Prefill al llegar desde "Iniciar sesión con Google" en Login.js, cuando
  // el backend contestó requiere_registro=True (primera vez que ese email
  // aparece — ver POST /auth/google/alumno). Login.js deja los datos en
  // sessionStorage antes de navegar acá (window.location.href cruza una
  // página completa, no hay state de React Router que sobreviva eso) — se
  // lee y se borra una sola vez al montar, mismo patrón que
  // consumirAvisoSesionExpirada en sessionGuard.js.
  useEffect(() => {
    const crudo = sessionStorage.getItem('googleRegistroPrefill');
    if (!crudo) return;
    sessionStorage.removeItem('googleRegistroPrefill');
    try {
      const { nombre, apellido, email } = JSON.parse(crudo);
      setForm((f) => ({
        ...f,
        nombre: nombre || f.nombre, apellido: apellido || f.apellido,
        email: email || f.email, email_confirmacion: email || f.email_confirmacion,
      }));
    } catch (err) {
      console.error(err);
    }
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    // Al cambiar de situación, la fecha de egreso se borra si no sirve para
    // la nueva: la del estudiante es futura, la del profesional de los
    // últimos 3 años (2026-11-27).
    if (name === 'situacion') {
      setForm((f) => {
        const fecha = f.fecha_egreso_estimada;
        const sirve = !fecha || (value === 'graduado' ? !errorFechaEgreso(fecha) : fecha >= hoyISO());
        return { ...f, situacion: value, fecha_egreso_estimada: sirve ? fecha : '' };
      });
      return;
    }
    setForm((f) => ({ ...f, [name]: value }));
  };

  // "Presentación personal": el alumno no puede arrastrar el tamaño del
  // campo a mano (resize: none en CSS) — en vez de eso, el campo arranca
  // con su alto inicial (rows) y crece solo a medida que el texto lo
  // necesita (pedido de Gonzalo, 2026-09-14, cuarta ronda). Se recalcula
  // tanto al tipear (onInput) como cuando el valor cambia por otra vía
  // (autocompletado por CV, prefill de Google) — de ahí el useEffect de
  // abajo además del handler. "Otras experiencias" tenía el mismo
  // tratamiento hasta que pasó a tarjetas repetibles (2026-09-18).
  const presentacionRef = useRef(null);

  const autoAjustarTextarea = (el) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => { autoAjustarTextarea(presentacionRef.current); }, [form.presentacion_personal]);

  const toggleFranja = (franja) => {
    setForm((f) => ({
      ...f,
      franjas_disponibles: f.franjas_disponibles.includes(franja)
        ? f.franjas_disponibles.filter((x) => x !== franja)
        : [...f.franjas_disponibles, franja],
    }));
  };

  const toggleModalidad = (modalidad) => {
    setForm((f) => ({
      ...f,
      modalidades_disponibles: f.modalidades_disponibles.includes(modalidad)
        ? f.modalidades_disponibles.filter((x) => x !== modalidad)
        : [...f.modalidades_disponibles, modalidad],
    }));
  };

  // Dispara el análisis del PDF elegido (POST /auth/analizar-cv, sin
  // sesión) y prellena el formulario con lo que la IA pudo inferir — nunca
  // pisa un campo con vacío/null, así que lo que el alumno ya haya
  // tipeado a mano queda igual si la IA no pudo inferir ese campo puntual.
  // No se crea ninguna cuenta ni se guarda nada todavía: eso sigue
  // pasando recién al apretar "Crear cuenta".
  const manejarSeleccionCV = async (e) => {
    const archivo = e.target.files[0];
    e.target.value = ''; // para poder volver a elegir el mismo archivo después
    if (!archivo) return;
    setSubiendoCV(true);
    setErrorCV('');
    setResultadoCV(null);
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    cuerpo.append('acepta_analisis', 'true');
    try {
      const res = await fetch(`${API_URL}/auth/analizar-cv`, {
        method: 'POST',
        body: cuerpo,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorCV(data.detail || 'No se pudo analizar el CV.');
        return;
      }

      const sugeridos = data.campos_sugeridos || {};
      const overrides = {};
      const completados = [];

      if (sugeridos.universidad) {
        const conocida = UNIVERSIDADES_DISPONIBLES.includes(sugeridos.universidad);
        overrides.universidadSeleccion = conocida ? sugeridos.universidad : OTRA_OPCION;
        overrides.universidadOtroTexto = conocida ? '' : sugeridos.universidad;
        completados.push('universidad');
      }
      if (sugeridos.carrera) {
        const conocida = CARRERAS_DISPONIBLES.includes(sugeridos.carrera);
        overrides.carreraSeleccion = conocida ? sugeridos.carrera : OTRA_OPCION;
        overrides.carreraOtroTexto = conocida ? '' : sugeridos.carrera;
        completados.push('carrera');
      }

      // Email: lo copiamos a los dos campos (email + confirmación). No hay
      // riesgo de "typo entre dos tipeos" como cuando lo escribe una
      // persona porque los dos vienen del mismo dato — y si el alumno edita
      // uno a mano después sin tocar el otro, la validación de "los emails
      // no coinciden" sigue actuando como red de seguridad.
      if (sugeridos.email) {
        overrides.email = sugeridos.email;
        overrides.email_confirmacion = sugeridos.email;
        completados.push('email');
      }

      // Provincia: mismo patrón "¿está en nuestra lista curada?" que
      // universidad/carrera, para no pisar el <select> con un valor crudo
      // de la IA que no matchea ninguna opción (ver data/ubicaciones.js).
      // No tiene opción "Otra" en el formulario (la lista de 24 provincias
      // es exhaustiva), así que si no matchea ninguna, se descarta
      // directamente y el alumno la elige a mano.
      if (sugeridos.provincia) {
        const match = PROVINCIAS.find((p) => p.toLowerCase() === sugeridos.provincia.trim().toLowerCase());
        if (match) {
          overrides.provincia = match;
          completados.push('provincia');
        }
      }
      // Localidad es texto libre (pedido de Gonzalo del 2026-08-12), así
      // que a diferencia de provincia no hace falta matchearla contra
      // ninguna lista curada — se vuelca tal cual.
      if (sugeridos.localidad) {
        overrides.localidad = sugeridos.localidad;
        completados.push('localidad');
      }

      for (const campo of CAMPOS_CV_DIRECTOS) {
        const valor = sugeridos[campo];
        if (valor === null || valor === undefined || valor === '') continue;
        overrides[campo] = valor;
        completados.push(campo);
      }

      // Experiencia laboral / Educación (2026-08-19): vienen como listas en
      // el shape de la API (mes/año entero o null) — hay que pasarlas por
      // los conversores *ApiAForm antes de meterlas en el estado del
      // formulario (que usa strings), mismo tratamiento que
      // iniciarEdicionPerfil en PanelAlumno.js. Una lista vacía significa
      // "la IA no encontró nada de esto en el PDF", no "encontró una
      // entrada vacía" — se descarta igual que null/undefined/'' para no
      // pisar entradas que el alumno ya haya cargado a mano mientras
      // esperaba el análisis.
      if (Array.isArray(sugeridos.experiencias_laborales) && sugeridos.experiencias_laborales.length > 0) {
        overrides.experiencias_laborales = sugeridos.experiencias_laborales.map(experienciaApiAForm);
        completados.push('experiencias_laborales');
      }
      if (Array.isArray(sugeridos.educaciones) && sugeridos.educaciones.length > 0) {
        overrides.educaciones = sugeridos.educaciones.map(educacionApiAForm);
        completados.push('educaciones');
      }

      // Idiomas / Habilidades (2026-08-19) — mismo tratamiento que
      // experiencias_laborales/educaciones de arriba: vienen como listas
      // en el shape de la API, se descartan si vienen vacías (la IA no
      // encontró nada de esto en el PDF).
      if (Array.isArray(sugeridos.idiomas_lista) && sugeridos.idiomas_lista.length > 0) {
        overrides.idiomas_lista = sugeridos.idiomas_lista.map(idiomaApiAForm);
        completados.push('idiomas_lista');
      }
      if (Array.isArray(sugeridos.habilidades_lista) && sugeridos.habilidades_lista.length > 0) {
        overrides.habilidades_lista = sugeridos.habilidades_lista.map(habilidadApiAForm);
        completados.push('habilidades_lista');
      }

      // Otras experiencias (2026-09-18: pasó a tarjetas repetibles, mismo
      // tratamiento que experiencias_laborales/educaciones de arriba).
      if (Array.isArray(sugeridos.otras_experiencias_lista) && sugeridos.otras_experiencias_lista.length > 0) {
        overrides.otras_experiencias_lista = sugeridos.otras_experiencias_lista.map(otraExperienciaApiAForm);
        completados.push('otras_experiencias_lista');
      }

      setForm((f) => ({ ...f, ...overrides }));
      setResultadoCV({ procesado: data.procesado, error: data.error, completados, nombreArchivo: archivo.name });
      setArchivoCV(archivo);
    } catch (err) {
      setErrorCV(ERROR_CONEXION);
      console.error(err);
    } finally {
      setSubiendoCV(false);
    }
  };

  // Permite volver a descargar, desde acá mismo, el CV que se acaba de
  // analizar — pedido de Gonzalo del 2026-08-12: "que pueda apretar el
  // nombre [del archivo] y que sea como un hipervínculo que al apretarlo,
  // le descargue el cv". A esta altura del registro todavía no existe
  // ninguna cuenta (ver comentario de archivoCV más arriba), así que no
  // hay nada que pedirle al backend: el propio archivo ya está en memoria
  // (el mismo File que el alumno eligió), así que arma una URL local con
  // él y dispara la descarga desde el navegador, sin ningún request de
  // por medio. Mismo patrón (blob + <a> temporal) que descargarCV en
  // PanelAlumno.js, solo que ahí hace falta pedirle el archivo al backend
  // (autenticado) porque el CV ya está persistido, y acá no.
  const descargarCVLocal = () => {
    if (!archivoCV) return;
    const url = URL.createObjectURL(archivoCV);
    const a = document.createElement('a');
    a.href = url;
    a.download = archivoCV.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };


  // Se ejecuta recién cuando el MFA quedó confirmado (MfaPaso): `data` es la
  // sesión completa (access_token). Antes de eso no hay sesión.
  const completarRegistro = async (data) => {
    // Sin el email confirmado no hay sesión: primero el código. En el
    // entorno de prueba (VERIFICAR_EMAIL_AUTOMATICO) llega la sesión directo.
    if (data.confirmar_email) { setConfirmacion(data); return; }
    guardarConfianza('alumno', data.token_confianza);
      localStorage.setItem('token', data.access_token);
      localStorage.setItem('role', 'alumno');

      // Si el alumno usó "Completar con mi CV" para autocompletar el
      // registro, ese archivo nunca quedó guardado (POST
      // /auth/analizar-cv es solo un análisis, sin sesión todavía no hay
      // cuenta a la que asociarlo) — ahora que la cuenta ya existe y
      // tenemos token, lo volvemos a subir a POST /alumnos/cv para que
      // quede como su CV activo y lo pueda descargar de nuevo desde
      // "Editar perfil". Falla en silencio si algo sale mal: el registro
      // en sí ya se completó, no queremos bloquear ni asustar al alumno
      // por esto — como mucho, puede volver a subir el mismo PDF a mano.
      if (archivoCV) {
        try {
          const cuerpoCV = new FormData();
          cuerpoCV.append('archivo', archivoCV);
          await fetch(`${API_URL}/alumnos/cv`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${data.access_token}` },
            body: cuerpoCV,
          });
        } catch (errCV) {
          console.error('No se pudo guardar el CV como archivo activo del rookee:', errCV);
        }
      }

      // Graduados (Ronda 65): el título/analítico se sube ahora, y el
      // backend lo pasa por la pre-revisión con IA. Mismo criterio que el
      // CV: si falla, lo puede volver a subir desde Mi Perfil.
      if (form.situacion === 'graduado' && documentoGraduado) {
        try {
          const cuerpoDoc = new FormData();
          cuerpoDoc.append('archivo', documentoGraduado);
          cuerpoDoc.append('tipo_documento', tipoDocumentoGraduado);
          await fetch(`${API_URL}/alumnos/constancia`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${data.access_token}` },
            body: cuerpoDoc,
          });
        } catch (errDoc) {
          console.error('No se pudo subir el título:', errDoc);
        }
      }

      navigate('/panel-alumno');
  };

  // "Continuar ese registro": manda un código al email del registro sin
  // confirmar. Al confirmarlo entra con esa cuenta y la contraseña de ahora.
  const continuarRegistro = async () => {
    setContinuando(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/auth/email/continuar-registro`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email.trim() }),
      });
      const data = await res.json();
      setSinConfirmar(false);
      if (!res.ok) { setError(typeof data.detail === 'string' ? data.detail : 'No se pudo continuar el registro.'); return; }
      setConfirmacion({ ...data, password: form.password });
    } catch (err) {
      setSinConfirmar(false);
      setError(ERROR_CONEXION);
    } finally {
      setContinuando(false);
    }
  };

  // Paso 1: lo mínimo para tener cuenta. Se valida antes de pasar al 2.
  // Devuelven { campo: mensaje } en el orden de la pantalla (erroresFormulario.js).
  const erroresPaso1 = () => {
    const e = {};
    if (!form.nombre.trim()) e.nombre = 'Completá tu nombre.';
    if (!form.apellido.trim()) e.apellido = 'Completá tu apellido.';
    if (!form.universidadSeleccion) e.universidad = 'Elegí tu universidad.';
    else if (form.universidadSeleccion === OTRA_OPCION && !form.universidadOtroTexto.trim()) e.universidad = 'Escribí el nombre de tu universidad.';
    if (!form.carreraSeleccion) e.carrera = 'Elegí tu carrera.';
    else if (form.carreraSeleccion === OTRA_OPCION && !form.carreraOtroTexto.trim()) e.carrera = 'Escribí el nombre de tu carrera.';
    if (!form.fecha_nacimiento) e.fecha_nacimiento = 'Ingresá tu fecha de nacimiento.';
    else if (form.fecha_nacimiento > nacimientoMaximoISO()) e.fecha_nacimiento = MENSAJE_MENOR_DE_EDAD;
    const errMail = errorEmail(form.email);
    if (errMail) e.email = errMail;
    else if (emailOcupado && form.email.trim().toLowerCase() === emailOcupado) e.email = 'Ya hay una cuenta con este email. Iniciá sesión.';
    const errClave = errorContrasena(form.password);
    if (errClave) e.password = errClave;
    return e;
  };

  const erroresPaso2 = () => {
    const graduado = form.situacion === 'graduado';
    const e = {};
    if (tiposParaGuardar(form.situacion, form.tipos_puesto_preferidos).length === 0) e.tipos = 'Elegí al menos un tipo de puesto.';
    if (form.modalidades_disponibles.length === 0) e.modalidades = 'Elegí al menos una modalidad.';
    if (form.franjas_disponibles.length === 0) e.franjas = 'Elegí al menos un horario.';
    if (!form.provincia) e.provincia = 'Elegí tu provincia.';
    if (!form.localidad.trim()) e.localidad = 'Ingresá tu localidad.';
    if (!graduado && form.porcentaje_materias_aprobadas === '') e.porcentaje = 'Ingresá el porcentaje de materias aprobadas.';
    if (!graduado && !form.anio_carrera) e.anio_carrera = 'Ingresá el año que cursás.';
    if (!graduado && !form.fecha_egreso_estimada) e.fecha_egreso = 'Ingresá cuándo pensás recibirte.';
    if (graduado && errorFechaEgreso(form.fecha_egreso_estimada)) e.fecha_egreso = errorFechaEgreso(form.fecha_egreso_estimada);
    const legal = errorAceptacionLegal(form);
    if (legal) e.legales = legal;
    return e;
  };

  const errores = intentados[paso] ? (paso === 1 ? erroresPaso1() : erroresPaso2()) : {};

  const irAlPaso2 = async (e) => {
    e.preventDefault();
    setError('');
    const errs = erroresPaso1();
    if (Object.keys(errs).length) {
      setIntentados((i) => ({ ...i, 1: true }));
      llevarAlPrimero(errs);
      return;
    }
    // Antes de pedir el paso 2: ¿ese email ya tiene cuenta o un registro sin
    // confirmar? Si no se puede consultar, sigue (el registro lo vuelve a mirar).
    try {
      const res = await fetch(`${API_URL}/auth/email/estado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email.trim() }),
      });
      if (res.ok) {
        const { estado } = await res.json();
        if (estado === 'registrado') {
          setEmailOcupado(form.email.trim().toLowerCase());
          setIntentados((i) => ({ ...i, 1: true }));
          llevarAlPrimero({ email: true });
          return;
        }
        if (estado === 'sin_confirmar') { setSinConfirmar(true); return; }
      }
    } catch (err) { /* sigue */ }
    setPaso(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const volverAlPaso1 = () => {
    setError('');
    setPaso(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // "Continuar con Google" en el paso 1: si ya hay cuenta con ese email
  // manda a iniciar sesión; si no, completa nombre, apellido y email.
  const registroConGoogle = async (credential) => {
    setError('');
    try {
      const res = await fetch(`${API_URL}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.detail || 'No se pudo usar tu cuenta de Google.'); return; }
      if (!data.requiere_registro) {
        setError('Ya tenés una cuenta con ese email. Iniciá sesión.');
        return;
      }
      setForm((f) => ({
        ...f,
        nombre: data.nombre || f.nombre, apellido: data.apellido || f.apellido, email: data.email || f.email,
      }));
    } catch (err) {
      setError(ERROR_CONEXION);
      console.error(err);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const errs1 = erroresPaso1();
    if (Object.keys(errs1).length) {
      // No debería pasar (el paso 1 se valida antes), pero por las dudas.
      setIntentados({ 1: true });
      setPaso(1);
      llevarAlPrimero(errs1);
      return;
    }
    const errs = erroresPaso2();
    if (Object.keys(errs).length) {
      setIntentados((i) => ({ ...i, 2: true }));
      llevarAlPrimero(errs);
      return;
    }

    const graduado = form.situacion === 'graduado';
    const universidadFinal = form.universidadSeleccion === OTRA_OPCION ? form.universidadOtroTexto : form.universidadSeleccion;
    const carreraFinal = form.carreraSeleccion === OTRA_OPCION ? form.carreraOtroTexto : form.carreraSeleccion;

    setLoading(true);
    try {
      // Solo viaja lo que la persona vio en pantalla: lo que sugiere el CV
      // se revisa en el paso 2 antes de guardarse.
      const body = {
        acepta_terminos: form.acepta_terminos,
        acepta_datos: form.acepta_datos,
        acepta_analisis_cv: aceptaCVIA && !!resultadoCV,
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim(),
        email: form.email.trim(),
        password: form.password,
        universidad: universidadFinal,
        carrera: carreraFinal,
        situacion: form.situacion,
        tipos_puesto_preferidos: tiposParaGuardar(form.situacion, form.tipos_puesto_preferidos),
        porcentaje_materias_aprobadas: graduado ? 100 : parseFloat(form.porcentaje_materias_aprobadas),
        promedio: form.promedio === '' ? null : parseFloat(form.promedio),
        modalidades_disponibles: form.modalidades_disponibles,
        provincia: form.provincia || null,
        localidad: form.localidad.trim() || null,
        fecha_nacimiento: form.fecha_nacimiento,
        franjas_disponibles: form.franjas_disponibles,
        anio_carrera: graduado || form.anio_carrera === '' ? null : parseInt(form.anio_carrera, 10),
        // Del profesional va solo mes y año (día 1), aunque venga del CV con día.
        fecha_egreso_estimada: form.fecha_egreso_estimada
          ? (graduado ? `${form.fecha_egreso_estimada.slice(0, 8)}01` : form.fecha_egreso_estimada)
          : null,
        ...(resultadoCV && resultadoCV.procesado ? {
          experiencias_laborales: form.experiencias_laborales.map(experienciaFormAApi),
          educaciones: form.educaciones.map(educacionFormAApi),
          idiomas_lista: form.idiomas_lista.map(idiomaFormAApi),
          habilidades_lista: form.habilidades_lista.map(habilidadFormAApi),
          otras_experiencias_lista: form.otras_experiencias_lista.map(otraExperienciaFormAApi),
          presentacion_personal: form.presentacion_personal || null,
          linkedin_url: form.linkedin_url || null,
          portfolio_url: form.portfolio_url || null,
        } : {}),
      };

      const response = await fetch(`${API_URL}/auth/registro/alumno`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (response.ok) {
        if (data.access_token || data.confirmar_email) await completarRegistro(data);
        else setMfaPendiente(data);
      } else if (response.status === 409 && data.detail && data.detail.codigo === 'registro_sin_confirmar') {
        setSinConfirmar(true);
      } else {
        const detalle = Array.isArray(data.detail)
          ? data.detail.map((d) => (d.msg || '').replace(/^Value error, /, '')).join(' ')
          : (data.detail || 'Error al registrarte.');
        setError(detalle);
      }
    } catch (err) {
      setError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  if (mfaPendiente && !confirmacion) {
    return (
      <div className="registro-container">
        <div className="registro-box registro-box-angosta">
          <div className="registro-header">
            <h1><LogoRookee className="marca-logo-acceso" /></h1>
            <p>Un paso más: protegé tu cuenta</p>
          </div>
          <MfaPaso mfa={mfaPendiente} onExito={completarRegistro} />
        </div>
      </div>
    );
  }

  if (confirmacion) {
    return (
      <div className="registro-container">
        <div className="registro-box registro-box-angosta">
          <div className="registro-header">
            <h1><LogoRookee className="marca-logo-acceso" /></h1>
          </div>
          <ConfirmarEmail
            confirmacion={confirmacion}
            password={confirmacion.password}
            onExito={completarRegistro}
            onVolver={() => setConfirmacion(null)}
            textoVolver="Cambiar el email"
          />
        </div>
      </div>
    );
  }

  const graduado = form.situacion === 'graduado';
  const conCV = resultadoCV && resultadoCV.procesado;

  const ojo = (visible) => (
    <svg className="icon-inline" style={{ margin: 0 }} aria-hidden="true"><use href={visible ? '#i-eye-off' : '#i-eye'} /></svg>
  );

  const bloqueCV = (
    <div className="cv-registro-bloque">
      <label className={`cv-upload-btn${subiendoCV || !aceptaCVIA ? ' disabled' : ''}`}>
        {subiendoCV ? 'Analizando tu CV...' : <><svg className="icon-inline" aria-hidden="true"><use href="#i-doc" /></svg>Completar con mi CV</>}
        <input type="file" accept="application/pdf" onChange={manejarSeleccionCV} disabled={subiendoCV || !aceptaCVIA} style={{ display: 'none' }} />
      </label>
      <p className="campo-ayuda">
        Subí tu CV en PDF y completamos los campos por vos. Revisás todo antes de crear la cuenta.
      </p>
      <label className={`checkbox-option cv-consentimiento${aceptaCVIA ? ' checkbox-option-marcado' : ''}`}>
        <input type="checkbox" checked={aceptaCVIA} onChange={(e) => setAceptaCVIA(e.target.checked)} />
        <span>
          Acepto que un servicio de inteligencia artificial en Estados Unidos (OpenAI) lea mi CV para completar
          los campos, como explica la <a href="/privacidad" target="_blank" rel="noopener noreferrer">Política de Privacidad</a>.
        </span>
      </label>
      {errorCV && <div className="error-message">{errorCV}</div>}
      {resultadoCV && (
        <div className={resultadoCV.procesado ? 'cv-resultado-ok' : 'cv-resultado-atencion'}>
          {resultadoCV.procesado ? (
            resultadoCV.completados.length > 0 ? (
              <p>
                <svg className="icon-inline" aria-hidden="true"><use href="#i-check-circle" /></svg>Analizamos{' '}
                <button type="button" className="cv-nombre-archivo-link" onClick={descargarCVLocal}>{resultadoCV.nombreArchivo}</button>{' '}
                y completamos: {resultadoCV.completados.map((c) => ETIQUETAS_CAMPOS_CV[c] || c).join(', ')}.
              </p>
            ) : (
              <p>
                Analizamos{' '}
                <button type="button" className="cv-nombre-archivo-link" onClick={descargarCVLocal}>{resultadoCV.nombreArchivo}</button>{' '}
                pero no encontramos datos para completar.
              </p>
            )
          ) : (
            <p>
              <svg className="icon-inline" aria-hidden="true"><use href="#i-alert" /></svg>No pudimos analizar{' '}
              <button type="button" className="cv-nombre-archivo-link" onClick={descargarCVLocal}>{resultadoCV.nombreArchivo}</button>{' '}
              ({resultadoCV.error || 'motivo desconocido'}). Completá los datos a mano.
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="registro-container">
      {sinConfirmar && (
        <ModalConfirmacion
          titulo="Ya empezaste a registrarte con este email"
          textoConfirmar="Continuar ese registro"
          textoProcesando="Mandando el código…"
          textoCancelar="Usar otro email"
          procesando={continuando}
          onConfirmar={continuarRegistro}
          onCancelar={() => { setSinConfirmar(false); setPaso(1); }}
        >
          <p>
            Pero no confirmaste el correo. Te mandamos un código a <strong>{form.email.trim()}</strong> y
            entrás con los datos de ese registro y la contraseña que acabás de elegir.
          </p>
        </ModalConfirmacion>
      )}
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-eye-off" viewBox="0 0 24 24"><path d="M3 3l18 18" /><path d="M9.9 5.2C10.6 5.1 11.3 5 12 5c6.5 0 10 7 10 7-.6 1.1-1.5 2.4-2.7 3.5M6.4 6.4C3.8 8.1 2 12 2 12s3.5 7 10 7c1.1 0 2.1-.2 3-.5" /></symbol>
        <symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="i-check-circle" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></symbol>
        <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 4 2 20h20L12 4Z" /><path d="M12 10v4M12 17h.01" /></symbol>
        <symbol id="i-x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></symbol>
        <symbol id="i-arrow-up" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></symbol>
        <symbol id="i-arrow-down" viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6" /></symbol>
      </svg>
      <div className="registro-box registro-alumno registro-pasos">
        <div className="registro-pasos-encabezado">
          <LogoRookee className="marca-logo-acceso registro-pasos-logo" />
          <ol className="registro-pasos-lista" aria-label="Pasos">
            <li className={paso === 1 ? 'activo' : 'hecho'} aria-current={paso === 1 ? 'step' : undefined}><span>{paso === 1 ? '1' : '✓'}</span>Tu cuenta</li>
            <li className="registro-pasos-raya" aria-hidden="true" />
            <li className={paso === 2 ? 'activo' : ''} aria-current={paso === 2 ? 'step' : undefined}><span>2</span>Qué buscás</li>
          </ol>
        </div>

        {paso === 1 ? (
          <form onSubmit={irAlPaso2} className="registro-form" noValidate>
            <div>
              <h2 className="registro-pasos-titulo">Creá tu cuenta</h2>
              <p className="registro-pasos-bajada">Te lleva dos minutos. El resto del perfil lo completás después.</p>
            </div>

            {/* Google y el CV son los dos atajos; recién después va el
                separador (antes el CV quedaba debajo de "o con tu email" y
                parecía una forma de entrar con el email). */}
            {process.env.REACT_APP_GOOGLE_CLIENT_ID && (
              <GoogleSignInButton onCredential={registroConGoogle} label="Continuar con Google" className="login-btn-google" />
            )}

            {bloqueCV}

            <div className="registro-separador" aria-hidden="true"><span>o completá tus datos</span></div>

            <fieldset className="registro-situacion">
              <legend>¿Estudiás o ya te recibiste?</legend>
              <div className="registro-situacion-opciones">
                {SITUACIONES.map((op) => (
                  <button
                    key={op.value}
                    type="button"
                    className={`registro-situacion-opcion${form.situacion === op.value ? ' activa' : ''}`}
                    aria-pressed={form.situacion === op.value}
                    onClick={() => handleChange({ target: { name: 'situacion', value: op.value } })}
                  >
                    <strong>{op.value === 'graduado' ? 'Me recibí' : 'Estudio'}</strong>
                    <span>{op.value === 'graduado' ? `En los últimos ${ANIOS_GRADUADO_RECIENTE} años` : 'Pasantías, part-time y full-time'}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="form-row">
              <div className={claseGrupo(errores, 'nombre')} data-campo="nombre">
                <label htmlFor="nombre">Nombre</label>
                <input id="nombre" name="nombre" type="text" autoComplete="given-name" value={form.nombre} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="nombre" />
              </div>
              <div className={claseGrupo(errores, 'apellido')} data-campo="apellido">
                <label htmlFor="apellido">Apellido</label>
                <input id="apellido" name="apellido" type="text" autoComplete="family-name" value={form.apellido} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="apellido" />
              </div>
            </div>

            <div className="form-row">
              <div className={claseGrupo(errores, 'universidad')} data-campo="universidad">
                <label htmlFor="universidadSeleccion">Universidad</label>
                <BuscadorSelect
                  id="universidadSeleccion"
                  opciones={UNIVERSIDADES_DISPONIBLES}
                  valor={form.universidadSeleccion === OTRA_OPCION ? 'Otra' : form.universidadSeleccion}
                  onChange={(v) => handleChange({ target: { name: 'universidadSeleccion', value: v === 'Otra' ? OTRA_OPCION : v } })}
                  placeholder="Buscá tu universidad"
                  opcionExtra="Otra"
                />
                {form.universidadSeleccion === OTRA_OPCION && (
                  <input aria-label="¿Cuál universidad?" name="universidadOtroTexto" type="text" placeholder="¿Cuál?" value={form.universidadOtroTexto} onChange={handleChange} />
                )}
                <ErrorCampo errores={errores} campo="universidad" />
              </div>
              <div className={claseGrupo(errores, 'carrera')} data-campo="carrera">
                <label htmlFor="carreraSeleccion">Carrera</label>
                <BuscadorSelect
                  id="carreraSeleccion"
                  opciones={carrerasOpciones}
                  valor={form.carreraSeleccion === OTRA_OPCION ? 'Otra' : form.carreraSeleccion}
                  onChange={(v) => handleChange({ target: { name: 'carreraSeleccion', value: v === 'Otra' ? OTRA_OPCION : v } })}
                  placeholder="Buscá tu carrera"
                  opcionExtra="Otra"
                />
                {form.carreraSeleccion === OTRA_OPCION && (
                  <input aria-label="¿Cuál carrera?" name="carreraOtroTexto" type="text" placeholder="¿Cuál?" value={form.carreraOtroTexto} onChange={handleChange} />
                )}
                <ErrorCampo errores={errores} campo="carrera" />
              </div>
            </div>

            <div className={claseGrupo(errores, 'fecha_nacimiento', 'form-group registro-campo-corto')} data-campo="fecha_nacimiento">
              <label htmlFor="fecha_nacimiento">Fecha de nacimiento</label>
              <CampoFecha id="fecha_nacimiento" name="fecha_nacimiento" value={form.fecha_nacimiento} onChange={handleChange} max={nacimientoMaximoISO()} />
              {errores.fecha_nacimiento
                ? <ErrorCampo errores={errores} campo="fecha_nacimiento" />
                : <p className="campo-ayuda">rookee es para mayores de 18 años.</p>}
            </div>

            <div className={claseGrupo(errores, 'email')} data-campo="email">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" placeholder="tu@email.com" value={form.email} onChange={handleChange} />
              <ErrorCampo errores={errores} campo="email" />
            </div>

            <div className={claseGrupo(errores, 'password')} data-campo="password">
              <label htmlFor="password">Contraseña</label>
              <div className="password-field">
                <input id="password" name="password" type={mostrarPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={handleChange} />
                <button type="button" className="toggle-password-btn" onClick={() => setMostrarPassword((v) => !v)} tabIndex={-1} aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                  {ojo(mostrarPassword)}
                </button>
              </div>
              {errores.password
                ? <ErrorCampo errores={errores} campo="password" />
                : <p className="campo-ayuda">{AYUDA_CONTRASENA}</p>}
            </div>

            {(error || resumenErrores(errores)) && <div className="error-message" role="alert">{error || resumenErrores(errores)}</div>}

            <button type="submit" className="registro-btn">Siguiente</button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="registro-form" noValidate>
            {/* Arriba de todo (2026-11-27): con lo que trae un CV el paso 2
                queda largo y el "Atrás" del pie obligaba a bajar todo. */}
            <button type="button" className="registro-volver-arriba" onClick={volverAlPaso1} disabled={loading}>
              <span aria-hidden="true">←</span> Tu cuenta
            </button>
            <div>
              <h2 className="registro-pasos-titulo">Qué buscás</h2>
              <p className="registro-pasos-bajada">Con esto elegimos qué búsquedas mostrarte. Lo podés cambiar cuando quieras.</p>
            </div>

            {/* Pastillas y no casillas (2026-11-24): en el celular las casillas
                quedaban de 20 px y pegadas, fáciles de errarle con el dedo. */}
            <PastillasRegistro
              campo="tipos"
              etiqueta="Tipo de puesto"
              errores={errores}
              opciones={tiposDisponibles(form.situacion).map((t) => ({ value: t.value, label: t.label }))}
              valores={form.tipos_puesto_preferidos}
              onToggle={(v) => setForm((f) => ({
                ...f,
                tipos_puesto_preferidos: f.tipos_puesto_preferidos.includes(v)
                  ? f.tipos_puesto_preferidos.filter((x) => x !== v)
                  : [...f.tipos_puesto_preferidos, v],
              }))}
            />

            <PastillasRegistro
              campo="modalidades"
              etiqueta="Modalidad"
              errores={errores}
              opciones={MODALIDADES_OPCIONES.map((m) => ({ value: m, label: MODALIDAD_LABELS[m] }))}
              valores={form.modalidades_disponibles}
              onToggle={toggleModalidad}
            />

            <PastillasRegistro
              campo="franjas"
              etiqueta="Horario en el que podés trabajar"
              errores={errores}
              opciones={FRANJAS_OPCIONES.map((f) => ({ value: f, label: FRANJA_LABELS[f] }))}
              valores={form.franjas_disponibles}
              onToggle={toggleFranja}
            />

            <div className="form-row">
              <div className={claseGrupo(errores, 'provincia')} data-campo="provincia">
                <label htmlFor="provincia">Provincia donde vivís</label>
                <BuscadorSelect
                  id="provincia"
                  opciones={PROVINCIAS}
                  valor={form.provincia}
                  onChange={(v) => handleChange({ target: { name: 'provincia', value: v } })}
                  placeholder="Buscá tu provincia"
                />
                <ErrorCampo errores={errores} campo="provincia" />
              </div>
              <div className={claseGrupo(errores, 'localidad')} data-campo="localidad">
                <label htmlFor="localidad">Localidad</label>
                <input id="localidad" name="localidad" type="text" placeholder="ej: Villa Gesell" value={form.localidad} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="localidad" />
              </div>
            </div>

            <h3 className="registro-seccion-titulo">{graduado ? 'Tu título' : 'Cómo vas en la carrera'}</h3>

            {!graduado && (
              <div className="form-row">
                <div className={claseGrupo(errores, 'porcentaje')} data-campo="porcentaje">
                  <label htmlFor="porcentaje_materias_aprobadas">% de materias aprobadas</label>
                  <input id="porcentaje_materias_aprobadas" name="porcentaje_materias_aprobadas" type="number" inputMode="numeric" min="0" max="100" value={form.porcentaje_materias_aprobadas} onChange={handleChange} />
                  <ErrorCampo errores={errores} campo="porcentaje" />
                </div>
                <div className={claseGrupo(errores, 'anio_carrera')} data-campo="anio_carrera">
                  <label htmlFor="anio_carrera">Año que cursás</label>
                  <input id="anio_carrera" name="anio_carrera" type="number" inputMode="numeric" min="1" max="10" value={form.anio_carrera} onChange={handleChange} />
                  <ErrorCampo errores={errores} campo="anio_carrera" />
                </div>
              </div>
            )}

            <div className="form-row">
              <div className={claseGrupo(errores, 'fecha_egreso')} data-campo="fecha_egreso">
                {graduado ? (
                  <>
                    <label htmlFor="fecha_egreso_estimada">Fecha de finalización <span className="registro-opcional">(opcional)</span></label>
                    <CampoMesAnio
                      id="fecha_egreso_estimada"
                      name="fecha_egreso_estimada"
                      value={form.fecha_egreso_estimada}
                      onChange={handleChange}
                      min={limiteEgresoISO()}
                      max={hoyISO()}
                    />
                  </>
                ) : (
                  <>
                    <label htmlFor="fecha_egreso_estimada">Cuándo pensás recibirte</label>
                    <CampoFecha
                      id="fecha_egreso_estimada"
                      name="fecha_egreso_estimada"
                      value={form.fecha_egreso_estimada}
                      onChange={handleChange}
                    />
                  </>
                )}
                <ErrorCampo errores={errores} campo="fecha_egreso" />
              </div>
              <div className="form-group">
                <label htmlFor="promedio">Promedio <span className="registro-opcional">(opcional)</span></label>
                <input id="promedio" name="promedio" type="number" inputMode="decimal" min="0" max="10" step="0.01" value={form.promedio} onChange={handleChange} />
              </div>
            </div>

            {graduado && (
              <>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="tipoDocumentoGraduado">Documento que acredita tu título</label>
                    <select id="tipoDocumentoGraduado" value={tipoDocumentoGraduado} onChange={(e) => setTipoDocumentoGraduado(e.target.value)}>
                      {DOCUMENTOS_GRADUADO.map((t) => (
                        <option key={t} value={t}>{TIPOS_DOCUMENTO[t]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group" data-campo="documento">
                    <label htmlFor="documentoGraduado">Archivo <span className="registro-opcional">(opcional)</span></label>
                    <input id="documentoGraduado" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setDocumentoGraduado(e.target.files[0] || null)} />
                  </div>
                </div>
                {!documentoGraduado && (
                  <p className="campo-ayuda campo-ayuda-ancho-completo">Si no lo tenés a mano, lo subís después desde tu perfil. Hasta entonces las empresas ven "Título sin certificado".</p>
                )}
              </>
            )}

            {conCV && (
              <>
                <h3 className="registro-seccion-titulo">Lo que sacamos de tu CV</h3>
                <p className="campo-ayuda registro-cv-revision">Revisalo: se guarda tal como lo dejes acá. Lo podés cambiar después desde tu perfil.</p>

                <div className="form-group">
                  <label htmlFor="presentacion_personal">Presentación personal</label>
                  <textarea
                    id="presentacion_personal"
                    name="presentacion_personal"
                    rows={3}
                    value={form.presentacion_personal}
                    onChange={handleChange}
                    onInput={(e) => autoAjustarTextarea(e.target)}
                    ref={presentacionRef}
                    className="textarea-autoajustable"
                  />
                </div>
                <div className="form-group entradas-seccion">
                  <label>Experiencia laboral</label>
                  <ExperienciaLaboralForm entradas={form.experiencias_laborales} onChange={(nuevas) => setForm((f) => ({ ...f, experiencias_laborales: nuevas }))} />
                </div>
                <div className="form-group entradas-seccion">
                  <label>Educación complementaria</label>
                  <EducacionForm entradas={form.educaciones} onChange={(nuevas) => setForm((f) => ({ ...f, educaciones: nuevas }))} />
                </div>
                <div className="form-group entradas-seccion">
                  <label>Habilidades</label>
                  <HabilidadesForm entradas={form.habilidades_lista} onChange={(nuevas) => setForm((f) => ({ ...f, habilidades_lista: nuevas }))} />
                </div>
                <div className="form-group entradas-seccion">
                  <label>Idiomas</label>
                  <IdiomaForm entradas={form.idiomas_lista} onChange={(nuevas) => setForm((f) => ({ ...f, idiomas_lista: nuevas }))} />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="linkedin_url">LinkedIn</label>
                    <input id="linkedin_url" name="linkedin_url" type="text" placeholder="linkedin.com/in/tu-usuario" value={form.linkedin_url} onChange={handleChange} />
                  </div>
                  <div className="form-group">
                    <label htmlFor="portfolio_url">Portfolio / GitHub</label>
                    <input id="portfolio_url" name="portfolio_url" type="text" placeholder="github.com/tu-usuario" value={form.portfolio_url} onChange={handleChange} />
                  </div>
                </div>
                <div className="form-group entradas-seccion">
                  <label>Otras experiencias</label>
                  <OtraExperienciaForm entradas={form.otras_experiencias_lista} onChange={(nuevas) => setForm((f) => ({ ...f, otras_experiencias_lista: nuevas }))} />
                </div>
              </>
            )}

            <AceptacionLegal form={form} error={errores.legales} onCambio={(campo, valor) => setForm((f) => ({ ...f, [campo]: valor }))} />

            {(error || resumenErrores(errores)) && <div className="error-message" role="alert">{error || resumenErrores(errores)}</div>}

            <div className="registro-pasos-acciones">
              <button type="button" className="btn-secundario-outline btn-grande" onClick={volverAlPaso1} disabled={loading}>← Atrás</button>
              <button type="submit" className="registro-btn" disabled={loading}>
                {loading ? 'Creando cuenta...' : 'Crear cuenta'}
              </button>
            </div>
          </form>
        )}

        <div className="registro-footer">
          <p>¿Ya tenés cuenta? <Link to="/ingresar">Iniciá sesión</Link></p>
          <p>¿Sos una empresa? <Link to="/registro-empresa">Creá tu cuenta de empresa</Link></p>
        </div>
      </div>
    </div>
  );
}
