import { API_URL } from './config';

// Guías de primera vez (2026-11-15, boceto aprobado
// https://claude.ai/artifact/4HfdodzF4k8wtKD1ieZTkx).
//
// Cada guía explica una pantalla en hasta 3 pasos. Sale sola la primera vez
// que la persona entra (`<Guia clave="…" listo={…} />` en esa pantalla) y se
// vuelve a ver desde el botón "?" de la barra superior (`BotonAyuda.js`).
// Cada paso señala el elemento con `data-guia="<ref>"`; si ese elemento no
// está en pantalla (otro plan, celular, lista vacía), el paso se saltea.
// Lo visto se guarda en la base (`/guias`, tabla `guias_vistas`).
//
// Para sumar una guía: una entrada acá + `data-guia` en lo que señala +
// `<Guia>` en la pantalla. Textos cortos: un título y una o dos oraciones.

// Textos para pantallas táctiles: "tocá" sirve para los dos; "pasá el mouse"
// no, así que va acompañado de la alternativa del celular.
export const GUIAS = {
  // ── Empresa ──
  'inicio-empresa': {
    pasos: [
      {
        ref: 'inicio-frase',
        titulo: 'Lo que conviene hacer hoy',
        texto: 'Esta frase dice qué tenés pendiente y el botón te lleva a resolverlo.',
      },
      {
        ref: 'inicio-credencial',
        titulo: 'La búsqueda que más te espera',
        texto: 'Acá ves la búsqueda con más aplicaciones sin revisar. Tocala para abrir su detalle.',
      },
      {
        ref: 'menu-lateral',
        titulo: 'Todo lo demás, en el menú',
        texto: 'Búsquedas, Mensajes y Estadísticas están en la barra de la izquierda.',
      },
    ],
  },
  'revision-empresa': {
    pasos: [
      {
        ref: 'revision-progreso',
        titulo: 'De a una, por orden de llegada',
        texto: 'Empezás por la aplicación más antigua. La barra muestra cuántas te faltan.',
      },
      {
        ref: 'revision-tarjeta',
        titulo: 'Lo que necesitás para decidir',
        texto: 'Su presentación, su carta y la matcheabilidad. "Ver perfil completo" lo despliega acá mismo.',
      },
      {
        ref: 'revision-decidir',
        titulo: 'Descartar, Después o Preseleccionar',
        texto: 'También con las flechas del teclado o deslizando. Descartar no le avisa al rookee.',
      },
    ],
  },
  'nueva-busqueda': {
    pasos: [
      {
        ref: 'nueva-pasos',
        titulo: 'Cinco pasos cortos',
        texto: 'Podés ir y volver entre los pasos. Lo que completás queda como borrador en este navegador.',
      },
      {
        ref: 'nueva-vista-previa',
        titulo: 'Así la ve un rookee',
        texto: 'La tarjeta se arma a medida que completás.',
      },
    ],
  },
  'nueva-busqueda-requisitos': {
    pasos: [
      {
        ref: 'excluyente',
        titulo: 'Excluyente o Suma puntos',
        texto: 'Excluyente: quien no lo cumple no ve la búsqueda. Suma puntos: la ve y puede aplicar, con menos puntaje. Cuantos menos excluyentes, más rookees.',
      },
    ],
  },
  'nueva-busqueda-compatibles': {
    pasos: [
      {
        ref: 'nueva-contador',
        titulo: 'Rookees compatibles',
        texto: 'Cuántos rookees verían tu búsqueda hoy, y cuántos deja afuera cada requisito excluyente.',
      },
    ],
  },
  'nueva-busqueda-orden': {
    pasos: [
      {
        ref: 'pesos-presets',
        titulo: 'Qué pesa más al ordenar',
        texto: 'Elegí qué importa más y ordenamos a los rookees por matcheabilidad con ese criterio.',
      },
    ],
  },
  'detalle-rookee': {
    pasos: [
      {
        ref: 'rookee-postulacion',
        titulo: 'Por qué aparece en tu búsqueda',
        texto: 'Su aplicación y su matcheabilidad, criterio por criterio.',
      },
      {
        ref: 'rookee-notas',
        titulo: 'Tus notas sobre el rookee',
        texto: 'Seleccioná un texto del perfil y tocá Comentar, o anotá algo general. El rookee nunca las ve.',
      },
      {
        ref: 'rookee-contactar',
        titulo: 'Escribile por el chat',
        texto: 'Contactar abre una conversación con el rookee.',
      },
      {
        ref: 'rookee-pedir-contacto',
        titulo: 'Pedí su contacto',
        texto: 'En una búsqueda gratis podés pedir el contacto de hasta 5 rookees: ves su email y su CV, y le avisamos.',
      },
    ],
  },
  estadisticas: {
    pasos: [
      {
        ref: 'est-filtro',
        titulo: 'Todas juntas o una por una',
        texto: 'Elegí una búsqueda para ver solo sus números.',
      },
      {
        ref: 'est-recorrido',
        titulo: 'Dónde se quedan los rookees',
        texto: 'De los compatibles a los contratados: en qué paso se pierden más.',
      },
      {
        ref: 'est-respuesta',
        titulo: 'Tu respuesta',
        texto: 'Cuánto tardás en abrir una aplicación y cuántas esperan. Solo lo ves vos.',
      },
    ],
  },
  'mensajes-empresa': {
    pasos: [
      {
        ref: 'chat-lista',
        titulo: 'Una conversación por rookee',
        texto: 'Aunque aplique a varias de tus búsquedas, con cada rookee tenés una sola conversación.',
      },
      {
        ref: 'chat-ficha',
        titulo: 'Su ficha sin salir del chat',
        texto: 'Tocá el nombre o la foto para ver sus datos y con qué búsquedas tuyas es compatible.',
      },
      {
        ref: 'chat-campo',
        titulo: 'Responder, reenviar y editar',
        texto: 'Pasá el mouse sobre un mensaje (en el celular, tocalo) para responderlo o reenviarlo. Los tuyos se editan hasta 15 minutos después.',
      },
    ],
  },
  busquedas: {
    pasos: [
      {
        ref: 'busquedas-estado',
        titulo: 'Todas tus búsquedas en una lista',
        texto: 'Activas incluye las pausadas. En Cerradas quedan las que cerraste o cubriste, por si querés reactivar alguna.',
      },
      {
        ref: 'busqueda-tarjeta',
        titulo: 'Cada fila dice qué falta',
        texto: '"Para revisar" son las aplicaciones que esperan tu respuesta. Tocá la fila para abrir la búsqueda.',
      },
      {
        ref: 'busqueda-accion',
        titulo: 'El botón es el próximo paso',
        texto: 'Lo que conviene hacer ahora con esa búsqueda. Las aplicaciones las revisás de a una desde la franja de arriba.',
      },
    ],
  },
  'detalle-busqueda': {
    pasos: [
      {
        ref: 'busqueda-pestanas',
        titulo: 'Quiénes aplicaron y quiénes no',
        texto: 'En Aplicaron está tu lista de trabajo. En No aplicaron, los compatibles que todavía no respondieron.',
      },
      {
        ref: 'rookee-decidir',
        titulo: 'Decidí desde su perfil',
        texto: 'Tocá un rookee para abrir su perfil: ahí lo preseleccionás, lo descartás o le escribís. Descartar no le avisa hasta que lo comuniques.',
      },
      {
        ref: 'rookees-comparar',
        titulo: 'Compará lado a lado',
        texto: 'Elegí de 2 a 4 rookees y miralos en una misma tabla, con tus notas.',
      },
    ],
  },

  // ── Rookee (el Inicio y el modo match ya tienen su "primera vez") ──
  'busquedas-rookee': {
    pasos: [
      {
        ref: 'rk-listas',
        titulo: 'Activas y cerradas',
        texto: 'Arriba, las que todavía no respondiste. Las que descartaste quedan plegadas al final. En Cerradas, las que la empresa cerró o cubrió.',
      },
      {
        ref: 'rk-interes-auto',
        titulo: 'Interés automático',
        texto: 'Con la ruedita elegís qué te interesa. Las búsquedas que coinciden llevan una marca.',
      },
      {
        ref: 'oferta-tarjeta',
        titulo: 'Tocá una búsqueda para ver todo',
        texto: 'Se abre el detalle con los requisitos y por qué matcheás. Aplicar le avisa a la empresa.',
      },
    ],
  },
  'perfil-rookee': {
    pasos: [
      {
        ref: 'rk-estado-busqueda',
        titulo: '¿Estás buscando?',
        texto: 'Con "No por ahora", las empresas dejan de verte en sus listas hasta que vuelvas a "Sí".',
      },
      {
        ref: 'rk-editar-seccion',
        titulo: 'Cada sección se edita sola',
        texto: 'Tocá Editar en la sección que quieras cambiar. Lo que falta aparece como "+ Agregar".',
      },
      {
        ref: 'rk-vista-empresa',
        titulo: 'Cómo te ve una empresa',
        texto: 'Tu perfil tal como lo ve una empresa. No ve tu email, tu nacionalidad, tu fecha de nacimiento ni tu género.',
      },
    ],
  },
  'mi-cv': {
    pasos: [
      {
        ref: 'micv-cvs',
        titulo: 'Podés tener varios CVs',
        texto: 'Por ejemplo, uno por tipo de puesto. Cada uno con su diseño y sus textos.',
      },
      {
        ref: 'micv-tabs',
        titulo: 'Diseño y contenido',
        texto: 'En Diseño elegís plantilla, color y letra. En Contenido, si cada sección usa tu texto, el de la IA o uno editado. También podés escribir sobre la hoja.',
      },
      {
        ref: 'micv-guardar',
        titulo: 'Nada cambia hasta que guardás',
        texto: 'Lo que tocás queda como borrador hasta que tocás Guardar cambios.',
      },
    ],
  },
  'explorar-empresas': {
    pasos: [
      {
        ref: 'xp-mapa',
        titulo: 'Las empresas en el mapa',
        texto: 'Arrastrá y acercá para recorrerlo. Tocá una provincia para ver solo las empresas de ahí.',
      },
      {
        ref: 'xp-filtros',
        titulo: 'Filtrá por lo que te importa',
        texto: 'Rubro, tipo de empresa, tamaño o solo las que tienen ofertas compatibles con vos.',
      },
      {
        ref: 'xp-lista',
        titulo: 'Tocá una empresa',
        texto: 'Ves su perfil y sus ofertas compatibles con vos.',
      },
    ],
  },
  'mensajes-rookee': {
    pasos: [
      {
        ref: 'chat-lista',
        titulo: 'Las empresas te escriben acá',
        texto: 'Solo una empresa puede empezar una conversación. Te avisamos cuando llega un mensaje.',
      },
      {
        ref: 'chat-ficha',
        titulo: 'Conocé a la empresa',
        texto: 'Tocá el nombre o el logo para ver sus datos y sus ofertas compatibles con vos.',
      },
      {
        ref: 'chat-campo',
        titulo: 'Responder, reenviar y editar',
        texto: 'Pasá el mouse sobre un mensaje (en el celular, tocalo) para responderlo o reenviarlo. Los tuyos se editan hasta 15 minutos después.',
      },
    ],
  },

  // ── Facultad ──
  'inicio-facultad': {
    pasos: [
      {
        ref: 'inicio-frase',
        titulo: 'Lo que te toca hoy',
        texto: 'Esta frase dice qué tenés pendiente y el botón te lleva a resolverlo de a uno.',
      },
      {
        ref: 'inicio-credencial',
        titulo: 'La oferta que más espera',
        texto: 'La oferta que más necesita tu atención. Las postulaciones sin respuesta se aprueban solas a los 14 días.',
      },
      {
        ref: 'inicio-filas',
        titulo: 'El resto, en una línea',
        texto: 'Lo demás que pasó. Tocá cualquiera para ir ahí.',
      },
    ],
  },
  'revision-postulaciones': {
    pasos: [
      {
        ref: 'revision-progreso',
        titulo: 'Postulaciones de a una',
        texto: 'Primero las que esperan tu aprobación; después las que la empresa ya ve y nadie revisó. Son de búsquedas gratis.',
      },
      {
        ref: 'revision-decidir',
        titulo: 'Aprobar o rechazar',
        texto: 'Si aprobás, la empresa ve su perfil; si rechazás, no. Las dos le avisan al rookee: se corrigen desde la oferta o el perfil.',
      },
    ],
  },
  'revision-documentos': {
    pasos: [
      {
        ref: 'revision-progreso',
        titulo: 'Documentos de a uno',
        texto: 'Constancias y títulos que la revisión automática no pudo aprobar, del más antiguo al más nuevo.',
      },
      {
        ref: 'revision-tarjeta',
        titulo: 'El documento y por qué quedó a revisar',
        texto: 'El documento, el motivo de la revisión automática y los datos del perfil para comparar.',
      },
      {
        ref: 'revision-decidir',
        titulo: 'Aprobar o rechazar',
        texto: 'Aprobar lo deja verificado; rechazar lo deja sin verificar. Las dos le avisan al rookee.',
      },
    ],
  },
  'rookees-facultad': {
    pasos: [
      {
        ref: 'fac-filtros',
        titulo: 'Tus rookees',
        texto: 'En Filtros, elegí la verificación para encontrar los documentos que esperan revisión.',
      },
      {
        ref: 'fac-nombre',
        titulo: 'Su perfil completo',
        texto: 'Tocá el nombre para ver su perfil, su CV y sus documentos. Ahí también lo verificás.',
      },
    ],
  },
  'postulaciones-facultad': {
    pasos: [
      {
        ref: 'fac-mediacion',
        titulo: 'Revisión de postulaciones',
        texto: 'Si la revisás, la empresa ve a tu rookee recién cuando aprobás su postulación a una búsqueda gratis. Se prende o apaga desde el perfil de la facultad.',
      },
      {
        ref: 'fac-filtros',
        titulo: 'Filtrá por estado',
        texto: 'Pendientes esperan tu decisión. Sin revisar: la empresa ya las ve, pero igual las podés aprobar o rechazar.',
      },
    ],
  },
  'empresas-facultad': {
    pasos: [
      {
        ref: 'fac-filtros',
        titulo: 'Las empresas que buscan a tus rookees',
        texto: 'En Filtros podés ver solo las que tienen el acceso limitado.',
      },
      {
        ref: 'fac-empresa',
        titulo: 'Su perfil y el acceso a tus rookees',
        texto: 'En su perfil podés limitar su acceso: con tus rookees, sus búsquedas funcionan como gratis.',
      },
    ],
  },
};

// ── Qué guías ya vio el usuario (una consulta por sesión) ──
let cache = { token: null, promesa: null, vistas: null };

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

// Devuelve el Set de guías vistas, o null si no se pudo saber (en ese caso
// no se muestra ninguna sola: mejor no mostrarla que repetirla siempre).
export function cargarVistas() {
  const token = localStorage.getItem('token');
  if (!token) return Promise.resolve(null);
  if (cache.token !== token || !cache.promesa) {
    cache = { token, vistas: null, promesa: null };
    cache.promesa = fetch(`${API_URL}/guias`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { cache.vistas = new Set(d.vistas || []); return cache.vistas; })
      .catch(() => { cache.promesa = null; return null; });
  }
  return cache.promesa;
}

export function marcarVista(clave) {
  if (cache.vistas) cache.vistas.add(clave);
  fetch(`${API_URL}/guias/${clave}/vista`, { method: 'POST', headers: headers() }).catch(() => {});
}

export async function reiniciarGuias() {
  const r = await fetch(`${API_URL}/guias`, { method: 'DELETE', headers: headers() });
  if (!r.ok) throw new Error('No se pudieron reiniciar las guías.');
  if (cache.vistas) cache.vistas.clear();
}

// ── La guía de la pantalla actual (la que abre "Ver la guía de esta pantalla") ──
let activas = [];
const avisar = () => window.dispatchEvent(new Event('rookee-guias-cambio'));

export function registrarGuia(clave, abrir) {
  const item = { clave, abrir };
  activas.push(item);
  avisar();
  return () => {
    activas = activas.filter((a) => a !== item);
    avisar();
  };
}

// La última montada es la de la pantalla que se está viendo. Devuelve su
// función para abrirla, o null si esta pantalla no tiene guía.
export function guiaDeEstaPantalla() {
  return activas.length ? activas[activas.length - 1] : null;
}
