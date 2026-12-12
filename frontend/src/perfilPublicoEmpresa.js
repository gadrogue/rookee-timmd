// Perfil de la empresa que ven los rookees (Ronda 86, 2026-11-15, boceto
// aprobado https://claude.ai/artifact/PDiy1ECVB2jwCKPUYZZ5CA, variante B).
// Paleta cerrada del color del perfil: todos se leen con letra blanca.
// Espejo de COLORES_PERFIL en app/schemas/empresas.py.
export const COLORES_PERFIL = [
  { hex: '#2F6BA0', nombre: 'Azul' },
  { hex: '#0F766E', nombre: 'Petróleo' },
  { hex: '#3F7D3A', nombre: 'Verde' },
  { hex: '#9F1239', nombre: 'Bordó' },
  { hex: '#6D28D9', nombre: 'Violeta' },
  { hex: '#B45309', nombre: 'Tostado' },
  { hex: '#3730A3', nombre: 'Índigo' },
  { hex: '#374151', nombre: 'Grafito' },
];

// Largos máximos, iguales a LARGOS_PERFIL_PUBLICO del backend.
export const LARGOS_PERFIL = {
  frase: 120,
  como_es_trabajar: 600,
  aprende_primer_mes: 250,
  aprende_tres_meses: 250,
  aprende_al_terminar: 250,
  testimonio_texto: 300,
  testimonio_autor: 150,
};

export const MOMENTOS_APRENDE = [
  { campo: 'aprende_primer_mes', titulo: 'Primer mes' },
  { campo: 'aprende_tres_meses', titulo: 'A los 3 meses' },
  { campo: 'aprende_al_terminar', titulo: 'Al terminar' },
];

export const MAXIMO_FOTOS = 6;
