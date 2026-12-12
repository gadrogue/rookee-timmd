import { useEffect, useRef, useState } from 'react';

// Botón "Iniciar sesión con Google" (2026-09-14, pedido de Gonzalo).
//
// Google Identity Services ofrece dos formas de mostrar esto: su botón
// "de marca" (`renderButton`, un <iframe> con tipografía/color fijos y un
// ancho máximo de 400px — lo que usábamos antes) o un botón 100% propio
// que dispara `google.accounts.id.prompt()` al hacer click (mismo patrón
// documentado por Google para "custom button": https://developers.google.com/
// identity/gsi/web/guides/display-button#use_your_own_button). Gonzalo pidió
// que el botón tenga la misma tipografía/tamaño/color que el resto de la
// tarjeta (2026-09-14, segunda ronda) — eso solo es posible con esta
// segunda forma, así que se cambió de renderButton a esto. El callback
// (`initialize`) sigue devolviendo el mismo ID token de siempre, así que no
// hizo falta tocar nada del backend.
//
// Contra: `prompt()` dispara el flujo de "One Tap" de Google, que puede no
// mostrar nada visible si el usuario lo descartó hace poco en ese mismo
// navegador (cooldown propio de Google, no controlable desde acá) — a
// diferencia del popup de OAuth de toda la vida, que siempre abre. En uso
// normal (primera vez, o pasado un rato) funciona bien.
const GOOGLE_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID;
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

function cargarScriptGoogle() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) { resolve(); return; }
    const existente = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    if (existente) {
      existente.addEventListener('load', () => resolve());
      existente.addEventListener('error', reject);
      return;
    }
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// Logo oficial de Google (cuatro colores), tal cual lo pide su guía de marca
// para usarlo dentro de un botón propio — sin esto, un botón de "Google"
// sin ningún indicio visual de Google queda confuso.
function LogoGoogle() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.57 2.68-3.87 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.97v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.16.28-1.7V4.97H.97A9 9 0 0 0 0 9c0 1.45.35 2.83.97 4.03z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.46 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .97 4.97l2.98 2.33C4.66 5.17 6.65 3.58 9 3.58z" />
    </svg>
  );
}

export default function GoogleSignInButton({ onCredential, label = 'Iniciar sesión con Google', className }) {
  const [listo, setListo] = useState(false);
  // Ref para no tener que reinicializar el SDK de Google si onCredential
  // cambia de identidad entre renders (ej. por un useState del componente
  // padre) — initialize() solo debe llamarse una vez.
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelado = false;
    cargarScriptGoogle().then(() => {
      if (cancelado) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (respuesta) => callbackRef.current(respuesta.credential),
      });
      setListo(true);
    }).catch(() => {});
    return () => { cancelado = true; };
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;

  return (
    <button
      type="button"
      className={className}
      onClick={() => listo && window.google.accounts.id.prompt()}
      disabled={!listo}
    >
      <LogoGoogle />
      {label}
    </button>
  );
}
