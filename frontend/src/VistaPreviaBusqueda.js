import React from 'react';
import VistaPrevia from './VistaPrevia';
import DetalleOfertaCuerpo from './DetalleOfertaCuerpo';
import { API_URL } from './config';
import './DetalleBusqueda.css';

// Vista previa de una búsqueda (2026-11-07; desde 2026-11-23 con el mismo
// detalle que ve el rookee): el panel de DetalleBusqueda.js con el cuerpo de
// DetalleOfertaCuerpo.js, así no se separa de lo que ve el rookee. `oferta`
// es el payload que se mandaría al crearla (armarPayloadOferta en
// PanelEmpresa.js) o la búsqueda ya publicada. Sin rookee no hay tildes en
// los requisitos ni matcheabilidad. Los botones están deshabilitados: es solo
// para mirar.
export default function VistaPreviaBusqueda({ oferta: o, empresa, onCerrar }) {
  const nombre = empresa?.nombre_comercial || empresa?.razon_social || 'Tu empresa';
  const logo = empresa?.logo_url ? (
    <img src={`${API_URL}${empresa.logo_url}`} alt="" className="oferta-empresa-logo" />
  ) : (
    <span className="oferta-empresa-logo-placeholder" aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>
  );

  return (
    <VistaPrevia
      titulo="Así ven tu búsqueda los rookees"
      aclaracion="Es el detalle que se abre al tocar la búsqueda en su lista. La matcheabilidad y si cumple los requisitos se calculan para cada rookee."
      onCerrar={onCerrar}
    >
      <div className="vista-previa-busqueda">
        <header className="detalle-busqueda-cab">
          <div className="detalle-busqueda-identidad">
            {logo}
            <div className="detalle-busqueda-titulos">
              {/* No es un h2: la vista previa se abre dentro de .main-content, que les da
                  a sus h2 el estilo de título de sección. */}
              <p className="vista-previa-busqueda-titulo" role="heading" aria-level={2}>{o.titulo || 'Título de la búsqueda'}</p>
              <div className="detalle-busqueda-sub"><span className="detalle-busqueda-empresa">{nombre}</span></div>
            </div>
          </div>
        </header>
        <div className="detalle-busqueda-cuerpo">
          <DetalleOfertaCuerpo
            o={{ ...o, descripcion: o.descripcion || 'Acá va la descripción del puesto.' }}
            conDescripcion
            notaRequisitos="Cada rookee ve si los cumple según su perfil."
          />
        </div>
        <footer className="detalle-busqueda-pie">
          <button type="button" className="btn-secundario-outline" disabled>No me interesa</button>
          <button type="button" className="btn-primario" disabled>Aplicar</button>
        </footer>
      </div>
    </VistaPrevia>
  );
}
