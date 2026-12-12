// Situación académica del candidato: estudiante o graduado/a (Ronda 65).
// Espejo de app/services/situacion.py — si cambia el plazo de "graduado
// reciente" allá, cambiarlo acá.

export const ANIOS_GRADUADO_RECIENTE = 3;

export const SITUACIONES = [
  { value: 'estudiante', label: 'Estudiante' },
  // Visible: "Profesional" / "joven profesional" (Ronda 67, sin "o/a").
  { value: 'graduado', label: 'Profesional' },
];

export const TIPOS_DOCUMENTO = {
  constancia_alumno_regular: 'Constancia de alumno regular',
  titulo: 'Título',
  analitico: 'Certificado analítico',
  titulo_en_tramite: 'Constancia de título en trámite',
};
export const DOCUMENTOS_GRADUADO = ['titulo', 'analitico', 'titulo_en_tramite'];

const aISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const hoyISO = () => aISO(new Date());

// Solo mayores de 18 (espejo de validar_mayor_de_edad en app/services/situacion.py).
export const nacimientoMaximoISO = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return aISO(d);
};
export const MENSAJE_MENOR_DE_EDAD = 'Tenés que ser mayor de 18 años para usar rookee.';

// Fecha de egreso más vieja que todavía cuenta como "graduado reciente".
// El profesional carga solo mes y año (se guarda el día 1, 2026-11-27): el
// límite es el primer día del mes de hace 3 años (espejo de
// limite_egreso_reciente).
export const limiteEgresoISO = () => {
  const d = new Date();
  return `${d.getFullYear() - ANIOS_GRADUADO_RECIENTE}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

// Mensaje de error o ''. Las fechas van como 'aaaa-mm-dd'. Para el
// profesional es opcional desde 2026-11-27: vacía no es error.
export const errorFechaEgreso = (fecha) => {
  if (!fecha) return '';
  if (fecha > hoyISO()) return 'La fecha de finalización no puede ser futura. Si todavía no te recibiste, elegí "Estudiante".';
  if (fecha < limiteEgresoISO()) return `rookee es para jóvenes profesionales: tu fecha de finalización tiene que ser de los últimos ${ANIOS_GRADUADO_RECIENTE} años.`;
  return '';
};

export const esGraduado = (alumno) => alumno?.situacion === 'graduado';

// "Graduado/a" / "Estudiante", para chips y encabezados.
export const etiquetaSituacion = (situacion) => (situacion === 'graduado' ? 'Profesional' : 'Estudiante');
