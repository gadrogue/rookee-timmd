// Lista de industrias/rubros para el perfil de la empresa (campo `industria`
// en RegistroEmpresa.js y PanelEmpresa.js → "Perfil de la Empresa"). Antes
// vivía duplicada como una constante local dentro de RegistroEmpresa.js; se
// movió acá (2026-08-13) para poder reutilizarla también desde
// PanelEmpresa.js sin repetir la lista dos veces.
// 2026-11-27: se sumaron Deportes y Espectáculos (pedido de Gonzalo) y
// otras que faltaban; desde ahí va en orden alfabético. Cada una nueva va
// también a ADJETIVO_INDUSTRIA de PanelEmpresa.js.
export const INDUSTRIAS_DISPONIBLES = [
  'Agro',
  'Alimentos y bebidas',
  'Arte y cultura',
  'Automotriz',
  'Construcción',
  'Consumo masivo',
  'Deportes',
  'Educación',
  'Energía',
  'Espectáculos / Entretenimiento',
  'Farmacéutica / Biotecnología',
  'Finanzas / Banca',
  'Gastronomía',
  'Inmobiliaria',
  'Logística / Transporte',
  'Manufactura / Industria',
  'Medios / Comunicación',
  'Minería',
  'Moda / Textil',
  'ONG / Tercer sector',
  'Publicidad / Marketing',
  'Retail / Comercio',
  'Salud',
  'Sector público',
  'Seguros',
  'Servicios profesionales',
  'Tecnología / Software',
  'Telecomunicaciones',
  'Turismo / Hotelería',
];
