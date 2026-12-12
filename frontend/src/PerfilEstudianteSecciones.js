import React from 'react';
import { unirUbicacion } from './ubicacion';
import ResumenEntradas from './ResumenEntradas';
import { formatFechaDMA, formatMesAnio } from './formatoFecha';
import { formatTiposBuscados } from './SelectorTiposBuscados';

// Secciones "Datos personales", "Educación" y "Perfil profesional" del perfil
// de un estudiante en modo lectura (2026-10-29): mismo orden, grillas y
// formato que "Mi Perfil" (PanelAlumno.js). Las usan el detalle del candidato
// de la empresa (DetalleCandidatoEmpresa.js, numeradas desde 2), el perfil del
// estudiante en el panel de facultad (PanelFacultad.js, desde 1) y la vista
// previa "Cómo te ve una empresa" de Mi Perfil. Si cambia "Mi Perfil",
// cambiar acá.
//
// `c` es el payload del perfil (_perfil_completo_candidato y compañía en el
// backend). `onVerCV()` abre el CV y `onDescargarCertificado(id, nombre)` baja
// un certificado: cada pantalla pega a su propio endpoint. Usa los íconos
// `#i-paperclip` y `#i-doc`, que tiene que definir la página. `data-nota-seccion`
// es el ancla de las notas de la empresa (notasAnclas.js): no cambiar sus valores
// sin migrar las notas guardadas.
//
// Sin filas vacías (2026-11-07): un dato que el rookee no cargó no se muestra
// (antes salía "—"), y una lista vacía tampoco. `ocultarSensibles` saca
// nacionalidad y fecha de nacimiento: la empresa no los ve (la edad ya va en
// el encabezado) y mostrar menos reduce el riesgo de discriminación. La
// facultad sí los ve.

// El LinkedIn ninguna empresa lo ve hasta que hubo contacto (2026-11-11);
// `linkedin_bloqueo_motivo` lo manda el backend (postulaciones.ocultar_linkedin).
const TEXTO_LINKEDIN_BLOQUEADO = {
  contacto: 'Pedí su contacto para verlo',
  chat: 'Se ve cuando le escribas',
  vista_previa: 'La empresa lo ve cuando te contacta',
};

const FRANJA_LABELS = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche', FLEXIBLE: 'Flexible' };
const MODALIDAD_LABELS = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };

const formatSueldo = (monto) => (monto ? `$${Number(monto).toLocaleString('es-AR')} / mes` : 'A convenir');
const formatFranjas = (c) => c.franjas_disponibles.map((f) => FRANJA_LABELS[f] || f).join(', ');
const formatModalidades = (c) => c.modalidades_disponibles.map((m) => MODALIDAD_LABELS[m] || m).join(', ');
const tieneLista = (lista) => Array.isArray(lista) && lista.length > 0;

function CertificadosLista({ certificados, onDescargar }) {
  if (!certificados.length) return null;
  return (
    <ul className="certificados-lista">
      {certificados.map((cert) => (
        <li key={cert.id}>
          <button type="button" className="link-btn" onClick={() => onDescargar && onDescargar(cert.id, cert.nombre_original)} disabled={!onDescargar}>
            <svg className="icon-inline" aria-hidden="true"><use href="#i-paperclip" /></svg>{cert.titulo || cert.nombre_original} (descargar)
          </button>
        </li>
      ))}
    </ul>
  );
}

function Dato({ label, children, className = 'perfil-item' }) {
  return (
    <div className={className}>
      <span className="perfil-label">{label}</span>
      <span className="perfil-value">{children}</span>
    </div>
  );
}

export default function PerfilEstudianteSecciones({ c, desde = 1, onVerCV, cargandoCV = false, onDescargarCertificado, ocultarSensibles = false }) {
  // Certificados por tipo (2026-09-19): cada uno se muestra dentro del campo
  // que certifica. Los anteriores a la columna `tipo` (null) van a habilidades.
  const certificadosIdiomas = (c.certificados || []).filter((cert) => cert.tipo === 'idioma');
  const certificadosHabilidades = (c.certificados || []).filter((cert) => cert.tipo !== 'idioma');
  const ubicacion = unirUbicacion(c.localidad, c.provincia);
  const nacimiento = formatFechaDMA(c.fecha_nacimiento);
  const graduado = c.situacion === 'graduado';
  const egreso = graduado ? formatMesAnio(c.fecha_egreso_estimada) : formatFechaDMA(c.fecha_egreso_estimada);
  const disponible = formatFechaDMA(c.disponible_desde);
  const hayHabilidades = tieneLista(c.habilidades_lista) || certificadosHabilidades.length > 0;
  const hayIdiomas = tieneLista(c.idiomas_lista) || certificadosIdiomas.length > 0;

  return (
    <>
      <div className="detalle-seccion" data-nota-seccion="datos">
        <h3 className="detalle-seccion-titulo">{desde}. Datos personales</h3>
        <div className="perfil-grid">
          {ubicacion && <Dato label="Ubicación">{ubicacion}</Dato>}
          <Dato label="Tipos de puesto que busca">{formatTiposBuscados(c.tipos_puesto_preferidos, c.situacion)}</Dato>
          {tieneLista(c.modalidades_disponibles) && <Dato label="Modalidades disponibles">{formatModalidades(c)}</Dato>}
          {tieneLista(c.franjas_disponibles) && <Dato label="Franjas horarias disponibles">{formatFranjas(c)}</Dato>}
          {!ocultarSensibles && nacimiento && <Dato label="Fecha de nacimiento">{nacimiento}</Dato>}
          {!ocultarSensibles && c.nacionalidad && <Dato label="Nacionalidad">{c.nacionalidad}</Dato>}
        </div>
      </div>

      <div className="detalle-seccion" data-nota-seccion="educacion">
        <h3 className="detalle-seccion-titulo">{desde + 1}. Educación</h3>
        <div className="perfil-grid">
          {c.universidad && <Dato label="Universidad">{c.universidad}</Dato>}
          {c.carrera && <Dato label="Carrera">{c.carrera}</Dato>}
          {/* Estudiante o graduado/a (Ronda 65): un graduado no tiene % de
              materias ni año de carrera, y la fecha es la de egreso real.
              El año de carrera va junto a la situación, como en Mi Perfil. */}
          <Dato label="Situación">
            {graduado ? 'Profesional' : `Estudiante${c.anio_carrera != null ? ` · ${c.anio_carrera}.º año` : ''}`}
          </Dato>
          {!graduado && c.porcentaje_materias_aprobadas != null && (
            <Dato label="Materias aprobadas">
              <span className="perfil-avance">
                <span className="perfil-avance-barra" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, Math.max(0, c.porcentaje_materias_aprobadas))}%` }} />
                </span>
                {c.porcentaje_materias_aprobadas}%
              </span>
            </Dato>
          )}
          {c.promedio != null && <Dato label="Promedio">{String(c.promedio).replace('.', ',')}</Dato>}
          {c.anio_ingreso != null && <Dato label="Año de ingreso">{c.anio_ingreso}</Dato>}
          {egreso && <Dato label={graduado ? 'Fecha de finalización' : 'Egreso estimado'}>{egreso}</Dato>}
          {disponible && <Dato label="Disponible a partir de">{disponible}</Dato>}
        </div>
        {tieneLista(c.educaciones) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Otra formación</span>
            <ResumenEntradas entradas={c.educaciones} tipo="educacion" />
          </div>
        )}
      </div>

      <div className="detalle-seccion" data-nota-seccion="perfil">
        <h3 className="detalle-seccion-titulo">{desde + 2}. Perfil profesional</h3>
        <div className="perfil-grid perfil-descripcion">
          {c.presentacion_personal && (
            <Dato label="Presentación personal" className="perfil-item perfil-item-full">{c.presentacion_personal}</Dato>
          )}
          {c.trabaja_actualmente != null && <Dato label="¿Trabaja actualmente?">{c.trabaja_actualmente ? 'Sí' : 'No'}</Dato>}
          {c.referencias && <Dato label="Referencias">{c.referencias}</Dato>}
          {c.proyectos_destacados && <Dato label="Proyectos destacados">{c.proyectos_destacados}</Dato>}
        </div>

        {tieneLista(c.experiencias_laborales) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Experiencia laboral</span>
            <ResumenEntradas entradas={c.experiencias_laborales} tipo="experiencia" />
          </div>
        )}

        {(hayHabilidades || hayIdiomas) && (
          <div className="perfil-grid perfil-grid-secciones">
            {hayHabilidades && (
              <div className="resumen-entrada-seccion">
                <span className="perfil-label">Habilidades</span>
                {tieneLista(c.habilidades_lista) && <ResumenEntradas entradas={c.habilidades_lista} tipo="habilidad" />}
                <CertificadosLista certificados={certificadosHabilidades} onDescargar={onDescargarCertificado} />
              </div>
            )}
            {hayIdiomas && (
              <div className="resumen-entrada-seccion">
                <span className="perfil-label">Idiomas</span>
                {tieneLista(c.idiomas_lista) && <ResumenEntradas entradas={c.idiomas_lista} tipo="idioma" />}
                <CertificadosLista certificados={certificadosIdiomas} onDescargar={onDescargarCertificado} />
              </div>
            )}
          </div>
        )}

        {tieneLista(c.otras_experiencias_lista) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Otras experiencias</span>
            <ResumenEntradas entradas={c.otras_experiencias_lista} tipo="otra" />
          </div>
        )}

        {/* Una sola sección, como en Mi Perfil (2026-11-23). */}
        {(tieneLista(c.hobbies_lista) || c.intereses) && (
          <div className="resumen-entrada-seccion">
            <span className="perfil-label">Hobbies e intereses</span>
            {tieneLista(c.hobbies_lista) && <ResumenEntradas entradas={c.hobbies_lista} tipo="hobby" />}
            {c.intereses && <p className="perfil-value perfil-intereses-texto">{c.intereses}</p>}
          </div>
        )}

        <div className="perfil-grid perfil-grid-4">
          {(c.linkedin_bloqueado || c.linkedin_url) && (
            <Dato label="LinkedIn">
              {c.linkedin_bloqueado
                ? <span className="perfil-dato-bloqueado"><svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>{TEXTO_LINKEDIN_BLOQUEADO[c.linkedin_bloqueo_motivo] || TEXTO_LINKEDIN_BLOQUEADO.contacto}</span>
                : <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer">Ver perfil</a>}
            </Dato>
          )}
          {(c.cv_bloqueado || c.cv) && (
            <Dato label="CV cargado">
              {c.cv_bloqueado ? (
                <span className="perfil-dato-bloqueado"><svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>Pedí su contacto para verlo</span>
              ) : (
                <button type="button" className="perfil-link-archivo" onClick={onVerCV} disabled={cargandoCV || !onVerCV} title="Ver CV">
                  <svg className="icon-inline" aria-hidden="true"><use href="#i-doc" /></svg>{cargandoCV ? 'Abriendo...' : c.cv.nombre_original}
                </button>
              )}
            </Dato>
          )}
          {c.portfolio_url && (
            <Dato label="Portfolio / GitHub"><a href={c.portfolio_url} target="_blank" rel="noopener noreferrer">Ver enlace</a></Dato>
          )}
          <Dato label="Pretensión salarial">{formatSueldo(c.pretension_salarial)}</Dato>
        </div>
      </div>
    </>
  );
}
