import { useEffect, useState } from 'react';
import { api, Aviso } from './panelComun';
import Cargando from './Cargando';
import { precioPedido } from './adminAcciones';
import { formatoPesos } from './planBusqueda';
import './EstadisticasAdmin.css';

// Estadísticas del panel admin (2026-11-20, boceto aprobado
// https://claude.ai/artifact/9LtvmEtgbpR378vxNQyJhB). Ordenadas por cuatro
// preguntas; cada número del período se compara con el período anterior del
// mismo largo. Datos de GET /admin/metricas?dias=7|30|90.

const PERIODOS = [7, 30, 90];

const num = (n, decimales = 0) => (n === null || n === undefined ? '—' : n.toLocaleString('es-AR', {
  minimumFractionDigits: decimales, maximumFractionDigits: decimales,
}));
const pct = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : null);

// Diferencia contra el período anterior. `mejor` dice qué dirección es buena
// ('sube' o 'baja') para pintarla: azul si mejoró, rojo si empeoró.
// `unidad` = 'pts' para porcentajes (la diferencia va en puntos).
function Delta({ valor, antes, mejor = 'sube', unidad, formato = num }) {
  if (valor === null || valor === undefined || antes === null || antes === undefined) {
    return <span className="est-delta">Sin dato del período anterior</span>;
  }
  const diff = valor - antes;
  const antesTxt = unidad === 'pts' ? `${num(antes)}%` : formato(antes);
  if (Math.abs(diff) < 0.05) return <span className="est-delta">Igual · {antesTxt} antes</span>;
  let cambio;
  if (unidad === 'pts') cambio = `${num(Math.abs(diff))} pts`;
  else if (antes >= 10 && formato === num) cambio = `${Math.round(Math.abs(diff) / antes * 100)}%`;
  else cambio = formato(Math.abs(diff));
  const bueno = (diff > 0) === (mejor === 'sube');
  return (
    <span className="est-delta">
      <b className={bueno ? 'est-mejor' : 'est-peor'}>{diff > 0 ? '▲' : '▼'} {cambio}</b> · {antesTxt} antes
    </span>
  );
}

function Tile({ rotulo, valor, antes, mejor, unidad, formato = num, total }) {
  const mostrado = unidad === 'pts' ? (valor === null ? '—' : `${num(valor)}%`) : formato(valor);
  return (
    <div className="est-tile">
      <span className="est-tile-rotulo">{rotulo}</span>
      <span className="est-tile-valor">{mostrado}</span>
      <Delta valor={valor} antes={antes} mejor={mejor} unidad={unidad} formato={formato} />
      {total && <span className="est-tile-total">{total}</span>}
    </div>
  );
}

function Pregunta({ titulo, bajada, children }) {
  return (
    <section className="est-pregunta">
      <header>
        <h3 className="admin-subtitulo">{titulo}</h3>
        {bajada && <p className="est-bajada">{bajada}</p>}
      </header>
      {children}
    </section>
  );
}

function Caja({ titulo, ayuda, children, className = '' }) {
  return (
    <div className={`est-caja ${className}`}>
      {titulo && <h4 className="est-caja-titulo">{titulo}</h4>}
      {ayuda && <p className="est-caja-ayuda">{ayuda}</p>}
      {children}
    </div>
  );
}

// Altas por semana: barras de un solo color; la semana en curso, más clara.
function BarrasSemanas({ titulo, serie, inicios }) {
  const W = 460; const H = 150; const IZQ = 30; const ABAJO = 22; const ARRIBA = 16;
  const tope = Math.max(...serie, 1);
  const paso = tope <= 5 ? 1 : Math.pow(10, Math.floor(Math.log10(tope)));
  const max = Math.ceil(tope / paso) * paso;
  const ancho = (W - IZQ) / serie.length;
  const y = (v) => H - ABAJO - (v / max) * (H - ABAJO - ARRIBA);
  const etiqueta = (iso) => { const [, m, d] = iso.split('-'); return `${Number(d)}/${Number(m)}`; };
  const ultimaCompleta = serie.length - 2;
  const marcas = max === 1 ? [0, 1] : [0, max / 2, max];
  return (
    <Caja titulo={titulo} ayuda="Últimas 12 semanas, de lunes a domingo. La última está en curso.">
      <svg className="est-semanas" viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`${titulo}: ${serie.map((v, i) => `semana del ${etiqueta(inicios[i])}, ${v}`).join('; ')}`}>
        {marcas.map((t) => (
          <g key={t}>
            <line className="est-grid" x1={IZQ} x2={W} y1={y(t)} y2={y(t)} />
            <text className="est-eje" x={IZQ - 6} y={y(t) + 3} textAnchor="end">{Number.isInteger(t) ? t : ''}</text>
          </g>
        ))}
        {serie.map((v, i) => {
          const x = IZQ + i * ancho + ancho * 0.2;
          const w = ancho * 0.6;
          const enCurso = i === serie.length - 1;
          return (
            <g key={inicios[i]} className="est-barra-grupo">
              <title>{`Semana del ${etiqueta(inicios[i])}: ${v}${enCurso ? ' (en curso)' : ''}`}</title>
              <rect className={`est-barra${enCurso ? ' est-barra-en-curso' : ''}`} x={x} y={y(v)}
                width={w} height={Math.max(0, H - ABAJO - y(v))} rx="3" />
              <rect className="est-barra-hit" x={IZQ + i * ancho} y="0" width={ancho} height={H} />
              {(i % 3 === 0 || enCurso) && (
                <text className="est-eje" x={x + w / 2} y={H - 6} textAnchor="middle">{etiqueta(inicios[i])}</text>
              )}
              {i === ultimaCompleta && (
                <text className="est-barra-valor" x={x + w / 2} y={y(v) - 5} textAnchor="middle">{v}</text>
              )}
            </g>
          );
        })}
      </svg>
    </Caja>
  );
}

// Las aplicaciones de antes del 20/11/2026 no tienen fecha exacta (se
// completaron con la última acción, migrar_ronda92.py). La aclaración se muestra
// solo mientras el período o el anterior, con el que se compara, las incluye.
const INICIO_FECHA_APLICACION = new Date('2026-11-20T00:00:00-03:00');
const incluyeAplicacionesAproximadas = (dias) => Date.now() - 2 * dias * 86400000 < INICIO_FECHA_APLICACION.getTime();

function Recorrido({ a, b, dias }) {
  const pasos = [
    { nombre: 'Aplicaciones', detalle: 'rookees que aplicaron', clave: 'aplicaciones' },
    { nombre: 'Vistas por la empresa', detalle: 'abrió la aplicación', clave: 'vistas' },
    { nombre: 'Con contacto', detalle: 'chat iniciado o contacto pedido', clave: 'contactos' },
    { nombre: 'Contrataciones', detalle: 'eligió a un rookee al cubrir', clave: 'contrataciones' },
  ];
  const base = Math.max(a.aplicaciones, 1);
  return (
    <Caja className="est-recorrido">
      {pasos.map((p, i) => {
        const v = a[p.clave];
        const previo = i ? a[pasos[i - 1].clave] : null;
        const tasa = i ? pct(v, previo) : null;
        return (
          <div key={p.clave} className="est-paso">
            <div className="est-paso-nombre">{p.nombre}<small>{p.detalle}</small></div>
            <div className="est-paso-barra" aria-hidden="true">
              <span style={{ width: `${v ? Math.max(1.5, Math.min(100, (v / base) * 100)) : 0}%` }} />
            </div>
            <div className="est-paso-numero">
              <span className="est-paso-cifra"><b>{num(v)}</b>{tasa !== null && tasa <= 100 && <> · {tasa}%</>}</span>
              <Delta valor={v} antes={b[p.clave]} />
            </div>
          </div>
        );
      })}
      <p className="est-nota">
        Cada paso cuenta lo que pasó en el período: una vista o un contacto puede ser de una aplicación anterior.
        {incluyeAplicacionesAproximadas(dias) && ' Las aplicaciones de antes del 20/11/2026 tienen fecha aproximada.'}
      </p>
    </Caja>
  );
}

function Cubiertas({ a, b }) {
  const total = a.cubiertas.rookee + a.cubiertas.externo + a.cubiertas.no_informa;
  const totalAntes = b.cubiertas.rookee + b.cubiertas.externo + b.cubiertas.no_informa;
  const partes = [
    { clave: 'rookee', texto: 'Con un rookee' },
    { clave: 'externo', texto: 'Por fuera de rookee' },
    { clave: 'no_informa', texto: 'No dijeron' },
  ];
  return (
    <Caja titulo="Cómo se cubrieron las búsquedas"
      ayuda={<>{num(total)} cubiertas en el período · <Delta valor={total} antes={totalAntes} /></>}>
      {total === 0 ? <p className="est-vacio">Ninguna búsqueda se cubrió en el período.</p> : (
        <>
          <div className="est-partida" role="img"
            aria-label={partes.map((p) => `${p.texto}: ${a.cubiertas[p.clave]}`).join(', ')}>
            {partes.map((p) => a.cubiertas[p.clave] > 0 && (
              <span key={p.clave} className={`est-partida-${p.clave}`} style={{ flex: a.cubiertas[p.clave] }} />
            ))}
          </div>
          <div className="est-leyenda">
            {partes.map((p) => (
              <span key={p.clave}><i className={`est-partida-${p.clave}`} />{p.texto} · {num(a.cubiertas[p.clave])}
                {p.clave === 'rookee' && ` (${pct(a.cubiertas.rookee, total)}%)`}</span>
            ))}
          </div>
        </>
      )}
    </Caja>
  );
}

function Mini({ rotulo, children }) {
  return <div className="est-mini"><span className="est-tile-rotulo">{rotulo}</span>{children}</div>;
}

function Facultades({ m }) {
  const a = m.actual; const b = m.anterior; const t = m.totales;
  const parte = pct(a.rookees_de_facultad, a.rookees_hasta);
  const parteAntes = pct(b.rookees_de_facultad, b.rookees_hasta);
  return (
    <Pregunta titulo="¿Las facultades suman?" bajada="Qué parte de los rookees llega por una facultad y si revisan lo que se les pide.">
      <div className="est-tiles">
        <Tile rotulo="Rookees de una facultad aprobada" valor={parte} antes={parteAntes} unidad="pts"
          total={`${num(a.rookees_de_facultad)} de ${num(a.rookees_hasta)}`} />
        <Tile rotulo="Postulaciones que decidió una facultad" valor={a.decisiones_facultad} antes={b.decisiones_facultad} />
        <Tile rotulo="Empresas a las que limitaron el acceso" valor={a.accesos_limitados} antes={b.accesos_limitados} mejor="baja"
          total={`${num(t.accesos_limitados)} en total · ${num(t.facultades_que_limitan)} ${t.facultades_que_limitan === 1 ? 'facultad' : 'facultades'}`} />
      </div>
      {m.facultades.length === 0 ? <p className="est-vacio">Todavía no hay facultades aprobadas.</p> : (
        <div className="est-tabla-caja">
          <table className="admin-tabla est-tabla">
            <thead>
              <tr>
                <th>Facultad</th><th className="est-n">Rookees</th><th className="est-n">Nuevos</th>
                <th className="est-n">Aplicaciones</th><th className="est-n">Decidió</th><th>Revisión de postulaciones</th>
              </tr>
            </thead>
            <tbody>
              {m.facultades.map((f) => (
                <tr key={f.id}>
                  <td>{f.nombre}</td>
                  <td className="est-n">{num(f.rookees)}</td>
                  <td className="est-n">{num(f.nuevos)}</td>
                  <td className="est-n">{num(f.aplicaciones)}</td>
                  <td className="est-n">{num(f.decisiones)}</td>
                  <td>{f.revision_activada ? 'Activada' : 'Apagada'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="est-nota">Nuevos, aplicaciones y decisiones son del período elegido.</p>
        </div>
      )}
    </Pregunta>
  );
}

function resumenPedidos(pedidos) {
  const packs = pedidos.filter((p) => p.tipo === 'creditos');
  const renov = pedidos.filter((p) => p.tipo === 'renovacion');
  return {
    packs: packs.length,
    enPacks: packs.reduce((s, p) => s + (p.cantidad || 0), 0),
    renovaciones: renov.length,
    renov60: renov.filter((p) => p.dias !== 30).length,
    renov30: renov.filter((p) => p.dias === 30).length,
    facturado: pedidos.reduce((s, p) => s + (precioPedido(p) || 0), 0),
  };
}

export default function EstadisticasAdmin() {
  const [dias, setDias] = useState(30);
  const [m, setM] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    setError('');
    api(`/admin/metricas?dias=${dias}`)
      .then((d) => { if (vigente) setM(d); })
      .catch((e) => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [dias]);

  if (error) return <Aviso error={error} />;
  if (!m) return <Cargando texto="Calculando las estadísticas" />;
  const a = m.actual; const b = m.anterior; const t = m.totales;
  const pa = resumenPedidos(a.pedidos); const pb = resumenPedidos(b.pedidos);
  const cargando = m.dias !== dias;

  return (
    <div className={`est${cargando ? ' est-actualizando' : ''}`}>
      <div className="est-cabecera">
        <p className="est-comparacion">Últimos {m.dias} días, comparado con los {m.dias} días anteriores</p>
        <div className="selector-pastillas" role="group" aria-label="Período">
          {PERIODOS.map((d) => (
            <button key={d} type="button" className={dias === d ? 'activo' : ''} aria-pressed={dias === d}
              onClick={() => setDias(d)}>{d} días</button>
          ))}
        </div>
      </div>

      <Pregunta titulo="¿Crece?" bajada="Quién se sumó en el período. El total va abajo como contexto.">
        <div className="est-tiles">
          <Tile rotulo="Rookees nuevos" valor={a.rookees_nuevos} antes={b.rookees_nuevos}
            total={`${num(t.rookees)} en total · ${num(t.buscando)} buscando`} />
          <Tile rotulo="Empresas nuevas" valor={a.empresas_nuevas} antes={b.empresas_nuevas}
            total={`${num(t.empresas)} en total · ${num(t.verificadas)} verificadas`} />
          <Tile rotulo="Búsquedas publicadas" valor={a.busquedas_publicadas} antes={b.busquedas_publicadas}
            total={`${num(t.busquedas_activas)} activas hoy · ${num(t.busquedas_pausadas)} pausadas`} />
          <Tile rotulo="Facultades nuevas" valor={a.facultades_nuevas} antes={b.facultades_nuevas}
            total={`${num(t.facultades_aprobadas)} ${t.facultades_aprobadas === 1 ? 'aprobada' : 'aprobadas'} · ${num(t.facultades_pendientes)} esperando`} />
        </div>
        <div className="est-dos">
          <BarrasSemanas titulo="Rookees nuevos por semana" serie={m.semanas.rookees} inicios={m.semanas.inicios} />
          <BarrasSemanas titulo="Empresas nuevas por semana" serie={m.semanas.empresas} inicios={m.semanas.inicios} />
        </div>
      </Pregunta>

      <Pregunta titulo="¿Funciona?" bajada="Lo que pasó en el período, paso por paso. El porcentaje es contra el paso anterior.">
        <Recorrido a={a} b={b} dias={m.dias} />
        <div className="est-dos">
          <Cubiertas a={a} b={b} />
          <Caja titulo="Qué tan rápido responden" ayuda="Promedios del período">
            <div className="est-minis">
              <Mini rotulo="Días hasta que la empresa ve una aplicación">
                <span className="est-mini-valor">{num(a.dias_hasta_ver, 1)}</span>
                <Delta valor={a.dias_hasta_ver} antes={b.dias_hasta_ver} mejor="baja" formato={(n) => num(n, 1)} />
              </Mini>
              <Mini rotulo="Chats de empresas con respuesta del rookee">
                <span className="est-mini-valor">{a.chats_iniciados ? `${pct(a.chats_con_respuesta, a.chats_iniciados)}%` : '—'}</span>
                <Delta valor={pct(a.chats_con_respuesta, a.chats_iniciados)} antes={pct(b.chats_con_respuesta, b.chats_iniciados)} unidad="pts" />
                <span className="est-tile-total">{num(a.chats_con_respuesta)} de {num(a.chats_iniciados)} iniciados</span>
              </Mini>
            </div>
          </Caja>
        </div>
        <Caja titulo={<>Dónde se traba ahora <span className="est-chip">estado de hoy</span></>}
          ayuda="Lo que está esperando a alguien, sin comparación con antes.">
          <div className="est-trabas">
            <Mini rotulo="Aplicaciones sin ver hace más de 10 días"><span className="est-mini-valor">{num(m.trabas.aplicaciones_sin_ver)}</span></Mini>
            <Mini rotulo="Búsquedas activas sin movimiento hace más de 30 días"><span className="est-mini-valor">{num(m.trabas.busquedas_sin_movimiento)}</span></Mini>
            <Mini rotulo="Chats donde la empresa no responde hace más de 7 días"><span className="est-mini-valor">{num(m.trabas.empresa_sin_responder)}</span></Mini>
            <Mini rotulo="Chats donde el rookee no responde hace más de 7 días"><span className="est-mini-valor">{num(m.trabas.rookee_sin_responder)}</span></Mini>
          </div>
        </Caja>
      </Pregunta>

      <Pregunta titulo="¿Se cobra?"
        bajada="Solo pedidos aprobados. No cuentan el premium de cortesía, las búsquedas sumadas a mano ni las cuentas de demostración.">
        <div className="est-tiles">
          <Tile rotulo="Búsquedas pagas publicadas" valor={a.pagas_publicadas} antes={b.pagas_publicadas}
            total={a.busquedas_publicadas ? `${pct(a.pagas_publicadas, a.busquedas_publicadas)}% de las publicadas` : null} />
          <Tile rotulo="Packs vendidos" valor={pa.packs} antes={pb.packs}
            total={`${num(pa.enPacks)} búsquedas en packs`} />
          <Tile rotulo="Renovaciones cobradas" valor={pa.renovaciones} antes={pb.renovaciones}
            total={`${num(pa.renov60)} de 60 días · ${num(pa.renov30)} de 30`} />
          <Tile rotulo="Facturado a precio de lista" valor={pa.facturado} antes={pb.facturado} formato={formatoPesos}
            total="Estimado, sin IVA ni descuentos" />
        </div>
        <div className="est-dos">
          <Caja titulo="Primera vez que pagan" ayuda="Empresas con su primer pedido aprobado en el período">
            <span className="est-mini-valor">{num(a.primera_vez_pagan)}</span>{' '}
            {a.primera_vez_pagan > 0 && (
              <span className="est-tile-total">· {num(a.primera_vez_con_gratis)} habían publicado antes una búsqueda gratis</span>
            )}
            <div><Delta valor={a.primera_vez_pagan} antes={b.primera_vez_pagan} /></div>
          </Caja>
          <Caja titulo="Búsquedas compradas sin usar" ayuda="Ya están cobradas: si vencen sin usarse, la empresa siente que perdió plata.">
            <span className="est-mini-valor">{num(t.compradas_sin_usar)}</span>{' '}
            <span className="est-tile-total">· {num(t.compradas_vencen_30)} vencen en los próximos 30 días</span>
          </Caja>
        </div>
      </Pregunta>

      <Facultades m={m} />
    </div>
  );
}
