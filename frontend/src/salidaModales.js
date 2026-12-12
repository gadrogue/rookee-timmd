// Salida suave de los carteles (2026-11-23, pedido de Gonzalo). Los carteles
// (.modal-overlay y .vista-previa-fondo) entran con fundido, pero cada
// pantalla los desmonta en el acto ({abierto && <div className="modal-overlay">})
// y desaparecían de golpe. En vez de cambiar los ~40 carteles uno por uno,
// este vigía, instalado una sola vez desde index.js como sessionGuard.js, ve
// cuando React saca un cartel del DOM y lo vuelve a poner un instante, quieto
// y sin responder a nada, mientras se desvanece (.modal-saliendo, en
// transiciones.css). React ya terminó con ese nodo: no lo vuelve a tocar.
//
// Un cartel nuevo no necesita nada: alcanza con que su fondo use una de
// estas dos clases.

const SELECTOR = '.modal-overlay, .vista-previa-fondo';

// Al sacar un nodo del DOM se pierde el scroll de lo de adentro; se anota
// mientras el cartel está abierto para devolverlo en la copia.
const scrolls = new WeakMap();

const duracion = () => (
  (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t-cerrar')) || 0) * 1000
);

function despedir(fondo) {
  if (fondo.classList.contains('modal-saliendo')) return;
  const ms = duracion();
  if (ms <= 0) return; // movimiento reducido: se va de golpe, como antes

  // Si ya hay otro cartel abierto (un cartel que abre otro), la copia no
  // oscurece de nuevo: solo se desvanece la caja.
  const hayOtro = !!document.querySelector(`${SELECTOR.split(', ').map((s) => `${s}:not(.modal-saliendo)`).join(', ')}`);

  fondo.classList.add('modal-saliendo');
  if (hayOtro) fondo.classList.add('modal-saliendo-sin-fondo');
  fondo.setAttribute('aria-hidden', 'true');
  fondo.inert = true;
  document.body.appendChild(fondo);

  // Devolver el scroll anotado (el de la caja y el de lo que scrollea adentro).
  [fondo, ...fondo.querySelectorAll('*')].forEach((el) => {
    const top = scrolls.get(el);
    if (top) el.scrollTop = top;
  });

  setTimeout(() => fondo.remove(), ms + 30);
}

export function instalarSalidaModales() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;

  document.addEventListener('scroll', (e) => {
    const el = e.target;
    if (el instanceof Element && el.closest(SELECTOR)) scrolls.set(el, el.scrollTop);
  }, true);

  const observador = new MutationObserver((registros) => {
    registros.forEach((r) => {
      r.removedNodes.forEach((nodo) => {
        if (!(nodo instanceof Element) || nodo.isConnected) return;
        if (nodo.matches(SELECTOR)) despedir(nodo);
        else nodo.querySelectorAll(SELECTOR).forEach(despedir);
      });
    });
  });
  observador.observe(document.body, { childList: true, subtree: true });
}
