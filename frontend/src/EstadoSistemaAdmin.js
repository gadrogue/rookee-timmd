import { useEffect, useState } from 'react';
import { api, Aviso } from './panelComun';
import Cargando from './Cargando';
import { formatFechaHora } from './adminAcciones';
import './EstadisticasAdmin.css';
import './EstadoSistemaAdmin.css';

// "Estado del sistema" del panel admin (2026-11-21): lo que corre por detrás.
// GET /admin/sistema (app/routers/admin_sistema.py). Los contadores y errores
// se guardan desde el 21/11/2026: antes solo iban a la consola.

const INICIO_REGISTRO = '2026-11-21';
const ORIGEN = { mail: 'Mail', tarea: 'Tarea diaria', afip: 'AfipSDK', pdf: 'PDF' };

const hora = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const num = (n) => (n || 0).toLocaleString('es-AR');
const diaCorto = (iso) => { const [, m, d] = iso.split('-'); return `${Number(d)}/${Number(m)}`; };

function resumenTarea(r) {
  if (!r) return null;
  const partes = [`${num(r.mails)} ${r.mails === 1 ? 'mail' : 'mails'}`];
  if (r.semanal) partes.push('con el resumen semanal');
  if (r.sedes_ubicadas) partes.push(`${num(r.sedes_ubicadas)} sedes ubicadas en el mapa`);
  if (r.justificaciones_corregidas) partes.push(`${num(r.justificaciones_corregidas)} justificaciones corregidas`);
  return partes.join(' · ');
}

function TareaDiaria({ t }) {
  let estado; let tono = '';
  if (t.error && t.corrio_hoy) { estado = `Falló hoy a las ${hora(t.termino || t.arranco)}`; tono = 'peor'; }
  else if (t.corrio_hoy && t.termino) estado = `Corrió hoy a las ${hora(t.arranco)} y terminó bien`;
  else if (t.corrio_hoy) estado = `Arrancó hoy a las ${hora(t.arranco)}`;
  else if (t.atrasada) { estado = 'Hoy todavía no corrió'; tono = 'peor'; }
  else estado = `Hoy corre desde las ${t.hora}`;
  return (
    <div className="est-tile">
      <span className="est-tile-rotulo">Tarea diaria</span>
      <span className={`sis-estado${tono ? ` sis-estado-${tono}` : ''}`}>{estado}</span>
      {t.error && <span className="sis-error-texto">{t.error}</span>}
      {!t.error && t.resultado && <span className="est-delta">Mandó {resumenTarea(t.resultado)}</span>}
      <span className="est-tile-total">
        {t.arranco ? `Última corrida: ${formatFechaHora(t.arranco)}` : 'Nunca corrió en esta base'}
        {' · '}avisos, recordatorios, vencimientos y papelera
      </span>
    </div>
  );
}

function Mails({ m }) {
  const enviados = m.enviados.reduce((s, n) => s + n, 0);
  const fallidos = m.fallidos.reduce((s, n) => s + n, 0);
  const tope = Math.max(...m.enviados.map((n, i) => n + m.fallidos[i]), 1);
  return (
    <div className="est-tile">
      <span className="est-tile-rotulo">Mails · últimos 7 días</span>
      <span className="est-tile-valor">{num(enviados)} <span className="sis-unidad">enviados</span></span>
      <span className={`est-delta${fallidos ? ' sis-peor' : ''}`}>
        {fallidos ? `${num(fallidos)} ${fallidos === 1 ? 'falló' : 'fallaron'}: mirá los errores de abajo` : 'Ninguno falló'}
      </span>
      <div className="sis-barras" role="img"
        aria-label={m.dias.map((d, i) => `${diaCorto(d)}: ${m.enviados[i]} enviados, ${m.fallidos[i]} fallidos`).join('; ')}>
        {m.dias.map((d, i) => (
          <span key={d} className="sis-barra" title={`${diaCorto(d)}: ${m.enviados[i]} enviados${m.fallidos[i] ? `, ${m.fallidos[i]} fallidos` : ''}`}>
            <span className="sis-barra-fallidos" style={{ height: `${(m.fallidos[i] / tope) * 100}%` }} />
            <span className="sis-barra-enviados" style={{ height: `${(m.enviados[i] / tope) * 100}%` }} />
          </span>
        ))}
      </div>
      <span className="est-tile-total">
        {m.configurado ? 'Por Resend' : 'Sin RESEND_API_KEY: los mails se imprimen en la consola y no se cuentan'}
      </span>
    </div>
  );
}

function Afip({ a }) {
  const pct = Math.min(100, Math.round((a.mes / a.tope) * 100));
  const cerca = pct >= 80;
  const hoy = new Date();
  const desdeElInicio = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}` === INICIO_REGISTRO.slice(0, 7);
  return (
    <div className="est-tile">
      <span className="est-tile-rotulo">Consultas a AfipSDK · este mes</span>
      <span className="est-tile-valor">{num(a.mes)} <span className="sis-unidad">de {num(a.tope)}</span></span>
      <div className="sis-medidor" role="img" aria-label={`${pct}% del tope mensual`}>
        <span className={cerca ? 'sis-medidor-cerca' : ''} style={{ width: `${pct}%` }} />
      </div>
      <span className={`est-delta${cerca ? ' sis-peor' : ''}`}>
        {cerca ? `Va por el ${pct}% del tope del plan gratis` : `${pct}% del tope del plan gratis`}
      </span>
      <span className="est-tile-total">
        {a.configurado ? 'Una por cada verificación de CUIT de empresa o facultad' : 'Sin AFIPSDK_ACCESS_TOKEN: no se consulta'}
        {desdeElInicio && ' · se cuenta desde el 21/11'}
      </span>
    </div>
  );
}

export default function EstadoSistemaAdmin() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/admin/sistema').then(setD).catch((e) => setError(e.message));
  }, []);
  if (error) return <Aviso error={error} />;
  if (!d) return <Cargando texto="Revisando el sistema" />;

  return (
    <div className="est">
      {d.configuracion.length > 0 && (
        <section className="est-pregunta">
          <h3 className="admin-subtitulo">Para revisar en la configuración</h3>
          <ul className="sis-config">
            {d.configuracion.map((c) => (
              <li key={c.texto} className={`admin-aviso ${c.nivel === 'error' ? 'admin-aviso-error' : 'sis-config-aviso'}`}>{c.texto}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="est-pregunta">
        <h3 className="admin-subtitulo">Lo que corre por detrás</h3>
        <div className="est-tiles sis-tiles">
          <TareaDiaria t={d.tarea} />
          <Mails m={d.mails} />
          <Afip a={d.afip} />
        </div>
      </section>

      <section className="est-pregunta">
        <h3 className="admin-subtitulo">Últimos errores</h3>
        {d.errores.length === 0 ? (
          <p className="est-vacio">Sin errores registrados en los últimos 90 días{Date.now() < new Date('2027-02-19T00:00:00-03:00').getTime() ? ' (se guardan desde el 21/11/2026)' : ''}.</p>
        ) : (
          <div className="admin-tabla-wrap">
            <table className="admin-tabla">
              <thead><tr><th>Cuándo</th><th>Dónde</th><th>Qué pasó</th></tr></thead>
              <tbody>
                {d.errores.map((e) => (
                  <tr key={e.id}>
                    <td className="admin-celda-fecha">{formatFechaHora(e.fecha)}</td>
                    <td>{ORIGEN[e.origen] || e.origen}</td>
                    <td className="sis-error-detalle">{e.detalle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
