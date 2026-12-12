import React, { useCallback, useEffect, useState } from 'react';
import { etiquetaVerificacionPanel } from './verificacion';
import SelectorTema from './SelectorTema';
import AjustesAvisos from './AjustesAvisos';
import CampanaAvisos from './CampanaAvisos';
import Cargando from './Cargando';
import EstadisticasAdmin from './EstadisticasAdmin';
import EstadoSistemaAdmin from './EstadoSistemaAdmin';
import ComentariosAdmin from './ComentariosAdmin';
import { useInvitaciones, ListaInvitaciones } from './InvitacionesFacultad';
import LogoRookee from './LogoRookee';
import MenuLateral, { useMenuLateral } from './MenuLateral';
import { limpiarSesion } from './sessionGuard';
import { useAtrasConGuardia } from './salidaSinGuardar';
import './PanelEmpresa.css';
import './PanelAdmin.css';
import { api, Aviso, Paginacion, useListaPaginada, Buscador } from './panelComun';
import { formatFechaDMA } from './formatoFecha';
import { TIPOS_DOCUMENTO } from './situacion';
import { unirUbicacion } from './ubicacion';
import PerfilCuentaAdmin from './PerfilCuentaAdmin';
import ReporteAdmin from './ReporteAdmin';
import InicioAdmin from './InicioAdmin';
import ModoRevisionAdmin from './ModoRevisionAdmin';
import MenuPuntos from './MenuPuntos';
import { formatoPesos } from './planBusqueda';
import {
  ETIQUETA_ESTADO_OFERTA, useConfirmar, opcionesCuenta, ChipPapelera, opcionesOferta, textoPedido, precioPedido,
  confirmacionAprobarFacultad, EnlaceCuenta, confirmacionRechazarEmpresa, abrirDocumentoEmpresa,
} from './adminAcciones';

// Panel de administración (2026-09-25). Tercer panel de la plataforma, solo
// para administradores (tabla `administradores`, login en /admin, MFA
// obligatorio). Reusa el esqueleto de layout de PanelEmpresa.css
// (app-shell / app-topbar / sidebar / panel-content) y los botones
// .btn-primario / .btn-secundario-outline; las clases propias van con prefijo
// `admin-` para no colisionar con los otros paneles (CRA junta todo el CSS).
// Reemplazó al viejo `/admin/panel` (HTML servido por el backend).

const SECCIONES = [
  // Inicio con lo pendiente y modo revisión (2026-11-19); las métricas que
  // eran el "Resumen" pasaron a Estadísticas.
  { id: 'inicio', titulo: 'Inicio', icono: 'ia-home' },
  { id: 'estudiantes', titulo: 'Rookees', icono: 'ia-user' },
  { id: 'empresas', titulo: 'Empresas', icono: 'ia-building' },
  { id: 'facultades', titulo: 'Facultades', icono: 'ia-school' },
  { id: 'ofertas', titulo: 'Ofertas', icono: 'ia-doc' },
  { id: 'reportes', titulo: 'Reportes', icono: 'ia-alert' },
  { id: 'comentarios', titulo: 'Comentarios', icono: 'ia-comentario' },
  { id: 'verificaciones', titulo: 'Verificaciones', icono: 'ia-check' },
  { id: 'planes', titulo: 'Búsquedas pagas', icono: 'ia-pago' },
  { id: 'estadisticas', titulo: 'Estadísticas', icono: 'ia-chart' },
  { id: 'plantillas', titulo: 'Plantillas del CV', icono: 'ia-palette' },
  { id: 'sistema', titulo: 'Estado del sistema', icono: 'ia-pulso' },
  { id: 'revisar', titulo: 'Revisar', icono: 'ia-check', oculta: true },
  // Sin ítem en el menú (`oculta`): se llega desde la campanita (Ronda 70).
  { id: 'notificaciones', titulo: 'Notificaciones', icono: 'ia-check', oculta: true },
];

const ETIQUETA_VERIF_ESTUDIANTE = {
  sin_verificar: 'Sin certificado', verificado_automatico: 'Verificado (automático)',
  pendiente_revision: 'Pendiente de revisión', verificado_manual: 'Verificado (manual)',
};
const ETIQUETA_VERIF_EMPRESA = {
  sin_verificar: 'Sin verificar', verificado_automatico: 'Verificada (automático)',
  pendiente_revision: 'Pendiente de revisión', rechazado: 'Rechazada', verificado_manual: 'Verificada (manual)',
};

// --- Estudiantes y empresas ------------------------------------------------

function ListaUsuarios({ tipo, onVer, version }) {
  const esEstudiante = tipo === 'estudiantes';
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada(`/admin/${tipo}`, { q, estado });
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [modal, pedir] = useConfirmar((ok) => { setAviso({ error: '', ok }); recargar(); });

  const pedirAccion = (conf) => { setAviso({ error: '', ok: '' }); pedir(conf); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (version) recargar(); }, [version]);

  return (
    <>
      {modal}
      <div className="admin-filtros">
        <Buscador valor={q} onCambiar={setQ} placeholder={esEstudiante ? 'Buscar por nombre, email, universidad o carrera' : 'Buscar por razón social, email o CUIT'} />
        <select className="admin-input" aria-label="Estado de la cuenta" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">{esEstudiante ? 'Todos' : 'Todas'}</option>
          <option value="suspendidas">{esEstudiante ? 'Suspendidos' : 'Suspendidas'}</option>
          <option value="papelera">En la papelera</option>
        </select>
      </div>
      <Aviso error={error || aviso.error} ok={aviso.ok} />
      <div className="admin-tabla-wrap">
        <table className="admin-tabla admin-tabla-compacta">
          <thead>
            <tr>
              <th>{esEstudiante ? 'Rookee' : 'Empresa'}</th>
              <th>{esEstudiante ? 'Universidad / carrera' : 'CUIT / industria'}</th>
              <th>Estado</th>
              <th>Alta</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {datos.items.map((u) => (
              <tr key={u.id} className={u.suspendido ? 'admin-fila-suspendida' : ''}>
                <td>
                  <div className="admin-celda-principal">{esEstudiante ? u.nombre : (u.nombre_comercial || u.razon_social)}</div>
                  <div className="admin-celda-secundaria">{u.email}</div>
                </td>
                <td className="compacta-linea compacta-tenue">
                  {esEstudiante ? (
                    <><div>{u.universidad}</div><div className="admin-celda-secundaria">{u.carrera}</div></>
                  ) : (
                    <><div>{u.cuit}</div><div className="admin-celda-secundaria">{u.industria || '—'} · {u.ofertas} oferta{u.ofertas === 1 ? '' : 's'}</div></>
                  )}
                </td>
                <td>
                  {u.suspendido && <span className="admin-chip admin-chip-rojo">Suspendid{esEstudiante ? 'o' : 'a'}</span>}
                  <ChipPapelera c={u} />
                  {esEstudiante ? (
                    <>
                      {!u.email_verificado && <span className="admin-chip">Email sin verificar</span>}
                      <span className="admin-chip">{etiquetaVerificacionPanel(u.verificacion_estudiante, u.situacion, u.certificado_vencido, ETIQUETA_VERIF_ESTUDIANTE)}</span>
                    </>
                  ) : (
                    <span className={`admin-chip ${u.verificada ? 'admin-chip-azul' : ''}`}>{ETIQUETA_VERIF_EMPRESA[u.verificacion_empresa] || '—'}</span>
                  )}
                </td>
                <td className="compacta-ocultar">{formatFechaDMA(u.fecha_registro)}</td>
                <td className="admin-acciones">
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => onVer(u.id)}>Ver perfil</button>
                  <MenuPuntos opciones={opcionesCuenta(u, {
                    ruta: `/admin/${tipo}`, nombre: esEstudiante ? u.nombre : (u.nombre_comercial || u.razon_social), pedir: pedirAccion,
                  })} />
                </td>
              </tr>
            ))}
            {!cargando && datos.items.length === 0 && (
              <tr><td colSpan={5} className="admin-vacio">No hay resultados.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Facultades ------------------------------------------------------------

function Facultades({ onVer, version }) {
  const [q, setQ] = useState('');
  // Todas por defecto: el backend ya pone primero las pendientes de aprobación.
  const [estado, setEstado] = useState('');
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada('/admin/facultades', { q, estado });
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [modal, pedir] = useConfirmar((ok) => { setAviso({ error: '', ok }); recargar(); });
  const invitaciones = useInvitaciones({ onAviso: setAviso });

  const pedirAccion = (conf) => { setAviso({ error: '', ok: '' }); pedir(conf); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (version) { recargar(); invitaciones.cargar(); } }, [version]);
  return (
    <>
      {modal}
      {invitaciones.modal}
      <div className="admin-filtros">
        <Buscador valor={q} onCambiar={setQ} placeholder="Buscar por nombre, email o universidad" />
        <select className="admin-input" aria-label="Estado de la cuenta" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todas</option>
          <option value="pendientes">Pendientes de aprobación</option>
          <option value="suspendidas">Suspendidas</option>
          <option value="papelera">En la papelera</option>
        </select>
        {invitaciones.boton}
      </div>
      <Aviso error={error || aviso.error} ok={aviso.ok} />
      <div className="admin-tabla-wrap">
        <table className="admin-tabla admin-tabla-compacta">
          <thead>
            <tr><th>Facultad</th><th>Universidad y carreras</th><th>Estado</th><th>Alta</th><th /></tr>
          </thead>
          <tbody>
            {datos.items.map((f) => (
              <tr key={f.id} className={f.suspendido ? 'admin-fila-suspendida' : ''}>
                <td>
                  <div className="admin-celda-principal">{f.nombre}{f.sigla ? ` (${f.sigla})` : ''}</div>
                  <div className="admin-celda-secundaria">{f.email}</div>
                </td>
                <td className="compacta-linea compacta-tenue">
                  <div>{f.universidad}</div>
                  <div className="admin-celda-secundaria">{f.todas_las_carreras ? 'Todas las carreras' : f.carreras.join(' · ')}</div>
                </td>
                <td>
                  <span className={`admin-chip ${f.aprobada ? 'admin-chip-azul' : ''}`}>{f.aprobada ? 'Aprobada' : 'Pendiente'}</span>
                  <span className={`admin-chip ${f.dominio_institucional ? 'admin-chip-azul' : ''}`}>{f.dominio_institucional ? 'Email institucional' : 'Email no institucional'}</span>
                  {f.cuit_afip_valido === false && <span className="admin-chip admin-chip-rojo">CUIT inválido</span>}
                  {f.cuit_afip_valido === true && (
                    <span className={`admin-chip ${f.cuit_coincide_universidad ? 'admin-chip-azul' : 'admin-chip-rojo'}`}>
                      {f.cuit_coincide_universidad ? 'CUIT de la universidad' : 'CUIT de otra entidad'}
                    </span>
                  )}
                  {f.suspendido && <span className="admin-chip admin-chip-rojo">Suspendida</span>}
                  <ChipPapelera c={f} />
                </td>
                <td className="compacta-ocultar">{formatFechaDMA(f.fecha_registro)}</td>
                <td className="admin-acciones">
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => onVer(f.id)}>Ver perfil</button>
                  {!f.aprobada && <button type="button" className="btn-primario btn-chico" onClick={() => pedirAccion(confirmacionAprobarFacultad(f))}>Aprobar</button>}
                  <MenuPuntos opciones={opcionesCuenta(f, { ruta: '/admin/facultades', nombre: f.nombre, pedir: pedirAccion })} />
                </td>
              </tr>
            ))}
            {!cargando && datos.items.length === 0 && (
              <tr><td colSpan={5} className="admin-vacio">No hay facultades{estado ? ' con ese estado' : ''}.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
      <ListaInvitaciones lista={invitaciones.lista} onVer={onVer} onAviso={setAviso} recargar={invitaciones.cargar} />
    </>
  );
}

// --- Ofertas ---------------------------------------------------------------

function ListaOfertas({ onVerCuenta }) {
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada('/admin/ofertas', { q, estado });
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [modal, pedir] = useConfirmar((ok) => { setAviso({ error: '', ok }); recargar(); });

  const pedirAccion = (conf) => { setAviso({ error: '', ok: '' }); pedir(conf); };

  return (
    <>
      {modal}
      <div className="admin-filtros">
        <Buscador valor={q} onCambiar={setQ} placeholder="Buscar por título o empresa" />
        <select className="admin-input" aria-label="Estado de la oferta" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(ETIQUETA_ESTADO_OFERTA).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </div>
      <Aviso error={error || aviso.error} ok={aviso.ok} />
      <div className="admin-tabla-wrap">
        <table className="admin-tabla admin-tabla-compacta">
          <thead>
            <tr><th>Oferta</th><th>Empresa</th><th>Ubicación</th><th>Estado</th><th>Publicada</th><th /></tr>
          </thead>
          <tbody>
            {datos.items.map((o) => (
              <tr key={o.id}>
                <td>
                  <div className="admin-celda-principal">{o.titulo}</div>
                  <div className="admin-celda-secundaria admin-recorte">{o.descripcion}</div>
                </td>
                <td><EnlaceCuenta seccion="empresas" id={o.empresa_id} onVerCuenta={onVerCuenta}>{o.empresa}</EnlaceCuenta></td>
                <td className="compacta-tenue">{unirUbicacion(o.localidad, o.provincia)}</td>
                <td><span className={`admin-chip ${o.estado === 'activa' ? 'admin-chip-azul' : ''}`}>{ETIQUETA_ESTADO_OFERTA[o.estado]}</span></td>
                <td className="compacta-rotulo">{formatFechaDMA(o.fecha_publicacion)}</td>
                <td className="admin-acciones">
                  {o.estado !== 'activa' && o.no_reactivable && <span className="admin-celda-secundaria admin-acciones-nota">{o.no_reactivable}</span>}
                  <MenuPuntos opciones={opcionesOferta(o, pedirAccion)} />
                </td>
              </tr>
            ))}
            {!cargando && datos.items.length === 0 && (
              <tr><td colSpan={6} className="admin-vacio">No hay resultados.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Reportes --------------------------------------------------------------

function Reportes({ onVerCuenta }) {
  const [resueltos, setResueltos] = useState(false);
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada('/admin/reportes', { resueltos });
  return (
    <>
      <div className="admin-filtros">
        <button type="button" className={`btn-secundario-outline btn-chico ${!resueltos ? 'btn-activo' : ''}`} onClick={() => setResueltos(false)}>Pendientes</button>
        <button type="button" className={`btn-secundario-outline btn-chico ${resueltos ? 'btn-activo' : ''}`} onClick={() => setResueltos(true)}>Resueltos</button>
      </div>
      <Aviso error={error} />
      {datos.items.map((r) => <ReporteAdmin key={r.id} r={r} onCambio={recargar} onVerCuenta={onVerCuenta} />)}
      {!cargando && datos.items.length === 0 && <p className="admin-vacio">No hay reportes {resueltos ? 'resueltos' : 'pendientes'}.</p>}
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}

// --- Verificaciones --------------------------------------------------------

const SI_NO = (v) => (v === null || v === undefined ? '—' : v ? 'Sí' : 'No');

function Verificaciones({ onVerCuenta }) {
  const [constancias, setConstancias] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [aviso, setAviso] = useState({ error: '', ok: '' });

  const cargar = useCallback(async () => {
    try {
      const [c, e] = await Promise.all([
        api('/admin/constancias-pendientes'), api('/admin/empresas-pendientes-verificacion'),
      ]);
      setConstancias(c); setEmpresas(e);
    } catch (err) {
      setAviso({ error: err.message, ok: '' });
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const hacer = async (ruta, ok) => {
    setAviso({ error: '', ok: '' });
    try { await api(ruta, { metodo: 'POST' }); setAviso({ error: '', ok }); cargar(); }
    catch (err) { setAviso({ error: err.message, ok: '' }); }
  };
  const [modal, pedir] = useConfirmar((ok) => { setAviso({ error: '', ok }); cargar(); });
  const rechazar = (c) => {
    setAviso({ error: '', ok: '' });
    pedir({
      titulo: `Rechazar el documento de ${c.alumno_nombre}`, textoConfirmar: 'Rechazar', peligro: true, motivo: 'obligatorio',
      ayudaMotivo: 'Se lo mandamos al rookee: decile qué tiene que subir (ej.: "La constancia es de 2023, subí una de este año").',
      texto: <p>Vuelve a quedar sin certificado y puede subir otro documento desde Mi Perfil.</p>,
      ejecutar: (m) => api(`/admin/alumnos/${c.alumno_id}/rechazar-documento`, { metodo: 'POST', cuerpo: { motivo: m } }),
      ok: 'Documento rechazado. Le avisamos al rookee.',
    });
  };
  const verConstancia = async (c) => {
    try {
      const blob = await api(`/admin/constancias/${c.constancia_id}/ver`, { blob: true });
      window.open(URL.createObjectURL(blob), '_blank');
    } catch (err) {
      setAviso({ error: err.message, ok: '' });
    }
  };

  return (
    <>
      {modal}
      <Aviso error={aviso.error} ok={aviso.ok} />
      {/* Ronda 65: también títulos/analíticos de graduados. Llegan acá solo
          los que la pre-revisión con IA no pudo aprobar, con el motivo. */}
      <h3 className="admin-subtitulo">Constancias y títulos para revisar ({constancias.length})</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Rookee</th><th>Documento</th><th>Subida</th><th /></tr></thead>
          <tbody>
            {constancias.map((c) => (
              <tr key={c.constancia_id}>
                <td>
                  <div className="admin-celda-principal"><EnlaceCuenta seccion="estudiantes" id={c.alumno_id} onVerCuenta={onVerCuenta}>{c.alumno_nombre}</EnlaceCuenta></div>
                  <div className="admin-celda-secundaria">{c.alumno_email}</div>
                  <div className="admin-celda-secundaria">
                    {[c.carrera, c.universidad, c.situacion === 'graduado' ? 'Profesional' : 'Estudiante'].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td>
                  <div>{TIPOS_DOCUMENTO[c.tipo_documento] || 'Constancia'} · {c.nombre_original}</div>
                  {c.revision_ia_detalle && <div className="admin-celda-secundaria admin-detalle-ia">Revisión automática: {c.revision_ia_detalle}</div>}
                </td>
                <td>{formatFechaDMA(c.fecha_subida)}</td>
                <td className="admin-acciones">
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => verConstancia(c)}>Ver</button>
                  <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={() => rechazar(c)}>Rechazar</button>
                  <button type="button" className="btn-primario btn-chico" onClick={() => hacer(`/admin/alumnos/${c.alumno_id}/verificar-estudiante`, 'Rookee verificado.')}>Aprobar</button>
                </td>
              </tr>
            ))}
            {constancias.length === 0 && <tr><td colSpan={4} className="admin-vacio">No hay documentos pendientes.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 className="admin-subtitulo">Empresas pendientes o rechazadas ({empresas.length})</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Empresa</th><th>Estado</th><th>CUIT válido</th><th>Razón social coincide</th><th>Email del dominio</th><th>Motivo</th><th /></tr></thead>
          <tbody>
            {empresas.map((e) => (
              <tr key={e.empresa_id}>
                <td>
                  <div className="admin-celda-principal"><EnlaceCuenta seccion="empresas" id={e.empresa_id} onVerCuenta={onVerCuenta}>{e.razon_social}</EnlaceCuenta></div>
                  <div className="admin-celda-secundaria">{e.email} · {e.cuit}</div>
                  <div className="admin-celda-secundaria">{e.sitio_web || 'Sin sitio web'}</div>
                </td>
                <td><span className={`admin-chip ${e.estado_verificacion_empresa === 'rechazado' ? 'admin-chip-rojo' : ''}`}>{ETIQUETA_VERIF_EMPRESA[e.estado_verificacion_empresa]}</span></td>
                <td>{SI_NO(e.verificacion_cuit_valido)}</td>
                <td>{SI_NO(e.verificacion_cuit_razon_social_coincide)}{e.verificacion_cuit_razon_social_afip && <div className="admin-celda-secundaria">AFIP: {e.verificacion_cuit_razon_social_afip}</div>}</td>
                <td>{e.email_dominio || (e.verificacion_dominio_email_coincide === null ? 'Sin sitio web' : 'No')}</td>
                <td className="admin-celda-secundaria">{e.verificacion_motivo || '—'}</td>
                <td className="admin-acciones">
                  {e.documento_id && (
                    <button type="button" className="btn-secundario-outline btn-chico" onClick={() => abrirDocumentoEmpresa(e.empresa_id, e.documento_id).catch((err) => setAviso({ error: err.message, ok: '' }))}>Ver constancia</button>
                  )}
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => hacer(`/admin/empresas/${e.empresa_id}/reverificar`, 'Verificación recalculada.')}>Reintentar</button>
                  {!e.rechazo_admin && (
                    <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={() => { setAviso({ error: '', ok: '' }); pedir(confirmacionRechazarEmpresa({ id: e.empresa_id, nombre: e.razon_social })); }}>Rechazar</button>
                  )}
                  <button type="button" className="btn-primario btn-chico" onClick={() => hacer(`/admin/empresas/${e.empresa_id}/verificar-manual`, 'Empresa verificada.')}>Verificar</button>
                </td>
              </tr>
            ))}
            {empresas.length === 0 && <tr><td colSpan={7} className="admin-vacio">No hay empresas pendientes.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// --- Búsquedas pagas (Ronda 87) ----------------------------------------------
// Mientras no haya pago online: la empresa pide, se cobra por fuera
// (transferencia y factura) y acá se activa. Ver app/routers/admin_panel.py.

function BusquedasPagas({ onVerCuenta }) {
  const [datos, setDatos] = useState(null);
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [modal, pedir] = useConfirmar((ok) => { setAviso({ error: '', ok }); cargar(); });

  const activar = (p) => {
    const precio = precioPedido(p);
    setAviso({ error: '', ok: '' });
    pedir({
      titulo: `Activar el pedido de ${p.empresa}`, textoConfirmar: 'Ya cobré, activar',
      texto: (
        <>
          <p><strong>{textoPedido(p)}</strong>{p.oferta ? ` · ${p.oferta}` : ''}</p>
          {precio !== null && <p>Precio de lista: <strong>{formatoPesos(precio)} + IVA</strong>.</p>}
          <p>Activalo solo si ya cobraste. Se activa en el momento y le avisamos a la empresa.</p>
        </>
      ),
      ejecutar: () => api(`/admin/pedidos-plan/${p.id}/aprobar`, { metodo: 'POST' }),
      ok: 'Pedido activado. Le avisamos a la empresa.',
    });
  };
  const rechazar = (p) => {
    setAviso({ error: '', ok: '' });
    pedir({
      titulo: `Rechazar el pedido de ${p.empresa}`, textoConfirmar: 'Rechazar', peligro: true, motivo: 'opcional',
      ayudaMotivo: 'Se lo mandamos a la empresa junto con "No pudimos activar tu pedido".',
      texto: <p>{p.oferta ? `"${p.oferta}" queda sin publicar como paga. ` : ''}La empresa puede volver a pedirlo cuando quiera.</p>,
      ejecutar: (m) => api(`/admin/pedidos-plan/${p.id}/rechazar`, { metodo: 'POST', cuerpo: { motivo: m } }),
      ok: 'Pedido rechazado. Le avisamos a la empresa.',
    });
  };

  const cargar = useCallback(async () => {
    try { setDatos(await api('/admin/planes')); }
    catch (err) { setAviso({ error: err.message, ok: '' }); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  if (!datos) return <><Aviso error={aviso.error} ok={aviso.ok} />{!aviso.error && <Cargando texto="Cargando pedidos" />}</>;
  return (
    <>
      {modal}
      <Aviso error={aviso.error} ok={aviso.ok} />
      <p className="admin-celda-secundaria">Cobrás por fuera (transferencia y factura) y después aprobás el pedido. Las búsquedas pagas duran 60 días desde que las activás.</p>

      <h3 className="admin-subtitulo">Pedidos para activar ({datos.pendientes.length})</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Empresa</th><th>Pedido</th><th>Búsqueda</th><th>Pedido el</th><th /></tr></thead>
          <tbody>
            {datos.pendientes.map((p) => (
              <tr key={p.id}>
                <td><div className="admin-celda-principal"><EnlaceCuenta seccion="empresas" id={p.empresa_id} onVerCuenta={onVerCuenta}>{p.empresa}</EnlaceCuenta></div><div className="admin-celda-secundaria">{p.email}</div></td>
                <td>{textoPedido(p)}</td>
                <td>{p.oferta || '—'}</td>
                <td>{formatFechaDMA(p.creado_en)}</td>
                <td className="admin-acciones">
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => rechazar(p)}>Rechazar</button>
                  <button type="button" className="btn-primario btn-chico" onClick={() => activar(p)}>Activar</button>
                </td>
              </tr>
            ))}
            {datos.pendientes.length === 0 && <tr><td colSpan={5} className="admin-vacio">No hay pedidos pendientes.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 className="admin-subtitulo">Búsquedas pagas vigentes ({datos.busquedas_pagas.length})</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla admin-tabla-compacta">
          <thead><tr><th>Búsqueda</th><th>Empresa</th><th>Estado</th><th>Vence</th></tr></thead>
          <tbody>
            {datos.busquedas_pagas.map((o) => (
              <tr key={o.id}>
                <td className="admin-celda-principal">{o.titulo}</td>
                <td><EnlaceCuenta seccion="empresas" id={o.empresa_id} onVerCuenta={onVerCuenta}>{o.empresa}</EnlaceCuenta></td>
                <td><span className={`admin-chip ${o.vencida ? '' : 'admin-chip-azul'}`}>{o.vencida ? 'Vencida' : ETIQUETA_ESTADO_OFERTA[o.estado] || o.estado}</span></td>
                <td className="compacta-rotulo">{formatFechaDMA(o.vence_el)}</td>
              </tr>
            ))}
            {datos.busquedas_pagas.length === 0 && <tr><td colSpan={4} className="admin-vacio">No hay búsquedas pagas vigentes.</td></tr>}
          </tbody>
        </table>
      </div>

      <h3 className="admin-subtitulo">Búsquedas compradas sin usar</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Empresa</th><th>Disponibles</th><th>Vencen</th></tr></thead>
          <tbody>
            {datos.creditos.map((c) => (
              <tr key={c.empresa_id}><td className="admin-celda-principal"><EnlaceCuenta seccion="empresas" id={c.empresa_id} onVerCuenta={onVerCuenta}>{c.empresa}</EnlaceCuenta></td><td>{c.creditos}</td><td>{formatFechaDMA(c.vencen_el)}</td></tr>
            ))}
            {datos.creditos.length === 0 && <tr><td colSpan={3} className="admin-vacio">Ninguna empresa tiene búsquedas sin usar.</td></tr>}
          </tbody>
        </table>
      </div>

      <p className="admin-celda-secundaria admin-nota-seccion">Para sumarle búsquedas a mano a una empresa (cortesía, un acuerdo cerrado por fuera), abrí su perfil y usá el menú de tres puntitos.</p>

      {datos.recientes.length > 0 && (
        <>
          <h3 className="admin-subtitulo">Resueltos hace poco</h3>
          <div className="admin-tabla-wrap">
            <table className="admin-tabla">
              <thead><tr><th>Empresa</th><th>Pedido</th><th>Resultado</th><th>Resuelto</th></tr></thead>
              <tbody>
                {datos.recientes.map((p) => (
                  <tr key={p.id}>
                    <td className="admin-celda-principal"><EnlaceCuenta seccion="empresas" id={p.empresa_id} onVerCuenta={onVerCuenta}>{p.empresa}</EnlaceCuenta></td>
                    <td>{textoPedido(p)}{p.oferta ? ` · ${p.oferta}` : ''}</td>
                    <td>{p.estado === 'aprobado' ? 'Activado' : 'Rechazado'}</td>
                    <td>{formatFechaDMA(p.resuelto_en)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

// --- Plantillas y fuentes del CV -------------------------------------------

const PLANTILLA_VACIA = {
  clave: '', nombre: '', descripcion: '', html: '', color_default: '#2f6f5e',
  fuente_default: '', fondo_default: '', columnas: true, columna_oscura: '',
};
const FUENTE_VACIA = { clave: '', nombre: '', css_stack: '', google_fonts: '' };

function Campo({ rotulo, children }) {
  return <label className="admin-campo"><span>{rotulo}</span>{children}</label>;
}

function EditorPlantilla({ inicial, fuentes, onGuardado, onCancelar }) {
  const esNueva = !inicial.clave || inicial._nueva;
  const [f, setF] = useState({ ...inicial, fondo_default: inicial.fondo_default || '', columna_oscura: inicial.columna_oscura || '' });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (campo) => (e) => setF({ ...f, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setGuardando(true);
    const cuerpo = { ...f, fondo_default: f.fondo_default || null, columna_oscura: f.columna_oscura || null };
    delete cuerpo._nueva; delete cuerpo.activa; delete cuerpo.orden;
    try {
      if (esNueva) await api('/admin/plantillas', { metodo: 'POST', cuerpo });
      else { delete cuerpo.clave; await api(`/admin/plantillas/${inicial.clave}`, { metodo: 'PUT', cuerpo }); }
      onGuardado();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="admin-editor" onSubmit={guardar}>
      <h3 className="admin-subtitulo">{esNueva ? 'Nueva plantilla' : `Editar “${inicial.nombre}”`}</h3>
      <div className="admin-editor-grid">
        <Campo rotulo="Clave (minúsculas, números y _)"><input className="admin-input" value={f.clave} onChange={set('clave')} disabled={!esNueva} required /></Campo>
        <Campo rotulo="Nombre"><input className="admin-input" value={f.nombre} onChange={set('nombre')} required /></Campo>
        <Campo rotulo="Color de acento"><input className="admin-input" value={f.color_default} onChange={set('color_default')} placeholder="#2f6f5e" required /></Campo>
        <Campo rotulo="Color de fondo (opcional)"><input className="admin-input" value={f.fondo_default} onChange={set('fondo_default')} placeholder="#ffffff" /></Campo>
        <Campo rotulo="Fuente por defecto">
          <select className="admin-input" value={f.fuente_default} onChange={set('fuente_default')} required>
            <option value="">Elegí una fuente</option>
            {fuentes.map((fu) => <option key={fu.clave} value={fu.clave}>{fu.nombre}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Columna oscura">
          <select className="admin-input" value={f.columna_oscura} onChange={set('columna_oscura')}>
            <option value="">Ninguna</option><option value="izquierda">Izquierda</option><option value="derecha">Derecha</option>
          </select>
        </Campo>
      </div>
      <Campo rotulo="Descripción"><input className="admin-input" value={f.descripcion} onChange={set('descripcion')} /></Campo>
      <label className="admin-check"><input type="checkbox" checked={f.columnas} onChange={set('columnas')} /> Dos columnas</label>
      <Campo rotulo="HTML/CSS de la plantilla">
        <textarea className="admin-input admin-html" value={f.html} onChange={set('html')} rows={14} required spellCheck={false} />
      </Campo>
      <Aviso error={error} />
      <div className="admin-acciones">
        <button type="submit" className="btn-primario" disabled={guardando}>{guardando ? 'Validando…' : 'Guardar'}</button>
        <button type="button" className="btn-secundario-outline" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function EditorFuente({ inicial, onGuardado, onCancelar }) {
  const esNueva = !inicial.clave || inicial._nueva;
  const [f, setF] = useState(inicial);
  const [error, setError] = useState('');
  const set = (campo) => (e) => setF({ ...f, [campo]: e.target.value });
  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    const cuerpo = { nombre: f.nombre, css_stack: f.css_stack, google_fonts: f.google_fonts };
    try {
      if (esNueva) await api('/admin/fuentes', { metodo: 'POST', cuerpo: { ...cuerpo, clave: f.clave } });
      else await api(`/admin/fuentes/${inicial.clave}`, { metodo: 'PUT', cuerpo });
      onGuardado();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form className="admin-editor" onSubmit={guardar}>
      <h3 className="admin-subtitulo">{esNueva ? 'Nueva fuente' : `Editar “${inicial.nombre}”`}</h3>
      <div className="admin-editor-grid">
        <Campo rotulo="Clave"><input className="admin-input" value={f.clave} onChange={set('clave')} disabled={!esNueva} required /></Campo>
        <Campo rotulo="Nombre"><input className="admin-input" value={f.nombre} onChange={set('nombre')} required /></Campo>
        <Campo rotulo="Stack CSS (font-family)"><input className="admin-input" value={f.css_stack} onChange={set('css_stack')} required /></Campo>
        <Campo rotulo="Familia en Google Fonts"><input className="admin-input" value={f.google_fonts} onChange={set('google_fonts')} required /></Campo>
      </div>
      <Aviso error={error} />
      <div className="admin-acciones">
        <button type="submit" className="btn-primario">Guardar</button>
        <button type="button" className="btn-secundario-outline" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function PlantillasCV() {
  const [plantillas, setPlantillas] = useState([]);
  const [fuentes, setFuentes] = useState([]);
  const [editando, setEditando] = useState(null); // { tipo: 'plantilla'|'fuente', datos }
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  // Las fuentes sueltas viejas quedaron desactivadas (Ronda 69, se usan las
  // parejas título + texto): se ocultan salvo que se pidan.
  const [verInactivas, setVerInactivas] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [p, f] = await Promise.all([api('/admin/plantillas'), api('/admin/fuentes')]);
      setPlantillas(p); setFuentes(f);
    } catch (e) {
      setAviso({ error: e.message, ok: '' });
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const ejecutar = async (ruta, metodo, cuerpo, ok) => {
    setAviso({ error: '', ok: '' });
    try { await api(ruta, { metodo, cuerpo }); setAviso({ error: '', ok }); cargar(); }
    catch (e) { setAviso({ error: e.message, ok: '' }); }
  };
  const [modal, pedir] = useConfirmar((ok) => { setAviso({ error: '', ok }); cargar(); });
  const borrar = (ruta, nombre) => {
    setAviso({ error: '', ok: '' });
    pedir({
      titulo: `Eliminar “${nombre}”`, textoConfirmar: 'Eliminar', peligro: true,
      texto: <p>Si algún CV la usa, no se va a poder eliminar: en ese caso desactivala.</p>,
      ejecutar: () => api(ruta, { metodo: 'DELETE' }),
      ok: 'Eliminado.',
    });
  };
  const terminar = () => { setEditando(null); setAviso({ error: '', ok: 'Guardado.' }); cargar(); };
  const nombreFuente = (clave) => (fuentes.find((f) => f.clave === clave) || {}).nombre || clave;
  const inactivas = fuentes.filter((f) => !f.activa).length;
  const fuentesVisibles = verInactivas ? fuentes : fuentes.filter((f) => f.activa);

  if (editando && editando.tipo === 'plantilla') {
    return <EditorPlantilla inicial={editando.datos} fuentes={fuentes} onGuardado={terminar} onCancelar={() => setEditando(null)} />;
  }
  if (editando && editando.tipo === 'fuente') {
    return <EditorFuente inicial={editando.datos} onGuardado={terminar} onCancelar={() => setEditando(null)} />;
  }

  return (
    <>
      {modal}
      <Aviso error={aviso.error} ok={aviso.ok} />
      <div className="admin-subtitulo-fila">
        <h3 className="admin-subtitulo">Plantillas</h3>
        <button type="button" className="btn-primario btn-chico" onClick={() => setEditando({ tipo: 'plantilla', datos: { ...PLANTILLA_VACIA, _nueva: true } })}>Nueva plantilla</button>
      </div>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Plantilla</th><th>Fuente</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {plantillas.map((p) => (
              <tr key={p.clave} className={p.activa ? '' : 'admin-fila-suspendida'}>
                <td><div className="admin-celda-principal">{p.nombre}</div><div className="admin-celda-secundaria">{p.clave} · {p.descripcion}</div></td>
                <td>{nombreFuente(p.fuente_default)}</td>
                <td><span className={`admin-chip ${p.activa ? 'admin-chip-azul' : ''}`}>{p.activa ? 'Activa' : 'Inactiva'}</span></td>
                <td className="admin-acciones">
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => ejecutar(`/admin/plantillas/${p.clave}`, 'PUT', { activa: !p.activa }, p.activa ? 'Plantilla desactivada.' : 'Plantilla activada.')}>{p.activa ? 'Desactivar' : 'Activar'}</button>
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setEditando({ tipo: 'plantilla', datos: p })}>Editar</button>
                  <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={() => borrar(`/admin/plantillas/${p.clave}`, p.nombre)}>Eliminar</button>
                </td>
              </tr>
            ))}
            {plantillas.length === 0 && <tr><td colSpan={4} className="admin-vacio">No hay plantillas.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="admin-subtitulo-fila">
        <h3 className="admin-subtitulo">Fuentes</h3>
        <button type="button" className="btn-primario btn-chico" onClick={() => setEditando({ tipo: 'fuente', datos: { ...FUENTE_VACIA, _nueva: true } })}>Nueva fuente</button>
      </div>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Fuente</th><th>Stack CSS</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {fuentesVisibles.map((f) => (
              <tr key={f.clave} className={f.activa ? '' : 'admin-fila-suspendida'}>
                <td><div className="admin-celda-principal">{f.nombre}</div><div className="admin-celda-secundaria">{f.clave}</div></td>
                <td className="admin-celda-secundaria">{f.css_stack}</td>
                <td><span className={`admin-chip ${f.activa ? 'admin-chip-azul' : ''}`}>{f.activa ? 'Activa' : 'Inactiva'}</span></td>
                <td className="admin-acciones">
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => ejecutar(`/admin/fuentes/${f.clave}`, 'PUT', { activa: !f.activa }, f.activa ? 'Fuente desactivada.' : 'Fuente activada.')}>{f.activa ? 'Desactivar' : 'Activar'}</button>
                  <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setEditando({ tipo: 'fuente', datos: f })}>Editar</button>
                  <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={() => borrar(`/admin/fuentes/${f.clave}`, f.nombre)}>Eliminar</button>
                </td>
              </tr>
            ))}
            {fuentesVisibles.length === 0 && <tr><td colSpan={4} className="admin-vacio">No hay fuentes activas.</td></tr>}
          </tbody>
        </table>
      </div>
      {inactivas > 0 && (
        <button type="button" className="link-btn admin-ver-inactivas" onClick={() => setVerInactivas((v) => !v)}>
          {verInactivas ? 'Ocultar las inactivas' : `Mostrar ${inactivas === 1 ? 'la fuente inactiva' : `las ${inactivas} fuentes inactivas`}`}
        </button>
      )}
    </>
  );
}

// --- Panel -------------------------------------------------------------

// `resumen` era la portada vieja: los links guardados van al Inicio.
// "a Rookees", "al Inicio", "a la revisión": para "← Volver …" de un perfil.
function textoVolverA(id) {
  if (id === 'inicio') return 'al Inicio';
  if (id === 'revisar') return 'a la revisión';
  const s = SECCIONES.find((x) => x.id === id);
  return s ? `a ${s.titulo}` : '';
}

function seccionDeUrl() {
  const s = new URLSearchParams(window.location.search).get('seccion');
  if (s === 'resumen') return 'inicio';
  return SECCIONES.some((x) => x.id === s) ? s : 'inicio';
}

export default function PanelAdmin() {
  const [seccion, setSeccion] = useState(() => seccionDeUrl());
  const [tipoRevision, setTipoRevision] = useState(() => new URLSearchParams(window.location.search).get('tipo'));

  // La sección vive en la URL (?seccion=), con una entrada de historial por
  // cambio, igual que ?tab= en PanelEmpresa.js.
  // Perfil abierto dentro de Rookees, Empresas o Facultades (?ver=<id>).
  const [ver, setVer] = useState(() => new URLSearchParams(window.location.search).get('ver'));
  // `extra`: parámetros de la sección (hoy solo `tipo` del modo revisión).
  const irA = (id, extra = {}) => {
    setSeccion(id);
    setVer(null);
    setTipoRevision(extra.tipo || null);
    const params = new URLSearchParams({ seccion: id, ...extra });
    window.history.pushState(null, '', `/panel-admin?${params}`);
  };
  const verPerfil = (id) => {
    setVer(String(id));
    window.history.pushState({ desdePanel: true, desde: seccion }, '', `/panel-admin?seccion=${seccion}&ver=${id}`);
  };
  // Perfil de una cuenta desde otra sección (un reporte, una oferta, un pedido).
  const verCuenta = (seccionCuenta, id) => {
    setSeccion(seccionCuenta);
    setVer(String(id));
    window.history.pushState({ desdePanel: true, desde: seccion }, '', `/panel-admin?seccion=${seccionCuenta}&ver=${id}`);
  };
  // Volver de un perfil: si se llegó desde el panel, "atrás" (la lista sigue
  // montada debajo, con su búsqueda, filtros y página); si se entró por link, a la lista.
  // `version` hace que la lista se recargue (la cuenta pudo cambiar o borrarse).
  const [version, setVersion] = useState(0);
  const volverDePerfil = () => {
    setVersion((v) => v + 1);
    if (window.history.state && window.history.state.desdePanel) window.history.back();
    else irA(seccion);
  };
  // Con cambios sin guardar ("Editar datos" de un perfil), pregunta antes.
  useAtrasConGuardia(() => {
    const params = new URLSearchParams(window.location.search);
    setSeccion(seccionDeUrl());
    setVer(params.get('ver'));
    setTipoRevision(params.get('tipo'));
  });

  const salir = () => { limpiarSesion(); window.location.href = '/admin'; };
  const menuLateral = useMenuLateral();
  const actual = SECCIONES.find((s) => s.id === seccion);

  return (
    <div className="panel-container panel-container-empresa panel-marca">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="ia-chart" viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></symbol>
        <symbol id="ia-pulso" viewBox="0 0 24 24"><path d="M2 12h4l3-8 6 16 3-8h4" /></symbol>
        <symbol id="ia-pago" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18" /><path d="M7 15h3" /></symbol>
        <symbol id="ia-home" viewBox="0 0 24 24"><path d="M4 11.5 12 4l8 7.5" /><path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" /><path d="M10 20v-6h4v6" /></symbol>
        <symbol id="ia-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></symbol>
        <symbol id="ia-building" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01" /></symbol>
        <symbol id="ia-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="ia-school" viewBox="0 0 24 24"><path d="M2 9.5 12 4l10 5.5-10 5.5L2 9.5Z" /><path d="M6 12v4.5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5V12" /><path d="M22 9.5V15" /></symbol>
        <symbol id="ia-comentario" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z" /><path d="M12 8.5v3M12 14h.01" /></symbol>
        <symbol id="ia-alert" viewBox="0 0 24 24"><path d="M12 4 2 20h20L12 4Z" /><path d="M12 10v4M12 17h.01" /></symbol>
        <symbol id="ia-check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></symbol>
        {/* i-doc / i-paperclip: los usa PerfilEstudianteSecciones.js (CV y certificados). */}
        <symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 16.5h6M9 9.5h2" /></symbol>
        <symbol id="i-paperclip" viewBox="0 0 24 24"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></symbol>
        <symbol id="ia-palette" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.5-1.9-.3-1 .4-2.1 1.5-2.1H17a4 4 0 0 0 4-4c0-5-4-10-9-10Z" /><path d="M7.5 11h.01M10 7.5h.01M15 8h.01" /></symbol>
      </svg>
      <div className="app-shell">
        <header className="app-topbar">
          <div className="app-topbar-logo">
            <LogoRookee variante="color" className="marca-logo-topbar" chico />
            <span className="sidebar-logo-text">Admin</span>
          </div>
          <div className="app-topbar-right">
            <CampanaAvisos rutaAjustes="/panel-admin?seccion=notificaciones" />
            <SelectorTema />
          </div>
        </header>
        <div className="panel-body">
          <MenuLateral menu={menuLateral} onSalir={salir}>
              {SECCIONES.filter((s) => !s.oculta).map((s) => (
                <button
                  key={s.id} type="button"
                  className={`sidebar-item ${seccion === s.id || (seccion === 'revisar' && s.id === 'inicio') ? 'active' : ''}`}
                  onClick={() => irA(s.id)}
                >
                  <span className="sidebar-icon-circle"><svg className="icon-inline" aria-hidden="true"><use href={`#${s.icono}`} /></svg></span>
                  <span className="sidebar-item-texto">{s.titulo}</span>
                </button>
              ))}
          </MenuLateral>
          <div className="panel-main-area">
            <div className="panel-content">
              {seccion !== 'inicio' && seccion !== 'revisar' && <div className="section-header"><h2>{actual.titulo}</h2></div>}
              {seccion === 'inicio' && <InicioAdmin irA={irA} />}
              {seccion === 'revisar' && (
                <ModoRevisionAdmin key={tipoRevision} tipo={tipoRevision || 'reportes'} irA={irA} onSalir={() => irA('inicio')} onVerCuenta={verCuenta} />
              )}
              {seccion === 'estadisticas' && <EstadisticasAdmin />}
              {seccion === 'sistema' && <EstadoSistemaAdmin />}
              {['estudiantes', 'empresas', 'facultades'].includes(seccion) && ver && (
                <PerfilCuentaAdmin key={`${seccion}-${ver}`} tipo={seccion} id={ver} onVolver={volverDePerfil}
                  // "← Volver a …" dice a dónde vuelve (2026-11-24): la sección
                  // de la que se vino, o la lista de la cuenta si se entró por link.
                  textoVolver={textoVolverA((window.history.state && window.history.state.desdePanel && window.history.state.desde) || seccion)} onVerCuenta={verCuenta} />
              )}
              {/* Las listas quedan montadas (ocultas) mientras se ve un perfil, así
                  al volver conservan la búsqueda, los filtros y la página. */}
              <div hidden={Boolean(ver)}>
                {seccion === 'estudiantes' && <ListaUsuarios key="estudiantes" tipo="estudiantes" onVer={verPerfil} version={version} />}
                {seccion === 'empresas' && <ListaUsuarios key="empresas" tipo="empresas" onVer={verPerfil} version={version} />}
                {seccion === 'facultades' && <Facultades onVer={verPerfil} version={version} />}
              </div>
              {seccion === 'ofertas' && <ListaOfertas onVerCuenta={verCuenta} />}
              {seccion === 'reportes' && <Reportes onVerCuenta={verCuenta} />}
              {seccion === 'comentarios' && <ComentariosAdmin ver={ver} onVolver={() => irA('comentarios')} onVerCuenta={verCuenta} />}
              {seccion === 'verificaciones' && <Verificaciones onVerCuenta={verCuenta} />}
              {seccion === 'planes' && <BusquedasPagas onVerCuenta={verCuenta} />}
              {seccion === 'plantillas' && <PlantillasCV />}
              {seccion === 'notificaciones' && <AjustesAvisos />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
