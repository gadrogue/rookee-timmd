import { useEffect, useRef, useState } from 'react';

// Número que "sube" hasta su valor al aparecer o cambiar (2026-11-03,
// movimiento sutil en los paneles). Si el valor no es un número (ej. '—')
// se muestra tal cual. Respeta prefers-reduced-motion.
const DURACION_MS = 700;

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useNumeroAnimado(valor) {
  const esNumero = typeof valor === 'number' && Number.isFinite(valor);
  const [mostrado, setMostrado] = useState(esNumero && !sinMovimiento() ? 0 : valor);
  const desde = useRef(0);

  useEffect(() => {
    if (!esNumero || sinMovimiento()) {
      setMostrado(valor);
      return undefined;
    }
    const inicio = performance.now();
    const origen = desde.current;
    let frame;
    const paso = (ahora) => {
      const t = Math.min(1, (ahora - inicio) / DURACION_MS);
      const suave = 1 - (1 - t) ** 3; // ease-out
      setMostrado(origen + (valor - origen) * suave);
      if (t < 1) frame = requestAnimationFrame(paso);
      else desde.current = valor;
    };
    frame = requestAnimationFrame(paso);
    return () => {
      cancelAnimationFrame(frame);
      desde.current = valor;
    };
  }, [valor, esNumero]);

  if (!esNumero) return valor;
  // Mismos decimales que el valor final (promedios tipo 7.5).
  const decimales = Number.isInteger(valor) ? 0 : 1;
  return Number(mostrado).toFixed(decimales);
}

export default function NumeroAnimado({ valor }) {
  return <>{useNumeroAnimado(valor)}</>;
}
