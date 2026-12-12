import React from 'react';
import { useNavigate } from 'react-router-dom';
import SelectorTema from './SelectorTema';
import CampanaAvisos from './CampanaAvisos';
import BotonAyuda from './BotonAyuda';
import LogoRookee from './LogoRookee';
import { API_URL } from './config';

// Barra superior de ancho completo, compartida por PanelEmpresa.js y las
// páginas de detalle que ya comparten SidebarEmpresa.js (DetalleOfertaEmpresa.js,
// DetalleCandidatoEmpresa.js) — mismo criterio de extracción que ese
// componente (2026-08-26): evita triplicar el JSX en vez de compartirlo.
// Logo de rookee a la izquierda de todo; logo de la empresa + nombre +
// "Salir" alineados a la derecha de todo (ronda de layout 2026-08-28, "izq
// sangrado + topbar" — ver claude/ronda-layout-topbar-sticky.md). El
// sidebar de abajo (SidebarEmpresa.js) dejó de tener logo y pie propios —
// se mudaron acá.
//
// Props:
//  - empresa: objeto con `nombre_comercial` y `logo_url` (o null mientras
//    carga) — mismo shape que ya recibía SidebarEmpresa.
//  - "Salir" ya no va acá: desde el 2026-11-04 está abajo de todo de la
//    barra lateral (SidebarEmpresa.js, prop onLogout).
//  - onNavegarPerfil: opcional — si se pasa, el logo/nombre de la empresa
//    se vuelve clickeable y navega a "Perfil de empresa" (ronda 2026-09-15,
//    pedido de Gonzalo: "un botón equivalente al del panel del alumno" —
//    ver app-topbar-user-btn en PanelAlumno.js). Sin este prop se muestra
//    igual que antes, sin botón.
//  - onNavegarInicio / enInicio: el logo de rookee lleva al Inicio (2026-11-27);
//    sin onNavegarInicio navega a /panel-empresa?tab=inicio (páginas de detalle).
//  - enPerfil: ya está en "Perfil de empresa" (el cartel de cambios sin
//    guardar no pregunta al tocar el botón, ver salidaSinGuardar.js).
export default function AppTopbarEmpresa({ empresa, onNavegarPerfil, enPerfil = false, onNavegarInicio, enInicio = false }) {
  const navigate = useNavigate();
  return (
    <header className="app-topbar">
      <button type="button" className="app-topbar-logo app-topbar-logo-btn" aria-label="Ir al inicio" data-salida data-actual={enInicio ? '' : undefined} onClick={onNavegarInicio || (() => navigate('/panel-empresa?tab=inicio'))}>
        <LogoRookee variante="color" className="marca-logo-topbar" chico />
      </button>
      <div className="app-topbar-right">
        <BotonAyuda />
        <CampanaAvisos rutaAjustes="/panel-empresa?tab=notificaciones" />
        <SelectorTema />
        {empresa && (
          onNavegarPerfil ? (
            <button type="button" className="app-topbar-user-btn" data-actual={enPerfil ? '' : undefined} onClick={onNavegarPerfil}>
              {empresa.logo_url ? (
                <img src={`${API_URL}${empresa.logo_url}`} alt="" className="app-topbar-avatar-img app-topbar-avatar-logo" />
              ) : (
                <span className="app-topbar-avatar">{(empresa.nombre_comercial || '?').charAt(0).toUpperCase()}</span>
              )}
              <span className="sidebar-user">{empresa.nombre_comercial}</span>
            </button>
          ) : (
            <>
              {empresa.logo_url ? (
                <img src={`${API_URL}${empresa.logo_url}`} alt="" className="app-topbar-avatar-img app-topbar-avatar-logo" />
              ) : (
                <span className="app-topbar-avatar">{(empresa.nombre_comercial || '?').charAt(0).toUpperCase()}</span>
              )}
              <span className="sidebar-user">{empresa.nombre_comercial}</span>
            </>
          )
        )}
      </div>
    </header>
  );
}
