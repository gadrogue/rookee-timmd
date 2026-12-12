// Lista de universidades conocidas por la plataforma. Compartida entre el
// formulario de "Editar perfil" del alumno (campo `universidad`, selección
// única — un alumno estudia en una sola universidad) y el multi-select de
// "Universidades aceptadas" al publicar/editar una oferta en
// PanelEmpresa.js (selección múltiple, opcional — vacío significa "acepta
// cualquier universidad"). Mismo motivo que data/carreras.js: el filtro por
// universidad compara texto exacto (ver app/services/matching.py), así que
// conviene que los dos lados usen siempre los mismos nombres. Para agregar
// una universidad nueva alcanza con tocar este único archivo.
//
// Ampliada (2026-08-22, pedido de Gonzalo) de las 6 originales a una lista
// más completa de universidades argentinas, públicas y privadas. Los 6
// valores originales se dejan tal cual estaban (no se les cambió el string)
// para no romper el matching de datos ya guardados en la base con esos
// nombres exactos — solo se agregaron entradas nuevas. Curada a criterio
// propio, no es una fuente oficial — esperar pedidos de ajuste de vez en
// cuando. `BuscadorSelect`/`BuscadorMultiSelect` ordenan alfabéticamente y
// ya incluyen "Otra" con texto libre para lo que falte acá.
export const UNIVERSIDADES_DISPONIBLES = [
  // --- Las 6 originales, sin tocar el string (ver comentario arriba) ---
  'UBA',
  'UTN',
  'UADE',
  'Universidad Austral',
  'UCA',
  'Universidad de Palermo',

  // --- Universidades nacionales (públicas) agregadas ---
  'Universidad Nacional de La Plata (UNLP)',
  'Universidad Nacional de Córdoba (UNC)',
  'Universidad Nacional de Rosario (UNR)',
  'Universidad Nacional de Cuyo (UNCUYO)',
  'Universidad Nacional del Sur (UNS)',
  'Universidad Nacional de Mar del Plata (UNMDP)',
  'Universidad Nacional de Tucumán (UNT)',
  'Universidad Nacional del Litoral (UNL)',
  'Universidad Nacional de Entre Ríos (UNER)',
  'Universidad Nacional de San Luis (UNSL)',
  'Universidad Nacional de Salta (UNSa)',
  'Universidad Nacional de Jujuy (UNJu)',
  'Universidad Nacional de Misiones (UNaM)',
  'Universidad Nacional del Nordeste (UNNE)',
  'Universidad Nacional de Río Cuarto (UNRC)',
  'Universidad Nacional de La Pampa (UNLPam)',
  'Universidad Nacional de la Patagonia San Juan Bosco (UNPSJB)',
  'Universidad Nacional del Comahue (UNComa)',
  'Universidad Nacional de la Patagonia Austral (UNPA)',
  'Universidad Nacional de Santiago del Estero (UNSE)',
  'Universidad Nacional de Catamarca (UNCa)',
  'Universidad Nacional de Formosa (UNaF)',
  'Universidad Nacional de San Juan (UNSJ)',
  'Universidad Nacional de Lomas de Zamora (UNLZ)',
  'Universidad Nacional de La Matanza (UNLaM)',
  'Universidad Nacional de San Martín (UNSAM)',
  'Universidad Nacional de Quilmes (UNQ)',
  'Universidad Nacional de General Sarmiento (UNGS)',
  'Universidad Nacional de Lanús (UNLa)',
  'Universidad Nacional de Tres de Febrero (UNTREF)',
  'Universidad Nacional de Luján (UNLu)',
  'Universidad Nacional del Centro de la Provincia de Buenos Aires (UNICEN)',
  'Universidad Nacional del Noroeste de la Provincia de Buenos Aires (UNNOBA)',
  'Universidad Nacional Arturo Jauretche (UNAJ)',
  'Universidad Nacional de Avellaneda (UNDAV)',
  'Universidad Nacional de Moreno (UNM)',
  'Universidad Nacional de José C. Paz (UNPAZ)',
  'Universidad Nacional de Hurlingham (UNAHUR)',
  'Universidad Nacional de Chilecito (UNdeC)',
  'Universidad Nacional de Río Negro (UNRN)',
  'Universidad Nacional de Tierra del Fuego (UNTDF)',
  'Universidad Nacional del Chaco Austral (UNCAus)',
  'Universidad Nacional de Villa María (UNVM)',
  'Universidad de la Defensa Nacional (UNDEF)',
  'Universidad del Norte Santo Tomás de Aquino (UNSTA)',

  // --- Universidades privadas agregadas ---
  'Universidad de San Andrés (UdeSA)',
  'Universidad Torcuato Di Tella (UTDT)',
  'Instituto Tecnológico de Buenos Aires (ITBA)',
  'Universidad de Belgrano (UB)',
  'Universidad del CEMA (UCEMA)',
  'Universidad de Ciencias Empresariales y Sociales (UCES)',
  'Universidad del Salvador (USAL)',
  'Universidad Abierta Interamericana (UAI)',
  'Universidad Argentina John F. Kennedy',
  'Universidad Maimónides',
  'Universidad Champagnat',
  'Universidad Empresarial Siglo 21',
  'Universidad Blas Pascal (UBP)',
  'Universidad Católica de Córdoba (UCC)',
  'Universidad Católica de Santa Fe (UCSF)',
  'Universidad Católica de Salta (UCASAL)',
  'Universidad Católica de Cuyo (UCCuyo)',
  'Universidad Católica de La Plata (UCALP)',
  'Universidad Católica de Santiago del Estero (UCSE)',
  'Universidad de Morón (UM)',
  'Universidad de Mendoza (UM)',
  'Universidad del Aconcagua (UDA)',
  'Universidad de Congreso',
  'Universidad Adventista del Plata (UAP)',
  'Universidad de la Marina Mercante (UdeMM)',
  'Universidad del Museo Social Argentino (UMSA)',
  'Universidad ISALUD',
  'Universidad CAECE',
  'Universidad de Flores (UFLO)',
  'Universidad de la Cuenca del Plata (UCP)',
  'Fundación Barceló - Instituto Universitario de Ciencias de la Salud',
  'Instituto Universitario CEMIC',
  'Escuela Argentina de Negocios (EAN)',
  'Instituto Universitario Hospital Italiano',
  'Universidad FASTA',
  'Universidad Atlántida Argentina',
  'Universidad Gastón Dachary',
];
