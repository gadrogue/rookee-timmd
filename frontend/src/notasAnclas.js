// Anclaje de las notas de la empresa al texto del perfil del rookee
// (NotasCandidato.js). Es por contenido, no por posición: una nota guarda la
// sección (`data-nota-seccion`), el texto citado y unos caracteres de contexto
// para distinguir repeticiones. Si el rookee cambia ese texto, rangoDeCita
// devuelve null y la nota queda como "este texto cambió".

const LARGO_CONTEXTO = 40;
const LARGO_MAXIMO_CITA = 1500;

const textoDe = (seccion) => {
  const rango = document.createRange();
  rango.selectNodeContents(seccion);
  return rango.toString();
};

// Devuelve el nodo de texto y el desplazamiento de una posición del texto
// completo de la sección.
function ubicar(seccion, posicion, alFinal) {
  const walker = document.createTreeWalker(seccion, NodeFilter.SHOW_TEXT);
  let acumulado = 0;
  let nodo = walker.nextNode();
  while (nodo) {
    const largo = nodo.textContent.length;
    const entra = alFinal ? posicion <= acumulado + largo : posicion < acumulado + largo;
    if (entra) return { nodo, offset: posicion - acumulado };
    acumulado += largo;
    nodo = walker.nextNode();
  }
  return null;
}

const coincidenciaFinal = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i += 1;
  return i;
};
const coincidenciaInicial = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i;
};

// Range del texto citado por una nota dentro de `raiz`, o null si ya no está.
export function rangoDeCita(raiz, nota) {
  if (!raiz || !nota.cita) return null;
  const seccion = raiz.querySelector(`[data-nota-seccion="${nota.seccion}"]`);
  if (!seccion) return null;
  const texto = textoDe(seccion);
  let mejor = -1;
  let mejorPuntaje = -1;
  let desde = texto.indexOf(nota.cita);
  while (desde !== -1) {
    const puntaje = coincidenciaFinal(texto.slice(0, desde), nota.prefijo || '')
      + coincidenciaInicial(texto.slice(desde + nota.cita.length), nota.sufijo || '');
    if (puntaje > mejorPuntaje) {
      mejor = desde;
      mejorPuntaje = puntaje;
    }
    desde = texto.indexOf(nota.cita, desde + 1);
  }
  if (mejor === -1) return null;
  const inicio = ubicar(seccion, mejor, false);
  const fin = ubicar(seccion, mejor + nota.cita.length, true);
  if (!inicio || !fin) return null;
  const rango = document.createRange();
  rango.setStart(inicio.nodo, inicio.offset);
  rango.setEnd(fin.nodo, fin.offset);
  return rango;
}

// La selección actual del navegador, si está toda dentro de una sección del
// perfil: { seccion, cita, prefijo, sufijo, rango }. Si no, null.
export function seleccionEnPerfil(raiz) {
  const sel = window.getSelection();
  if (!raiz || !sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const rango = sel.getRangeAt(0);
  if (!raiz.contains(rango.commonAncestorContainer)) return null;
  const elemento = (n) => (n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement);
  const seccion = elemento(rango.startContainer)?.closest('[data-nota-seccion]');
  if (!seccion || seccion !== elemento(rango.endContainer)?.closest('[data-nota-seccion]')) return null;

  const previo = document.createRange();
  previo.selectNodeContents(seccion);
  previo.setEnd(rango.startContainer, rango.startOffset);
  const texto = textoDe(seccion);
  let inicio = previo.toString().length;
  let fin = inicio + rango.toString().length;
  while (inicio < fin && /\s/.test(texto[inicio])) inicio += 1;
  while (fin > inicio && /\s/.test(texto[fin - 1])) fin -= 1;
  if (fin <= inicio || fin - inicio > LARGO_MAXIMO_CITA) return null;

  const a = ubicar(seccion, inicio, false);
  const b = ubicar(seccion, fin, true);
  if (!a || !b) return null;
  const recortado = document.createRange();
  recortado.setStart(a.nodo, a.offset);
  recortado.setEnd(b.nodo, b.offset);
  return {
    seccion: seccion.dataset.notaSeccion,
    cita: texto.slice(inicio, fin),
    prefijo: texto.slice(Math.max(0, inicio - LARGO_CONTEXTO), inicio),
    sufijo: texto.slice(fin, fin + LARGO_CONTEXTO),
    rango: recortado,
  };
}

// Posición del texto debajo de un punto de la pantalla (para saber si se tocó
// un texto resaltado: los resaltados no son elementos del DOM).
export function puntoDeTexto(x, y) {
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    return p ? { nodo: p.offsetNode, offset: p.offset } : null;
  }
  if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    return r ? { nodo: r.startContainer, offset: r.startOffset } : null;
  }
  return null;
}

// Pinta los resaltados con la CSS Custom Highlight API: no toca el DOM que
// maneja React. En un navegador sin soporte no se resalta, pero las notas y
// sus citas se siguen viendo en el panel.
const NOMBRES = ['nota-favor', 'nota-contra', 'nota-neutro', 'nota-activa', 'nota-pendiente'];

export function pintarResaltados(grupos) {
  if (typeof CSS === 'undefined' || !CSS.highlights || !window.Highlight) return;
  NOMBRES.forEach((nombre) => {
    const rangos = grupos[nombre] || [];
    if (rangos.length) CSS.highlights.set(nombre, new window.Highlight(...rangos));
    else CSS.highlights.delete(nombre);
  });
}
