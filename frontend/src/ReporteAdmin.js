import React, { useState } from 'react';
import Cargando from './Cargando';
import { api, Aviso } from './panelComun';
import { formatFechaDMA } from './formatoFecha';
import { useConfirmar, confirmacionCuenta, EnlaceCuenta, formatFechaHora } from './adminAcciones';

// Un reporte de conversación en el panel de administración (sección Reportes y
// pestaña Reportes del perfil de una cuenta). Los nombres llevan al perfil de
// cada parte; los mensajes muestran fecha y hora.

export default function ReporteAdmin({ r, onCambio, onVerCuenta }) {
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState(null);
  const [nota, setNota] = useState(r.nota_admin || '');
  const [aviso, setAviso] = useState({ error: '', ok: '' });

  const alternar = async () => {
    setAbierto(!abierto);
    if (!abierto && !mensajes) {
      try { setMensajes(await api(`/admin/reportes/${r.id}/mensajes`)); }
      catch (e) { setAviso({ error: e.message, ok: '' }); }
    }
  };
  const resolver = async () => {
    try { await api(`/admin/reportes/${r.id}/resolver`, { metodo: 'POST', cuerpo: { nota } }); onCambio(); }
    catch (e) { setAviso({ error: e.message, ok: '' }); }
  };
  const reabrir = async () => {
    try { await api(`/admin/reportes/${r.id}/reabrir`, { metodo: 'POST' }); onCambio(); }
    catch (e) { setAviso({ error: e.message, ok: '' }); }
  };
  // Quien recibió el reporte es la contraparte de quien lo hizo.
  const reportado = r.reportado_por === 'alumno'
    ? { nombre: r.empresa, ruta: '/admin/empresas', id: r.empresa_id, tipo: 'la empresa' }
    : { nombre: r.alumno, ruta: '/admin/estudiantes', id: r.alumno_id, tipo: 'el rookee' };
  const [modal, pedir] = useConfirmar((ok) => setAviso({ error: '', ok }));
  const suspender = () => {
    setAviso({ error: '', ok: '' });
    pedir(confirmacionCuenta('suspender', reportado));
  };

  const rookee = <EnlaceCuenta seccion="estudiantes" id={r.alumno_id} onVerCuenta={onVerCuenta}>{r.alumno}</EnlaceCuenta>;
  const empresa = <EnlaceCuenta seccion="empresas" id={r.empresa_id} onVerCuenta={onVerCuenta}>{r.empresa}</EnlaceCuenta>;

  return (
    <div className="admin-reporte">
      {modal}
      <div className="admin-reporte-cabecera">
        <div>
          <div className="admin-celda-principal">{r.motivo_texto}</div>
          <div className="admin-celda-secundaria">
            Reportó {r.reportado_por === 'alumno' ? <>el rookee {rookee}</> : <>la empresa {empresa}</>}
            {' · '}contra {r.reportado_por === 'alumno' ? <>la empresa {empresa}</> : <>el rookee {rookee}</>}
            {' · '}{formatFechaDMA(r.fecha)}
            {r.bloqueada_por && ' · conversación bloqueada'}
          </div>
          {r.detalle && <p className="admin-reporte-detalle">“{r.detalle}”</p>}
        </div>
        <button type="button" className="btn-secundario-outline btn-chico" onClick={alternar}>{abierto ? 'Ocultar conversación' : 'Ver conversación'}</button>
      </div>
      {abierto && (
        <div className="admin-mensajes">
          {!mensajes && <Cargando />}
          {mensajes && mensajes.length === 0 && <p className="admin-vacio">La conversación no tiene mensajes.</p>}
          {mensajes && mensajes.map((m) => (
            <div key={m.id} className={`admin-mensaje admin-mensaje-${m.remitente}`}>
              <div className="admin-mensaje-meta">{m.remitente === 'alumno' ? r.alumno : r.empresa} · {formatFechaHora(m.fecha)}</div>
              <div>{m.eliminado ? <em>Mensaje eliminado</em> : m.contenido}</div>
              {m.adjunto && <div className="admin-mensaje-meta">Adjunto: {m.adjunto}</div>}
              {m.versiones && m.versiones.length > 0 && (
                <div className="admin-mensaje-versiones">
                  <div className="admin-mensaje-meta">Editado. Antes decía:</div>
                  {m.versiones.map((v, i) => (
                    <div key={i} className="admin-mensaje-version">“{v.contenido}”</div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Aviso error={aviso.error} ok={aviso.ok} />
      {r.resuelto ? (
        <div className="admin-reporte-pie">
          <span className="admin-celda-secundaria">Resuelto el {formatFechaDMA(r.resuelto_en)}{r.nota_admin ? ` — ${r.nota_admin}` : ''}</span>
          <button type="button" className="btn-secundario-outline btn-chico" onClick={reabrir}>Reabrir</button>
        </div>
      ) : (
        <div className="admin-reporte-pie">
          <input className="admin-input admin-nota" placeholder="Nota interna (opcional)" value={nota} maxLength={1000} onChange={(e) => setNota(e.target.value)} />
          <button type="button" className="btn-secundario-outline btn-chico admin-btn-peligro" onClick={suspender}>Suspender a {reportado.tipo}</button>
          <button type="button" className="btn-primario btn-chico" onClick={resolver}>Marcar como resuelto</button>
        </div>
      )}
    </div>
  );
}
