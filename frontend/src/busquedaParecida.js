// "Publicar una parecida" (2026-11-21): arma el formulario de "Nueva
// búsqueda" con los datos de otra búsqueda (activa, pausada, cerrada o
// cubierta), para no cargarla de cero cada semestre o para abrir dos
// puestos parecidos a la vez. No copia nada de lo que pasó en ella
// (rookees, preselección, plan): es una búsqueda nueva que se publica
// como cualquier otra.
//
// Mismos campos que la edición (iniciarEdicionOferta de PanelEmpresa.js y
// DetalleOfertaEmpresa.js): si se suma un campo a la búsqueda, sumarlo acá.
import { OTRA_OPCION } from './data/ubicaciones';
import { AREAS_DISPONIBLES } from './data/areas';
import { remuneracionDesdeOferta } from './remuneracion';
import { tipoPuestoDesdeOferta } from './tipoPuesto';
import { preguntasDesdeOferta } from './PreguntasAplicar';

// Solo búsquedas sueltas: un perfil de programa se arma dentro de su programa.
export const puedePublicarParecida = (o) => !!o && !o.programa && !o.es_programa;

const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const soloFecha = (valor) => (valor ? String(valor).slice(0, 10) : '');

// Devuelve { datos, quitados }: `quitados` = textos de lo que no se copió
// porque ya no sirve (fechas que pasaron), para avisarlo arriba del formulario.
export function datosParaParecida(o) {
  const areaConocida = o.area ? AREAS_DISPONIBLES.includes(o.area) : true;
  const hoy = hoyISO();
  const quitados = [];

  let fechaInicio = soloFecha(o.fecha_inicio_estimada);
  if (fechaInicio && fechaInicio < hoy) {
    fechaInicio = '';
    quitados.push('la fecha de inicio');
  }
  let egresoTipo = o.fecha_egreso_tipo || '';
  let egresoReferencia = soloFecha(o.fecha_egreso_referencia);
  if (egresoReferencia && egresoReferencia < hoy) {
    egresoTipo = '';
    egresoReferencia = '';
    quitados.push('la fecha de egreso de referencia');
  }

  const datos = {
    titulo: o.titulo || '',
    descripcion: o.descripcion || '',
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
    fecha_inicio_estimada: fechaInicio,
    habilidades_deseadas: o.habilidades_deseadas || '',
    beneficios: o.beneficios || '',
    prompt_perfil_buscado: o.prompt_perfil_buscado || '',
    anio_carrera_minimo: o.anio_carrera_minimo ?? '',
    fecha_egreso_tipo: egresoTipo,
    fecha_egreso_referencia: egresoReferencia,
    filtro_duro_porcentaje_minimo: !!o.filtro_duro_porcentaje_minimo,
    filtro_duro_promedio_minimo: !!o.filtro_duro_promedio_minimo,
    filtro_duro_anio_carrera_minimo: !!o.filtro_duro_anio_carrera_minimo,
    filtro_duro_franja_horaria: !!o.filtro_duro_franja_horaria,
    filtro_duro_modalidad: !!o.filtro_duro_modalidad,
    filtro_duro_fecha_egreso: !!(o.filtro_duro_fecha_egreso && egresoTipo && egresoReferencia),
    peso_habilidades: o.peso_habilidades ?? 25,
    peso_experiencia: o.peso_experiencia ?? 20,
    peso_academico: o.peso_academico ?? 20,
    peso_perfil_buscado: o.peso_perfil_buscado ?? 20,
    peso_habilidades_blandas: o.peso_habilidades_blandas ?? 15,
    experiencia_laboral_deseada_modo: o.experiencia_laboral_deseada_modo || 'indiferente',
    experiencia_laboral_deseada_detalle: o.experiencia_laboral_deseada_detalle || '',
    carta_presentacion_modo: o.carta_presentacion_modo || 'no_incluida',
    // Sin ids: son preguntas nuevas de otra búsqueda.
    preguntas_aplicar: preguntasDesdeOferta(o, true),
  };
  return { datos, quitados };
}

// "la fecha de inicio y la fecha de egreso de referencia"
export const unirQuitados = (lista) =>
  lista.length <= 1 ? (lista[0] || '') : `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
