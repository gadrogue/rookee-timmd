// Ubicaciones para mostrar (2026-11-03): "Ciudad Autónoma de Buenos Aires" y
// sus variantes (sin tildes, en minúscula, "Ciudad de Buenos Aires", "Capital
// Federal") se muestran como "CABA". Solo cambia lo que se VE: los valores
// guardados y los que se mandan a la API siguen siendo los de data/ubicaciones.js.

const VARIANTES_CABA = /ciudad\s+(autonoma\s+)?de\s+buenos\s+aires|capital\s+federal/g;

const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function abreviarCABA(texto) {
  if (!texto || typeof texto !== 'string') return texto;
  // Se busca sobre una copia sin tildes y en minúscula (mismo largo si el
  // texto venía en NFC, que es lo normal) y se reemplaza en el original.
  const plano = sinTildes(texto.normalize('NFC')).toLowerCase();
  if (plano.length !== texto.normalize('NFC').length) return texto;
  const original = texto.normalize('NFC');
  let resultado = '';
  let ultimo = 0;
  for (const m of plano.matchAll(VARIANTES_CABA)) {
    resultado += `${original.slice(ultimo, m.index)}CABA`;
    ultimo = m.index + m[0].length;
  }
  return ultimo ? resultado + original.slice(ultimo) : texto;
}

// Partes de una ubicación ya abreviadas y sin repetir ("CABA, CABA" → "CABA").
export function partesUbicacion(...partes) {
  const vistas = new Set();
  return partes.filter(Boolean).map(abreviarCABA).filter((p) => {
    const clave = sinTildes(p).toLowerCase().trim();
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

export const unirUbicacion = (...partes) => partesUbicacion(...partes).join(', ');
