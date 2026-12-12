import React, { useCallback, useEffect, useState } from 'react';
import { etiquetaVerificacionPanel } from './verificacion';
import Cargando from './Cargando';
import BuscadorSelect from './BuscadorSelect';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import { api, Aviso } from './panelComun';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import MenuPuntos from './MenuPuntos';
import PestanasInternas from './PestanasInternas';
import ReporteAdmin from './ReporteAdmin';
import { formatoPesos } from './planBusqueda';
import {
  ETIQUETA_ESTADO_OFERTA, useConfirmar, opcionesCuenta, opcionesOferta, EnlaceCuenta, formatFechaHora,
  textoPedido, precioPedido, confirmacionSumarBusquedas, confirmacionPlanManual, confirmacionAprobarFacultad,
  confirmacionRechazarEmpresa,
} from './adminAcciones';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import { INDUSTRIAS_DISPONIBLES } from './data/industrias';
import { NACIONALIDADES_DISPONIBLES } from './data/nacionalidades';
import { PROVINCIAS } from './data/ubicaciones';
import { useGuardiaSalida } from './salidaSinGuardar';

// Perfil de un rookee, empresa o facultad en el panel de administración
// (2026-11-06). El backend (app/routers/admin_perfiles.py) dice qué campos se
// pueden editar y registra cada apertura y cada cambio. `tipo` es la sección:
// 'estudiantes' | 'empresas' | 'facultades'.

const OPCIONES = {
  universidad: UNIVERSIDADES_DISPONIBLES,
  carrera: CARRERAS_DISPONIBLES,
  industria: INDUSTRIAS_DISPONIBLES,
  nacionalidad: NACIONALIDADES_DISPONIBLES,
  provincia: PROVINCIAS,
};

const ADVERTENCIA = {
  estudiantes: 'Cambiar la universidad o la carrera cambia con qué ofertas es compatible este rookee y qué facultad lo ve.',
  empresas: 'Cambiar la razón social o el CUIT vuelve a revisar la verificación de la cuenta.',
  facultades: 'Cambiar la universidad o las carreras deja la facultad pendiente de aprobación.',
};

const ETIQUETA_VERIF_ESTUDIANTE = {
  sin_verificar: 'Sin certificado', verificado_automatico: 'Verificado (automático)',
  pendiente_revision: 'Documento para revisar', verificado_manual: 'Verificado (manual)',
};
const ETIQUETA_VERIF_EMPRESA = {
  sin_verificar: 'Sin verificar', verificado_automatico: 'Verificada (automático)',
  pendiente_revision: 'Pendiente de revisión', rechazado: 'Rechazada', verificado_manual: 'Verificada (manual)',
};

const ACCION = {
  ver: 'Abrió el perfil', ver_archivo: 'Abrió un archivo', editar: 'Editó datos',
  // Acciones registradas desde el 2026-11-19 (app/routers/admin_panel.py y admin.py).
  suspender: 'Suspendió la cuenta', reactivar: 'Reactivó la cuenta', aprobar: 'Aprobó la facultad',
  verificar: 'Verificó la cuenta', rechazar_doc: 'Rechazó el documento de verificación', rechazar_verif: 'Rechazó la verificación',
  moderar: 'Moderó una búsqueda', activar_pedido: 'Activó un pedido', rechazar_pedido: 'Rechazó un pedido',
  sumar_busquedas: 'Sumó búsquedas', plan: 'Cambió el plan',
  // Equipo de la empresa (Ronda 98).
  sacar_usuario: 'Sacó a una persona del equipo', reiniciar_mfa: 'Reinició el MFA de una persona',
};

const mostrar = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (Array.isArray(v)) return v.length ? v.join(', ') : '—';
  return String(v);
};

const iguales = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

function CampoEditable({ campo, valor, onCambiar, deshabilitado }) {
  const id = `admin-perfil-${campo.campo}`;
  if (campo.tipo === 'booleano') {
    return (
      <label className="admin-check admin-perfil-check">
        <input type="checkbox" checked={Boolean(valor)} onChange={(e) => onCambiar(e.target.checked)} />
        {campo.rotulo}
      </label>
    );
  }
  let control;
  if (OPCIONES[campo.tipo]) {
    // Un valor viejo que ya no está en la lista se tiene que poder seguir viendo.
    const opciones = valor && !OPCIONES[campo.tipo].includes(valor) ? [...OPCIONES[campo.tipo], valor] : OPCIONES[campo.tipo];
    control = <BuscadorSelect id={id} opciones={opciones} valor={valor || ''} onChange={onCambiar} placeholder={`Buscar ${campo.rotulo.toLowerCase()}...`} />;
  } else if (campo.tipo === 'carreras') {
    if (deshabilitado) return null;
    control = <BuscadorMultiSelect id={id} opciones={CARRERAS_DISPONIBLES} valores={valor || []} onChange={onCambiar} placeholder="Buscar carrera..." />;
  } else if (campo.tipo === 'largo') {
    control = <textarea id={id} className="admin-input admin-perfil-largo" rows={4} value={valor || ''} onChange={(e) => onCambiar(e.target.value)} />;
  } else {
    control = (
      <input
        id={id} className="admin-input" type={campo.tipo === 'numero' ? 'number' : 'text'} value={valor ?? ''}
        onChange={(e) => onCambiar(campo.tipo === 'numero' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
      />
    );
  }
  return (
    <div className={`admin-campo ${campo.tipo === 'largo' || campo.tipo === 'carreras' ? 'admin-perfil-ancho' : ''}`}>
      <label htmlFor={id}><span>{campo.rotulo}</span></label>
      {control}
    </div>
  );
}

function FormularioEdicion({ tipo, datos, onGuardado, onCancelar }) {
  const inicial = Object.fromEntries(datos.editables.map((c) => [c.campo, c.valor]));
  const [form, setForm] = useState(inicial);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cambios = Object.fromEntries(Object.entries(form).filter(([campo, v]) => !iguales(v, inicial[campo])));
  const hayCambios = Object.keys(cambios).length > 0;
  // Salir con cambios sin guardar pregunta (salidaSinGuardar.js). Sin
  // "Guardar y salir": guardar pide un motivo, así que se ofrece descartar.
  useGuardiaSalida(hayCambios || motivo.trim().length > 0, {
    titulo: '¿Descartar los cambios?',
    texto: 'Cambiaste datos de esta cuenta y todavía no los guardaste. Si salís, se pierden.',
  });

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      onGuardado(await api(`/admin/${tipo}/${datos.id}`, { metodo: 'PUT', cuerpo: { motivo, cambios } }));
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  return (
    <form className="admin-editor admin-perfil-editor" onSubmit={guardar}>
      <h3 className="admin-subtitulo">Editar datos</h3>
      <p className="admin-celda-secundaria">{ADVERTENCIA[tipo]}</p>
      <div className="admin-editor-grid">
        {datos.editables.map((c) => (
          <CampoEditable
            key={c.campo} campo={c} valor={form[c.campo]}
            deshabilitado={c.campo === 'carreras' && form.todas_las_carreras}
            onCambiar={(v) => setForm({ ...form, [c.campo]: v })}
          />
        ))}
      </div>
      <div className="admin-campo">
        <label htmlFor="admin-perfil-motivo"><span>Motivo del cambio (obligatorio)</span></label>
        <textarea
          id="admin-perfil-motivo" className="admin-input admin-perfil-largo" rows={2} maxLength={500} required
          value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder="Ej.: lo pidió por mail porque su carrera no estaba en la lista."
        />
        <small className="admin-celda-secundaria">Le avisamos al usuario qué cambió y este motivo, así que escribilo para que lo lea.</small>
      </div>
      <Aviso error={error} />
      <div className="admin-acciones admin-perfil-botones">
        <button type="submit" className="btn-primario" disabled={guardando || !hayCambios || motivo.trim().length < 5}>
          {guardando ? 'Guardando...' : 'Guardar y avisar'}
        </button>
        <button type="button" className="btn-secundario-outline" onClick={onCancelar} disabled={guardando}>Cancelar</button>
      </div>
    </form>
  );
}

function Historial({ filas }) {
  return (
    <div className="admin-tabla-wrap">
      <table className="admin-tabla">
        <thead><tr><th>Fecha</th><th>Quién</th><th>Qué hizo</th></tr></thead>
        <tbody>
          {filas.map((r) => (
            <tr key={r.id}>
              <td className="admin-celda-fecha">{formatFechaHora(r.fecha)}</td>
              <td>{r.admin}</td>
              <td>
                <div className="admin-celda-principal">{ACCION[r.accion] || r.accion}{r.detalle ? `: ${r.detalle}` : ''}</div>
                {r.motivo && <div className="admin-celda-secundaria">Motivo: {r.motivo}</div>}
                {r.cambios.map((c) => (
                  <div key={c.campo} className="admin-celda-secundaria admin-perfil-cambio">
                    {c.rotulo}: {mostrar(c.antes)} → {mostrar(c.despues)}
                  </div>
                ))}
              </td>
            </tr>
          ))}
          {filas.length === 0 && <tr><td colSpan={3} className="admin-vacio">Todavía no hay registros.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// --- Pestañas de contexto (2026-11-19) ----------------------------------------

const ESTADO_BUSQUEDA_ROOKEE = { activo: 'Buscando', pausado: 'No por ahora', no_disponible: 'Ya consiguió trabajo' };
const MEDIACION = { pendiente: 'esperando a su facultad', aprobada: 'aprobada por su facultad', rechazada: 'rechazada por su facultad' };
const PLAN_BUSQUEDA = { gratis: 'Gratis', paga: 'Paga', pendiente: 'Esperando el pago' };
const ESTADO_PEDIDO = { pendiente: 'Para activar', aprobado: 'Activado', rechazado: 'Rechazado' };

function ResumenCuenta({ items }) {
  const visibles = items.filter((x) => x && x.valor !== null && x.valor !== undefined && x.valor !== '');
  return (
    <dl className="admin-perfil-resumen">
      {visibles.map((x) => (
        <div key={x.rotulo}><dt>{x.rotulo}</dt><dd>{x.valor}</dd></div>
      ))}
    </dl>
  );
}

function Aplicaciones({ filas, onVerCuenta }) {
  return (
    <div className="admin-tabla-wrap">
      <table className="admin-tabla">
        <thead><tr><th>Búsqueda</th><th>Empresa</th><th>Respuesta</th><th>Estado de la búsqueda</th><th>Fecha</th></tr></thead>
        <tbody>
          {filas.map((a) => (
            <tr key={a.oferta_id}>
              <td className="admin-celda-principal">{a.titulo}</td>
              <td><EnlaceCuenta seccion="empresas" id={a.empresa_id} onVerCuenta={onVerCuenta}>{a.empresa}</EnlaceCuenta></td>
              <td>
                <span className={`admin-chip ${a.aplico ? 'admin-chip-azul' : ''}`}>{a.aplico ? 'Aplicó' : 'No le interesa'}</span>
                {a.estado_mediacion && <div className="admin-celda-secundaria">Postulación {MEDIACION[a.estado_mediacion] || a.estado_mediacion}</div>}
              </td>
              <td>{ETIQUETA_ESTADO_OFERTA[a.estado_oferta] || a.estado_oferta}</td>
              <td>{formatFechaDMA(a.fecha)}</td>
            </tr>
          ))}
          {filas.length === 0 && <tr><td colSpan={5} className="admin-vacio">Todavía no respondió ninguna búsqueda.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function textoPlanBusqueda(o) {
  if (!o.plan_busqueda) return 'Antes de los planes';
  const plan = PLAN_BUSQUEDA[o.plan_busqueda] || o.plan_busqueda;
  if (!o.vence_el) return plan;
  return `${plan} · ${o.vencida ? 'venció' : 'vence'} el ${formatFechaDMA(o.vence_el)}`;
}

function Busquedas({ filas, pedir }) {
  return (
    <div className="admin-tabla-wrap">
      <table className="admin-tabla">
        <thead><tr><th>Búsqueda</th><th>Estado</th><th>Plan</th><th>Aplicaciones</th><th>Publicada</th><th /></tr></thead>
        <tbody>
          {filas.map((o) => (
            <tr key={o.id}>
              <td>
                <div className="admin-celda-principal">{o.titulo}</div>
                {o.es_programa && <div className="admin-celda-secundaria">Programa</div>}
              </td>
              <td><span className={`admin-chip ${o.estado === 'activa' ? 'admin-chip-azul' : ''}`}>{ETIQUETA_ESTADO_OFERTA[o.estado] || o.estado}</span></td>
              <td>{textoPlanBusqueda(o)}</td>
              <td>{o.aplicaciones}</td>
              <td>{formatFechaDMA(o.fecha_publicacion)}</td>
              <td className="admin-acciones">
                {o.estado !== 'activa' && o.no_reactivable && <span className="admin-celda-secundaria admin-acciones-nota">{o.no_reactivable}</span>}
                <MenuPuntos opciones={opcionesOferta(o, pedir)} />
              </td>
            </tr>
          ))}
          {filas.length === 0 && <tr><td colSpan={6} className="admin-vacio">Todavía no publicó ninguna búsqueda.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// Equipo de una empresa (Ronda 98): quiénes entran a la cuenta.
// Empresa (Ronda 98) o facultad (Ronda 101): `base` = /admin/empresas/<id> o /admin/facultades/<id>.
function EquipoEmpresaAdmin({ filas, base, pedir, cuenta = 'empresa' }) {
  const opciones = (u) => [
    !u.pendiente && u.con_mfa && {
      texto: 'Reiniciar su MFA',
      onClick: () => pedir({
        titulo: `Reiniciar el MFA de ${u.nombre || u.email}`, textoConfirmar: 'Reiniciar', motivo: 'obligatorio',
        ayudaMotivo: 'Queda en el registro. Por ejemplo: perdió el teléfono.',
        texto: <p>La próxima vez que entre con su contraseña vuelve a configurar el MFA desde cero.</p>,
        ejecutar: (m) => api(`${base}/equipo/${u.id}/reiniciar-mfa`, { metodo: 'POST', cuerpo: { motivo: m } }),
        ok: 'MFA reiniciado.',
      }),
    },
    {
      texto: u.pendiente ? 'Cancelar la invitación' : 'Sacar del equipo', peligro: true,
      onClick: () => pedir({
        titulo: u.pendiente ? `Cancelar la invitación a ${u.email}` : `Sacar a ${u.nombre || u.email} del equipo`,
        textoConfirmar: u.pendiente ? 'Cancelar invitación' : 'Sacar', peligro: true, motivo: 'obligatorio',
        ayudaMotivo: 'Queda en el registro.',
        texto: <p>{u.pendiente ? 'El link que le llegó deja de funcionar.' : 'Ya no puede entrar a la cuenta y su sesión abierta se corta. Lo que hizo queda en la cuenta. Le avisamos por mail.'}</p>,
        ejecutar: (m) => api(`${base}/equipo/${u.id}/sacar`, { metodo: 'POST', cuerpo: { motivo: m } }),
        ok: u.pendiente ? 'Invitación cancelada.' : 'Lo sacamos del equipo. Le avisamos.',
      }),
    },
  ].filter(Boolean);
  return (
    <div className="admin-tabla-wrap">
      <table className="admin-tabla">
        <thead><tr><th>Persona</th><th>Rol</th><th>MFA</th><th>Último ingreso</th><th></th></tr></thead>
        <tbody>
          {filas.map((u) => (
            <tr key={u.id}>
              <td>
                <div className="admin-celda-principal">{u.nombre || u.email}</div>
                <div className="admin-celda-secundaria">
                  {u.pendiente ? `Invitación enviada el ${formatFechaDMA(u.invitado_en)} · todavía no se sumó` : [u.email, u.puesto].filter(Boolean).join(' · ')}
                </div>
              </td>
              <td><span className={`admin-chip ${u.rol === 'administrador' ? 'admin-chip-azul' : ''}`}>{u.rol === 'administrador' ? 'Administrador' : 'Miembro'}</span></td>
              <td>{u.pendiente ? '—' : u.con_mfa ? 'Configurado' : 'Sin configurar'}</td>
              <td>{u.ultimo_ingreso ? formatFechaDMA(u.ultimo_ingreso) : '—'}</td>
              <td><MenuPuntos opciones={opciones(u)} etiqueta={`Acciones sobre ${u.nombre || u.email}`} /></td>
            </tr>
          ))}
          {filas.length === 0 && <tr><td colSpan={5} className="admin-vacio">La {cuenta} no tiene personas cargadas.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function PlanYPagos({ plan, empresa, pedir }) {
  return (
    <>
      <div className="admin-perfil-plan-cabecera">
        <ResumenCuenta items={[
          { rotulo: 'Plan', valor: plan.premium_manual ? 'Premium de cortesía' : plan.con_busquedas_pagas ? 'Con búsquedas pagas vigentes' : 'Solo búsquedas gratis' },
          { rotulo: 'Búsquedas compradas sin usar', valor: plan.creditos },
        ]} />
        <div className="admin-acciones">
          <button type="button" className="btn-secundario-outline btn-chico" onClick={() => pedir(confirmacionSumarBusquedas(empresa))}>Sumar búsquedas</button>
          <button type="button" className="btn-secundario-outline btn-chico" onClick={() => pedir(confirmacionPlanManual(empresa, !plan.premium_manual))}>
            {plan.premium_manual ? 'Sacar premium de cortesía' : 'Dar premium de cortesía'}
          </button>
        </div>
      </div>

      <h3 className="admin-subtitulo">Pedidos</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Pedido</th><th>Precio de lista</th><th>Estado</th><th>Pedido el</th><th>Resuelto</th></tr></thead>
          <tbody>
            {plan.pedidos.map((p) => {
              const precio = precioPedido(p);
              return (
                <tr key={p.id}>
                  <td><div className="admin-celda-principal">{textoPedido(p)}</div>{p.oferta && <div className="admin-celda-secundaria">{p.oferta}</div>}</td>
                  <td>{precio !== null ? `${formatoPesos(precio)} + IVA` : '—'}</td>
                  <td><span className={`admin-chip ${p.estado === 'aprobado' ? 'admin-chip-azul' : p.estado === 'rechazado' ? 'admin-chip-rojo' : ''}`}>{ESTADO_PEDIDO[p.estado] || p.estado}</span></td>
                  <td>{formatFechaDMA(p.creado_en)}</td>
                  <td>{p.resuelto_en ? formatFechaDMA(p.resuelto_en) : '—'}</td>
                </tr>
              );
            })}
            {plan.pedidos.length === 0 && <tr><td colSpan={5} className="admin-vacio">No hizo ningún pedido.</td></tr>}
          </tbody>
        </table>
      </div>
      {plan.pedidos.some((p) => p.estado === 'pendiente') && (
        <p className="admin-celda-secundaria admin-nota-seccion">Los pedidos para activar se activan o rechazan desde Búsquedas pagas.</p>
      )}

      <h3 className="admin-subtitulo">Búsquedas compradas o sumadas</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Cantidad</th><th>Usadas</th><th>Desde</th><th>Vencen</th><th>Nota</th></tr></thead>
          <tbody>
            {plan.lotes.map((l) => (
              <tr key={l.id} className={l.vencido ? 'admin-fila-suspendida' : ''}>
                <td className="admin-celda-principal">{l.cantidad}</td>
                <td>{l.usados}</td>
                <td>{formatFechaDMA(l.creado_en)}</td>
                <td>{formatFechaDMA(l.vence_el)}{l.vencido ? ' (vencidas)' : ''}</td>
                <td className="admin-celda-secundaria">{l.nota || '—'}</td>
              </tr>
            ))}
            {plan.lotes.length === 0 && <tr><td colSpan={5} className="admin-vacio">Nunca compró ni recibió búsquedas.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

const SI_NO = (v) => (v === null || v === undefined ? 'Sin dato' : v ? 'Sí' : 'No');

function VerificacionEmpresa({ v, onVerDocumento }) {
  return (
    <div className="admin-perfil-verificacion">
      <span className={`admin-chip ${['verificado_automatico', 'verificado_manual'].includes(v.estado) ? 'admin-chip-azul' : v.estado === 'rechazado' ? 'admin-chip-rojo' : ''}`}>
        {ETIQUETA_VERIF_EMPRESA[v.estado] || 'Sin verificar'}
      </span>
      <span>CUIT válido en AFIP: <strong>{SI_NO(v.cuit_valido)}</strong></span>
      <span>Razón social coincide: <strong>{SI_NO(v.razon_social_coincide)}</strong>{v.razon_social_afip ? ` (AFIP: ${v.razon_social_afip})` : ''}</span>
      <span>Email del dominio confirmado: <strong>{v.email_dominio || (v.dominio_coincide === null ? 'No tiene sitio web' : 'No')}</strong></span>
      {v.documento && (
        <span>
          Constancia de AFIP ({formatFechaDMA(v.documento.fecha)}):{' '}
          <button type="button" className="link-btn" onClick={() => onVerDocumento(v.documento.id)}>Ver</button>
        </span>
      )}
      {v.motivo && <span className="admin-celda-secundaria">{v.motivo}</span>}
    </div>
  );
}

// --- Perfil ---------------------------------------------------------------------

const pestanaDeUrl = () => new URLSearchParams(window.location.search).get('pestana');

export default function PerfilCuentaAdmin({ tipo, id, onVolver, onVerCuenta, textoVolver }) {
  const [datos, setDatos] = useState(null);
  const [editando, setEditando] = useState(false);
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [pestana, setPestana] = useState(pestanaDeUrl);

  const cargar = useCallback(
    () => api(`/admin/${tipo}/${id}`).then(setDatos).catch((e) => setAviso({ error: e.message, ok: '' })),
    [tipo, id],
  );
  useEffect(() => { cargar(); }, [cargar]);

  const [modal, pedirConfirmacion] = useConfirmar((ok) => { setAviso({ error: '', ok }); cargar(); });
  const pedir = (conf) => { setAviso({ error: '', ok: '' }); pedirConfirmacion(conf); };

  // La pestaña va en la URL sin sumar entradas al historial.
  const cambiarPestana = (p) => {
    setPestana(p);
    const params = new URLSearchParams(window.location.search);
    params.set('pestana', p);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params}`);
  };

  const abrirArchivo = async (ruta) => {
    try {
      const blob = await api(ruta, { blob: true });
      window.open(URL.createObjectURL(new Blob([blob], { type: blob.type || 'application/pdf' })), '_blank');
      cargar();
    } catch (e) {
      setAviso({ error: e.message, ok: '' });
    }
  };

  // Dice a dónde vuelve, como en la facultad (2026-11-24).
  const volver = <button type="button" className="volver-btn" onClick={onVolver}>← Volver{textoVolver ? ` ${textoVolver}` : ''}</button>;
  if (!datos) return <>{volver}<Aviso error={aviso.error} />{!aviso.error && <Cargando />}</>;

  const p = datos.perfil;
  const esRookee = tipo === 'estudiantes';
  const esEmpresa = tipo === 'empresas';
  const nombre = esRookee ? `${p.nombre} ${p.apellido}` : datos.nombre;
  const imagen = esRookee ? p.foto_url : datos.logo_url;
  // El email en su propia línea: seguido de la carrera se partía en el guion
  // ("tgn- / r73@…") en el celular (2026-11-24).
  const subtitulo = esRookee ? [p.carrera, p.universidad].filter(Boolean).join(' · ') : null;
  const cuenta = { id: Number(id), nombre, suspendido: datos.suspendido, en_papelera: datos.en_papelera };
  const ruta = `/admin/${tipo}`;

  // Eliminar saca del perfil: la cuenta ya no existe.
  const opcionesCuentaPerfil = opcionesCuenta(cuenta, {
    ruta, nombre, pedir: (conf) => pedir(conf.escribir ? { ...conf, alTerminar: onVolver } : conf),
  });
  const verifRookee = esRookee ? p.verificacion : null;
  const opciones = [
    esEmpresa && !datos.verificada && {
      texto: 'Verificar la cuenta',
      onClick: () => pedir({
        titulo: `Verificar a ${nombre}`, textoConfirmar: 'Verificar',
        texto: <p>Queda verificada a mano (un recálculo automático no la pisa) y puede publicar búsquedas. Le avisamos por mail.</p>,
        ejecutar: () => api(`/admin/empresas/${id}/verificar-manual`, { metodo: 'POST' }),
        ok: 'Empresa verificada. Le avisamos.',
      }),
    },
    esEmpresa && !datos.verificada && {
      texto: 'Rechazar la verificación', peligro: true,
      onClick: () => pedir(confirmacionRechazarEmpresa({ id, nombre })),
    },
    esEmpresa && {
      texto: 'Volver a consultar AFIP',
      onClick: () => pedir({
        titulo: 'Volver a consultar AFIP', textoConfirmar: 'Consultar',
        texto: <p>Recalcula las señales de verificación con una consulta nueva al padrón (cuenta para el tope mensual de AfipSDK).</p>,
        ejecutar: () => api(`/admin/empresas/${id}/reverificar`, { metodo: 'POST' }),
        ok: 'Verificación recalculada.',
      }),
    },
    esEmpresa && { texto: 'Sumar búsquedas', onClick: () => pedir(confirmacionSumarBusquedas(cuenta)) },
    esRookee && verifRookee !== 'verificado_manual' && verifRookee !== 'verificado_automatico' && {
      texto: 'Verificar como estudiante o profesional',
      onClick: () => pedir({
        titulo: `Verificar a ${nombre}`, textoConfirmar: 'Verificar',
        texto: <p>Su perfil va a mostrar "Estudiante verificado" o "Profesional verificado". Le avisamos por mail.</p>,
        ejecutar: () => api(`/admin/alumnos/${id}/verificar-estudiante`, { metodo: 'POST' }),
        ok: 'Rookee verificado. Le avisamos.',
      }),
    },
    esRookee && verifRookee === 'pendiente_revision' && {
      texto: 'Rechazar su documento',
      onClick: () => pedir({
        titulo: `Rechazar el documento de ${nombre}`, textoConfirmar: 'Rechazar', peligro: true, motivo: 'obligatorio',
        ayudaMotivo: 'Se lo mandamos al rookee: decile qué tiene que subir.',
        texto: <p>Vuelve a quedar sin certificado y puede subir otro documento desde Mi Perfil.</p>,
        ejecutar: (m) => api(`/admin/alumnos/${id}/rechazar-documento`, { metodo: 'POST', cuerpo: { motivo: m } }),
        ok: 'Documento rechazado. Le avisamos.',
      }),
    },
    ...opcionesCuentaPerfil,
  ].filter(Boolean);

  const pestanas = esRookee ? [
    { id: 'perfil', texto: 'Perfil' },
    { id: 'aplicaciones', texto: 'Aplicaciones', cantidad: datos.aplicaciones.length },
    { id: 'reportes', texto: 'Reportes', cantidad: datos.reportes.length },
    { id: 'historial', texto: 'Registro' },
  ] : esEmpresa ? [
    { id: 'datos', texto: 'Datos' },
    { id: 'busquedas', texto: 'Búsquedas', cantidad: datos.busquedas.length },
    { id: 'equipo', texto: 'Equipo', cantidad: (datos.equipo || []).length },
    { id: 'plan', texto: 'Plan y pagos' },
    { id: 'reportes', texto: 'Reportes', cantidad: datos.reportes.length },
    { id: 'historial', texto: 'Registro' },
  ] : [
    { id: 'datos', texto: 'Datos' },
    { id: 'equipo', texto: 'Equipo', cantidad: (datos.equipo || []).length },
    { id: 'historial', texto: 'Registro' },
  ];
  const activa = pestanas.some((x) => x.id === pestana) ? pestana : pestanas[0].id;

  return (
    <div className="admin-perfil">
      {modal}
      {volver}
      <div className="perfil-empresa-header">
        {imagen ? (
          <img src={`${API_URL}${imagen}`} alt="" className="perfil-empresa-logo-img" />
        ) : (
          <div className="perfil-empresa-logo-placeholder admin-perfil-inicial" aria-hidden="true">{(nombre || '?').charAt(0).toUpperCase()}</div>
        )}
        <div className="facultad-detalle-identidad">
          <span className="perfil-empresa-nombre">{nombre}</span>
          {subtitulo && <span className="facultad-detalle-subtitulo">{subtitulo}</span>}
          {esRookee && p.email && <span className="facultad-detalle-subtitulo admin-perfil-email">{p.email}</span>}
          <div className="admin-perfil-chips">
            {datos.suspendido && <span className="admin-chip admin-chip-rojo">Cuenta suspendida</span>}
            {datos.en_papelera && <span className="admin-chip admin-chip-rojo">En la papelera</span>}
            {datos.verificada !== undefined && (
              <span className={`admin-chip ${datos.verificada ? 'admin-chip-azul' : ''}`}>{datos.verificada ? 'Verificada' : 'Sin verificar'}</span>
            )}
            {esRookee && verifRookee && <span className={`admin-chip ${verifRookee.startsWith('verificado') ? 'admin-chip-azul' : ''}`}>{etiquetaVerificacionPanel(verifRookee, p.situacion, p.certificado_vencido, ETIQUETA_VERIF_ESTUDIANTE)}</span>}
            {datos.aprobada === false && <span className="admin-chip">Pendiente de aprobación</span>}
          </div>
        </div>
        <div className="facultad-detalle-chips">
          {datos.aprobada === false && !datos.en_papelera && (
            <button type="button" className="btn-primario btn-chico" onClick={() => pedir(confirmacionAprobarFacultad({ id, nombre, universidad: (datos.editables.find((c) => c.campo === 'universidad') || {}).valor }))}>Aprobar</button>
          )}
          {!editando && !datos.en_papelera && (
            <button type="button" className="btn-secundario-outline btn-chico" onClick={() => { setEditando(true); setAviso({ error: '', ok: '' }); }}>Editar datos</button>
          )}
          <MenuPuntos opciones={opciones} etiqueta="Acciones de la cuenta" />
        </div>
      </div>
      <Aviso error={aviso.error} ok={aviso.ok} />

      {editando ? (
        <FormularioEdicion
          tipo={tipo} datos={{ ...datos, id }}
          onCancelar={() => setEditando(false)}
          onGuardado={() => { cargar(); setEditando(false); setAviso({ error: '', ok: 'Cambios guardados. Le avisamos al usuario.' }); }}
        />
      ) : (
        <>
          <PestanasInternas pestanas={pestanas} activa={activa} onCambiar={cambiarPestana} etiqueta="Secciones de la cuenta" />

          {activa === 'perfil' && (
            <>
              <ResumenCuenta items={[
                { rotulo: 'Alta', valor: formatFechaDMA(datos.cuenta.fecha_registro) },
                { rotulo: 'Última actividad', valor: datos.cuenta.ultima_actividad ? formatFechaDMA(datos.cuenta.ultima_actividad) : null },
                { rotulo: '¿Está buscando?', valor: ESTADO_BUSQUEDA_ROOKEE[datos.cuenta.estado_busqueda] },
                { rotulo: 'Email', valor: datos.cuenta.email_verificado ? 'Verificado' : 'Sin verificar' },
                { rotulo: 'Conversaciones', valor: datos.cuenta.conversaciones },
              ]} />
              <PerfilEstudianteSecciones
                c={p} desde={1}
                onVerCV={() => abrirArchivo(`/admin/estudiantes/${id}/cv`)}
                onDescargarCertificado={(certId) => abrirArchivo(`/admin/estudiantes/${id}/certificados/${certId}`)}
              />
            </>
          )}
          {activa === 'datos' && (
            <>
              {esEmpresa && datos.verificacion && <VerificacionEmpresa v={datos.verificacion} onVerDocumento={(docId) => abrirArchivo(`/admin/empresas/${id}/documento-verificacion/${docId}`)} />}
              <div className="detalle-seccion">
                <div className="perfil-grid">
                  {[...datos.solo_lectura, ...datos.editables].map((c) => (
                    <div key={c.rotulo} className={`perfil-item ${c.tipo === 'largo' || Array.isArray(c.valor) ? 'perfil-item-full' : ''}`}>
                      <span className="perfil-label">{c.rotulo}</span>
                      <span className="perfil-value facultad-texto-libre">{Array.isArray(c.valor) ? (c.valor.length ? c.valor.join('\n') : '—') : mostrar(c.valor)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          {activa === 'aplicaciones' && <Aplicaciones filas={datos.aplicaciones} onVerCuenta={onVerCuenta} />}
          {activa === 'busquedas' && <Busquedas filas={datos.busquedas} pedir={pedir} />}
          {activa === 'equipo' && (
            <EquipoEmpresaAdmin
              filas={datos.equipo || []} pedir={pedir}
              base={esEmpresa ? `/admin/empresas/${id}` : `/admin/facultades/${id}`} cuenta={esEmpresa ? 'empresa' : 'facultad'}
            />
          )}
          {activa === 'plan' && <PlanYPagos plan={datos.plan} empresa={cuenta} pedir={pedir} />}
          {activa === 'reportes' && (
            datos.reportes.length
              ? datos.reportes.map((r) => <ReporteAdmin key={r.id} r={r} onCambio={cargar} onVerCuenta={onVerCuenta} />)
              : <p className="admin-vacio">No hay reportes de conversaciones con esta cuenta.</p>
          )}
          {activa === 'historial' && <Historial filas={datos.historial} />}
        </>
      )}
    </div>
  );
}
