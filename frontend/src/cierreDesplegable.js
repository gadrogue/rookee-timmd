import { useEffect, useRef } from 'react';

// Cierre común de las listas flotantes (menú de tres puntitos, Filtros y
// Ordenar, campanita, tema, ayuda, frecuencia de avisos): se cierran al tocar
// afuera, con Escape y al scrollear (2026-11-19, pedido de Gonzalo: abiertas
// quedaban flotando encima de los títulos y barras fijas). Un desplegable
// flotante nuevo tiene que usar este hook.
//
// `dentro`: ref del contenedor, o un selector CSS (como '.orden-dropdown')
// cuando hay varios. Tocar o scrollear adentro (una lista larga con su propio
// scroll) no lo cierra.
//
// A propósito NO lo usan BuscadorSelect ni BuscadorMultiSelect: son campos de
// formulario con texto, y en el celular abrir el teclado scrollea la página;
// se cerrarían apenas se tocan.
export function useCierreDesplegable(abierto, cerrar, dentro) {
  const cerrarRef = useRef(cerrar);
  cerrarRef.current = cerrar;
  useEffect(() => {
    if (!abierto) return undefined;
    const esAdentro = (objetivo) => {
      if (!(objetivo instanceof Element)) return false;
      if (typeof dentro === 'string') return !!objetivo.closest(dentro);
      return !!(dentro && dentro.current && dentro.current.contains(objetivo));
    };
    const alTocar = (e) => { if (!esAdentro(e.target)) cerrarRef.current(); };
    const alTeclear = (e) => { if (e.key === 'Escape') cerrarRef.current(); };
    // En captura: el evento de scroll no sube, y así se entera también del
    // scroll de cualquier contenedor, no solo de la página.
    const alScrollear = (e) => { if (!esAdentro(e.target)) cerrarRef.current(); };
    document.addEventListener('pointerdown', alTocar);
    document.addEventListener('keydown', alTeclear);
    window.addEventListener('scroll', alScrollear, true);
    return () => {
      document.removeEventListener('pointerdown', alTocar);
      document.removeEventListener('keydown', alTeclear);
      window.removeEventListener('scroll', alScrollear, true);
    };
  }, [abierto, dentro]);
}
