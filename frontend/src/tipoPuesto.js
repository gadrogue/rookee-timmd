// Tipo de puesto de una oferta y a quién va dirigida (Ronda 64, 2026-11-03):
// la plataforma dejó de ser solo de pasantías. Mismas reglas que
// app/services/tipo_puesto.py — si cambia un límite allá, cambiarlo acá.
// Ronda 65: part-time/full-time se publican en horas POR DÍA (la pasantía
// sigue en 20 hs semanales) y la modalidad híbrida puede aclarar cuántos
// días son presenciales.

export const TIPOS_PUESTO = [
  { value: 'pasantia', label: 'Pasantía' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'full_time', label: 'Full-time' },
];

export const DIRIGIDA_A_OPCIONES = [
  { value: 'estudiantes', label: 'Estudiantes' },
  { value: 'graduados', label: 'Jóvenes profesionales' },
  { value: 'ambos', label: 'Estudiantes y jóvenes profesionales' },
];

// "4x1" = 4 días presencial y 1 remoto.
export const ESQUEMAS_HIBRIDOS = [
  { value: '4x1', label: '4 días presencial, 1 remoto' },
  { value: '3x2', label: '3 días presencial, 2 remoto' },
  { value: '2x3', label: '2 días presencial, 3 remoto' },
  { value: '1x4', label: '1 día presencial, 4 remoto' },
];

export const HORAS_PASANTIA = 20;
export const RANGO_HORAS_DIARIAS = {
  part_time: [1, 6],
  full_time: [7, 9],
};
const HORAS_DIARIAS_DEFAULT = { part_time: 4, full_time: 8 };
// Ley 26.427, art. 13: de 2 a 12 meses, más hasta 6 de renovación con un
// acuerdo nuevo (por eso 18 ya no es una duración inicial).
export const DURACION_PASANTIA_MAXIMA = 12;
export const DURACIONES_PASANTIA = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const DURACIONES_OTRAS = [3, 6, 12, 18, 24];

// Opciones del selector de duración. Suma la duración que ya tiene la oferta
// si no está en la lista (ej. una pasantía vieja de 18 meses), para que el
// selector la muestre en vez de aparentar otro valor.
export const opcionesDuracion = (tipo, actual) => {
  const lista = esPasantia(tipo) ? DURACIONES_PASANTIA : DURACIONES_OTRAS;
  const valor = Number(actual);
  return valor && !lista.includes(valor) ? [...lista, valor].sort((a, b) => a - b) : lista;
};

const etiqueta = (lista, value) => (lista.find((o) => o.value === value) || {}).label || '';

export const etiquetaTipoPuesto = (tipo) => etiqueta(TIPOS_PUESTO, tipo || 'pasantia');
export const etiquetaDirigidaA = (dirigida) => etiqueta(DIRIGIDA_A_OPCIONES, dirigida || 'estudiantes');

export const esPasantia = (tipo) => !tipo || tipo === 'pasantia';

// "Asignación estímulo" es el nombre legal de lo que cobra un pasante; en un
// puesto part-time/full-time es un sueldo.
export const etiquetaRemuneracion = (tipo) => (esPasantia(tipo) ? 'Asignación estímulo' : 'Remuneración bruta');

export const formatDuracion = (oferta) => {
  if (oferta.duracion_meses) return `${oferta.duracion_meses} meses`;
  return esPasantia(oferta.tipo_puesto) ? 'Sin especificar' : 'Por tiempo indeterminado';
};

export const formatHoras = (oferta) => {
  if (esPasantia(oferta.tipo_puesto)) return `${oferta.horas_semanales || HORAS_PASANTIA} hs semanales`;
  return oferta.horas_diarias ? `${oferta.horas_diarias} hs por día` : '';
};

// "Part-time · 4 hs por día" / "Pasantía · 20 hs semanales"
export const formatTipoYHoras = (oferta) => {
  const horas = formatHoras(oferta);
  return horas ? `${etiquetaTipoPuesto(oferta.tipo_puesto)} · ${horas}` : etiquetaTipoPuesto(oferta.tipo_puesto);
};

// Tarjeta del rookee (2026-11-19, pedido de Gonzalo): solo las horas, sin el
// tipo de puesto ("4 hs/día"), y la modalidad corta
// ("Presencial", "Virtual" o el esquema "3x2"). El detalle de la búsqueda usa
// las versiones largas (formatTipoYHoras, formatModalidadDetalle).
export const formatHorasCorto = (oferta) => {
  // La pasantía también por día (2026-11-23, pedido de Gonzalo: que se
  // compare con part-time y full-time): 20 hs semanales en 5 días. La ley
  // fija la carga semanal, por eso el detalle sigue diciendo "20 hs semanales".
  if (esPasantia(oferta.tipo_puesto)) return `${Math.round((oferta.horas_semanales || HORAS_PASANTIA) / 5)} hs/día`;
  return oferta.horas_diarias ? `${oferta.horas_diarias} hs/día` : '';
};

export const formatModalidadCorta = (oferta) => {
  if (oferta.modalidad === 'presencial') return 'Presencial';
  if (oferta.modalidad === 'remoto') return 'Virtual';
  if (oferta.modalidad === 'hibrido') return oferta.esquema_hibrido || 'Híbrido';
  return oferta.modalidad;
};

// "Híbrido - 3 días presencial, 2 remoto" (detalle de la búsqueda del rookee).
export const formatModalidadDetalle = (oferta) => {
  if (oferta.modalidad === 'hibrido' && oferta.esquema_hibrido) {
    return `Híbrido - ${etiqueta(ESQUEMAS_HIBRIDOS, oferta.esquema_hibrido)}`;
  }
  return formatModalidadCorta(oferta);
};

// "Híbrido (3 días presencial, 2 remoto)"
const MODALIDAD_LABELS = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };
export const formatModalidadOferta = (oferta) => {
  const base = MODALIDAD_LABELS[oferta.modalidad] || oferta.modalidad;
  if (oferta.modalidad !== 'hibrido' || !oferta.esquema_hibrido) return base;
  return `${base} (${etiqueta(ESQUEMAS_HIBRIDOS, oferta.esquema_hibrido)})`;
};

// Se llama desde los handlers de cambio del formulario de oferta (sobre el
// estado ya actualizado): al cambiar el tipo de puesto, acomoda horas,
// destinatarios y duración para que la combinación siga siendo válida.
export const ajustarPorTipoPuesto = (next, name) => {
  if (name === 'modalidad' && next.modalidad !== 'hibrido') next.esquema_hibrido = '';
  if (name !== 'tipo_puesto') return next;
  const tipo = next.tipo_puesto;
  if (esPasantia(tipo)) {
    next.dirigida_a = 'estudiantes';
    if (next.duracion_meses !== '' && !DURACIONES_PASANTIA.includes(Number(next.duracion_meses))) next.duracion_meses = '';
    return next;
  }
  const [min, max] = RANGO_HORAS_DIARIAS[tipo];
  const horas = Number(next.horas_diarias);
  if (!(horas >= min && horas <= max)) next.horas_diarias = HORAS_DIARIAS_DEFAULT[tipo];
  if (next.duracion_meses !== '' && !DURACIONES_OTRAS.includes(Number(next.duracion_meses))) next.duracion_meses = '';
  return next;
};

// Validación del lado del front (el backend la repite); devuelve el mensaje
// de error o ''.
export const errorTipoPuesto = (datos) => {
  if (esPasantia(datos.tipo_puesto)) {
    return Number(datos.duracion_meses) > DURACION_PASANTIA_MAXIMA
      ? 'Una pasantía dura de 2 a 12 meses (Ley de Pasantías). Después se puede renovar hasta 6 meses más, con un acuerdo nuevo.'
      : '';
  }
  const [min, max] = RANGO_HORAS_DIARIAS[datos.tipo_puesto];
  const horas = Number(datos.horas_diarias);
  if (!Number.isInteger(horas) || horas < min || horas > max) {
    return `Un puesto ${etiquetaTipoPuesto(datos.tipo_puesto).toLowerCase()} tiene que ser de entre ${min} y ${max} horas por día.`;
  }
  return '';
};

export const payloadTipoPuesto = (datos) => {
  const pasantia = esPasantia(datos.tipo_puesto);
  return {
    tipo_puesto: datos.tipo_puesto || 'pasantia',
    dirigida_a: pasantia ? 'estudiantes' : datos.dirigida_a || 'estudiantes',
    horas_semanales: pasantia ? HORAS_PASANTIA : null,
    horas_diarias: pasantia ? null : parseInt(datos.horas_diarias, 10) || null,
    esquema_hibrido: datos.modalidad === 'hibrido' && datos.esquema_hibrido ? datos.esquema_hibrido : null,
  };
};

export const tipoPuestoDesdeOferta = (o) => ({
  tipo_puesto: o.tipo_puesto || 'pasantia',
  dirigida_a: o.dirigida_a || 'estudiantes',
  horas_diarias: o.horas_diarias ?? '',
  esquema_hibrido: o.esquema_hibrido || '',
});

// Textos de la comparación con el mercado ("Inicio" de la empresa, una por
// tipo de puesto desde la Ronda 65).
export const TEXTOS_MERCADO = {
  pasantia: {
    titulo: 'Asignación estímulo de pasantías', plural: 'pasantías', eje: 'Asignación estímulo',
    activas: (n) => `${n} ${n === 1 ? 'pasantía activa' : 'pasantías activas'}`,
  },
  part_time: {
    titulo: 'Sueldo de puestos part-time', plural: 'puestos part-time', eje: 'Sueldo bruto',
    activas: (n) => `${n} ${n === 1 ? 'puesto part-time activo' : 'puestos part-time activos'}`,
  },
  full_time: {
    titulo: 'Sueldo de puestos full-time', plural: 'puestos full-time', eje: 'Sueldo bruto',
    activas: (n) => `${n} ${n === 1 ? 'puesto full-time activo' : 'puestos full-time activos'}`,
  },
};

// Tipos de puesto que busca un rookee (2026-11-23). Sin preferencia guardada
// busca todos los que le corresponden; un graduado nunca busca pasantías
// (mismo criterio que limpiar_tipos_buscados de app/services/situacion.py).
export const tiposQueBusca = (alumno) => {
  const guardados = alumno?.tipos_puesto_preferidos?.length ? alumno.tipos_puesto_preferidos : TIPOS_PUESTO.map((t) => t.value);
  return alumno?.situacion === 'graduado' ? guardados.filter((t) => t !== 'pasantia') : guardados;
};

// "No mostrarme más …" del cartel de No me interesa.
export const textoDejarDeVer = (tipo) => ({
  pasantia: 'pasantías',
  part_time: 'búsquedas part-time',
  full_time: 'búsquedas full-time',
}[tipo || 'pasantia']);
