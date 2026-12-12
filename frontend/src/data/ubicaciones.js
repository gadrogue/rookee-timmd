// Datos de ubicación para los formularios de registro y edición de perfil del
// alumno (provincia, localidad, código de área telefónico).
//
// IMPORTANTE — alcance de este dataset: es una lista curada a mano con las
// localidades y códigos de área más comunes de cada provincia, no un padrón
// oficial completo (tipo INDEC/geodatos AR o el nomenclador de ENACOM para
// códigos de área). Por eso todos los selects que usan estas listas incluyen
// una opción "Otra / no está en la lista" que habilita un campo de texto
// libre, para que nadie quede bloqueado en el registro por vivir en una
// localidad chica que no llegamos a cargar acá. Si en algún momento hace
// falta precisión total, conviene reemplazar esto por una integración con
// una API/padrón oficial en vez de seguir agrandando esta lista a mano.

export const OTRA_OPCION = '__otra__';

export const PROVINCIAS = [
  'Buenos Aires',
  'Ciudad Autónoma de Buenos Aires',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
];

// Localidades más pobladas / conocidas de cada provincia. No son listas
// exhaustivas — ver nota de alcance arriba.
export const LOCALIDADES_POR_PROVINCIA = {
  'Buenos Aires': [
    'La Plata', 'Mar del Plata', 'Bahía Blanca', 'San Isidro', 'Vicente López',
    'Tigre', 'Quilmes', 'Lomas de Zamora', 'Avellaneda', 'Morón',
    'San Miguel', 'Tres de Febrero', 'La Matanza', 'Lanús', 'Pilar',
    'Escobar', 'Zárate', 'Campana', 'Junín', 'Olavarría',
    'Tandil', 'Necochea', 'Pergamino', 'San Nicolás de los Arroyos',
  ],
  'Ciudad Autónoma de Buenos Aires': [
    'CABA', 'Palermo', 'Belgrano', 'Recoleta', 'Caballito', 'Flores',
    'Almagro', 'Villa Urquiza', 'Villa Devoto', 'San Telmo', 'Puerto Madero',
    'Núñez', 'Barracas', 'Boedo', 'Constitución',
  ],
  Catamarca: ['San Fernando del Valle de Catamarca', 'Andalgalá', 'Belén', 'Tinogasta', 'Recreo'],
  Chaco: ['Resistencia', 'Presidencia Roque Sáenz Peña', 'Villa Ángela', 'Charata', 'Barranqueras'],
  Chubut: ['Comodoro Rivadavia', 'Puerto Madryn', 'Trelew', 'Esquel', 'Rawson'],
  Córdoba: [
    'Córdoba Capital', 'Río Cuarto', 'Villa María', 'San Francisco', 'Villa Carlos Paz',
    'Alta Gracia', 'Jesús María', 'Bell Ville', 'Río Tercero', 'Cosquín',
  ],
  Corrientes: ['Corrientes Capital', 'Goya', 'Mercedes', 'Paso de los Libres', 'Curuzú Cuatiá'],
  'Entre Ríos': ['Paraná', 'Concordia', 'Gualeguaychú', 'Concepción del Uruguay', 'Villaguay'],
  Formosa: ['Formosa Capital', 'Clorinda', 'Pirané', 'El Colorado'],
  Jujuy: ['San Salvador de Jujuy', 'Palpalá', 'San Pedro de Jujuy', 'Libertador General San Martín'],
  'La Pampa': ['Santa Rosa', 'General Pico', 'Toay', 'Realicó'],
  'La Rioja': ['La Rioja Capital', 'Chilecito', 'Aimogasta', 'Chamical'],
  Mendoza: ['Mendoza Capital', 'San Rafael', 'Godoy Cruz', 'Guaymallén', 'Las Heras', 'Maipú', 'Luján de Cuyo'],
  Misiones: ['Posadas', 'Oberá', 'Eldorado', 'Puerto Iguazú', 'Apóstoles'],
  Neuquén: ['Neuquén Capital', 'Cutral Có', 'Plottier', 'San Martín de los Andes', 'Zapala'],
  'Río Negro': ['Viedma', 'San Carlos de Bariloche', 'General Roca', 'Cipolletti', 'Villa Regina'],
  Salta: ['Salta Capital', 'San Ramón de la Nueva Orán', 'Tartagal', 'Metán', 'Cafayate'],
  'San Juan': ['San Juan Capital', 'Rivadavia', 'Rawson', 'Chimbas', 'Pocito'],
  'San Luis': ['San Luis Capital', 'Villa Mercedes', 'Merlo', 'La Punta'],
  'Santa Cruz': ['Río Gallegos', 'Caleta Olivia', 'El Calafate', 'Pico Truncado'],
  'Santa Fe': [
    'Rosario', 'Santa Fe Capital', 'Rafaela', 'Venado Tuerto', 'Reconquista',
    'Villa Constitución', 'San Lorenzo', 'Casilda',
  ],
  'Santiago del Estero': ['Santiago del Estero Capital', 'La Banda', 'Termas de Río Hondo', 'Añatuya'],
  'Tierra del Fuego': ['Ushuaia', 'Río Grande', 'Tolhuin'],
  Tucumán: ['San Miguel de Tucumán', 'Yerba Buena', 'Tafí Viejo', 'Concepción', 'Banda del Río Salí'],
};

// Códigos de área telefónicos más comunes por región. El valor es el código
// sin el 0 ni el 15 (formato estándar para marcar desde celular/otra región).
export const CODIGOS_AREA = [
  { value: '11', label: '11 — Buenos Aires (CABA / GBA)' },
  { value: '221', label: '221 — La Plata' },
  { value: '223', label: '223 — Mar del Plata' },
  { value: '291', label: '291 — Bahía Blanca' },
  { value: '261', label: '261 — Mendoza' },
  { value: '264', label: '264 — San Juan' },
  { value: '266', label: '266 — San Luis' },
  { value: '299', label: '299 — Neuquén' },
  { value: '297', label: '297 — Comodoro Rivadavia (Chubut)' },
  { value: '280', label: '280 — Viedma (Río Negro)' },
  { value: '351', label: '351 — Córdoba' },
  { value: '353', label: '353 — Río Cuarto' },
  { value: '358', label: '358 — Villa Mercedes' },
  { value: '341', label: '341 — Rosario' },
  { value: '342', label: '342 — Santa Fe Capital' },
  { value: '343', label: '343 — Paraná' },
  { value: '345', label: '345 — Concordia' },
  { value: '362', label: '362 — Resistencia (Chaco)' },
  { value: '370', label: '370 — Corrientes' },
  { value: '376', label: '376 — Posadas (Misiones)' },
  { value: '379', label: '379 — Formosa' },
  { value: '381', label: '381 — San Miguel de Tucumán' },
  { value: '383', label: '383 — Catamarca' },
  { value: '385', label: '385 — Santiago del Estero' },
  { value: '387', label: '387 — Salta' },
  { value: '388', label: '388 — Jujuy' },
  { value: '2901', label: '2901 — Ushuaia (Tierra del Fuego)' },
  { value: '2964', label: '2964 — Río Gallegos (Santa Cruz)' },
];
