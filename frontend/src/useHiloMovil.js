import { useCallback, useEffect, useRef } from 'react';

// Chat en el celular (2026-11-06): la lista de conversaciones y el hilo son dos
// pantallas (ver .chat-con-hilo en movil.css). Este hook hace que el botón
// "atrás" del teléfono vuelva del hilo a la lista en vez de salir de Mensajes.
// En la computadora las dos columnas se ven juntas y no hace nada.
const ANCHO_MOVIL = '(max-width: 768px)';

export default function useHiloMovil(abierto, cerrar) {
  const cerrarRef = useRef(cerrar);
  cerrarRef.current = cerrar;

  useEffect(() => {
    if (!abierto || !window.matchMedia(ANCHO_MOVIL).matches) return undefined;
    window.history.pushState({ ...window.history.state, hiloChat: true }, '');
    const alVolver = () => cerrarRef.current();
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, [abierto]);

  // Botón "volver" del encabezado del hilo: consume la entrada del historial
  // que sumó el efecto, para que "atrás" no tenga que apretarse dos veces.
  return useCallback(() => {
    if (window.history.state?.hiloChat) window.history.back();
    else cerrarRef.current();
  }, []);
}
