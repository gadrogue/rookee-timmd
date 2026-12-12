import './ModalConfirmacion.css';

// Carteles con algo escrito o elegido (2026-11-23, boceto
// https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE, punto 2): tocar afuera no
// los cierra, porque un clic de más al ir a buscar un botón perdía lo escrito.
// La caja da un rebote chico para mostrar que sigue ahí; se cierra con
// Cancelar, la × o Escape. Va en el onClick del fondo (.modal-overlay):
//   onClick={(e) => alTocarFondo(e, sucio, onCerrar)}
export function alTocarFondo(e, sucio, cerrar) {
  if (e.target !== e.currentTarget) return;
  if (!sucio) {
    cerrar();
    return;
  }
  const caja = e.currentTarget.firstElementChild;
  if (!caja) return;
  caja.classList.remove('modal-rebote');
  void caja.offsetWidth; // reinicia la animación si ya estaba
  caja.classList.add('modal-rebote');
}
