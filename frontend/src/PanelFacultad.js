import React, { useCallback, useEffect, useState } from 'react';
import { etiquetaVerificacionPanel } from './verificacion';
import Guia from './Guia';
import SelectorTema from './SelectorTema';
import AjustesAvisos from './AjustesAvisos';
import CampanaAvisos from './CampanaAvisos';
import BotonAyuda from './BotonAyuda';
import Cargando from './Cargando';
import LogoRookee from './LogoRookee';
import MenuLateral, { useMenuLateral } from './MenuLateral';
import { limpiarSesion } from './sessionGuard';
import { API_URL } from './config';
import { formatRemuneracion } from './remuneracion';
import './PanelEmpresa.css';
import './PanelAdmin.css';
import { api, Aviso, Paginacion, useListaPaginada, Buscador } from './panelComun';
import { formatFechaDMA, formatMesAnio } from './formatoFecha';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import ModalConfirmacion from './ModalConfirmacion';
import PestanasInternas from './PestanasInternas';
import PerfilEmpresaRookee from './PerfilEmpresaRookee';
import { CamposDesplegables, OpcionesFiltro, useDesplegable } from './FiltrosDesplegables';
import InicioFacultad from './InicioFacultad';
import PerfilFacultad from './PerfilFacultad';
import ModoRevisionFacultad from './ModoRevisionFacultad';
import { TIPOS_DOCUMENTO } from './situacion';
import { ChipsCarreras } from './DetalleOfertaCuerpo';
import { unirUbicacion } from './ubicacion';
import { abreviarCarrera } from './data/abreviaturas';
import { etiquetaRemuneracion, formatDuracion, formatHoras, formatModalidadOferta, etiquetaTipoPuesto, etiquetaDirigidaA, TIPOS_PUESTO } from './tipoPuesto';
import NumeroAnimado from './NumeroAnimado';
import { RespuestasRookee } from './PreguntasAplicar';
import { Plegable, Flotante } from './Animado';
import { useAtrasConGuardia } from './salidaSinGuardar';

// Panel de facultades (2026-09-25): cada facultad/bolsa de trabajo ve a SUS
// estudiantes (los de su universidad y carreras), verifica quién es alumno
// regular y mira las ofertas dirigidas a sus carreras. De cada estudiante solo
// ve nombre, apellido, carrera, email y estado de verificación. Una cuenta
// nueva queda "pendiente" hasta que un administrador la aprueba: mientras
// tanto solo puede ver/editar "Mi cuenta". Reusa el layout de PanelEmpresa.css
// y las clases `admin-*` de PanelAdmin.css (todo el CSS de CRA es global).

const SECCIONES = [
  // Inicio (2026-11-09): una frase, un botón y lo más urgente (InicioFacultad.js).
  { id: 'inicio', titulo: 'Inicio', icono: 'if-home' },
  // Modo revisión de postulaciones o documentos (`&tipo=`), sin ítem en el menú.
  { id: 'revisar', titulo: 'Revisar', menu: 'la revisión', icono: 'if-check', oculta: true },
  // `menu`: texto corto para la barra lateral (el título completo va en el encabezado).
  { id: 'estudiantes', titulo: 'Estudiantes y jóvenes profesionales', menu: 'Rookees', icono: 'if-user' },
  { id: 'ofertas', titulo: 'Ofertas', icono: 'if-doc' },
  { id: 'postulaciones', titulo: 'Postulaciones', icono: 'if-check' },
  { id: 'empresas', titulo: 'Empresas', icono: 'if-building' },
  // Lo que antes era "Resumen" (2026-11-09, igual que en la empresa).
  { id: 'estadisticas', titulo: 'Estadísticas', icono: 'if-chart' },
  // Sin ítem en el menú: se entra desde el logo y nombre de la barra superior.
  { id: 'cuenta', titulo: 'Perfil de la facultad', icono: 'if-school', oculta: true },
  // Sin ítem en el menú (`oculta`): se llega desde la campanita (Ronda 70).
  { id: 'notificaciones', titulo: 'Notificaciones', icono: 'if-check', oculta: true },
];

const ETIQUETA_VERIF = {
  sin_verificar: 'Sin certificado', verificado_automatico: 'Verificado (automático)',
  pendiente_revision: 'Documento pendiente', verificado_manual: 'Verificado',
};
const ETIQUETA_ESTADO_OFERTA = { activa: 'Activa', pausada: 'Pausada', cerrada: 'Cerrada', cubierta: 'Cubierta' };

// Filtro de perfil (2026-11-03): todos / estudiantes / jóvenes profesionales.
// Es uno solo para todo el panel (vive en PanelFacultad): lo que se elige en
// una sección sigue elegido en las demás. En Ofertas, "Estudiantes" = las
// ofertas que ven los estudiantes (dirigidas a ellos o a ambos perfiles).
const PERFILES = [
  { value: '', label: 'Todos' },
  { value: 'estudiante', label: 'Estudiantes' },
  { value: 'graduado', label: 'Jóvenes profesionales' },
];

function SelectorPerfil({ valor, onCambiar }) {
  return (
    <div className="facultad-perfil-selector" role="group" aria-label="Perfil">
      {PERFILES.map((p) => (
        <button
          key={p.value} type="button" aria-pressed={valor === p.value}
          className={valor === p.value ? 'activo' : ''} onClick={() => onCambiar(p.value)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

// Filtros de las listas (2026-11-21): la misma línea liviana que las
// Búsquedas del rookee y la lista de rookees de una búsqueda de la empresa
// (.busquedas-controles de marca.css + FiltrosDesplegables.js). A la
// izquierda el buscador (si la lista tiene) y la cantidad; a la derecha
// "Borrar filtros" y "Filtros", y debajo un chip por cada filtro que no está
// en su valor de siempre. Todos los filtros de la facultad eligen una sola
// opción. `filtros`: [{ clave, titulo, opciones: [{ value, label }], valor,
// porDefecto, onCambiar }]. El perfil (Todos / Estudiantes / Jóvenes
// profesionales) sigue siendo uno solo para todo el panel.
function BarraFiltros({ buscador, cantidad, filtros }) {
  const [desplegable, alternar] = useDesplegable();
  const etiqueta = (f) => f.opciones.find((o) => o.value === f.valor)?.label;
  const puestos = filtros.filter((f) => f.valor !== f.porDefecto);
  return (
    <div className="filtro-caracteristicas facultad-filtros" data-guia="fac-filtros">
      <div className="filtro-caracteristicas-header busquedas-controles">
        <div className="facultad-filtros-izq">
          {buscador}
          {cantidad && <span className="busquedas-cantidad">{cantidad}</span>}
        </div>
        <div className="busquedas-controles-acciones">
          {puestos.length > 0 && (
            <button type="button" className="filtro-limpiar-btn" onClick={() => puestos.forEach((f) => f.onCambiar(f.porDefecto))}>
              Borrar filtros
            </button>
          )}
          <div className="orden-dropdown filtros-dropdown">
            <button type="button" className={`filtro-toggle-btn ${puestos.length > 0 ? 'con-filtros' : ''}`} aria-expanded={desplegable === 'filtros'} onClick={() => alternar('filtros')}>
              Filtros{puestos.length > 0 ? ` (${puestos.length})` : ''} {desplegable === 'filtros' ? '▴' : '▾'}
            </button>
            <Flotante abierto={desplegable === 'filtros'} className="orden-lista filtros-lista">
                <CamposDesplegables
                  campos={filtros.map((f) => ({
                    clave: f.clave,
                    titulo: f.titulo,
                    elegidos: f.valor !== f.porDefecto ? 1 : 0,
                    resumen: etiqueta(f),
                    contenido: () => <OpcionesFiltro unica opciones={f.opciones} valores={[f.valor]} onAlternar={f.onCambiar} />,
                  }))}
                />
              </Flotante>
          </div>
        </div>
      </div>
      {puestos.length > 0 && (
        <div className="filtro-chips">
          {puestos.map((f) => (
            <span key={f.clave} className="filtro-chip" title={f.titulo}>
              {etiqueta(f)}
              <span
                className="filtro-chip-quitar" role="button" tabIndex={0} aria-label={`Sacar filtro ${f.titulo}`}
                onClick={() => f.onCambiar(f.porDefecto)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.onCambiar(f.porDefecto); } }}
              >
                <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-x" /></svg>
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// "12 rookees", "1 oferta activa". `formas` = [singular, plural].
const contar = (n, [singular, plural]) => `${n.toLocaleString('es-AR')} ${n === 1 ? singular : plural}`;

const filtroPerfil = (perfil, onPerfil) => ({
  clave: 'perfil', titulo: 'Perfil', opciones: PERFILES, valor: perfil, porDefecto: '', onCambiar: onPerfil,
});

// Plan de una empresa con la facultad (2026-11-19). Desde la Ronda 87 lo pago
// es cada búsqueda, no la cuenta: se muestra cuántas de sus ofertas activas
// para tus carreras son pagas, o la restricción si la facultad la puso.
function ChipPlanEmpresa({ e, activas }) {
  if (e.restringida) {
    return (
      <span className="admin-chip admin-chip-rojo">
        {e.fecha_restriccion ? `Acceso limitado desde ${formatFechaDMA(e.fecha_restriccion)}` : 'Acceso limitado'}
      </span>
    );
  }
  const pagas = e.busquedas_pagas_activas || 0;
  if (pagas > 0) return <span className="admin-chip admin-chip-azul">{pagas === 1 ? '1 búsqueda paga' : `${pagas} búsquedas pagas`}</span>;
  // Sin ofertas activas para tus carreras no hay plan que mostrar.
  return activas > 0 ? <span className="admin-chip">Solo gratis</span> : null;
}

// Columnas "Condición" y "Avance" de todas las tablas de rookees
// (2026-11-03). Los datos vienen de _condicion en app/routers/facultades.py.
function CeldasCondicion({ a }) {
  const graduado = a.situacion === 'graduado';
  const avance = a.porcentaje_materias_aprobadas;
  return (
    <>
      <td>
        <span className={`admin-chip ${graduado ? 'admin-chip-azul' : ''}`}>{graduado ? 'Profesional' : 'Estudiante'}</span>
        {graduado && a.fecha_egreso && <div className="admin-celda-secundaria">Se recibió en {formatMesAnio(a.fecha_egreso)}</div>}
      </td>
      <td>
        {avance == null ? '—' : (
          <div className="facultad-progreso">
            <span className="facultad-progreso-barra" aria-hidden="true"><span style={{ width: `${Math.min(100, avance)}%` }} /></span>
            {Math.round(avance)}%
          </div>
        )}
      </td>
    </>
  );
}

// --- Estadísticas (rediseño 2026-11-20, boceto https://claude.ai/artifact/TQhjr7fKPVq1NQcc6hym6G) ---
// Ordenadas por las preguntas de una bolsa de trabajo. Lo que pasó con cada
// aplicación es solo lo que sabe el rookee (app/services/seguimiento.py). El
// período vale para las aplicaciones y lo que salió de ellas; registrados y
// verificación son siempre el total.

const PERIODOS = [
  { value: '', label: 'Todo' },
  { value: 'anio', label: 'Este año' },
  { value: '3m', label: 'Últimos 3 meses' },
];

// Orden y color de las barras de "Qué pasó con sus aplicaciones": en curso en
// celeste, la empresa se comunicó en azul, elegida en el más oscuro y lo que
// terminó sin avanzar en gris.
const BARRAS_QUE_PASO = [
  ['enviada', 'curso'], ['vista', 'curso'], ['en_evaluacion', 'curso'], ['revision_pendiente', 'curso'],
  ['escribieron', 'contacto'], ['en_entrevista', 'contacto'], ['contacto_pedido', 'contacto'], ['seleccionado', 'elegido'],
  ['no_avanzo', 'cerro'], ['eligieron_otra', 'cerro'], ['revision_rechazada', 'cerro'], ['cerrada', 'cerro'],
];

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const porcentaje = (parte, total) => (total ? Math.round((parte / total) * 100) : 0);
const plural = (n, uno, varios) => (n === 1 ? uno : varios);

function SelectorPeriodo({ valor, onCambiar }) {
  return (
    <div className="facultad-perfil-selector" role="group" aria-label="Período">
      {PERIODOS.map((p) => (
        <button
          key={p.value} type="button" aria-pressed={valor === p.value}
          className={valor === p.value ? 'activo' : ''} onClick={() => onCambiar(p.value)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function NumeroEst({ valor, texto, destacado }) {
  return (
    <div className={`facultad-est-numero${destacado ? ' destacado' : ''}`}>
      <strong><NumeroAnimado valor={valor} /></strong>
      <span>{texto}</span>
    </div>
  );
}

function BarrasQuePaso({ total, porEstado }) {
  const filas = BARRAS_QUE_PASO.filter(([k]) => porEstado[k]);
  return (
    <div className="facultad-est-bloque">
      <h4 className="facultad-est-titulo-chico">
        Qué pasó con {total === 1 ? 'su aplicación' : `sus ${total} aplicaciones`}
      </h4>
      {filas.map(([k, tono]) => {
        const n = porEstado[k];
        const pct = porcentaje(n, total);
        return (
          <div className="facultad-est-paso" key={k}>
            <span>{QUE_PASO[k].texto}</span>
            <span className="facultad-est-paso-barra" aria-hidden="true">
              <span className={`tono-${tono}`} style={{ width: `${Math.max(pct, 2)}%` }} />
            </span>
            <span><strong>{n}</strong> · {pct}%</span>
          </div>
        );
      })}
      <p className="facultad-est-nota">
        Lo que sabe cada rookee de su aplicación. "Aplicación enviada" incluye las que la empresa todavía no respondió.
      </p>
    </div>
  );
}

function AplicacionesPorMes({ meses }) {
  const max = Math.max(1, ...meses.map((m) => m.cantidad));
  const hoy = new Date();
  const enCurso = (m) => m.anio === hoy.getFullYear() && m.mes === hoy.getMonth() + 1;
  const variosAnios = new Set(meses.map((m) => m.anio)).size > 1;
  const descripcion = `Aplicaciones por mes: ${meses.map((m) => `${MESES_LARGOS[m.mes - 1]} ${m.cantidad}`).join(', ')}`;
  return (
    <div className="facultad-est-bloque">
      <h4 className="facultad-est-titulo-chico">Aplicaciones por mes</h4>
      <div className="facultad-est-meses" role="img" aria-label={descripcion}>
        {meses.map((m) => (
          <div key={`${m.anio}-${m.mes}`} className="facultad-est-mes">
            <span className="facultad-est-mes-valor">{m.cantidad}</span>
            <span
              className={`facultad-est-mes-barra${enCurso(m) ? ' en-curso' : ''}`}
              style={{ height: `${Math.round((m.cantidad / max) * 112)}px` }}
            />
          </div>
        ))}
      </div>
      <div className="facultad-est-meses-rotulos" aria-hidden="true">
        {meses.map((m) => (
          <span key={`${m.anio}-${m.mes}`}>
            {MESES_CORTOS[m.mes - 1]}{variosAnios && m.mes === 1 ? ` ${String(m.anio).slice(2)}` : ''}{enCurso(m) ? ' (en curso)' : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

function SubEmpresa({ e }) {
  let plan;
  if (e.restringida) plan = 'acceso limitado';
  else if (e.busquedas_pagas_activas) plan = plural(e.busquedas_pagas_activas, '1 búsqueda paga', `${e.busquedas_pagas_activas} búsquedas pagas`);
  else if (e.ofertas_activas) plan = 'solo gratis';
  const partes = [e.industria, plan].filter(Boolean);
  return partes.length ? <div className="admin-celda-secundaria">{partes.join(' · ')}</div> : null;
}

function Estadisticas({ perfil, onPerfil, irA }) {
  const [periodo, setPeriodo] = useState('');
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const params = new URLSearchParams();
    if (perfil) params.set('perfil', perfil);
    if (periodo) params.set('periodo', periodo);
    const qs = params.toString();
    setError('');
    api(`/facultades/resumen${qs ? `?${qs}` : ''}`).then(setR).catch((e) => setError(e.message));
  }, [perfil, periodo]);

  const filtros = (
    <div className="admin-filtros">
      <SelectorPerfil valor={perfil} onCambiar={onPerfil} />
      <SelectorPeriodo valor={periodo} onCambiar={setPeriodo} />
    </div>
  );
  if (error) return <>{filtros}<Aviso error={error} /></>;
  if (!r) return <>{filtros}<Cargando /></>;

  const k = r.rookees;
  const ap = r.aplicaciones;
  const v = r.verificacion;
  const tipos = TIPOS_PUESTO.filter((t) => r.ofertas_por_tipo[t.value]);
  const nombreTipo = (t, n) => {
    if (t.value === 'pasantia') return plural(n, 'pasantía', 'pasantías');
    return t.label.toLowerCase();
  };

  return (
    <>
      {filtros}

      <section className="facultad-est-tarjeta">
        <h3 className="facultad-est-pregunta">¿Cómo les va a tus rookees?</h3>
        <div className="facultad-est-numeros">
          <NumeroEst valor={k.registrados} texto={plural(k.registrados, 'registrado', 'registrados')} />
          <NumeroEst
            valor={k.aplicaron}
            texto={`${plural(k.aplicaron, 'aplicó', 'aplicaron')} a alguna oferta${k.registrados ? ` · ${porcentaje(k.aplicaron, k.registrados)}%` : ''}`}
          />
          <NumeroEst valor={k.contactados} texto={plural(k.contactados, 'tuvo contacto de una empresa', 'tuvieron contacto de una empresa')} />
          <NumeroEst valor={k.elegidos} texto={plural(k.elegidos, 'fue la persona elegida', 'fueron las personas elegidas')} destacado />
        </div>

        {ap.total > 0 ? (
          <div className="facultad-est-dos">
            <BarrasQuePaso total={ap.total} porEstado={ap.por_estado} />
            <AplicacionesPorMes meses={ap.por_mes} />
          </div>
        ) : (
          <p className="facultad-est-vacio">
            {periodo ? 'Tus rookees no aplicaron a ninguna oferta en este período.' : 'Tus rookees todavía no aplicaron a ninguna oferta.'}
          </p>
        )}

        {r.elegidos.length > 0 && (
          <div className="facultad-est-bloque">
            <h4 className="facultad-est-titulo-chico">{r.elegidos.length === 1 ? 'Quién fue elegido' : 'Quiénes fueron elegidos'}</h4>
            {r.elegidos.map((x) => (
              <div className="facultad-est-elegido" key={`${x.alumno_id}-${x.oferta_id}`}>
                <span>
                  <Enlace irA={irA} seccion="estudiantes" ver={x.alumno_id}>{x.apellido}, {x.nombre}</Enlace>
                  {x.carrera && ` · ${x.carrera}`}
                </span>
                <span>
                  <Enlace irA={irA} seccion="ofertas" ver={x.oferta_id}>{x.oferta}</Enlace>
                  {' · '}{x.empresa}{x.fecha && ` · ${formatFechaDMA(x.fecha)}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="facultad-est-tarjeta">
        <h3 className="facultad-est-pregunta">¿Qué empresas buscan a tus rookees?</h3>
        <p className="facultad-est-nota">
          Las que publican ofertas para tus carreras o recibieron aplicaciones de tus rookees.
        </p>
        <div className="admin-tabla-wrap">
          <table className="admin-tabla">
            <thead>
              <tr>
                <th>Empresa</th><th className="num">Ofertas activas</th><th className="num">Aplicaciones</th>
                <th className="num">Las contactaron</th><th className="num">Elegidos</th><th className="num">No avanzaron</th>
                <th className="num">Sin novedades +{r.dias_sin_novedades} días</th>
              </tr>
            </thead>
            <tbody>
              {r.empresas.map((e) => (
                <tr key={e.id}>
                  <td><Enlace irA={irA} seccion="empresas" ver={e.id}>{e.nombre}</Enlace><SubEmpresa e={e} /></td>
                  <td className="num">{e.ofertas_activas}</td>
                  <td className="num">{e.aplicaciones}</td>
                  <td className="num">{e.contactaron}</td>
                  <td className="num">{e.elegidos}</td>
                  <td className="num">{e.no_avanzaron}</td>
                  <td className="num">{e.sin_novedades ? <span className="admin-chip">{e.sin_novedades} de {e.aplicaciones}</span> : 0}</td>
                </tr>
              ))}
              {r.empresas.length === 0 && (
                <tr><td colSpan={7} className="admin-vacio">Todavía no hay empresas con ofertas para tus carreras.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="facultad-est-nota">
          "Sin novedades" = aplicaciones que siguen en "Aplicación enviada" hace más de {r.dias_sin_novedades} días: la empresa no les escribió, no pidió su contacto ni les avisó que no avanzaron.
        </p>
      </section>

      <section className="facultad-est-tarjeta">
        <h3 className="facultad-est-pregunta">¿Hay ofertas para todas tus carreras?</h3>
        <p className="facultad-est-nota">Ofertas activas que aceptan cada carrera, al lado de cuántos rookees tenés de esa carrera.</p>
        <div className="admin-tabla-wrap">
          <table className="admin-tabla">
            <thead>
              <tr>
                <th>Carrera</th><th className="num">Rookees</th><th className="num">Ofertas activas</th>
                <th className="num">Aplicaciones</th><th className="num">Verificados</th>
              </tr>
            </thead>
            <tbody>
              {r.por_carrera.map((c) => (
                <tr key={c.carrera}>
                  <td>{c.carrera}</td>
                  <td className="num">{c.rookees}</td>
                  <td className="num">{c.ofertas_activas}</td>
                  <td className="num">{c.aplicaciones}</td>
                  <td className="num">
                    <span className="facultad-est-verificados">
                      {c.verificados}
                      <span className="facultad-progreso-barra" aria-hidden="true">
                        <span style={{ width: `${porcentaje(c.verificados, c.rookees)}%` }} />
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
              {r.por_carrera.length === 0 && (
                <tr><td colSpan={5} className="admin-vacio">Todavía no hay estudiantes ni jóvenes profesionales registrados.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {tipos.length > 0 && (
          <div className="facultad-est-tipos">
            {tipos.map((t) => {
              const n = r.ofertas_por_tipo[t.value];
              return <span className="admin-chip" key={t.value}>{n} {nombreTipo(t, n)}</span>;
            })}
            <span className="facultad-est-nota">ofertas activas para tus carreras</span>
          </div>
        )}
      </section>

      <section className="facultad-est-tarjeta">
        <h3 className="facultad-est-pregunta">¿Cuántos están verificados?</h3>
        <div className="facultad-est-verificacion">
          <span><strong>{v.verificados}</strong> {plural(v.verificados, 'verificado', 'verificados')} de {k.registrados}</span>
          {v.pendientes > 0 ? (
            <button type="button" className="link-btn" onClick={() => irA('revisar', { tipo: 'documentos' })}>
              <strong>{v.pendientes}</strong> {plural(v.pendientes, 'documento para revisar', 'documentos para revisar')}
            </button>
          ) : (
            <span><strong>0</strong> documentos para revisar</span>
          )}
          <span><strong>{v.sin_certificado}</strong> sin certificado</span>
          {v.sin_certificado > 0 && (
            <button type="button" className="link-btn" onClick={() => irA('estudiantes', { verificacion: 'sin_verificar' })}>
              Ver los que no tienen certificado →
            </button>
          )}
        </div>
        <div className="facultad-est-barra-verif" aria-hidden="true">
          <span style={{ width: `${porcentaje(v.verificados, k.registrados)}%` }} />
        </div>
      </section>
    </>
  );
}

// --- Estudiantes / verificación ---------------------------------------------

// Desde 2026-09-28 no hay sección aparte de "Verificación de estudiantes":
// las constancias pendientes se revisan acá (el backend las ordena primero y
// el Inicio puede abrir esta lista ya filtrada por "Constancia pendiente").
function ListaEstudiantes({ verificacionInicial = '', irA, perfil, onPerfil }) {
  const [q, setQ] = useState('');
  const [verificacion, setVerificacion] = useState(verificacionInicial);
  const soloPendientes = verificacion === 'pendiente_revision';
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada('/facultades/estudiantes', { q, verificacion, perfil });
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  // Rechazar le avisa al rookee: se confirma antes (2026-11-19).
  const [aRechazar, setARechazar] = useState(null);
  const [rechazando, setRechazando] = useState(false);

  const cambiar = async (a, accion, ok) => {
    setAviso({ error: '', ok: '' });
    try {
      await api(`/facultades/estudiantes/${a.id}/${accion}`, { metodo: 'POST' });
      setAviso({ error: '', ok });
      recargar();
    } catch (e) {
      setAviso({ error: e.message, ok: '' });
    }
  };
  const verConstancia = async (a) => {
    try {
      const blob = await api(`/facultades/estudiantes/${a.id}/constancia`, { blob: true });
      window.open(URL.createObjectURL(blob), '_blank');
    } catch (e) {
      setAviso({ error: e.message, ok: '' });
    }
  };

  return (
    <>
      {soloPendientes && (
        <p className="admin-celda-secundaria" style={{ marginBottom: 12 }}>
          Documentos que la revisión automática no pudo aprobar. Si rechazás uno, le avisamos para que suba otro.
        </p>
      )}
      <Guia clave="rookees-facultad" listo={!cargando} />
      <BarraFiltros
        buscador={<Buscador valor={q} onCambiar={setQ} placeholder="Buscar un rookee" />}
        cantidad={cargando && !datos.items.length ? null : contar(datos.total, ['rookee', 'rookees'])}
        filtros={[
          filtroPerfil(perfil, onPerfil),
          {
            clave: 'verificacion', titulo: 'Verificación', valor: verificacion, porDefecto: '', onCambiar: setVerificacion,
            opciones: [{ value: '', label: 'Todas' }, ...Object.entries(ETIQUETA_VERIF).map(([value, label]) => ({ value, label }))],
          },
        ]}
      />
      <Aviso error={error || aviso.error} ok={aviso.ok} />
      {aRechazar && (
        <ModalConfirmacion
          titulo={`¿Rechazar el documento de ${aRechazar.nombre} ${aRechazar.apellido}?`}
          textoConfirmar="Rechazar documento"
          textoProcesando="Rechazando..."
          peligro
          procesando={rechazando}
          onConfirmar={async () => {
            setRechazando(true);
            await cambiar(aRechazar, 'quitar-verificacion', 'Documento rechazado: puede subir otro.');
            setRechazando(false);
            setARechazar(null);
          }}
          onCancelar={() => setARechazar(null)}
        >
          <p>Le avisamos que el documento no se aprobó, para que suba otro. Si después te das cuenta de que estaba bien, lo podés verificar desde su perfil.</p>
        </ModalConfirmacion>
      )}
      <div className="admin-tabla-wrap">
        <table className="admin-tabla admin-tabla-compacta">
          <thead><tr><th>Rookee</th><th>Carrera</th><th>Condición</th><th>Avance</th><th>Verificación</th><th>Registro</th><th /></tr></thead>
          <tbody>
            {datos.items.map((a, i) => {
              const verificado = a.verificacion === 'verificado_manual' || a.verificacion === 'verificado_automatico';
              return (
                <tr key={a.id}>
                  <td>
                    <div className="admin-celda-principal" data-guia={i === 0 ? 'fac-nombre' : undefined}><Enlace irA={irA} seccion="estudiantes" ver={a.id}>{a.apellido}, {a.nombre}</Enlace></div>
                    <div className="admin-celda-secundaria">{a.email}</div>
                  </td>
                  <td className="compacta-linea compacta-tenue">{a.carrera}</td>
                  <CeldasCondicion a={a} />
                  <td>
                    <span className={`admin-chip ${verificado ? 'admin-chip-azul' : ''}`}>{etiquetaVerificacionPanel(a.verificacion, a.situacion, a.certificado_vencido, ETIQUETA_VERIF)}</span>
                    {a.verificacion === 'pendiente_revision' && a.revision_ia_detalle && (
                      <div className="admin-celda-secundaria admin-detalle-ia">Revisión automática: {a.revision_ia_detalle}</div>
                    )}
                  </td>
                  <td className="compacta-ocultar">{formatFechaDMA(a.fecha_registro)}</td>
                  {/* Desde 2026-11-19 en la lista solo se decide sobre un
                      documento subido. Verificar sin documento y quitar la
                      verificación se hacen desde el perfil, con confirmación. */}
                  <td className="admin-acciones">
                    {a.tiene_constancia && <button type="button" className="btn-secundario-outline btn-chico" onClick={() => verConstancia(a)}>Ver {(TIPOS_DOCUMENTO[a.documento_tipo] || 'constancia').toLowerCase()}</button>}
                    {a.verificacion === 'pendiente_revision' && (
                      <>
                        <button type="button" className="btn-secundario-outline btn-chico" onClick={() => cambiar(a, 'verificar', 'Documento aprobado: el rookee quedó verificado.')}>Aprobar</button>
                        <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={() => setARechazar(a)}>Rechazar</button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {!cargando && datos.items.length === 0 && (
              <tr><td colSpan={7} className="admin-vacio">{soloPendientes ? 'No hay documentos pendientes.' : 'Todavía no hay estudiantes ni jóvenes profesionales.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Ofertas ---------------------------------------------------------------

// Ofertas dirigidas a las carreras de la bolsa (las que sus estudiantes ven
// en "Ofertas"). Cada una abre su detalle, con los estudiantes que aplican o
// se postularon (DetalleOfertaFacultad, más abajo).
const ESTADOS_LISTA_OFERTAS = [
  { value: 'activa', label: 'Activas' }, { value: 'pausada', label: 'Pausadas' },
  { value: 'cerrada', label: 'Cerradas' }, { value: 'cubierta', label: 'Cubiertas' }, { value: '', label: 'Todas' },
];
const CANTIDAD_OFERTAS = {
  activa: ['oferta activa', 'ofertas activas'], pausada: ['oferta pausada', 'ofertas pausadas'],
  cerrada: ['oferta cerrada', 'ofertas cerradas'], cubierta: ['oferta cubierta', 'ofertas cubiertas'], '': ['oferta', 'ofertas'],
};

function ListaOfertas({ irA, perfil, onPerfil }) {
  const [estado, setEstado] = useState('activa');
  const { datos, pagina, setPagina, cargando, error } = useListaPaginada('/facultades/ofertas', { estado, perfil });
  return (
    <>
      <BarraFiltros
        cantidad={cargando && !datos.items.length ? null : contar(datos.total, CANTIDAD_OFERTAS[estado])}
        filtros={[
          filtroPerfil(perfil, onPerfil),
          { clave: 'estado', titulo: 'Estado', opciones: ESTADOS_LISTA_OFERTAS, valor: estado, porDefecto: 'activa', onCambiar: setEstado },
        ]}
      />
      <Aviso error={error} />
      <TablaOfertas ofertas={datos.items} irA={irA} vacio={cargando ? 'Cargando…' : 'No hay ofertas para tus carreras.'} />
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Postulaciones (mediación) --------------------------------------------

// Mediación (2026-10-28, ver app/services/planes.py): con la mediación
// activada, cuando un estudiante de la facultad marca "Me interesa" en una
// oferta de una empresa que con él funciona en plan tradicional, la
// postulación queda acá hasta que alguien de la facultad la aprueba; recién
// ahí la empresa puede ver su perfil. Rechazada = la empresa no lo ve. Con
// las empresas en plan premium no aplica: ya ven a todos los candidatos.

// "Sin revisar" (2026-11-07): postulaciones de empresas en plan tradicional
// que nadie revisó y la empresa ya ve, porque cuando el rookee marcó "Me
// interesa" la revisión estaba apagada. Antes solo se veían desde el detalle
// de cada oferta y esta sección decía que no había nada pendiente.
const ETIQUETA_MEDIACION = {
  pendiente: 'Pendientes', sin_revisar: 'Sin revisar (la empresa ya las ve)', aprobada: 'Aprobadas', rechazada: 'Rechazadas',
};
const CANTIDAD_MEDIACION = {
  pendiente: ['postulación pendiente', 'postulaciones pendientes'], sin_revisar: ['postulación sin revisar', 'postulaciones sin revisar'],
  aprobada: ['postulación aprobada', 'postulaciones aprobadas'], rechazada: ['postulación rechazada', 'postulaciones rechazadas'],
};
const VACIO_MEDIACION = {
  pendiente: 'No hay postulaciones pendientes.', sin_revisar: 'No hay postulaciones sin revisar.',
  aprobada: 'No hay postulaciones aprobadas.', rechazada: 'No hay postulaciones rechazadas.',
};

function ListaPostulaciones({ cuenta, irA, perfil, onPerfil }) {
  const estadoInicial = cuenta.mediacion_activada ? 'pendiente' : 'sin_revisar';
  const [estado, setEstado] = useState(estadoInicial);
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada('/facultades/mediacion', { estado, perfil });
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const decidir = async (p, accion, ok) => {
    setAviso({ error: '', ok: '' });
    try {
      // Las "sin revisar" no tienen decisión de ninguna facultad: se deciden
      // igual que desde el detalle de la oferta.
      const ruta = estado === 'sin_revisar'
        ? `/facultades/ofertas/${p.oferta_id}/postulaciones/${p.alumno_id}/${accion}`
        : `/facultades/mediacion/${p.id}/${accion}`;
      await api(ruta, { metodo: 'POST' });
      setAviso({ error: '', ok });
      recargar();
    } catch (e) {
      setAviso({ error: e.message, ok: '' });
    }
  };

  return (
    <>
      <Guia clave="postulaciones-facultad" listo={!cargando} />
      <p className="facultad-mediacion-estado" data-guia="fac-mediacion">
        {cuenta.mediacion_activada
          ? 'Revisás las aplicaciones a búsquedas gratis antes de que las vea la empresa.'
          : 'Las empresas ven las aplicaciones a búsquedas gratis sin tu revisión.'}
        {' '}<button type="button" className="link-btn" onClick={() => irA('cuenta')}>
          {cuenta.usuario_actual?.es_admin ? 'Cambiar' : 'Ver en el perfil'}
        </button>
      </p>
      <BarraFiltros
        cantidad={cargando && !datos.items.length ? null : contar(datos.total, CANTIDAD_MEDIACION[estado])}
        filtros={[
          filtroPerfil(perfil, onPerfil),
          {
            clave: 'estado', titulo: 'Estado', valor: estado, porDefecto: estadoInicial, onCambiar: setEstado,
            opciones: Object.entries(ETIQUETA_MEDIACION).map(([value, label]) => ({ value, label })),
          },
        ]}
      />
      <Aviso error={error || aviso.error} ok={aviso.ok} />
      <div className="admin-tabla-wrap">
        <table className="admin-tabla admin-tabla-compacta">
          <thead><tr><th>Rookee</th><th>Condición</th><th>Avance</th><th>Oferta</th><th>Carta de presentación</th><th>{estado === 'pendiente' || estado === 'sin_revisar' ? 'Aplicación' : 'Decisión'}</th><th /></tr></thead>
          <tbody>
            {datos.items.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="admin-celda-principal"><Enlace irA={irA} seccion="estudiantes" ver={p.alumno_id}>{p.apellido}, {p.nombre}</Enlace></div>
                  <div className="admin-celda-secundaria">{p.carrera} · {etiquetaVerificacionPanel(p.verificacion, p.situacion, p.certificado_vencido, ETIQUETA_VERIF)}</div>
                </td>
                <CeldasCondicion a={p} />
                <td className="compacta-linea">
                  <div className="admin-celda-principal"><Enlace irA={irA} seccion="ofertas" ver={p.oferta_id}>{p.oferta_titulo}</Enlace></div>
                  <div className="admin-celda-secundaria">
                    <Enlace irA={irA} seccion="empresas" ver={p.empresa_id}>{p.empresa}</Enlace> · {ETIQUETA_ESTADO_OFERTA[p.oferta_estado]}
                  </div>
                </td>
                <td className={`admin-celda-secundaria compacta-linea${p.carta_presentacion || p.respuestas_preguntas?.length ? '' : ' compacta-ocultar'}`}>
                  {p.carta_presentacion || p.respuestas_preguntas?.length ? (
                    <CartaYRespuestas carta={p.carta_presentacion} respuestas={p.respuestas_preguntas} />
                  ) : '—'}
                </td>
                <td className="compacta-linea compacta-rotulo">
                  {formatFechaDMA(estado === 'pendiente' || estado === 'sin_revisar' ? p.fecha_interes : p.fecha_decision)}
                  {p.decidio_por && <div className="admin-celda-secundaria">{p.decidio_por.soy_yo ? 'Vos' : p.decidio_por.nombre}</div>}
                </td>
                <td className="admin-acciones">
                  {p.estado !== 'aprobada' && (
                    <button type="button" className="btn-primario btn-chico" onClick={() => decidir(p, 'aprobar', 'Postulación aprobada: la empresa ya puede ver el perfil.')}>Aprobar</button>
                  )}
                  {p.estado !== 'rechazada' && (
                    <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={() => decidir(p, 'rechazar', 'Postulación rechazada.')}>Rechazar</button>
                  )}
                </td>
              </tr>
            ))}
            {!cargando && datos.items.length === 0 && (
              <tr><td colSpan={7} className="admin-vacio">{VACIO_MEDIACION[estado]}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Empresas (acceso a los rookees de la facultad) -----------------------

// La facultad puede limitarle a una empresa el acceso a sus rookees
// (2026-10-28 como "restringir el plan premium"; nombre y lugar nuevos el
// 2026-11-19): con ellos sus búsquedas funcionan como gratis aunque sean
// pagas (sin matcheabilidad, sin lista de compatibles ni chat; ve el perfil
// cuando el rookee aplica). Se hace desde el perfil de la empresa, no desde
// la lista: es una decisión que conviene tomar mirando sus ofertas. La
// empresa ve un aviso en su panel. Por dentro sigue siendo `restringir`.

function ListaEmpresas({ irA }) {
  const [q, setQ] = useState('');
  const [soloRestringidas, setSoloRestringidas] = useState(false);
  const { datos, pagina, setPagina, cargando, error } = useListaPaginada(
    '/facultades/empresas', { q, solo_restringidas: soloRestringidas },
  );

  return (
    <>
      <p className="admin-celda-secundaria" style={{ marginBottom: 12 }}>
        Tocá una para ver su perfil y limitar su acceso a tus rookees.
      </p>
      <Guia clave="empresas-facultad" listo={!cargando} />
      <BarraFiltros
        buscador={<Buscador valor={q} onCambiar={setQ} placeholder="Buscar una empresa" />}
        cantidad={cargando && !datos.items.length ? null
          : contar(datos.total, soloRestringidas ? ['empresa con acceso limitado', 'empresas con acceso limitado'] : ['empresa', 'empresas'])}
        filtros={[{
          clave: 'acceso', titulo: 'Acceso a tus rookees', valor: soloRestringidas ? 'si' : '', porDefecto: '',
          onCambiar: (v) => setSoloRestringidas(v === 'si'),
          opciones: [{ value: '', label: 'Todas las empresas' }, { value: 'si', label: 'Con acceso limitado' }],
        }]}
      />
      <Aviso error={error} />
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Empresa</th><th>Plan</th><th>Ofertas activas para tus carreras</th></tr></thead>
          <tbody>
            {datos.items.map((e, i) => (
              <tr key={e.id}>
                <td>
                  <div className="admin-celda-principal" data-guia={i === 0 ? 'fac-empresa' : undefined}><Enlace irA={irA} seccion="empresas" ver={e.id}>{e.nombre}</Enlace></div>
                  <div className="admin-celda-secundaria">{[e.razon_social !== e.nombre ? e.razon_social : null, e.industria].filter(Boolean).join(' · ') || '—'}</div>
                </td>
                <td>
                  {/* El acceso limitado va en la columna del plan (antes había
                      una columna aparte que repetía el plan). */}
                  <ChipPlanEmpresa e={e} activas={e.ofertas_activas_dirigidas} />
                </td>
                <td>{e.ofertas_activas_dirigidas}</td>
              </tr>
            ))}
            {!cargando && datos.items.length === 0 && (
              <tr><td colSpan={3} className="admin-vacio">{soloRestringidas ? 'No le limitaste el acceso a ninguna empresa.' : 'No hay empresas.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Mi cuenta -------------------------------------------------------------

// Perfil de la facultad (2026-09-28): mismo formato que "Perfil Empresa" en
// PanelEmpresa.js — encabezado con logo (o inicial) + nombre + estado ("Cambiar
// logo" ocupa ese lugar mientras se edita), secciones
// numeradas en modo lectura (.detalle-seccion + .perfil-grid) y "Editar
// perfil" abre las mismas secciones como formulario. Contenido = el del
// registro (RegistroFacultad.js), en el mismo orden. El email no se edita.

// Un dato vacío no se muestra como "—": con `onAgregar` se ofrece
// "+ Agregar …" (abre la edición en ese campo), como en los perfiles de
// rookee y empresa; sin `onAgregar` la fila no aparece.
function Dato({ rotulo, children, agregar, onAgregar }) {
  if (!children && !onAgregar) return null;
  return (
    <div className="perfil-item">
      <span className="perfil-label">{rotulo}</span>
      <span className="perfil-value">
        {children || (
          <button type="button" className="link-btn facultad-agregar" onClick={onAgregar}>+ {agregar}</button>
        )}
      </span>
    </div>
  );
}

// --- Perfiles y detalle de oferta (2026-10-29) ------------------------------

// La facultad ve el perfil de sus estudiantes, el de las empresas y el
// detalle de las ofertas dirigidas a su bolsa. Son vistas dentro de cada
// sección (`?seccion=...&ver=<id>`), con el mismo formato que "Perfil de la
// facultad": tarjeta con encabezado (logo/foto + nombre + chip) y secciones
// numeradas. Los nombres de estudiantes, empresas y ofertas de todas las
// tablas son links a estas vistas.

const FRANJA_LABELS = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche', FLEXIBLE: 'Flexible' };
const EXPERIENCIA_LABELS = { indiferente: 'Indiferente', si: 'Sí', no: 'No' };
// "Sus aplicaciones" (2026-11-19): primera sección del perfil del rookee,
// porque es lo que viene a mirar la facultad. Solo lo que sabe el rookee.
function SusAplicaciones({ aplicaciones, nombre, irA }) {
  const n = aplicaciones.length;
  const contactados = aplicaciones.filter((x) => CONTACTADOS.includes(x.que_paso)).length;
  const noAvanzo = aplicaciones.filter((x) => x.que_paso === 'no_avanzo').length;
  const resumen = [
    `${n} ${n === 1 ? 'aplicación' : 'aplicaciones'}`,
    contactados > 0 && `${contactados} con contacto de la empresa`,
    noAvanzo > 0 && `${noAvanzo} no ${noAvanzo === 1 ? 'avanzó' : 'avanzaron'}`,
  ].filter(Boolean).join(' · ');
  return (
    <div className="detalle-seccion perfil-empresa-primera-seccion">
      <div className="facultad-lista-cabecera">
        <h3 className="detalle-seccion-titulo">1. Sus aplicaciones</h3>
        {n > 0 && <span className="facultad-aplicaciones-resumen">{resumen}</span>}
      </div>
      {n === 0 ? (
        <p className="admin-vacio">Todavía no aplicó a ninguna oferta para tus carreras.</p>
      ) : (
        <>
          <p className="admin-celda-secundaria facultad-detalle-nota">Lo mismo que {nombre} ve en sus búsquedas: si una empresa no le muestra el avance, acá tampoco aparece.</p>
          <div className="admin-tabla-wrap">
            <table className="admin-tabla">
              <thead><tr><th>Oferta</th><th>Aplicó</th><th title="Lo mismo que sabe el rookee de su aplicación">Qué pasó</th></tr></thead>
              <tbody>
                {aplicaciones.map((x) => (
                  <tr key={x.oferta.id}>
                    <td>
                      <div className="admin-celda-principal"><Enlace irA={irA} seccion="ofertas" ver={x.oferta.id}>{x.oferta.titulo}</Enlace></div>
                      <div className="admin-celda-secundaria">
                        {[x.oferta.empresa, etiquetaTipoPuesto(x.oferta.tipo_puesto), unirUbicacion(x.oferta.localidad, x.oferta.provincia),
                          (ETIQUETA_ESTADO_OFERTA[x.oferta.estado] || '').toLowerCase(), x.oferta.busqueda_paga ? null : 'búsqueda gratis']
                          .filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td>{formatFechaDMA(x.fecha_interes)}</td>
                    <td>
                      <QuePaso valor={x.que_paso} fecha={x.que_paso_fecha} />
                      {(x.revision === 'aprobada' || x.revision === 'rechazada') && (
                        <div className="admin-celda-secundaria">{textoDecision(x.revision === 'aprobada', x.revision_por, x.revision_fecha)}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
const esVerificado = (v) => v === 'verificado_manual' || v === 'verificado_automatico';

// Link a una vista de detalle. Es un <a> de verdad (abre en pestaña nueva con
// Ctrl/clic del medio) que, con un clic común, navega dentro del panel.
function Enlace({ irA, seccion, ver, children }) {
  const alHacerClic = (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    irA(seccion, { ver });
  };
  return <a className="facultad-enlace" href={`/panel-facultad?seccion=${seccion}&ver=${ver}`} onClick={alHacerClic}>{children}</a>;
}

// Dice a dónde vuelve (2026-11-07): `texto` lo arma PanelFacultad según de
// qué pantalla se llegó ("Volver a Rookees", "Volver a la oferta").
function Volver({ onVolver, texto = 'Volver' }) {
  return (
    <button type="button" className="volver-btn" onClick={onVolver}>
      <svg className="icon-inline" aria-hidden="true"><use href="#if-arrow-left" /></svg>{texto}
    </button>
  );
}

// Abre un archivo (CV, certificado, constancia) en una pestaña nueva.
async function abrirArchivo(ruta, setError) {
  try {
    const blob = await api(ruta, { blob: true });
    window.open(URL.createObjectURL(new Blob([blob], { type: blob.type || 'application/pdf' })), '_blank');
  } catch (e) {
    setError(e.message);
  }
}

function useDetalle(ruta) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    api(ruta).then(setDatos).catch((e) => setError(e.message));
  }, [ruta]);
  useEffect(() => { cargar(); }, [cargar]);
  return { datos, error, setError, recargar: cargar };
}

function EncabezadoDetalle({ imagen, inicial, nombre, subtitulo, children }) {
  return (
    <div className="perfil-empresa-header">
      {imagen ? (
        <img src={`${API_URL}${imagen}`} alt="" className="perfil-empresa-logo-img" />
      ) : (
        <div className="perfil-empresa-logo-placeholder" aria-hidden="true">{(inicial || '?').charAt(0).toUpperCase()}</div>
      )}
      <div className="facultad-detalle-identidad">
        <span className="perfil-empresa-nombre">{nombre}</span>
        {subtitulo && <span className="facultad-detalle-subtitulo">{subtitulo}</span>}
      </div>
      {children && <div className="facultad-detalle-chips">{children}</div>}
    </div>
  );
}

function PerfilEstudianteFacultad({ id, irA, onVolver, textoVolver }) {
  const { datos: c, error, setError, recargar } = useDetalle(`/facultades/estudiantes/${id}`);
  // Verificar desde el perfil (2026-11-07): acá está todo lo que hace falta
  // para decidir (los datos y la constancia), no en la lista.
  const [ok, setOk] = useState('');
  const [cambiando, setCambiando] = useState(false);
  const cambiarVerificacion = async (accion, mensaje) => {
    setCambiando(true);
    setOk('');
    setError('');
    try {
      await api(`/facultades/estudiantes/${c.id}/${accion}`, { metodo: 'POST' });
      setOk(mensaje);
      recargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setCambiando(false);
    }
  };
  const verificado = c && esVerificado(c.verificacion);
  const enRevision = c && c.verificacion === 'pendiente_revision';
  // Lo que le avisa algo negativo al rookee, o verifica sin un documento que
  // lo respalde, se confirma antes (2026-11-19). Aprobar un documento, no.
  const [confirmar, setConfirmar] = useState(null);
  const CONFIRMACIONES = c && {
    verificar: {
      titulo: c.tiene_constancia ? `¿Verificar a ${c.nombre}?` : `¿Verificar a ${c.nombre} sin documento?`,
      boton: c.tiene_constancia ? 'Verificar' : 'Verificar igual', peligro: false,
      texto: `${c.tiene_constancia ? 'Mirá antes el documento que subió. ' : `${c.nombre} no subió ninguna constancia ni título. `}Verificalo solo si confirmaste que ${c.situacion === 'graduado' ? 'se recibió' : 'es estudiante regular'}: las empresas ven la marca de verificado.`,
      accion: 'verificar', ok: 'Rookee verificado.',
    },
    rechazar: {
      titulo: `¿Rechazar el documento de ${c.nombre}?`, boton: 'Rechazar documento', peligro: true,
      texto: 'Le avisamos que el documento no se aprobó, para que suba otro.',
      accion: 'quitar-verificacion', ok: 'Documento rechazado: puede subir otro.',
    },
    quitar: {
      titulo: `¿Quitarle la verificación a ${c.nombre}?`, boton: 'Quitar verificación', peligro: true,
      texto: 'Le avisamos que ya no figura como verificado, y las empresas dejan de ver la marca.',
      accion: 'quitar-verificacion', ok: 'Verificación quitada.',
    },
  };
  const conf = confirmar && CONFIRMACIONES[confirmar];
  return (
    <>
      <Volver onVolver={onVolver} texto={textoVolver} />
      <Aviso error={error} ok={ok} />
      {conf && (
        <ModalConfirmacion
          titulo={conf.titulo}
          textoConfirmar={conf.boton}
          textoProcesando="Guardando..."
          peligro={conf.peligro}
          procesando={cambiando}
          onConfirmar={async () => { await cambiarVerificacion(conf.accion, conf.ok); setConfirmar(null); }}
          onCancelar={() => setConfirmar(null)}
        >
          <p>{conf.texto}</p>
        </ModalConfirmacion>
      )}
      {!c && !error && <Cargando />}
      {c && (
        <div className="form-card">
          <EncabezadoDetalle
            imagen={c.foto_url} inicial={c.nombre} nombre={`${c.nombre} ${c.apellido}`}
            subtitulo={[c.carrera, c.edad != null ? `${c.edad} años` : null, c.email].filter(Boolean).join(' · ')}
          >
            <span className={`admin-chip ${esVerificado(c.verificacion) ? 'admin-chip-azul' : ''}`}>{etiquetaVerificacionPanel(c.verificacion, c.situacion, c.certificado_vencido, ETIQUETA_VERIF)}</span>
            {c.tiene_constancia && (
              <button type="button" className="btn-secundario-outline btn-chico" onClick={() => abrirArchivo(`/facultades/estudiantes/${c.id}/constancia`, setError)}>
                Ver constancia
              </button>
            )}
            {enRevision && (
              <>
                <button type="button" className="btn-primario btn-chico" disabled={cambiando} onClick={() => cambiarVerificacion('verificar', 'Documento aprobado: el rookee quedó verificado.')}>
                  Aprobar
                </button>
                <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" disabled={cambiando} onClick={() => setConfirmar('rechazar')}>
                  Rechazar
                </button>
              </>
            )}
            {!verificado && !enRevision && (
              <button type="button" className="btn-secundario-outline btn-chico" disabled={cambiando} onClick={() => setConfirmar('verificar')}>
                {c.tiene_constancia ? 'Verificar' : 'Verificar sin documento'}
              </button>
            )}
            {verificado && (
              <button type="button" className="btn-secundario-outline btn-chico" disabled={cambiando} onClick={() => setConfirmar('quitar')}>
                Quitar verificación
              </button>
            )}
          </EncabezadoDetalle>
          {c.verificacion_por && (
            <p className="admin-celda-secundaria admin-detalle-ia">
              {verificado ? 'Lo verificó' : 'Le quitó la verificación'} {c.verificacion_por.nombre}
              {c.verificacion_por.fecha ? ` el ${formatFechaDMA(c.verificacion_por.fecha)}` : ''}.
            </p>
          )}
          {enRevision && c.revision_ia_detalle && (
            <p className="admin-celda-secundaria admin-detalle-ia">Revisión automática: {c.revision_ia_detalle}</p>
          )}
          <SusAplicaciones aplicaciones={c.aplicaciones || []} nombre={c.nombre} irA={irA} />
          <PerfilEstudianteSecciones
            c={c} desde={2}
            onVerCV={() => abrirArchivo(`/facultades/estudiantes/${c.id}/cv`, setError)}
            onDescargarCertificado={(certId) => abrirArchivo(`/facultades/estudiantes/${c.id}/certificados/${certId}`, setError)}
          />
        </div>
      )}
    </>
  );
}

// Tabla de ofertas (sección Ofertas y perfil de una empresa). Más liviana
// desde el 2026-11-21: de 9 columnas a 4, cada una con lo principal arriba y
// el detalle en gris debajo. Las carreras son solo las de la facultad
// (`carreras_facultad`), abreviadas y con "y N más"; la lista entera va en el
// title. Lo que espera revisión va junto a las aplicaciones.
function carrerasCortas(carreras, max = 2) {
  if (!carreras?.length) return '';
  const cortas = carreras.slice(0, max).map(abreviarCarrera).join(', ');
  return carreras.length > max ? `${cortas} y ${carreras.length - max} más` : cortas;
}

function TablaOfertas({ ofertas, irA, conEmpresa = true, vacio }) {
  return (
    <div className="admin-tabla-wrap">
      <table className="admin-tabla facultad-tabla-ofertas admin-tabla-compacta">
        <thead>
          <tr><th>Oferta</th><th>Puesto</th><th>Aplicaciones de tus rookees</th><th>Estado</th></tr>
        </thead>
        <tbody>
          {ofertas.map((o) => {
            const carreras = o.carreras_facultad || o.carreras;
            const lugar = unirUbicacion(o.localidad, o.provincia);
            return (
              <tr key={o.id}>
                <td>
                  <div className="admin-celda-principal"><Enlace irA={irA} seccion="ofertas" ver={o.id}>{o.titulo}</Enlace></div>
                  <div className="admin-celda-secundaria">
                    {conEmpresa && <Enlace irA={irA} seccion="empresas" ver={o.empresa_id}>{o.empresa}</Enlace>}
                    {conEmpresa && lugar && ' · '}
                    {lugar}
                  </div>
                </td>
                <td className="compacta-linea">
                  <div>{etiquetaTipoPuesto(o.tipo_puesto)}</div>
                  <div className="admin-celda-secundaria" title={carreras.join(' · ')}>
                    {[etiquetaDirigidaA(o.dirigida_a), carrerasCortas(carreras)].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className="compacta-linea compacta-rotulo">
                  <div className="admin-celda-principal">{o.estudiantes_interesados}</div>
                  {/* Pendientes (la empresa no las ve) en rojo; sin revisar (la
                      empresa ya las ve) en gris. */}
                  {(o.postulaciones_pendientes > 0 || o.postulaciones_sin_revisar > 0) && (
                    <div className="facultad-oferta-revisar">
                      {o.postulaciones_pendientes > 0 && <span className="admin-chip admin-chip-rojo">{o.postulaciones_pendientes} por revisar</span>}
                      {o.postulaciones_sin_revisar > 0 && (
                        <span className="admin-celda-secundaria" title="La empresa ya las ve y nadie las revisó">{o.postulaciones_sin_revisar} sin revisar</span>
                      )}
                    </div>
                  )}
                </td>
                <td>
                  <span className={`admin-chip ${o.estado === 'activa' ? 'admin-chip-azul' : ''}`}>{ETIQUETA_ESTADO_OFERTA[o.estado]}</span>
                  <div className="admin-celda-secundaria">Publicada el {formatFechaDMA(o.fecha_publicacion)}</div>
                </td>
              </tr>
            );
          })}
          {ofertas.length === 0 && <tr><td colSpan={4} className="admin-vacio">{vacio}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function PerfilEmpresaFacultad({ id, irA, onVolver, textoVolver }) {
  const { datos: e, error, setError, recargar } = useDetalle(`/facultades/empresas/${id}`);
  const nombre = e && (e.nombre_comercial || e.razon_social);
  // Limitar el acceso (antes "Restringir premium", 2026-11-19) se hace acá y
  // no en la lista. Las dos direcciones le avisan a la empresa: se confirman.
  const [confirmarAcceso, setConfirmarAcceso] = useState(false);
  const [cambiandoAcceso, setCambiandoAcceso] = useState(false);
  const [ok, setOk] = useState('');
  const cambiarAcceso = async () => {
    const limitar = !e.restringida;
    setCambiandoAcceso(true);
    setOk('');
    setError('');
    try {
      await api(`/facultades/empresas/${e.id}/restringir`, { metodo: limitar ? 'POST' : 'DELETE' });
      setOk(limitar ? `Le limitaste el acceso a ${nombre}.` : `Le devolviste el acceso a ${nombre}.`);
      recargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setCambiandoAcceso(false);
      setConfirmarAcceso(false);
    }
  };
  return (
    <>
      <Volver onVolver={onVolver} texto={textoVolver} />
      <Aviso error={error} ok={ok} />
      {!e && !error && <Cargando />}
      {e && confirmarAcceso && (
        <ModalConfirmacion
          titulo={e.restringida ? `¿Devolverle el acceso a ${nombre}?` : `¿Limitarle el acceso a ${nombre}?`}
          textoConfirmar={e.restringida ? 'Devolver el acceso' : 'Limitar acceso'}
          textoProcesando="Guardando..."
          peligro={!e.restringida}
          procesando={cambiandoAcceso}
          onConfirmar={cambiarAcceso}
          onCancelar={() => setConfirmarAcceso(false)}
        >
          <p>
            {e.restringida
              ? 'Con tus rookees, sus búsquedas pagas vuelven a funcionar como pagas. Le avisamos a la empresa.'
              : 'Con tus rookees, sus búsquedas van a funcionar como gratis: solo ve a quienes aplican, sin matcheabilidad ni chat. Le avisamos a la empresa.'}
          </p>
        </ModalConfirmacion>
      )}
      {/* Mismo perfil que ve el rookee (2026-11-21, PerfilEmpresaRookee.js):
          encabezado, sobre, cómo es trabajar, qué aprende, fotos, sedes y
          testimonio. Lo propio de la facultad va en la tarjeta del costado
          ("Con tus rookees": plan, verificación, razón social y el acceso) y
          las ofertas son todas las de sus carreras, no solo las activas. */}
      {e && (
        <PerfilEmpresaRookee
          datos={e}
          tituloOfertas="Ofertas para tus carreras"
          ofertas={<TablaOfertas ofertas={e.ofertas} irA={irA} conEmpresa={false} vacio="Esta empresa no publicó ofertas para tus carreras." />}
          lateral={(
            <section className="pe-tarjeta facultad-pe-acceso" data-guia="fac-acceso">
              <h3 className="pe-titulo-chico">Con tus rookees</h3>
              <div className="facultad-pe-chips">
                <ChipPlanEmpresa e={e} activas={e.ofertas.filter((o) => o.estado === 'activa').length} />
                {e.verificada && <span className="admin-chip">Cuenta verificada</span>}
              </div>
              {e.razon_social && e.razon_social !== nombre && <p className="pe-nota">Razón social: {e.razon_social}</p>}
              <p className="facultad-pe-acceso-texto">
                {e.restringida
                  ? `Le limitaste el acceso${e.fecha_restriccion ? ` el ${formatFechaDMA(e.fecha_restriccion)}` : ''}: con tus rookees, sus búsquedas funcionan como gratis. Solo ve a quienes aplican, sin matcheabilidad ni chat.`
                  : 'Tiene el acceso de siempre: en sus búsquedas pagas ve a tus rookees compatibles aunque no hayan aplicado, con su matcheabilidad, y les puede escribir.'}
              </p>
              <button
                type="button"
                className={`btn-secundario-outline btn-chico ${e.restringida ? '' : 'btn-peligro'}`}
                disabled={cambiandoAcceso}
                onClick={() => setConfirmarAcceso(true)}
              >
                {e.restringida ? 'Devolver el acceso' : 'Limitar acceso'}
              </button>
            </section>
          )}
        />
      )}
    </>
  );
}

// Seguimiento de aplicaciones (2026-11-19, boceto aprobado
// https://claude.ai/artifact/3aaYK6EnrwNg61FnisaLHE): "Qué pasó" es SOLO lo que
// sabe el rookee (app/services/seguimiento.py); "Tu revisión", lo que decidió
// la facultad en las búsquedas gratis.
const QUE_PASO = {
  enviada: { texto: 'Aplicación enviada' },
  vista: { texto: 'La empresa vio su perfil', clase: 'admin-chip-azul', antes: 'el' },
  en_evaluacion: { texto: 'En evaluación', clase: 'admin-chip-azul' },
  escribieron: { texto: 'Le escribieron', clase: 'facultad-chip-relleno', antes: 'el' },
  en_entrevista: { texto: 'En entrevista', clase: 'facultad-chip-relleno', antes: 'desde el' },
  contacto_pedido: { texto: 'Pidieron su contacto', clase: 'facultad-chip-relleno', antes: 'el' },
  seleccionado: { texto: 'Fue la persona elegida', clase: 'facultad-chip-relleno', antes: 'el' },
  no_avanzo: { texto: 'No avanzó', clase: 'facultad-chip-gris', antes: 'la empresa le avisó el' },
  eligieron_otra: { texto: 'Eligieron a otra persona', clase: 'facultad-chip-gris', antes: 'el' },
  revision_pendiente: { texto: 'Esperando revisión', pie: 'la empresa todavía no lo ve' },
  revision_rechazada: { texto: 'No se aprobó en la revisión', clase: 'facultad-chip-gris', antes: 'el' },
  cerrada: { texto: 'Búsqueda cerrada', clase: 'facultad-chip-gris', antes: 'el' },
};
// Para el recorrido: la empresa se comunicó con el rookee.
const CONTACTADOS = ['escribieron', 'en_entrevista', 'contacto_pedido', 'seleccionado'];

function haceDias(fecha) {
  if (!fecha) return null;
  const d = Math.floor((Date.now() - new Date(fecha).getTime()) / 86400000);
  if (d <= 0) return 'hoy';
  return d === 1 ? 'ayer' : `hace ${d} días`;
}

function QuePaso({ valor, fecha }) {
  const q = QUE_PASO[valor];
  if (!q) return <span className="admin-celda-secundaria">—</span>;
  const pie = q.pie || (valor === 'enviada' ? haceDias(fecha) : fecha ? `${q.antes} ${formatFechaDMA(fecha)}` : null);
  return (
    <>
      <span className={`admin-chip ${q.clase || ''}`}>{q.texto}</span>
      {pie && <div className="admin-celda-secundaria">{pie}</div>}
    </>
  );
}

// "la aceptaste el …" o, con varias personas en el equipo (Ronda 101), "la
// aceptó Ana Pérez el …".
function textoDecision(aprobada, por, fecha) {
  const verbo = aprobada ? 'acept' : 'rechaz';
  const quien = por && !por.soy_yo ? `la ${verbo}ó ${por.nombre}` : `la ${verbo}aste`;
  return `${quien}${fecha ? ` el ${formatFechaDMA(fecha)}` : ''}`;
}

function TuRevision({ p }) {
  if (p.la_revisa_otra_facultad) return <span className="admin-celda-secundaria">La revisa otra facultad</span>;
  const fecha = [p.fecha_decision ? `el ${formatFechaDMA(p.fecha_decision)}` : null,
    p.decidio_por ? (p.decidio_por.soy_yo ? 'vos' : p.decidio_por.nombre) : null].filter(Boolean).join(' · ') || null;
  if (p.estado_mediacion === 'pendiente') return <span className="admin-chip admin-chip-rojo">Pendiente</span>;
  if (p.estado_mediacion === 'aprobada') return <><span className="admin-chip admin-chip-azul">Aceptada</span>{fecha && <div className="admin-celda-secundaria">{fecha}</div>}</>;
  if (p.estado_mediacion === 'rechazada') return <><span className="admin-chip">Rechazada</span>{fecha && <div className="admin-celda-secundaria">{fecha}</div>}</>;
  return <><span className="admin-chip">Sin revisar</span><div className="admin-celda-secundaria">la empresa ya lo ve</div></>;
}

// Una línea con el recorrido de la búsqueda (sin "compatibles" en una gratis,
// donde la empresa no ve a quien no aplicó).
function Recorrido({ compatibles, aplicaron, contactados, elegidos, nota }) {
  const pasos = [
    compatibles != null && { valor: compatibles, texto: 'compatibles' },
    { valor: aplicaron, texto: 'aplicaron' },
    { valor: contactados, texto: contactados === 1 ? 'contactado' : 'contactados' },
    { valor: elegidos, texto: elegidos === 1 ? 'elegido' : 'elegidos' },
  ].filter(Boolean);
  return (
    <div className="facultad-recorrido">
      <span className="facultad-recorrido-titulo">Cómo vienen tus rookees</span>
      {pasos.map((p, i) => (
        <React.Fragment key={p.texto}>
          {i > 0 && <span className="facultad-recorrido-flecha" aria-hidden="true">→</span>}
          <span className={p.valor ? '' : 'facultad-recorrido-cero'}><strong>{p.valor}</strong> {p.texto}</span>
        </React.Fragment>
      ))}
      <span className="facultad-recorrido-nota">{nota}</span>
    </div>
  );
}

// Más reciente primero: lo último que pasó, o cuándo aplicó.
const momentoDe = (r) => Math.max(new Date(r.que_paso_fecha || 0).getTime(), new Date(r.fecha_interes || 0).getTime());

function DetalleOfertaFacultad({ id, irA, onVolver, textoVolver }) {
  const { datos: o, error, recargar } = useDetalle(`/facultades/ofertas/${id}`);
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [decidiendo, setDecidiendo] = useState(null);
  // Pestañas (2026-11-07): primero los rookees, después los datos de la oferta.
  const [pestana, setPestana] = useState('rookees');
  const [verCompatibles, setVerCompatibles] = useState(false);

  const decidir = async (p, accion) => {
    setDecidiendo(p.alumno_id);
    setAviso({ error: '', ok: '' });
    try {
      await api(`/facultades/ofertas/${id}/postulaciones/${p.alumno_id}/${accion}`, { metodo: 'POST' });
      setAviso({
        error: '',
        ok: accion === 'aprobar'
          ? `Postulación de ${p.nombre} ${p.apellido} aceptada: la empresa puede ver su perfil.`
          : `Postulación de ${p.nombre} ${p.apellido} rechazada: la empresa no ve su perfil.`,
      });
      recargar();
    } catch (e) {
      setAviso({ error: e.message, ok: '' });
    } finally {
      setDecidiendo(null);
    }
  };

  if (!o) return <><Volver onVolver={onVolver} texto={textoVolver} /><Aviso error={error} />{!error && <Cargando />}</>;
  const e = o.empresa;
  // Lo pago es la búsqueda (Ronda 87): el chip sale de esta oferta, no de la
  // cuenta de la empresa, igual que el backend parte las tablas de abajo.
  const premiumConTuFacultad = !!o.busqueda_paga && !e.restringida;
  // Una sola lista (2026-11-19): las aplicaciones de los dos tipos de par
  // juntas; los compatibles que no aplicaron y los que dijeron que no, aparte.
  const aplicaron = [
    ...o.postulaciones.map((p) => ({ ...p, postulacion: true })),
    ...o.aplican.filter((a) => a.que_paso).map((a) => ({ ...a, fecha_interes: a.fecha_interaccion })),
  ].sort((x, y) => momentoDe(y) - momentoDe(x));
  const compatiblesSinAplicar = o.aplican.filter((a) => !a.que_paso && a.estado_interaccion !== 'descartado');
  const noLesInteresa = o.aplican.filter((a) => a.estado_interaccion === 'descartado');
  const conRevision = o.postulaciones.length > 0;
  const egreso = o.fecha_egreso_tipo && o.fecha_egreso_referencia
    ? `${o.fecha_egreso_tipo === 'anterior' ? 'Anterior a' : 'Posterior a'} ${formatFechaDMA(o.fecha_egreso_referencia)}` : null;

  return (
    <>
      <Volver onVolver={onVolver} texto={textoVolver} />
      <div className="form-card">
        <EncabezadoDetalle
          imagen={e.logo_url} inicial={e.nombre} nombre={o.titulo}
          subtitulo={<Enlace irA={irA} seccion="empresas" ver={e.id}>{e.nombre}</Enlace>}
        >
          <span className={`admin-chip ${o.estado === 'activa' ? 'admin-chip-azul' : ''}`}>{ETIQUETA_ESTADO_OFERTA[o.estado]}</span>
          <span className={`admin-chip ${premiumConTuFacultad ? 'admin-chip-azul' : ''}`}>
            {!o.busqueda_paga ? 'Búsqueda gratis' : e.restringida ? 'Búsqueda paga, con acceso limitado' : 'Búsqueda paga'}
          </span>
        </EncabezadoDetalle>

        <PestanasInternas
          etiqueta="Secciones de la oferta"
          activa={pestana}
          onCambiar={setPestana}
          pestanas={[
            { id: 'rookees', texto: 'Tus rookees', cantidad: o.postulaciones.length + o.aplican.length },
            { id: 'oferta', texto: 'Oferta' },
          ]}
        />

        {pestana === 'oferta' && (<>
        <div className="detalle-seccion perfil-empresa-primera-seccion">
          <h3 className="detalle-seccion-titulo">1. Datos de la oferta</h3>
          <div className="perfil-grid">
            <Dato rotulo="Tipo de puesto">{etiquetaTipoPuesto(o.tipo_puesto)}</Dato>
            <Dato rotulo="Dirigida a">{etiquetaDirigidaA(o.dirigida_a)}</Dato>
            <Dato rotulo="Área">{o.area}</Dato>
            <Dato rotulo="Modalidad">{formatModalidadOferta(o)}</Dato>
            <Dato rotulo="Ubicación">{unirUbicacion(o.localidad_trabajo, o.provincia_trabajo)}</Dato>
            <Dato rotulo="Franja horaria">{FRANJA_LABELS[o.franja_horaria_trabajo]}</Dato>
            <Dato rotulo="Horario">{formatHoras(o)}</Dato>
            <Dato rotulo={etiquetaRemuneracion(o.tipo_puesto)}>{formatRemuneracion(o)}</Dato>
            <Dato rotulo="Vacantes">{o.vacantes_disponibles}</Dato>
            <Dato rotulo="Duración">{formatDuracion(o)}</Dato>
            <Dato rotulo="Fecha de inicio estimada">{o.fecha_inicio_estimada && formatFechaDMA(o.fecha_inicio_estimada)}</Dato>
            <Dato rotulo="Publicada el">{formatFechaDMA(o.fecha_publicacion)}</Dato>
          </div>
          <div className="perfil-item perfil-descripcion">
            <span className="perfil-label">Descripción</span>
            <p className="perfil-value facultad-texto-libre">{o.descripcion}</p>
          </div>
          {o.beneficios && (
            <div className="perfil-item perfil-descripcion">
              <span className="perfil-label">Beneficios</span>
              <p className="perfil-value facultad-texto-libre">{o.beneficios}</p>
            </div>
          )}
        </div>

        <div className="detalle-seccion">
          <h3 className="detalle-seccion-titulo">2. Requisitos del rookee</h3>
          <div className="perfil-grid">
            <Dato rotulo="Carreras aceptadas">{o.carreras.length > 0 && <ChipsCarreras carreras={o.carreras} />}</Dato>
            <Dato rotulo="Universidades aceptadas">{o.universidades.length ? o.universidades.join(' · ') : 'Cualquiera'}</Dato>
            <Dato rotulo="% mínimo de materias aprobadas">{o.porcentaje_minimo_materias != null && `${o.porcentaje_minimo_materias}%`}</Dato>
            <Dato rotulo="Promedio mínimo">{o.promedio_minimo}</Dato>
            <Dato rotulo="Año de carrera mínimo">{o.anio_carrera_minimo}</Dato>
            <Dato rotulo="Fecha de egreso">{egreso}</Dato>
            <Dato rotulo="Experiencia laboral previa">{EXPERIENCIA_LABELS[o.experiencia_laboral_deseada_modo]}</Dato>
            <Dato rotulo="Carta de presentación">
              {{ obligatoria: 'Obligatoria', optativa: 'Optativa', no_incluida: 'No se pide' }[o.carta_presentacion_modo]}
            </Dato>
          </div>
          {o.habilidades_deseadas && (
            <div className="perfil-item perfil-descripcion">
              <span className="perfil-label">Habilidades deseadas</span>
              <p className="perfil-value facultad-texto-libre">{o.habilidades_deseadas}</p>
            </div>
          )}
          {o.experiencia_laboral_deseada_detalle && (
            <div className="perfil-item perfil-descripcion">
              <span className="perfil-label">Experiencia buscada</span>
              <p className="perfil-value facultad-texto-libre">{o.experiencia_laboral_deseada_detalle}</p>
            </div>
          )}
          {o.prompt_perfil_buscado && (
            <div className="perfil-item perfil-descripcion">
              <span className="perfil-label">Perfil de rookee buscado</span>
              <p className="perfil-value facultad-texto-libre">{o.prompt_perfil_buscado}</p>
            </div>
          )}
        </div>

        </>)}

        {pestana === 'rookees' && (
        <div className="detalle-seccion facultad-detalle-rookees">
          <Aviso error={aviso.error} ok={aviso.ok} />
          {aplicaron.length === 0 && compatiblesSinAplicar.length === 0 && noLesInteresa.length === 0 ? (
            <p className="admin-vacio">
              {premiumConTuFacultad
                ? 'Ninguno de tus estudiantes y jóvenes profesionales cumple los requisitos de esta oferta.'
                : 'Ninguno de tus estudiantes y jóvenes profesionales aplicó a esta oferta todavía.'}
            </p>
          ) : (
            <>
              <Recorrido
                compatibles={o.busqueda_paga ? o.aplican.length : null}
                aplicaron={aplicaron.length}
                contactados={aplicaron.filter((r) => CONTACTADOS.includes(r.que_paso)).length}
                elegidos={aplicaron.filter((r) => r.que_paso === 'seleccionado').length}
                nota={o.mostrar_avance
                  ? 'Ves lo mismo que sabe cada rookee.'
                  : 'Ves lo mismo que sabe cada rookee. Esta búsqueda no les muestra el avance, así que tampoco ves si la empresa miró o preseleccionó a alguien.'}
              />

              <div className="facultad-lista-cabecera">
                <h4 className="facultad-detalle-subtitulo-tabla">Aplicaron ({aplicaron.length})</h4>
                {aplicaron.length > 1 && <span className="admin-celda-secundaria">Lo más reciente primero</span>}
              </div>
              {conRevision && (
                <p className="admin-celda-secundaria facultad-detalle-nota">
                  Si rechazás una aplicación, la empresa deja de ver ese perfil.
                </p>
              )}
              {aplicaron.length === 0 ? (
                <p className="admin-vacio">Todavía no aplicó ninguno.</p>
              ) : (
                <div className="admin-tabla-wrap">
                  <table className="admin-tabla">
                    <thead>
                      <tr>
                        <th>Rookee</th><th>Condición</th><th>Avance</th><th>Aplicó</th><th title="Lo mismo que sabe el rookee de su aplicación">Qué pasó</th>
                        {conRevision && <><th>Tu revisión</th><th /></>}
                      </tr>
                    </thead>
                    <tbody>
                      {aplicaron.map((r) => (
                        <tr key={r.alumno_id}>
                          <td>
                            <div className="admin-celda-principal"><Enlace irA={irA} seccion="estudiantes" ver={r.alumno_id}>{r.apellido}, {r.nombre}</Enlace></div>
                            <div className="admin-celda-secundaria">{r.carrera} · {etiquetaVerificacionPanel(r.verificacion, r.situacion, r.certificado_vencido, ETIQUETA_VERIF)}</div>
                            {(r.carta_presentacion || r.respuestas_preguntas?.length > 0) && (
                              <CartaYRespuestas carta={r.carta_presentacion} respuestas={r.respuestas_preguntas} className="admin-celda-secundaria" />
                            )}
                          </td>
                          <CeldasCondicion a={r} />
                          <td>{formatFechaDMA(r.fecha_interes)}</td>
                          <td><QuePaso valor={r.que_paso} fecha={r.que_paso_fecha} /></td>
                          {conRevision && (
                            r.postulacion ? (
                              <>
                                <td><TuRevision p={r} /></td>
                                <td className="admin-acciones">
                                  {!r.la_revisa_otra_facultad && (
                                    <>
                                      {r.estado_mediacion !== 'aprobada' && (
                                        <button type="button" className="btn-primario btn-chico" disabled={decidiendo === r.alumno_id} onClick={() => decidir(r, 'aprobar')}>Aceptar</button>
                                      )}
                                      {r.estado_mediacion !== 'rechazada' && (
                                        <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" disabled={decidiendo === r.alumno_id} onClick={() => decidir(r, 'rechazar')}>Rechazar</button>
                                      )}
                                    </>
                                  )}
                                </td>
                              </>
                            ) : <><td className="admin-celda-secundaria">—</td><td /></>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {compatiblesSinAplicar.length > 0 && (
                <>
                  <button
                    type="button" className="facultad-plegable" aria-expanded={verCompatibles}
                    onClick={() => setVerCompatibles((v) => !v)}
                  >
                    <span>
                      <strong>{compatiblesSinAplicar.length === 1 ? '1 compatible que todavía no aplicó' : `${compatiblesSinAplicar.length} compatibles que todavía no aplicaron`}</strong>
                      {' '}· la empresa los ve en su lista, pero no hay nada que seguir
                    </span>
                    <span className="facultad-plegable-accion">{verCompatibles ? 'Ocultar' : 'Mostrar'}</span>
                  </button>
                  <Plegable abierto={verCompatibles} interiorClassName="admin-tabla-wrap">
                      <table className="admin-tabla">
                        <thead><tr><th>Rookee</th><th>Condición</th><th>Avance</th><th>Verificación</th></tr></thead>
                        <tbody>
                          {compatiblesSinAplicar.map((a) => (
                            <tr key={a.alumno_id}>
                              <td>
                                <div className="admin-celda-principal"><Enlace irA={irA} seccion="estudiantes" ver={a.alumno_id}>{a.apellido}, {a.nombre}</Enlace></div>
                                <div className="admin-celda-secundaria">{a.carrera}</div>
                              </td>
                              <CeldasCondicion a={a} />
                              <td><span className={`admin-chip ${esVerificado(a.verificacion) ? 'admin-chip-azul' : ''}`}>{etiquetaVerificacionPanel(a.verificacion, a.situacion, a.certificado_vencido, ETIQUETA_VERIF)}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </Plegable>
                </>
              )}

              {noLesInteresa.length > 0 && (
                <div className="facultad-no-interesa">
                  <h4 className="facultad-detalle-subtitulo-tabla">Dijeron que no les interesa ({noLesInteresa.length})</h4>
                  {noLesInteresa.map((a) => (
                    <div key={a.alumno_id} className="facultad-no-interesa-fila">
                      <span><Enlace irA={irA} seccion="estudiantes" ver={a.alumno_id}>{a.apellido}, {a.nombre}</Enlace> · {a.carrera}</span>
                      <span>{formatFechaDMA(a.fecha_interaccion)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        )}
      </div>
    </>
  );
}

// --- Panel -------------------------------------------------------------

// Carta de presentación y respuestas a las preguntas de la empresa (Ronda 94),
// plegadas en la celda de una postulación.
function CartaYRespuestas({ carta, respuestas, className }) {
  const hayRespuestas = respuestas?.length > 0;
  const resumen = carta && hayRespuestas ? 'Ver carta y respuestas' : carta ? 'Ver carta' : 'Ver respuestas';
  return (
    <details className={className}>
      <summary>{resumen}</summary>
      {hayRespuestas && <RespuestasRookee respuestas={respuestas} sinRespuesta="Aplicó antes de que la empresa sumara esta pregunta." />}
      {carta && <p className="facultad-carta">{carta}</p>}
    </details>
  );
}

export default function PanelFacultad() {
  const [cuenta, setCuenta] = useState(null);
  const [errorCuenta, setErrorCuenta] = useState('');
  // `?seccion=verificacion` (la sección vieja) cae en Estudiantes filtrado.
  // `&ver=<id>` (2026-10-29) abre el perfil/detalle dentro de Estudiantes,
  // Ofertas o Empresas.
  const leerUrl = () => {
    const params = new URLSearchParams(window.location.search);
    let s = params.get('seccion');
    let v = params.get('verificacion') || '';
    if (s === 'verificacion') { s = 'estudiantes'; v = 'pendiente_revision'; }
    // `resumen` era la portada vieja (antes del 2026-11-09).
    if (s === 'resumen') s = 'inicio';
    return {
      seccion: SECCIONES.some((x) => x.id === s) ? s : 'inicio', verificacion: v, ver: params.get('ver') || '',
      tipo: params.get('tipo') || '',
    };
  };
  const [{ seccion, verificacion: verifInicial, ver, tipo }, setNav] = useState(leerUrl);
  const [perfil, setPerfil] = useState('');
  const filtroPerfil = { perfil, onPerfil: setPerfil };

  const cargarCuenta = useCallback(() => {
    api('/facultades/mi-cuenta').then(setCuenta).catch((e) => setErrorCuenta(e.message));
  }, []);
  useEffect(() => { cargarCuenta(); }, [cargarCuenta]);

  const irA = (id, { verificacion = '', ver: verId = '', tipo: tipoRevision = '' } = {}) => {
    setNav({ seccion: id, verificacion, ver: String(verId), tipo: tipoRevision });
    const extra = `${verificacion ? `&verificacion=${verificacion}` : ''}${verId ? `&ver=${verId}` : ''}${tipoRevision ? `&tipo=${tipoRevision}` : ''}`;
    // `desde`: la pantalla de la que se sale, para el texto de "Volver".
    window.history.pushState({ panelFacultad: true, desde: seccion, desdeVer: !!ver }, '', `/panel-facultad?seccion=${id}${extra}`);
    window.scrollTo(0, 0);
  };
  // "Volver" de un perfil/detalle: a la pantalla anterior si se llegó desde el
  // panel, o a la lista de la sección si se abrió la URL directo.
  const volver = () => {
    if (window.history.state && window.history.state.panelFacultad) window.history.back();
    else irA(seccion);
  };
  // Con cambios sin guardar (Perfil de la facultad), pregunta antes.
  useAtrasConGuardia(() => setNav(leerUrl()));

  // "Volver a …" (2026-11-07): a la pantalla de la que se llegó, o a la lista
  // de la sección si se abrió el link directo.
  const estadoHistorial = window.history.state || {};
  const DETALLE_DE = { estudiantes: 'Volver al perfil', ofertas: 'Volver a la oferta', empresas: 'Volver a la empresa' };
  const nombreSeccion = (id) => { const x = SECCIONES.find((sec) => sec.id === id); return x ? (x.menu || x.titulo) : ''; };
  const textoVolver = estadoHistorial.panelFacultad && estadoHistorial.desde
    ? (estadoHistorial.desdeVer ? DETALLE_DE[estadoHistorial.desde] : `Volver a ${nombreSeccion(estadoHistorial.desde)}`) || 'Volver'
    : `Volver a ${nombreSeccion(seccion)}`;

  const salir = () => { limpiarSesion(); window.location.href = '/ingresar'; };
  const menuLateral = useMenuLateral();
  const aprobada = !!(cuenta && cuenta.aprobada);
  // Sin aprobar solo hay Inicio (que explica en qué está), el perfil y Notificaciones.
  const secciones = (aprobada ? SECCIONES : SECCIONES.filter((s) => s.id === 'inicio')).filter((s) => !s.oculta);
  const activa = aprobada || ['inicio', 'cuenta', 'notificaciones'].includes(seccion) ? seccion : 'inicio';
  const sinTitulo = activa === 'inicio' || activa === 'revisar';
  const actual = SECCIONES.find((s) => s.id === activa);

  return (
    // `panel-marca`: acentos de color de marca (marca.css), igual que los otros paneles.
    <div className="panel-container panel-container-empresa panel-marca">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="if-home" viewBox="0 0 24 24"><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" /><path d="M10 20v-6h4v6" /></symbol>
        <symbol id="if-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></symbol>
        <symbol id="if-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="if-check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></symbol>
        <symbol id="if-pencil" viewBox="0 0 24 24"><path d="M4 16.5V20h3.5L18.5 9 15 5.5 4 16.5Z" /><path d="M13 7.5 16.5 11" /></symbol>
        <symbol id="if-building" viewBox="0 0 24 24"><path d="M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16" /><path d="M15 9h3a1 1 0 0 1 1 1v11" /><path d="M3 21h18" /><path d="M8.5 8h3M8.5 11.5h3M8.5 15h3" /></symbol>
        <symbol id="if-arrow-left" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></symbol>
        {/* i-doc / i-paperclip: los usa PerfilEstudianteSecciones.js (CV y certificados). */}
        <symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="i-paperclip" viewBox="0 0 24 24"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></symbol>
        <symbol id="if-star" viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" /></symbol>
        <symbol id="if-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></symbol>
        <symbol id="if-heart" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /></symbol>
        <symbol id="if-chat" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z" /></symbol>
        <symbol id="if-chart" viewBox="0 0 24 24"><path d="M4 20h16" /><path d="M7 16v-5M12 16V6M17 16v-8" /></symbol>
        <symbol id="if-school" viewBox="0 0 24 24"><path d="M2 9.5 12 4l10 5.5-10 5.5L2 9.5Z" /><path d="M6 12v4.5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5V12" /><path d="M22 9.5V15" /></symbol>
      </svg>
      <div className="app-shell">
        <header className="app-topbar">
          <button type="button" className="app-topbar-logo app-topbar-logo-btn" aria-label="Ir al inicio" data-salida data-actual={activa === 'inicio' ? '' : undefined} onClick={() => irA('inicio')}>
            <LogoRookee variante="color" className="marca-logo-topbar" chico />
          </button>
          <div className="app-topbar-right">
            <BotonAyuda />
            <CampanaAvisos rutaAjustes="/panel-facultad?seccion=notificaciones" />
            <SelectorTema />
            {cuenta && (
              <button type="button" className="app-topbar-user-btn" data-actual={activa === 'cuenta' ? '' : undefined} onClick={() => irA('cuenta')}>
                {cuenta.logo_url ? (
                  <img src={`${API_URL}${cuenta.logo_url}`} alt="" className="app-topbar-avatar-img app-topbar-avatar-logo" />
                ) : (
                  <span className="app-topbar-avatar">{(cuenta.sigla || cuenta.nombre || '?').charAt(0).toUpperCase()}</span>
                )}
                <span className="sidebar-user">{cuenta.nombre}</span>
              </button>
            )}
          </div>
        </header>
        <div className="panel-body">
          <MenuLateral menu={menuLateral} onSalir={salir}>
              {secciones.map((s) => (
                <button
                  key={s.id} type="button"
                  className={`sidebar-item ${activa === s.id ? 'active' : ''}`}
                  onClick={() => irA(s.id)}
                >
                  <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href={`#${s.icono}`} /></svg></span>
                  <span className="sidebar-item-texto">{s.menu || s.titulo}</span>
                </button>
              ))}
          </MenuLateral>
          <div className="panel-main-area">
            <div className="panel-content">
              {!sinTitulo && <div className="section-header"><h2>{actual.titulo}</h2></div>}
              {errorCuenta && <Aviso error={errorCuenta} />}
              {/* Mientras llega la cuenta la pantalla quedaba en blanco (2026-11-24). */}
              {!cuenta && !errorCuenta && <Cargando />}
              {cuenta && !aprobada && activa === 'cuenta' && (
                <div className="admin-aviso admin-aviso-ok">
                  Tu cuenta está pendiente de aprobación: cuando la aprobemos vas a ver a tus rookees.
                </div>
              )}
              {cuenta && activa === 'inicio' && <InicioFacultad key={cuenta.aprobada ? 'aprobada' : 'pendiente'} cuenta={cuenta} irA={irA} />}
              {cuenta && activa === 'revisar' && (
                <ModoRevisionFacultad key={tipo} tipo={tipo === 'documentos' ? 'documentos' : 'postulaciones'} irA={irA} onSalir={() => irA('inicio')} />
              )}
              {cuenta && activa === 'estadisticas' && <Estadisticas irA={irA} {...filtroPerfil} />}
              {cuenta && activa === 'estudiantes' && (ver
                ? <PerfilEstudianteFacultad key={ver} id={ver} irA={irA} onVolver={volver} textoVolver={textoVolver} />
                : <ListaEstudiantes key={verifInicial} verificacionInicial={verifInicial} irA={irA} {...filtroPerfil} />)}
              {cuenta && activa === 'ofertas' && (ver
                ? <DetalleOfertaFacultad key={ver} id={ver} irA={irA} onVolver={volver} textoVolver={textoVolver} />
                : <ListaOfertas irA={irA} {...filtroPerfil} />)}
              {cuenta && activa === 'postulaciones' && <ListaPostulaciones cuenta={cuenta} irA={irA} {...filtroPerfil} />}
              {cuenta && activa === 'empresas' && (ver
                ? <PerfilEmpresaFacultad key={ver} id={ver} irA={irA} onVolver={volver} textoVolver={textoVolver} />
                : <ListaEmpresas irA={irA} />)}
              {cuenta && activa === 'cuenta' && (
                <PerfilFacultad key={cuenta.id} cuenta={cuenta} onGuardada={cargarCuenta} onCuentaCambiada={setCuenta} irA={irA} />
              )}
              {activa === 'notificaciones' && <AjustesAvisos />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
