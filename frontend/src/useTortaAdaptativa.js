import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Disposición adaptativa de un gráfico de torta con su leyenda (pedido de
// Gonzalo, 2026-09-20: al pasar de 90% a 100% de zoom la leyenda quedaba
// abajo del gráfico y se veía mal). En vez de un corte fijo, el gráfico se
// adapta al ancho real de su contenedor, en este orden de preferencia:
//   1. Leyenda en dos columnas al costado (solo si `dosColumnas`), con el
//      gráfico en su tamaño base o, si no entra, achicado hasta `min`.
//   2. Leyenda en una sola columna al costado, con el gráfico crecido hasta
//      `max` si sobra lugar (o achicado hasta `min`).
//   3. Leyenda debajo del gráfico (solo si ni así entra).
// Lo usan TortaChart (PanelEmpresa.js) y DonutChart (DetalleOfertaEmpresa.js).
//
// medir(row) → { l1, l2 } | null: ancho natural de la leyenda en una columna
// (l1) y en dos (l2, null si no aplica). Se mide sobre el texto real, no
// sobre las cajas de la grilla, así el resultado no depende de la disposición
// actual (sin parpadeos entre modos).
// reservaIzq: fracción del ancho que el CSS reserva a la izquierda en la
// disposición lateral (no se resta según el modo actual, para que la
// decisión tampoco dependa de él).

// Ancho del texto de un elemento tal como se ve, sin importar cuánto mida su
// caja (un ítem de grilla estirado mediría el ancho de toda la columna).
export function anchoNatural(el) {
  if (!el) return 0;
  const rango = document.createRange();
  rango.selectNodeContents(el);
  return rango.getBoundingClientRect().width;
}

// Ancho de un grupo de filas de leyenda: la columna de nombres más ancha +
// el espacio + la columna de valores más ancha.
export function anchoGrupoLeyenda(nombres, valores, espacio) {
  if (nombres.length === 0) return 0;
  return Math.max(...nombres) + espacio + Math.max(...valores);
}

const MAX_CAMBIOS_SEGUIDOS = 6;

export function useTortaAdaptativa({ base, min, max, dosColumnas = false, reservaIzq = 0, medir }) {
  const ref = useRef(null);
  const medirRef = useRef(medir);
  medirRef.current = medir;
  const [disposicion, setDisposicion] = useState({ tamano: base, columnas: dosColumnas ? 2 : 1, apilado: false });
  const [, setAncho] = useState(0);
  // Con poco ancho, cambiar de disposición puede cambiar lo que se mide y volver
  // a la anterior sin fin: React corta con "Maximum update depth" y la página
  // queda en blanco. Tras varios cambios seguidos se deja la leyenda abajo.
  const cambiosSeguidos = useRef(0);

  const calcular = useCallback(() => {
    const row = ref.current;
    if (!row) return;
    const medidas = medirRef.current(row);
    if (!medidas) return;
    const espacio = parseFloat(getComputedStyle(row).columnGap) || 0;
    const disponible = row.clientWidth * (1 - reservaIzq);
    const sobra = (leyenda) => disponible - espacio - leyenda;
    let siguiente;
    if (dosColumnas && medidas.l2 != null && sobra(medidas.l2) >= min) {
      siguiente = { tamano: Math.min(base, Math.floor(sobra(medidas.l2))), columnas: 2, apilado: false };
    } else if (sobra(medidas.l1) >= min) {
      siguiente = { tamano: Math.min(max, Math.floor(sobra(medidas.l1))), columnas: 1, apilado: false };
    } else {
      // Debajo del gráfico: dos columnas solo si la leyenda entra a lo ancho.
      const dosEntran = dosColumnas && medidas.l2 != null && medidas.l2 <= row.clientWidth;
      siguiente = { tamano: base, columnas: dosEntran ? 2 : 1, apilado: true };
    }
    if (cambiosSeguidos.current >= MAX_CAMBIOS_SEGUIDOS) {
      siguiente = { tamano: base, columnas: 1, apilado: true };
    }
    setDisposicion((previa) => {
      if (previa.tamano === siguiente.tamano && previa.columnas === siguiente.columnas && previa.apilado === siguiente.apilado) {
        return previa;
      }
      cambiosSeguidos.current += 1;
      return siguiente;
    });
  }, [base, min, max, dosColumnas, reservaIzq]);

  // Se recalcula en cada render (barato, y solo actualiza el estado si algo
  // cambió) para cubrir cambios de datos; el ResizeObserver cubre cambios de
  // ancho (zoom, ventana, sidebar).
  useLayoutEffect(() => { calcular(); });
  useEffect(() => {
    const row = ref.current;
    if (!row || typeof ResizeObserver === 'undefined') return undefined;
    const observador = new ResizeObserver(() => {
      cambiosSeguidos.current = 0;
      setAncho(Math.round(row.clientWidth));
    });
    observador.observe(row);
    return () => observador.disconnect();
  }, []);

  return { ref, ...disposicion };
}
