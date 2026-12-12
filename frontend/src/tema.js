// Tema de la interfaz (2026-11-03): claro, oscuro o según el sistema. Es una
// preferencia de cada usuario en su navegador (localStorage); el valor por
// defecto es "claro". El tema se aplica como data-tema="claro|oscuro" en
// <html> y la paleta de cada uno vive en index.css (:root y
// :root[data-tema="oscuro"]). public/index.html aplica la preferencia
// guardada antes de que cargue React, para que no parpadee.

const CLAVE = 'rookee-tema';
export const OPCIONES_TEMA = [
  { valor: 'claro', texto: 'Claro', icono: 'i-tema-sol' },
  { valor: 'oscuro', texto: 'Oscuro', icono: 'i-tema-luna' },
  { valor: 'sistema', texto: 'Según el sistema', icono: 'i-tema-sistema' },
];

const consultaOscuro = () => (window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function leerPreferenciaTema() {
  try {
    const v = localStorage.getItem(CLAVE);
    if (OPCIONES_TEMA.some((o) => o.valor === v)) return v;
  } catch (e) { /* sin acceso a localStorage: queda el default */ }
  return 'claro';
}

function temaEfectivo(preferencia) {
  if (preferencia === 'sistema') return consultaOscuro()?.matches ? 'oscuro' : 'claro';
  return preferencia;
}

export function aplicarTema(preferencia = leerPreferenciaTema()) {
  document.documentElement.setAttribute('data-tema', temaEfectivo(preferencia));
}

export function guardarPreferenciaTema(preferencia) {
  try { localStorage.setItem(CLAVE, preferencia); } catch (e) { /* se aplica igual */ }
  aplicarTema(preferencia);
  window.dispatchEvent(new CustomEvent('rookee-tema', { detail: preferencia }));
}

// Si la preferencia es "según el sistema", sigue los cambios del sistema
// operativo en vivo. Se llama una sola vez desde index.js.
export function instalarSeguimientoTema() {
  aplicarTema();
  const mq = consultaOscuro();
  if (!mq) return;
  const alCambiar = () => { if (leerPreferenciaTema() === 'sistema') aplicarTema('sistema'); };
  if (mq.addEventListener) mq.addEventListener('change', alCambiar);
  else if (mq.addListener) mq.addListener(alCambiar);
}
