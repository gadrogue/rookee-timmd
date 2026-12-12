import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GUIAS, cargarVistas, marcarVista, registrarGuia } from './guias';
import './Guia.css';

// Ventanita de "primera vez" (ver guias.js). Se pone en la pantalla que
// explica: <Guia clave="busquedas" listo={hayDatos} />. `listo` dice cuándo
// ya están en pantalla las cosas que señala (si no, los pasos se saltearían).
// Sale sola si el usuario nunca la vio; se marca como vista apenas se abre.

const MOVIL = '(max-width: 768px)';
const PAD = 6;          // aire del resaltado alrededor del elemento
const SEPARACION = 14;  // entre el resaltado y la burbuja
const MARGEN = 12;      // de la burbuja a los bordes de la ventana

const elementoDe = (ref) => {
  const el = document.querySelector(`[data-guia="${ref}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
};

// Si hay un cartel abierto, la guía espera.
// Sin contar un cartel que se está desvaneciendo (salidaModales.js).
const hayModal = () => [...document.querySelectorAll('[aria-modal="true"], .modal-overlay, .vista-previa-fondo')]
  .some((el) => !el.closest('.modal-saliendo'));

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Guia({ clave, listo = true }) {
  const definicion = GUIAS[clave];
  const [pasos, setPasos] = useState(null); // null = cerrada
  const [i, setI] = useState(0);
  const [pos, setPos] = useState(null);
  const [moviendo, setMoviendo] = useState(false);
  const burbujaRef = useRef(null);
  const siguienteRef = useRef(null);
  const focoAnterior = useRef(null);

  const abrir = useCallback(() => {
    if (!definicion) return false;
    const visibles = definicion.pasos.filter((p) => elementoDe(p.ref));
    if (!visibles.length) return false;
    focoAnterior.current = document.activeElement;
    setPasos(visibles);
    setI(0);
    setPos(null);
    marcarVista(clave);
    return true;
  }, [definicion, clave]);

  const cerrar = useCallback(() => {
    setPasos(null);
    setPos(null);
    window.dispatchEvent(new Event('rookee-guia-cerrada'));
    if (focoAnterior.current && focoAnterior.current.focus) focoAnterior.current.focus({ preventScroll: true });
  }, []);

  // Disponible para "Ver la guía de esta pantalla" mientras está lista.
  useEffect(() => (listo && definicion ? registrarGuia(clave, abrir) : undefined), [listo, clave, abrir, definicion]);

  // Primera visita: se abre sola.
  useEffect(() => {
    if (!listo || !definicion) return undefined;
    let cancelado = false;
    let timer;
    cargarVistas().then((vistas) => {
      if (cancelado || !vistas || vistas.has(clave)) return;
      const intentar = (n) => {
        timer = setTimeout(() => {
          if (cancelado) return;
          if (hayModal()) { if (n < 30) intentar(n + 1); return; }
          abrir();
        }, n === 0 ? 700 : 1000);
      };
      intentar(0);
    });
    return () => { cancelado = true; clearTimeout(timer); };
  }, [listo, clave, abrir, definicion]);

  // Si la pantalla deja de estar lista (cambió de pestaña, se fue), se cierra.
  useEffect(() => { if (!listo && pasos) setPasos(null); }, [listo, pasos]);

  const ubicar = useCallback(() => {
    if (!pasos) return;
    const el = elementoDe(pasos[i].ref);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const foco = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
    if (window.matchMedia(MOVIL).matches) { setPos({ foco }); return; }
    const b = burbujaRef.current;
    const bw = b ? b.offsetWidth : 340;
    const bh = b ? b.offsetHeight : 180;
    const W = window.innerWidth;
    const H = window.innerHeight;
    let top = foco.top + foco.height + SEPARACION;
    let arriba = false;
    if (top + bh > H - MARGEN && foco.top - SEPARACION - bh > MARGEN) {
      top = foco.top - SEPARACION - bh;
      arriba = true;
    }
    top = Math.min(Math.max(top, MARGEN), H - bh - MARGEN);
    const centro = foco.left + foco.width / 2;
    const left = Math.min(Math.max(centro - bw / 2, MARGEN), W - bw - MARGEN);
    const flecha = Math.min(Math.max(centro - left - 7, 18), bw - 32);
    setPos({ foco, burbuja: { top, left }, flecha, arriba });
  }, [pasos, i]);

  // Al cambiar de paso: llevar el elemento a la vista y moverse hasta él.
  useLayoutEffect(() => {
    if (!pasos) return undefined;
    const el = elementoDe(pasos[i].ref);
    if (!el) return undefined;
    const movil = window.matchMedia(MOVIL).matches;
    const r = el.getBoundingClientRect();
    // En el celular la hoja tapa la mitad de abajo: el elemento va arriba.
    const limiteAbajo = movil ? window.innerHeight * 0.45 : window.innerHeight - 220;
    if (r.top < 90 || r.bottom > limiteAbajo) {
      const margenPrevio = el.style.scrollMarginTop;
      el.style.scrollMarginTop = '90px';
      el.scrollIntoView({ block: movil ? 'start' : 'center', behavior: sinMovimiento() ? 'auto' : 'smooth' });
      el.style.scrollMarginTop = margenPrevio;
    }
    setMoviendo(true);
    const t = setTimeout(() => setMoviendo(false), 400);
    const raf = requestAnimationFrame(ubicar);
    return () => { clearTimeout(t); cancelAnimationFrame(raf); };
  }, [pasos, i, ubicar]);

  // Seguir al elemento si la página se mueve.
  useEffect(() => {
    if (!pasos) return undefined;
    let raf = 0;
    const alMover = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(ubicar); };
    window.addEventListener('scroll', alMover, true);
    window.addEventListener('resize', alMover);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', alMover, true);
      window.removeEventListener('resize', alMover);
    };
  }, [pasos, ubicar]);

  useEffect(() => {
    if (pasos && siguienteRef.current) siguienteRef.current.focus({ preventScroll: true });
  }, [pasos, i]);

  const ultimo = pasos ? i === pasos.length - 1 : false;
  const siguiente = useCallback(() => { if (ultimo) cerrar(); else setI((n) => n + 1); }, [ultimo, cerrar]);
  const anterior = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    if (!pasos) return undefined;
    const alTeclear = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); siguiente(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); anterior(); }
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [pasos, cerrar, siguiente, anterior]);

  if (!pasos) return null;
  const paso = pasos[i];

  return createPortal(
    <div
      className={`guia-capa${pos ? ' visible' : ''}${moviendo ? ' moviendo' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guia-titulo"
      onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}
    >
      {pos && <div className="guia-foco" style={pos.foco} aria-hidden="true" />}
      <div
        ref={burbujaRef}
        className={`guia-burbuja${pos && pos.arriba ? ' arriba' : ''}`}
        style={pos && pos.burbuja ? pos.burbuja : undefined}
      >
        {pos && pos.flecha != null && <span className="guia-flecha" style={{ left: pos.flecha }} aria-hidden="true" />}
        <button type="button" className="guia-cerrar" onClick={cerrar} aria-label="Cerrar la guía">×</button>
        {pasos.length > 1 && <div className="guia-paso">Paso {i + 1} de {pasos.length}</div>}
        <h3 id="guia-titulo" className="guia-titulo">{paso.titulo}</h3>
        <p className="guia-texto">{paso.texto}</p>
        <div className="guia-pie">
          <div className="guia-puntos" aria-hidden="true">
            {pasos.length > 1 && pasos.map((p, k) => <i key={p.ref} className={k === i ? 'activo' : ''} />)}
          </div>
          <div className="guia-botones">
            {i > 0 && <button type="button" className="link-btn" onClick={anterior}>Anterior</button>}
            <button type="button" ref={siguienteRef} className="btn-primario btn-chico" onClick={siguiente}>
              {ultimo ? 'Entendido' : 'Siguiente'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
