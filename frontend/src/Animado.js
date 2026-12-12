import React, { useEffect, useState } from 'react';
import { segundosToken } from './swipeTarjeta';
import './Animado.css';

// Piezas para que lo que se abre también se cierre con movimiento
// (2026-11-23, pedido de Gonzalo: las transiciones se sentían agresivas,
// sobre todo porque todo aparecía con fundido pero desaparecía de golpe).
// Las dos mantienen el contenido montado mientras dura el cierre y recién
// después lo desmontan, así React no lo saca de un saque.

// Mantiene montado algo durante `token` después de que `abierto` pasa a
// false. Devuelve { montado, visible }: `visible` arranca en false un
// cuadro después de montar, para que el navegador pinte el estado cerrado
// antes de animar hacia el abierto.
export function useMontajeAnimado(abierto, token = '--t-desplegar') {
  const [montado, setMontado] = useState(abierto);
  const [visible, setVisible] = useState(abierto);
  const [asentado, setAsentado] = useState(abierto);

  useEffect(() => {
    const ms = segundosToken(token) * 1000;
    if (abierto) {
      setMontado(true);
      let r2;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setVisible(true));
      });
      const t = setTimeout(() => setAsentado(true), ms + 40);
      return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); clearTimeout(t); };
    }
    setAsentado(false);
    setVisible(false);
    const t = setTimeout(() => setMontado(false), ms + 40);
    return () => clearTimeout(t);
  }, [abierto, token]);

  return { montado, visible, asentado };
}

// Contenido que se despliega dentro de la página (bloques de una lista,
// campos de Filtros, "Por qué matcheás", las descartadas): anima el alto en
// los dos sentidos (grid 0fr → 1fr, el mismo truco que los subítems de la
// barra lateral) y la opacidad. Si arranca abierto no anima la primera vez.
// Mientras se mueve recorta lo que sobresale; ya abierto, no (para que un
// desplegable de adentro pueda salirse).
export function Plegable({ abierto, children, className = '', interiorClassName = '', como: Tag = 'div', ...resto }) {
  const { montado, visible, asentado } = useMontajeAnimado(abierto, '--t-desplegar');
  if (!montado) return null;
  const clases = ['plegable', visible ? 'abierto' : '', visible && asentado ? 'asentado' : '', className].filter(Boolean).join(' ');
  return (
    <Tag className={clases} aria-hidden={!abierto || undefined} inert={!abierto || undefined} {...resto}>
      {/* El recorte va en un div sin padding ni borde: si no, con alto 0
          seguiría viéndose el padding del contenido. */}
      <div className="plegable-interior">
        {interiorClassName ? <div className={interiorClassName}>{children}</div> : children}
      </div>
    </Tag>
  );
}

// Lista flotante (Filtros, Ordenar, menú de tres puntitos): entra como
// siempre y al cerrarse se desvanece en vez de desaparecer.
export function Flotante({ abierto, children, className = '', como: Tag = 'div', ...resto }) {
  const { montado } = useMontajeAnimado(abierto, '--t-cerrar');
  if (!montado) return null;
  return (
    <Tag className={`${className}${abierto ? '' : ' flotante-saliendo'}`} {...resto}>
      {children}
    </Tag>
  );
}
