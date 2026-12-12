import React, { useEffect, useState } from 'react';
import { api, Aviso, Paginacion, useListaPaginada } from './panelComun';
import { EnlaceCuenta, formatFechaHora, useConfirmar } from './adminAcciones';
import Cargando from './Cargando';
import './BotonComentarios.css';

// Sección "Comentarios" del panel admin (2026-11-27): los errores y
// sugerencias que cargan rookees, empresas y facultades con el botón flotante
// (BotonComentarios.js). API en app/routers/comentarios.py. `ver` (de
// ?ver=<id>, lo usa el aviso de la campanita) muestra solo ese comentario.
// Reusa las clases `admin-reporte*` de PanelAdmin.css.

const TIPO = { error: 'Algo no funciona', sugerencia: 'Idea o mejora', otro: 'Otra cosa' };
const ROL = { alumno: 'Rookee', empresa: 'Empresa', facultad: 'Facultad' };
const SECCION_CUENTA = { alumno: 'estudiantes', empresa: 'empresas', facultad: 'facultades' };
const ESTADO = { nuevo: 'Nuevo', visto: 'Visto', resuelto: 'Resuelto' };

const FILTROS_ESTADO = [['pendientes', 'Pendientes'], ['resuelto', 'Resueltos'], ['', 'Todos']];
const FILTROS_TIPO = [['', 'Todos los tipos'], ['error', 'Errores'], ['sugerencia', 'Ideas'], ['otro', 'Otros']];

// "Chrome 131 · Windows" a partir del user agent, para leerlo de un vistazo.
function navegadorCorto(ua) {
  if (!ua) return '';
  const nav = (/Edg\/(\d+)/.exec(ua) && `Edge ${/Edg\/(\d+)/.exec(ua)[1]}`)
    || (/Chrome\/(\d+)/.exec(ua) && `Chrome ${/Chrome\/(\d+)/.exec(ua)[1]}`)
    || (/Firefox\/(\d+)/.exec(ua) && `Firefox ${/Firefox\/(\d+)/.exec(ua)[1]}`)
    || (/Version\/(\d+).*Safari/.exec(ua) && `Safari ${/Version\/(\d+)/.exec(ua)[1]}`)
    || 'Otro navegador';
  const so = (/Android/.test(ua) && 'Android') || (/iPhone|iPad/.test(ua) && 'iOS')
    || (/Windows/.test(ua) && 'Windows') || (/Mac OS/.test(ua) && 'Mac') || (/Linux/.test(ua) && 'Linux') || '';
  return [nav, so].filter(Boolean).join(' · ');
}

function Captura({ id }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let vivo = true;
    let creada = null;
    api(`/admin/comentarios/capturas/${id}`, { blob: true })
      .then((b) => { creada = URL.createObjectURL(b); if (vivo) setUrl(creada); })
      .catch(() => { if (vivo) setError(true); });
    return () => { vivo = false; if (creada) URL.revokeObjectURL(creada); };
  }, [id]);
  if (error) return <div className="comentarios-miniatura comentarios-miniatura-vacia">No se pudo cargar</div>;
  if (!url) return <div className="comentarios-miniatura" />;
  return (
    <a className="comentarios-miniatura comentarios-miniatura-grande" href={url} target="_blank" rel="noreferrer" title="Abrir en grande">
      <img src={url} alt="Captura del comentario" />
    </a>
  );
}

function Comentario({ c, onCambio, onBorrado, onVerCuenta }) {
  const [nota, setNota] = useState(c.nota_admin || '');
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [modal, pedir] = useConfirmar(() => onBorrado(c.id));

  const cambiar = async (cuerpo) => {
    setAviso({ error: '', ok: '' });
    try { onCambio(await api(`/admin/comentarios/${c.id}`, { metodo: 'PUT', cuerpo })); }
    catch (e) { setAviso({ error: e.message, ok: '' }); }
  };
  const borrar = () => pedir({
    titulo: 'Eliminar este comentario', textoConfirmar: 'Eliminar', peligro: true,
    texto: <p>Se borran el texto y las capturas. No se puede deshacer.</p>,
    ejecutar: () => api(`/admin/comentarios/${c.id}`, { metodo: 'DELETE' }),
  });

  return (
    <div className="admin-reporte">
      {modal}
      <div className="admin-reporte-cabecera">
        <div>
          <div className="admin-celda-principal">
            {TIPO[c.tipo] || c.tipo}{' '}
            <span className={`admin-chip${c.estado === 'nuevo' ? ' admin-chip-azul' : ''}`}>{ESTADO[c.estado]}</span>
          </div>
          <div className="admin-celda-secundaria">
            {ROL[c.cuenta_tipo]}{' · '}
            <EnlaceCuenta seccion={SECCION_CUENTA[c.cuenta_tipo]} id={c.cuenta_id} onVerCuenta={onVerCuenta}>{c.nombre || 'Sin nombre'}</EnlaceCuenta>
            {c.email && <> · <a className="facultad-enlace" href={`mailto:${c.email}`}>{c.email}</a></>}
            {' · '}{formatFechaHora(c.creado_en)}
          </div>
          <div className="admin-celda-secundaria">
            {c.pantalla && <>En <code>{c.pantalla}</code></>}
            {c.tamano_pantalla && ` · ${c.tamano_pantalla}`}
            {c.navegador && <span title={c.navegador}> · {navegadorCorto(c.navegador)}</span>}
          </div>
          <p className="admin-reporte-detalle comentarios-admin-texto">{c.texto}</p>
          {c.capturas.length > 0 && (
            <div className="comentarios-miniaturas">
              {c.capturas.map((id) => <Captura key={id} id={id} />)}
            </div>
          )}
        </div>
      </div>
      <Aviso error={aviso.error} ok={aviso.ok} />
      {c.estado === 'resuelto' ? (
        <div className="admin-reporte-pie">
          <span className="admin-celda-secundaria">Resuelto el {formatFechaHora(c.resuelto_en)}{c.nota_admin ? ` — ${c.nota_admin}` : ''}</span>
          <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={borrar}>Eliminar</button>
          <button type="button" className="btn-secundario-outline btn-chico" onClick={() => cambiar({ estado: 'visto' })}>Reabrir</button>
        </div>
      ) : (
        <div className="admin-reporte-pie">
          <input
            className="admin-input admin-nota" placeholder="Nota interna (opcional)" value={nota} maxLength={1000}
            onChange={(e) => setNota(e.target.value)}
            onBlur={() => { if (nota !== (c.nota_admin || '')) cambiar({ nota_admin: nota }); }}
          />
          <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={borrar}>Eliminar</button>
          {c.estado === 'nuevo' && (
            <button type="button" className="btn-secundario-outline btn-chico" onClick={() => cambiar({ estado: 'visto', nota_admin: nota })}>Marcar como visto</button>
          )}
          <button type="button" className="btn-primario btn-chico" onClick={() => cambiar({ estado: 'resuelto', nota_admin: nota })}>Marcar como resuelto</button>
        </div>
      )}
    </div>
  );
}

function Uno({ id, onVolver, onVerCuenta }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/admin/comentarios/${id}`).then(setC).catch((e) => setError(e.message));
  }, [id]);
  return (
    <>
      <button type="button" className="volver-btn" onClick={onVolver}>← Ver todos los comentarios</button>
      <Aviso error={error} />
      {!c && !error && <Cargando />}
      {c && <Comentario c={c} onCambio={setC} onBorrado={onVolver} onVerCuenta={onVerCuenta} />}
    </>
  );
}

export default function ComentariosAdmin({ ver, onVolver, onVerCuenta }) {
  const [estado, setEstado] = useState('pendientes');
  const [tipo, setTipo] = useState('');
  const { datos, pagina, setPagina, cargando, error, recargar } = useListaPaginada('/admin/comentarios', { estado, tipo });
  const [items, setItems] = useState([]);
  useEffect(() => { setItems(datos.items); }, [datos]);

  if (ver) return <Uno id={ver} onVolver={onVolver} onVerCuenta={onVerCuenta} />;

  const reemplazar = (nuevo) => {
    // Si deja de entrar en el filtro (ej. se resolvió en Pendientes), se recarga la lista.
    if ((estado === 'pendientes' && nuevo.estado === 'resuelto') || (estado === 'resuelto' && nuevo.estado !== 'resuelto')) recargar();
    else setItems((prev) => prev.map((x) => (x.id === nuevo.id ? nuevo : x)));
  };

  return (
    <>
      <div className="admin-filtros">
        {FILTROS_ESTADO.map(([v, t]) => (
          <button key={v || 'todos'} type="button" className={`btn-secundario-outline btn-chico ${estado === v ? 'btn-activo' : ''}`} onClick={() => setEstado(v)}>{t}</button>
        ))}
        <select className="admin-input" value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de comentario">
          {FILTROS_TIPO.map(([v, t]) => <option key={v || 'todos'} value={v}>{t}</option>)}
        </select>
      </div>
      <Aviso error={error} />
      {cargando && items.length === 0 && <Cargando />}
      {items.map((c) => <Comentario key={c.id} c={c} onCambio={reemplazar} onBorrado={recargar} onVerCuenta={onVerCuenta} />)}
      {!cargando && items.length === 0 && <p className="admin-vacio">No hay comentarios{estado === 'pendientes' ? ' pendientes' : estado === 'resuelto' ? ' resueltos' : ''}.</p>}
      <Paginacion total={datos.total} porPagina={datos.por_pagina} pagina={pagina} onCambiar={setPagina} />
    </>
  );
}
