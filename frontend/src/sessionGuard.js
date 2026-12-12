// Manejo de sesión vencida (2026-08-21 — "Sugerencias adicionales" del
// roadmap del proyecto). Hasta ahora, si el JWT guardado en localStorage
// expiraba (o quedaba inválido por cualquier otro motivo), el panel
// correspondiente seguía abierto igual y cada llamada a la API fallaba con
// 401 mostrando el error tal cual dentro de la pantalla (o en algunos casos
// sin ningún aviso visible), en vez de mandar al usuario de vuelta al
// login.
//
// Este módulo instala UN SOLO interceptor global sobre window.fetch, en vez
// de tocar cada uno de los ~30 `fetch(...)` sueltos repartidos en
// PanelAlumno.js / PanelEmpresa.js / DetalleOfertaAlumno.js (ninguno de los
// tres usa un helper de API compartido — cada uno arma su propio
// `fetch('http://localhost:8000/...', { headers: { Authorization: ... } })`
// a mano). Se importa e instala una única vez en index.js, antes de montar
// la app — así cubre cualquier fetch que se haga desde cualquier
// componente, presente o futuro, sin tener que acordarse de nada al
// agregar una pantalla nueva.
//
// Cómo distingue "tu sesión expiró" de "email o contraseña incorrectos"
// (Login.js también recibe 401 desde /auth/login/alumno y
// /auth/login/empresa cuando el usuario se equivoca de contraseña — ver
// app/routers/auth.py): el login nunca manda un header Authorization
// (todavía no existe ningún token en ese momento) — un 401 en un pedido que
// SÍ mandaba "Authorization: Bearer ..." es, por descarte, un token
// inválido o vencido (ver app/auth_jwt.py: get_alumno_actual/
// get_empresa_actual son el único lugar del backend que devuelve 401, con
// el mensaje "Token inválido o expirado.", y solo cuando se exige el
// Bearer). No hace falta inspeccionar el cuerpo de la respuesta para
// distinguir un caso del otro.
const FLAG_SESION_EXPIRADA = 'sesionExpirada';

// MFA "cacheado" (2026-09-25): al salir (o al vencer la sesión) NO se borra el
// token de dispositivo de confianza, así un login nuevo dentro de la hora de
// la última interacción no vuelve a pedir el código. Reemplaza a los
// `localStorage.clear()` del logout. Se guarda por rol.
const CLAVE_CONFIANZA = 'mfa_confianza_';
const roles = ['alumno', 'empresa', 'facultad'];
// Preferencias del navegador, no de la sesión: sobreviven al salir.
const PREFERENCIAS_NAVEGADOR = ['rookee-tema', 'rookee-menu-abierto', 'rookee-bloques-rookees'];

export function limpiarSesion() {
  const guardado = {};
  roles.forEach((r) => {
    const v = localStorage.getItem(CLAVE_CONFIANZA + r);
    if (v) guardado[CLAVE_CONFIANZA + r] = v;
  });
  PREFERENCIAS_NAVEGADOR.forEach((clave) => {
    const v = localStorage.getItem(clave);
    if (v) guardado[clave] = v;
  });
  localStorage.clear();
  Object.entries(guardado).forEach(([k, v]) => localStorage.setItem(k, v));
}

// Adónde iba el admin cuando lo mandamos al login (2026-11-21): el link de
// un aviso (`/panel-admin?seccion=revisar&tipo=…`) con la sesión vencida o
// cerrada terminaba en el Inicio. Se guarda solo una ruta del panel admin, en
// sessionStorage (esta pestaña), y se usa una vez al entrar (AdminLogin.js).
const CLAVE_DESTINO_ADMIN = 'rookee-destino-admin';

export function guardarDestinoAdmin() {
  const ruta = window.location.pathname + window.location.search;
  if (window.location.pathname.startsWith('/panel-admin')) sessionStorage.setItem(CLAVE_DESTINO_ADMIN, ruta);
}

export function tomarDestinoAdmin() {
  const ruta = sessionStorage.getItem(CLAVE_DESTINO_ADMIN);
  sessionStorage.removeItem(CLAVE_DESTINO_ADMIN);
  return ruta && ruta.startsWith('/panel-admin') ? ruta : '/panel-admin';
}

export function guardarConfianza(rol, token) {
  if (token && roles.includes(rol)) localStorage.setItem(CLAVE_CONFIANZA + rol, token);
}

export function leerConfianza(rol) {
  return localStorage.getItem(CLAVE_CONFIANZA + rol) || null;
}

function traeAuthorization(headers) {
  if (!headers) return false;
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.has('Authorization');
  }
  // Objeto plano — el patrón que usa todo el proyecto:
  // fetch(url, { headers: { Authorization: `Bearer ${token}` } }).
  return Object.keys(headers).some((clave) => clave.toLowerCase() === 'authorization');
}

let yaSeInstalo = false;
let redirigiendo = false;

export function instalarInterceptorSesion() {
  // Evita instalar el wrapper dos veces (ej. si algún hot-reload de
  // desarrollo vuelve a ejecutar el módulo) — encadenar el mismo
  // interceptor sobre sí mismo no rompe nada funcionalmente, pero es
  // trabajo de más en cada fetch sin ningún beneficio.
  if (yaSeInstalo) return;
  yaSeInstalo = true;

  const fetchOriginal = window.fetch.bind(window);

  window.fetch = async (...args) => {
    const [, init] = args;
    const response = await fetchOriginal(...args);

    // Sesión deslizante: si el backend renovó la sesión, guardamos el token
    // nuevo (vence a la hora de ESTA interacción, no del login original).
    if (traeAuthorization(init && init.headers)) {
      const nuevo = response.headers.get('X-Token-Sesion');
      if (nuevo && localStorage.getItem('token')) {
        localStorage.setItem('token', nuevo);
        guardarConfianza(localStorage.getItem('role'), response.headers.get('X-Token-Confianza'));
      }
    }

    if (response.status === 401 && !redirigiendo && traeAuthorization(init && init.headers)) {
      redirigiendo = true;
      const eraAdmin = localStorage.getItem('role') === 'admin';
      if (eraAdmin) guardarDestinoAdmin();
      limpiarSesion();
      sessionStorage.setItem(FLAG_SESION_EXPIRADA, '1');
      // Reemplaza toda la navegación (no un simple state de React) a
      // propósito: cualquier panel que haya quedado con datos a medio
      // cargar queda descartado, mismo criterio que ya usa handleLogout()
      // en PanelAlumno.js/PanelEmpresa.js para un logout manual.
      window.location.href = eraAdmin ? '/admin' : '/ingresar';
    }

    return response;
  };
}

// Login.js llama esto al montar para mostrar el aviso una sola vez — lo
// borra apenas lo lee, así que si el usuario refresca la página de login
// después no le vuelve a aparecer el mensaje de "tu sesión expiró".
export function consumirAvisoSesionExpirada() {
  const habia = sessionStorage.getItem(FLAG_SESION_EXPIRADA) === '1';
  if (habia) sessionStorage.removeItem(FLAG_SESION_EXPIRADA);
  return habia;
}
