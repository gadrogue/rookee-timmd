// Nombres abreviados de carreras y universidades para gráficos donde el
// nombre completo no entra (ej. el eje x del dashboard "Inicio" de la
// empresa). Solo para MOSTRAR: el texto guardado en la base y usado para el
// matching sigue siendo el nombre completo de data/carreras.js /
// data/universidades.js — quien use estas funciones debería dejar el nombre
// completo a mano (tooltip). Un valor que no matchee ninguna regla (dato
// viejo, texto libre de "Otra") vuelve sin cambios.

// Se aplican en orden sobre el nombre de la carrera; cada regla reemplaza
// lo que matchea, y varias pueden aplicar al mismo nombre (ej. "Licenciatura
// en Recursos Humanos" -> "Lic. RRHH").
const REGLAS_CARRERA = [
  [/^Ingeniería en /, 'Ing. '],
  [/^Ingeniería /, 'Ing. '],
  [/^Licenciatura en /, 'Lic. '],
  [/^Tecnicatura en /, 'Tec. '],
  [/^Traductorado /, 'Trad. '],
  [/^Diseño /, 'Dis. '],
  [/Recursos Humanos/, 'RRHH'],
  [/^Relaciones Internacionales$/, 'RR. II.'],
  [/^Relaciones del Trabajo$/, 'RR. del Trabajo'],
  [/Ciencias? /, 'Cs. '],
  [/Administración/, 'Adm.'],
  [/Comercio Internacional/, 'Com. Internacional'],
  [/Experiencia/, 'Exp.'],
  [/Información/, 'Inf.'],
];

export const abreviarCarrera = (nombre) =>
  REGLAS_CARRERA.reduce((acc, [patron, reemplazo]) => acc.replace(patron, reemplazo), nombre || '');

// Universidades sin sigla entre paréntesis en data/universidades.js (o cuya
// sigla se repite: "Universidad de Morón (UM)" y "Universidad de Mendoza
// (UM)"), más el nombre largo viejo de la UBA. El resto toma la sigla que ya
// viene entre paréntesis al final del nombre.
const SIGLAS_UNIVERSIDAD = {
  'Universidad de Buenos Aires': 'UBA',
  'Universidad Austral': 'Austral',
  'Universidad de Palermo': 'UP',
  'Universidad Argentina John F. Kennedy': 'UK',
  'Universidad Maimónides': 'Maimónides',
  'Universidad Champagnat': 'Champagnat',
  'Universidad Empresarial Siglo 21': 'UES21',
  'Universidad de Congreso': 'Congreso',
  'Universidad ISALUD': 'ISALUD',
  'Universidad CAECE': 'CAECE',
  'Universidad FASTA': 'FASTA',
  'Universidad Atlántida Argentina': 'Atlántida',
  'Universidad Gastón Dachary': 'UGD',
  'Universidad de Morón (UM)': 'UMorón',
  'Universidad de Mendoza (UM)': 'UMendoza',
  'Fundación Barceló - Instituto Universitario de Ciencias de la Salud': 'Barceló',
  'Instituto Universitario CEMIC': 'CEMIC',
  'Instituto Universitario Hospital Italiano': 'IUHI',
};

export const abreviarUniversidad = (nombre) => {
  if (!nombre) return '';
  if (SIGLAS_UNIVERSIDAD[nombre]) return SIGLAS_UNIVERSIDAD[nombre];
  const sigla = nombre.match(/\(([^)]+)\)\s*$/);
  return sigla ? sigla[1] : nombre;
};
