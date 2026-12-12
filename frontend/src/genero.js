// Género del rookee (2026-11-05): opcional y solo para estadísticas. Empresas y
// facultades no lo ven, y no va a la IA. En la base sigue guardado como
// femenino/masculino/otro/prefiero_no_informar (enum Genero).
export const GENERO_OPCIONES = [
  { value: 'femenino', label: 'Mujer' },
  { value: 'masculino', label: 'Varón' },
  { value: 'otro', label: 'Otro' },
  { value: 'prefiero_no_informar', label: 'Prefiero no responder' },
];

// Ya no se ofrece, pero se sigue mostrando a quien lo tenía elegido.
const GENERO_ANTERIOR = { value: 'no_binario', label: 'No binario' };

export const AYUDA_GENERO = 'Lo usamos solo para estadísticas. Las empresas y las facultades no lo ven.';

export const opcionesGenero = (actual) => (actual === GENERO_ANTERIOR.value ? [...GENERO_OPCIONES, GENERO_ANTERIOR] : GENERO_OPCIONES);

export const etiquetaGenero = (valor) => [...GENERO_OPCIONES, GENERO_ANTERIOR].find((g) => g.value === valor)?.label || valor;
