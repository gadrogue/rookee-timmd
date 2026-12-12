import React from 'react';
import useNoLeidosEmpresa from './useNoLeidosEmpresa';
import MenuLateral, { useMenuLateral } from './MenuLateral';

// Sidebar de navegación entre secciones del panel empresa (Inicio /
// Publicar oferta / Mis Ofertas [con Históricas y Carpetas como sub-items] /
// Mensajes / Perfil de empresa),
// extraído a componente compartido (2026-08-26, ronda de ajustes sobre el
// rediseño de "Mis Ofertas" — pedido de Gonzalo, punto 4). Antes este JSX
// vivía duplicado dentro de PanelEmpresa.js únicamente; con este cambio
// DetalleOfertaEmpresa.js y DetalleCandidatoEmpresa.js pasan a mostrar el
// mismo sidebar completo (antes tenían un `.panel-header-simple` sin
// navegación).
//
// Ronda 2026-09-15 (Gonzalo, "mismo formato que el sidebar de alumno"): el
// colapso en 3 niveles medido por JS (ResizeObserver que este componente
// tenía) se sacó — en mobile el nav ahora scrollea horizontal por CSS puro
// (ver el bloque .panel-container-empresa en PanelEmpresa.css), igual que
// el sidebar de PanelAlumno.js desde el 2026-09-14.
//
// Ronda 2026-09-15 (segunda, Gonzalo: "Históricas y Carpetas quiero que
// estén dentro de un desplegable de Mis Ofertas, equivalente al de Ofertas
// disponibles del panel del alumno" + "el botón de perfil de empresa que
// diga perfil de empresa"): "Históricas"/"Carpetas" dejaron de ser items
// sueltos del nivel raíz y pasan a sub-items de un acordeón "Mis Ofertas",
// mismo patrón (botón + chevron, popover flotante en mobile) que
// PanelAlumno.js usa para "Ofertas disponibles" — el estado del acordeón
// (abierto/cerrado, posición del popover en mobile) se maneja acá adentro
// en vez de en cada uno de los 3 componentes que usan este sidebar, ya que
// es un detalle de presentación de este componente y no algo que sus
// llamadores necesiten conocer o controlar. El item "Mis Ofertas" en sí
// sigue navegando directo a esa vista al clickear el cuerpo del botón,
// igual que "Ofertas disponibles" en el alumno.
//
// 2026-11-09: el desplegable se sacó. "Búsquedas" es un solo ítem y
// Activas / Preselecciones / Históricas son pastillas dentro de esa pantalla.
//
// Ronda de layout 2026-08-28 ("izq sangrado + topbar" — ver
// claude/ronda-layout-topbar-sticky.md): el logo y el pie (logo de la
// empresa + nombre + "Salir") que este componente mostraba se mudaron a la
// barra superior de ancho completo, ver AppTopbarEmpresa.js — este
// componente ahora es sólo la navegación.
//
// Props:
//  - tab: sección activa a resaltar. Puede ser cualquiera de los valores
//    válidos ('inicio'/'crear'/'mis-ofertas'/'historicas'/'carpetas'/
//    'mensajes'/'perfil'), o null/undefined si se usa desde una página que
//    no es ninguno de esos tabs (ej. DetalleOfertaEmpresa.js) — en ese caso
//    ningún ítem queda marcado ".active".
//  - onNavegarTab(tab): qué hacer al clickear un ítem. PanelEmpresa.js pasa
//    su cambiarTab (cambia de tab in-place); las páginas de detalle pasan
//    un callback que navega a `/panel-empresa?tab=<tab>` con
//    useNavigate() de react-router-dom.
//  - totalNoLeidos: opcional, cantidad de mensajes sin leer para el numerito
//    (burbuja) de "Mensajes" — no se muestra nada si es 0. PanelEmpresa lo
//    pasa desde su bandeja; las páginas de detalle no tienen la bandeja
//    cargada, así que no lo pasan y el sidebar lo pide solo (ver
//    useNoLeidosEmpresa.js).
//  - onLogout: handler del botón "Salir", que desde el 2026-11-04 va abajo de
//    todo de esta barra (ver MenuLateral.js) en vez de en AppTopbarEmpresa.js.
// Pestañas que viven dentro de la pantalla "Búsquedas".
// "Nueva búsqueda" (crear) se abre solo desde el botón de Búsquedas (2026-11-14).
const TABS_BUSQUEDAS = ['mis-ofertas', 'carpetas', 'historicas', 'crear'];

export default function SidebarEmpresa({ tab, onNavegarTab, totalNoLeidos, onLogout }) {
  const menu = useMenuLateral();
  const noLeidosPropio = useNoLeidosEmpresa(totalNoLeidos === undefined);
  const noLeidos = totalNoLeidos === undefined ? noLeidosPropio : totalNoLeidos;
  return (
    <>
      {/* Símbolos propios de los ítems del sidebar — se dejan acá adentro
          para que el componente sea autocontenido y funcione sin que cada
          página que lo usa tenga que declarar estos IDs en su propio bloque
          de símbolos (algunos, como i-chat/i-folder/i-archive, también los
          define PanelEmpresa.js para íconos fuera del sidebar — un mismo id
          repetido en el DOM con el mismo path no rompe nada, <use> resuelve
          al primero que encuentra). */}
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></symbol>
        <symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="i-archive" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="4" rx="1" /><rect x="5" y="8" width="14" height="12" rx="1" /><path d="M10 12h4" /></symbol>
        <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6L12 3Z" /></symbol>
        <symbol id="i-folder" viewBox="0 0 24 24"><path d="M4 6a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6Z" /></symbol>
        <symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-4 4V5Z" /><path d="M8 9h8M8 12.5h5" /></symbol>
        <symbol id="i-building" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01" /></symbol>
        <symbol id="i-estadisticas" viewBox="0 0 24 24"><path d="M5 20v-8M12 20V5M19 20v-5" /></symbol>
        <symbol id="i-home" viewBox="0 0 24 24"><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" /><path d="M10 20v-6h4v6" /></symbol>
        <symbol id="i-chevron-down" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></symbol>
      </svg>
      <MenuLateral menu={menu} onSalir={onLogout}>
          <button
            type="button"
            className={`sidebar-item ${tab === 'inicio' || tab === 'revisar' ? 'active' : ''}`}
            onClick={() => onNavegarTab('inicio')}
          >
            <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-home" /></svg></span>
            <span className="sidebar-item-texto">Inicio</span>
          </button>
          {/* "Búsquedas" (2026-11-09): Activas, Preselecciones e Históricas
              son pastillas dentro de la misma pantalla (ver
              LISTAS_BUSQUEDAS_EMPRESA en PanelEmpresa.js), ya no subítems. */}
          <button
            type="button"
            className={`sidebar-item ${TABS_BUSQUEDAS.includes(tab) ? 'active' : ''}`}
            onClick={() => onNavegarTab('mis-ofertas')}
          >
            <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-doc" /></svg></span>
            <span className="sidebar-item-texto">Búsquedas</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${tab === 'mensajes' ? 'active' : ''}`}
            onClick={() => onNavegarTab('mensajes')}
          >
            <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-chat" /></svg></span>
            <span className="sidebar-item-texto">Mensajes</span>
            {noLeidos > 0 && (
              <span className="sidebar-badge" aria-label={`${noLeidos} mensajes sin leer`}>{noLeidos > 99 ? '99+' : noLeidos}</span>
            )}
          </button>
          <button
            type="button"
            className={`sidebar-item ${tab === 'estadisticas' ? 'active' : ''}`}
            onClick={() => onNavegarTab('estadisticas')}
          >
            <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href="#i-estadisticas" /></svg></span>
            <span className="sidebar-item-texto">Estadísticas</span>
          </button>
      </MenuLateral>
    </>
  );
}
