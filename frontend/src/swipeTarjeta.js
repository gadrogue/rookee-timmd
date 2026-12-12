// Deslizar una tarjeta de oferta con el dedo (solo celular): a la derecha para
// aplicar y a la izquierda para "No me interesa". Mientras se desliza se ve el
// halo del color que corresponde; si se suelta antes del umbral, la tarjeta
// vuelve a su lugar y no pasa nada. Toca el DOM directo (variables CSS y
// data-swipe) para no redibujar todo el panel en cada movimiento del dedo.
// Estilos: [data-swipe] en PanelAlumno.css.

const UMBRAL = 0.35; // parte del ancho de la tarjeta que hay que recorrer
const ARRANQUE = 10; // px antes de decidir si el gesto es horizontal o vertical
const NO_DESLIZAR = 'button, a, input, textarea, select, label, [contenteditable="true"]';

let gesto = null;

export const segundosToken = (token) => (
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token)) || 0
);

const limpiar = (fila) => {
  delete fila.dataset.swipe;
  delete fila.dataset.swipeVolviendo;
  ['--swipe-x', '--swipe-escala', '--swipe-progreso'].forEach((v) => fila.style.removeProperty(v));
};

const pintar = (fila, x, ancho) => {
  fila.style.setProperty('--swipe-x', `${x}px`);
  fila.style.setProperty('--swipe-escala', ((Math.abs(x) / ancho) * 1.08).toFixed(3));
  fila.style.setProperty('--swipe-progreso', Math.min(1, Math.abs(x) / (ancho * UMBRAL)).toFixed(3));
  if (x !== 0) fila.dataset.swipe = x > 0 ? 'derecha' : 'izquierda';
};

const volver = (fila) => {
  fila.dataset.swipeVolviendo = '';
  pintar(fila, 0, 1);
  setTimeout(() => {
    if (gesto?.fila !== fila) limpiar(fila);
  }, segundosToken('--t-desplegar') * 1000);
};

// Handlers para la fila de la tarjeta. Sin onDerecha u onIzquierda, la tarjeta
// no se mueve para ese lado.
export function gestosSwipe({ onDerecha, onIzquierda }) {
  return {
    onPointerDown(e) {
      if (e.pointerType !== 'touch' || gesto || !window.matchMedia('(max-width: 768px)').matches) return;
      if (e.target.closest(NO_DESLIZAR)) return;
      const fila = e.currentTarget;
      delete fila.dataset.swipeVolviendo;
      gesto = { id: e.pointerId, fila, x0: e.clientX, y0: e.clientY, x: 0, activo: false };
    },
    onPointerMove(e) {
      if (gesto?.id !== e.pointerId) return;
      const dx = e.clientX - gesto.x0;
      const dy = e.clientY - gesto.y0;
      if (!gesto.activo) {
        if (Math.abs(dx) < ARRANQUE && Math.abs(dy) < ARRANQUE) return;
        if (Math.abs(dy) >= Math.abs(dx)) {
          gesto = null;
          return;
        }
        gesto.activo = true;
        gesto.fila.setPointerCapture(e.pointerId);
      }
      gesto.x = (dx > 0 ? onDerecha : onIzquierda) ? dx : 0;
      pintar(gesto.fila, gesto.x, gesto.fila.offsetWidth);
    },
    onPointerUp(e) {
      if (gesto?.id !== e.pointerId) return;
      const { fila, x, activo } = gesto;
      gesto = null;
      if (!activo) return;
      volver(fila);
      if (Math.abs(x) >= fila.offsetWidth * UMBRAL) (x > 0 ? onDerecha : onIzquierda)();
    },
    onPointerCancel(e) {
      if (gesto?.id !== e.pointerId) return;
      const { fila, activo } = gesto;
      gesto = null;
      if (activo) volver(fila);
    },
  };
}
