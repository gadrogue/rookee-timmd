// Lista de áreas/departamentos para el campo "Área" al publicar o editar una
// oferta de pasantía (PanelEmpresa.js). Es una lista curada de áreas
// funcionales típicas dentro de una empresa (no de carreras universitarias
// como data/carreras.js) — antes era un campo de texto libre, así que esta
// lista no pretende ser exhaustiva. Por eso el select que la usa incluye una
// opción "Otra" que habilita un campo de texto libre, igual que los demás
// campos con lista curada de este proyecto.
export const AREAS_DISPONIBLES = [
  'Administración y Finanzas',
  'Atención al Cliente',
  'Calidad',
  'Comercial / Ventas',
  'Comercio Exterior',
  'Compras',
  'Comunicación',
  'Contabilidad',
  'Diseño',
  'Investigación y Desarrollo (I+D)',
  'Legales',
  'Logística y Supply Chain',
  'Marketing',
  'Operaciones',
  'Producción',
  'Recursos Humanos',
  'Sistemas / Tecnología (IT)',
];

// Área de un perfil de programa cuyos rookees rotan entre áreas (Ronda 91,
// mismo texto que AREA_ROTATIVA de app/services/programa.py): en los filtros
// del rookee cuenta como cualquier área.
export const AREA_ROTATIVA = 'Rota entre áreas';
