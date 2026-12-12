import React, { useEffect, useRef, useState } from 'react';
import ModalConfirmacion from './ModalConfirmacion';

// Cambios sin guardar (2026-11-23, boceto https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE).
//
// Un formulario que puede perder lo escrito se registra con
// `useGuardiaSalida(hayCambios, { titulo, texto, guardar, descartar })`.
// Mientras tenga cambios, salir de la pantalla pregunta con UN cartel común
// (<CartelSalida />, montado una sola vez en App.js) de dos botones:
// "Salir sin guardar" y "Guardar y salir". Escape, la × o tocar afuera
// = seguir editando.
//
// Qué cuenta como salir:
// - Tocar un ítem de la barra lateral (incluido "Salir"), la foto/nombre de la
//   barra superior, un aviso de la campanita o un "← Volver a…" (.volver-btn): se intercepta acá, en la fase
//   de captura, así cubre los cuatro paneles sin tocar cada botón. Un ítem
//   que ya está activo no pregunta (no se sale de ningún lado).
// - Cualquier otro camino que el panel quiera cuidar: llamar a
//   `pedirSalida(accion)` (devuelve true si la acción corrió en el momento) o
//   consultar `hayCambiosSinGuardar()`.
// - Cerrar o recargar la pestaña: el aviso propio del navegador (no se puede
//   reemplazar).
//
// `guardar` devuelve false si no pudo (el formulario muestra su error y no se
// sale). Sin `guardar` (ej. un cambio que pide motivo), el cartel ofrece
// "Seguir editando" / "Descartar cambios". `descartar` vuelve el formulario a
// lo guardado.

const guardias = new Set();
const oyentes = new Set();
let pedido = null;
let saltando = false;

const avisar = () => oyentes.forEach((f) => f());

function guardiaActiva() {
  for (const g of guardias) if (g.activa && !g.suspendida) return g;
  return null;
}

export function hayCambiosSinGuardar() {
  return !saltando && !!guardiaActiva();
}

function ejecutar(accion) {
  saltando = true;
  try {
    accion();
  } finally {
    saltando = false;
  }
}

// `textos` (opcional) cambia lo que dice el cartel para este pedido puntual:
// { titulo, texto, textoSalir, textoGuardar }.
export function pedirSalida(accion, textos = null) {
  const g = saltando ? null : guardiaActiva();
  if (!g) {
    accion();
    return true;
  }
  pedido = { accion, textos, guardia: g };
  avisar();
  return false;
}

export function useGuardiaSalida(activa, opciones) {
  const ref = useRef(null);
  if (!ref.current) ref.current = { activa: false, suspendida: false, opciones };
  ref.current.opciones = opciones;

  useEffect(() => {
    const g = ref.current;
    guardias.add(g);
    return () => {
      guardias.delete(g);
      if (pedido?.guardia === g) {
        pedido = null;
        avisar();
      }
    };
  }, []);

  useEffect(() => {
    ref.current.activa = !!activa;
    ref.current.suspendida = false;
  }, [activa]);
}

// true si `valor` (el estado de un formulario; null = no se está editando)
// cambió desde que dejó de ser null. Sirve para no preguntar cuando alguien
// abrió "Editar" y salió sin tocar nada.
export function useHuella(valor) {
  const ref = useRef(null);
  const actual = valor == null ? null : JSON.stringify(valor);
  useEffect(() => {
    if (actual === null) ref.current = null;
    else if (ref.current === null) ref.current = actual;
  }, [actual]);
  return actual !== null && ref.current !== null && actual !== ref.current;
}

// Clicks que sacan de la pantalla actual. data-salida sirve para sumar otro.
const SELECTOR_SALIDA = [
  '.sidebar-item:not(.sidebar-item-toggle)',
  '.sidebar-subitem',
  '.app-topbar-user-btn',
  '.campana-item',
  '.campana-pie',
  '.volver-btn',
  '[data-salida]',
].join(', ');

// Atrás/adelante del navegador en los paneles que manejan el historial a mano
// (facultad y admin): `aplicar` es lo que hace su `popstate`. Con cambios sin
// guardar, la URL vuelve a la pantalla en la que estaba y se pregunta; si
// elige salir, se va al destino. Uso: `useAtrasConGuardia(alVolver)`.
export function useAtrasConGuardia(aplicar) {
  const anterior = useRef({ url: window.location.href, estado: window.history.state });
  const aplicarRef = useRef(aplicar);
  aplicarRef.current = aplicar;
  // Después de cada render la URL ya es la de la pantalla que se ve.
  useEffect(() => {
    anterior.current = { url: window.location.href, estado: window.history.state };
  });
  useEffect(() => {
    const alVolver = () => {
      if (!hayCambiosSinGuardar()) { aplicarRef.current(); return; }
      const destino = { url: window.location.href, estado: window.history.state };
      window.history.pushState(anterior.current.estado, '', anterior.current.url);
      pedirSalida(() => {
        window.history.pushState(destino.estado, '', destino.url);
        aplicarRef.current();
      });
    };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);
}

export function CartelSalida() {
  const [, forzar] = useState(0);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const f = () => forzar((n) => n + 1);
    oyentes.add(f);

    const alClick = (e) => {
      if (saltando || !guardiaActiva()) return;
      const el = e.target.closest?.(SELECTOR_SALIDA);
      // `data-actual`: lleva a la pantalla en la que ya está (la foto de la barra
      // superior estando en el perfil), así que no sale de nada.
      if (!el || el.classList.contains('active') || el.hasAttribute('data-actual') || el.closest('.modal-overlay')) return;
      e.preventDefault();
      e.stopPropagation();
      pedirSalida(() => el.click());
    };
    const alCerrarPestana = (e) => {
      if (saltando || !guardiaActiva()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    document.addEventListener('click', alClick, true);
    window.addEventListener('beforeunload', alCerrarPestana);
    return () => {
      oyentes.delete(f);
      document.removeEventListener('click', alClick, true);
      window.removeEventListener('beforeunload', alCerrarPestana);
    };
  }, []);

  if (!pedido) return null;
  const { guardia, textos, accion } = pedido;
  const o = { ...guardia.opciones, ...(textos || {}) };

  const cerrar = () => {
    if (guardando) return;
    pedido = null;
    avisar();
  };
  const salir = () => {
    pedido = null;
    guardia.suspendida = true;
    avisar();
    ejecutar(accion);
  };
  const descartarYSalir = () => {
    guardia.opciones.descartar?.();
    salir();
  };
  const guardarYSalir = async () => {
    setGuardando(true);
    let ok = false;
    try {
      ok = await guardia.opciones.guardar();
    } catch (e) {
      ok = false;
    } finally {
      setGuardando(false);
    }
    if (ok === false) {
      cerrar();
      return;
    }
    salir();
  };

  if (!guardia.opciones.guardar) {
    return (
      <ModalConfirmacion
        titulo={o.titulo || '¿Descartar los cambios?'}
        textoCancelar="Seguir editando"
        textoConfirmar={o.textoSalir || 'Descartar cambios'}
        peligro
        onConfirmar={descartarYSalir}
        onCancelar={cerrar}
      >
        <p>{o.texto || 'Lo que cambiaste todavía no está guardado.'}</p>
      </ModalConfirmacion>
    );
  }

  return (
    <ModalConfirmacion
      titulo={o.titulo || '¿Guardás los cambios?'}
      cerrable
      textoCancelar={o.textoSalir || 'Salir sin guardar'}
      onSecundario={descartarYSalir}
      textoConfirmar={o.textoGuardar || 'Guardar y salir'}
      textoProcesando="Guardando..."
      procesando={guardando}
      onConfirmar={guardarYSalir}
      onCancelar={cerrar}
    >
      <p>{o.texto || 'Si salís sin guardar, se pierde lo que cambiaste.'}</p>
    </ModalConfirmacion>
  );
}
