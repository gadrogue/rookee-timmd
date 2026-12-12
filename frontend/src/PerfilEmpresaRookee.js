import React from 'react';
import { API_URL } from './config';
import { unirUbicacion } from './ubicacion';
import { MOMENTOS_APRENDE } from './perfilPublicoEmpresa';
import './PerfilEmpresaRookee.css';

// Perfil de una empresa tal como lo ve el rookee (Ronda 86, 2026-11-15,
// boceto aprobado https://claude.ai/artifact/PDiy1ECVB2jwCKPUYZZ5CA,
// variante B). Lo usan PanelAlumno.js ("Ver perfil completo") y la vista
// previa de "Perfil Empresa" (PerfilEmpresaPanel.js), así la
// empresa ve exactamente lo mismo. Todo lo que la empresa no cargó no se
// muestra. Color, portada y fotos llegan solo si la empresa es premium
// (`color_publico`, `portada_url`, `fotos_urls`); el color tiñe la portada,
// los títulos y los chips, nunca los botones.
// Desde el 2026-11-21 también lo usa el panel de facultad (PerfilEmpresaFacultad
// en PanelFacultad.js), con `tituloOfertas` propio y `lateral` = la tarjeta de
// lo que es solo de la facultad (plan y acceso a sus rookees), arriba de las
// sedes. Si cambia este perfil, cambia también lo que ve la facultad.

const REDES = {
  linkedin: { etiqueta: 'LinkedIn', icono: '#i-brand-linkedin' },
  instagram: { etiqueta: 'Instagram', icono: '#i-brand-instagram' },
  tiktok: { etiqueta: 'TikTok', icono: '#i-brand-tiktok' },
  youtube: { etiqueta: 'YouTube', icono: '#i-brand-youtube' },
  facebook: { etiqueta: 'Facebook', icono: '#i-brand-facebook' },
  x: { etiqueta: 'X', icono: '#i-brand-x' },
};

const urlImagen = (u) => (!u ? null : (u.startsWith('blob:') || u.startsWith('http') ? u : `${API_URL}${u}`));

const IconoWeb = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
  </svg>
);
const IconoUbicacion = () => (
  <svg className="pe-sede-icono" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" />
  </svg>
);

function Titulo({ children }) {
  return <h3 className="pe-titulo"><span className="pe-titulo-marca" aria-hidden="true" />{children}</h3>;
}

export default function PerfilEmpresaRookee({
  datos, ofertas, cantidadCompatibles = 0, vistaPrevia = false,
  tituloOfertas = 'Ofertas activas compatibles con vos', lateral = null,
}) {
  const nombre = datos.nombre_comercial || datos.razon_social || '';
  const acento = datos.color_publico;
  const portada = urlImagen(datos.portada_url);
  const fotos = (datos.fotos_urls || []).map(urlImagen);
  const momentos = MOMENTOS_APRENDE.filter((m) => (datos[m.campo] || '').trim());
  const sedes = [...(datos.sedes || [])].sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0));
  const meta = [
    datos.industria,
    unirUbicacion(datos.localidad, datos.provincia),
    datos.cantidad_empleados && `${datos.cantidad_empleados} personas`,
    datos.tipo_empresa,
    datos.anio_fundacion && `Desde ${datos.anio_fundacion}`,
  ].filter(Boolean);
  const otras = Math.max(0, (datos.ofertas_activas_total || 0) - cantidadCompatibles);
  const hayLateral = !!lateral || sedes.length > 0 || !!datos.testimonio_texto;

  return (
    <div className="pe" style={acento ? { '--pe-acento': acento } : undefined}>
      <header className={`pe-tarjeta pe-encabezado${portada || acento ? ' pe-con-portada' : ''}`}>
        {(portada || acento) && (
          <div className="pe-portada">
            {portada && <img src={portada} alt="" />}
          </div>
        )}
        <div className="pe-encabezado-cuerpo">
          <div className="pe-logo">
            {datos.logo_url ? (
              <img src={urlImagen(datos.logo_url)} alt={`Logo de ${nombre}`} />
            ) : (
              <span aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="pe-identidad">
            <div className="pe-nombre-fila">
              {/* Sin chips de "Verificada" ni "Empresa premium" (2026-11-15,
                  decisión de Gonzalo): el plan se elige por búsqueda y el chip
                  podía dejar mal a una empresa que hoy no tiene una premium. */}
              <p className="pe-nombre" role="heading" aria-level={2}>{nombre}</p>
            </div>
            {datos.frase && <p className="pe-frase">{datos.frase}</p>}
            {meta.length > 0 && <p className="pe-meta">{meta.join(' · ')}</p>}
          </div>
          {(datos.sitio_web || (datos.redes_sociales || []).length > 0) && (
            <div className="pe-enlaces">
              {datos.sitio_web && (
                <a href={datos.sitio_web} target="_blank" rel="noreferrer" className="pe-enlace" aria-label="Sitio web" title="Sitio web">
                  <IconoWeb />
                </a>
              )}
              {(datos.redes_sociales || []).map((r, i) => {
                const red = REDES[(r.plataforma || '').toLowerCase()];
                const etiqueta = red?.etiqueta || r.plataforma;
                return (
                  <a key={r.id || i} href={r.url} target="_blank" rel="noreferrer" className="pe-enlace" aria-label={etiqueta} title={etiqueta}>
                    {red ? (
                      <svg className="icon-inline icon-inline-standalone pe-enlace-relleno" aria-hidden="true"><use href={red.icono} /></svg>
                    ) : (
                      <IconoWeb />
                    )}
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <div className={`pe-columnas${hayLateral ? '' : ' pe-columnas-una'}`}>
        <div className="pe-principal">
          <section className="pe-tarjeta">
            <Titulo>{tituloOfertas}</Titulo>
            {ofertas}
            {otras > 0 && (
              <p className="pe-nota">
                {otras === 1
                  ? 'Tiene 1 oferta activa más que no coincide con tu perfil.'
                  : `Tiene ${otras} ofertas activas más que no coinciden con tu perfil.`}
              </p>
            )}
          </section>

          {datos.descripcion && (
            <section className="pe-tarjeta">
              <Titulo>Sobre {nombre}</Titulo>
              <p className="pe-texto">{datos.descripcion}</p>
            </section>
          )}

          {datos.como_es_trabajar && (
            <section className="pe-tarjeta">
              <Titulo>Cómo es trabajar acá</Titulo>
              <p className="pe-texto">{datos.como_es_trabajar}</p>
            </section>
          )}

          {momentos.length > 0 && (
            <section className="pe-tarjeta">
              <Titulo>Qué aprende un rookee</Titulo>
              <div className="pe-momentos">
                {momentos.map((m) => (
                  <div key={m.campo} className="pe-momento">
                    <span className="pe-momento-titulo">{m.titulo}</span>
                    <p>{datos[m.campo]}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {fotos.length > 0 && (
            <section className="pe-tarjeta">
              <Titulo>Fotos</Titulo>
              <div className={`pe-fotos pe-fotos-${Math.min(fotos.length, 6)}`}>
                {fotos.map((f, i) => (
                  vistaPrevia ? (
                    <img key={f} src={f} alt="" className="pe-foto" />
                  ) : (
                    <a key={f} href={f} target="_blank" rel="noreferrer" className="pe-foto" aria-label={`Abrir foto ${i + 1}`}>
                      <img src={f} alt="" />
                    </a>
                  )
                ))}
              </div>
            </section>
          )}
        </div>

        {hayLateral && (
          <aside className="pe-lateral">
            {lateral}
            {sedes.length > 0 && (
              <section className="pe-tarjeta">
                <h3 className="pe-titulo-chico">{sedes.length > 1 ? 'Dónde están' : 'Dónde está'}</h3>
                <ul className="pe-sedes">
                  {sedes.map((s, i) => (
                    <li key={s.id || i}>
                      <IconoUbicacion />
                      <span>
                        {sedes.length > 1 && s.principal && <b>Sede principal<br /></b>}
                        {[s.direccion, unirUbicacion(s.localidad, s.provincia)].filter(Boolean).join(', ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {datos.testimonio_texto && (
              <section className="pe-tarjeta">
                <h3 className="pe-titulo-chico">Lo que dice un rookee</h3>
                <blockquote className="pe-testimonio">“{datos.testimonio_texto}”</blockquote>
                {datos.testimonio_autor && <p className="pe-testimonio-autor">{datos.testimonio_autor}</p>}
              </section>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
