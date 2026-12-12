import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatFechaDMA } from './formatoFecha';
import { etiquetaTipoPuesto } from './tipoPuesto';
import { chipPlanConEstado, chipPlanRelevante, vigenciaNormal, ofrecerRenovar, textoRenovar } from './planBusqueda';
import './TarjetaOferta.css';
import './PlanBusqueda.css';

// Una búsqueda en la lista de la empresa. Desde el 2026-11-23 (boceto
// https://claude.ai/artifact/Q9mW1reapfqCs8ggqcze9y) es una fila de una tabla
// liviana en vez de una tarjeta (antes, boceto
// https://claude.ai/artifact/5DPKfiZiGPvqY44cXfVeLM): columnas fijas para que
// "para revisar" quede siempre en el mismo lugar, el chip del plan solo cuando
// dice algo y una sola acción. La empresa ya conoce los datos de su búsqueda
// (sueldo, modalidad, área), así que no se repiten. Los datos salen de
// _armar_oferta_resumen (app/routers/empresas.py). El encabezado de las
// columnas y la franja de arriba los arma PanelEmpresa.js.

const DIA = 86400000;
const diasDesde = (f) => (f ? Math.max(0, Math.floor((Date.now() - new Date(f).getTime()) / DIA)) : null);
const diasHasta = (f) => Math.ceil((new Date(f).getTime() - Date.now()) / DIA);
const plural = (n, singular, varios) => `${n} ${n === 1 ? singular : varios}`;
const hace = (d) => (d === 0 ? 'desde hoy' : `hace ${plural(d, 'día', 'días')}`);
const listaY = (nombres) => (nombres.length <= 1 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`);

// Aviso de que la búsqueda se pausa (o se cierra) sola por falta de actividad
// (ver generar_vencimientos): aparece 14 días antes y se pone en rojo a 7.
const DIAS_AVISO_VENCIMIENTO = 14;
const DIAS_AVISO_URGENTE = 7;

export const esHistorica = (o) => o.estado === 'cerrada' || o.estado === 'cubierta';

export function avisoVencimiento(o) {
  const fecha = o.estado === 'activa' ? o.pausa_automatica_el : o.estado === 'pausada' ? o.cierre_automatico_el : null;
  if (!fecha) return null;
  const faltan = diasHasta(fecha);
  if (faltan > DIAS_AVISO_VENCIMIENTO) return null;
  const verbo = o.estado === 'activa' ? 'se pausa sola' : 'se cierra sola';
  const cuando = faltan <= 0 ? `${verbo} en estos días` : `${verbo} el ${formatFechaDMA(fecha)}`;
  const inicio = o.estado === 'activa'
    ? `Sin movimiento ${hace(diasDesde(o.ultima_actividad_empresa))}`
    : 'Pausada por falta de actividad';
  return { texto: `${inicio} · ${cuando}`, urgente: faltan <= DIAS_AVISO_URGENTE };
}

// La próxima acción, en el orden que decidió Gonzalo: revisar aplicaciones,
// resolver una búsqueda por vencer, comunicar descartes, reanudar y, si no hay
// nada pendiente, ver los rookees.
// `conRevisar=false` la saltea: la fila de la lista ya no lleva "Revisar"
// (2026-11-23, pedido de Gonzalo: se revisa desde el detalle), pero el orden
// de la lista sigue poniendo primero las que tienen aplicaciones esperando.
export function accionBusqueda(o, conRevisar = true) {
  if (esHistorica(o)) return null;
  // Búsqueda paga (Ronda 87): esperando activación no tiene nada para hacer;
  // vencida pide cubrirla o renovarla antes de que se cierre sola.
  if (o.plan_busqueda === 'pendiente') return 'pendiente';
  if (o.vencida) return 'vencida';
  const aviso = avisoVencimiento(o);
  if (conRevisar && o.aplicaciones_sin_revisar > 0) return 'revisar';
  if (o.estado === 'activa' && aviso && aviso.urgente) return 'resolver';
  if (o.descartes_sin_comunicar > 0) return 'descartes';
  if (o.estado === 'pausada') return 'reanudar';
  return 'ver';
}

// Orden de la lista: primero lo que necesita algo de la empresa.
const PRIORIDAD = { revisar: 0, vencida: 1, resolver: 1, descartes: 2, ver: 3, reanudar: 4, pendiente: 5 };
export function ordenarPorAtencion(ofertas) {
  return ofertas
    .map((o, i) => ({ o, i, p: PRIORIDAD[accionBusqueda(o)] ?? 5 }))
    .sort((a, b) => {
      if (a.p !== b.p) return a.p - b.p;
      if (a.p === 0) return new Date(a.o.sin_revisar_desde || 0) - new Date(b.o.sin_revisar_desde || 0);
      return a.i - b.i;
    })
    .map((x) => x.o);
}

// "48 compatibles · 12 aplicaron · 3 preseleccionados" (sin flechas desde el
// 2026-11-23: casi no se veían y alargaban la columna). En plan tradicional
// no hay compatibles a la vista y cuentan los contactos pedidos (con tope).
// En la lista, los preseleccionados llevan al bloque Preseleccionados del
// detalle de la búsqueda (`conLinkPreseleccion`; desde el 2026-11-19 no hay
// pantalla de preselección aparte).
export function EmbudoBusqueda({ oferta: o, premium, conLinkPreseleccion }) {
  const pasos = [];
  if (premium) pasos.push([o.candidatos_totales || 0, 'compatible', 'compatibles', null, 'Rookees que cumplen tus requisitos excluyentes']);
  pasos.push([o.interesados_actuales || 0, 'aplicó', 'aplicaron']);
  pasos.push([o.shortlist_count || 0, 'preseleccionado', 'preseleccionados',
    conLinkPreseleccion && o.shortlist_count > 0 ? `/panel-empresa/ofertas/${o.id}?bloque=preseleccionados` : null]);
  // Etapa "Entrevista" (Ronda 95): solo si hay alguno, para no alargar la línea.
  if (o.entrevistas_count > 0) pasos.push([o.entrevistas_count, 'en entrevista', 'en entrevista']);
  if (!premium && !esHistorica(o)) pasos.push([`${o.contactos_pedidos || 0} de ${o.tope_contactos || 5}`, 'contactos pedidos', 'contactos pedidos']);
  const elegidos = (o.contratados || []).length;
  if (elegidos) pasos.push([elegidos, 'elegido', 'elegidos']);
  return (
    <p className="tarjeta-embudo">
      {pasos.map(([n, singular, varios, url, ayuda]) => (
        <React.Fragment key={varios}>
          {url
            ? <Link to={url} className="tarjeta-embudo-link"><strong>{n}</strong> {n === 1 ? singular : varios}</Link>
            : <span title={ayuda}><strong>{n}</strong> {n === 1 ? singular : varios}</span>}
        </React.Fragment>
      ))}
    </p>
  );
}

export function AvisoVencimiento({ oferta }) {
  const aviso = avisoVencimiento(oferta);
  if (!aviso) return null;
  return (
    <p className={`tarjeta-vencimiento${aviso.urgente ? ' tarjeta-vencimiento-urgente' : ''}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      {aviso.texto}
    </p>
  );
}

// "Pasantía · CABA · publicada el 03/11/2026"; en una histórica, cuánto estuvo
// abierta. Una paga activa lejos de vencer no lleva chip (chipPlanRelevante):
// la fecha va acá ("hasta el …" en la lista; las dos en el detalle).
export function lineaBusqueda(o, ubicacion, enDetalle = false) {
  const partes = [etiquetaTipoPuesto(o.tipo_puesto), ubicacion];
  if (esHistorica(o) && o.fecha_cierre && o.fecha_publicacion) {
    const dias = Math.max(0, Math.round((new Date(o.fecha_cierre) - new Date(o.fecha_publicacion)) / DIA));
    partes.push(`abierta del ${formatFechaDMA(o.fecha_publicacion)} al ${formatFechaDMA(o.fecha_cierre)} (${plural(dias, 'día', 'días')})`);
  } else {
    const hasta = vigenciaNormal(o) ? `hasta el ${formatFechaDMA(o.vence_el)}` : null;
    if (o.fecha_publicacion && (enDetalle || !hasta)) partes.push(`publicada el ${formatFechaDMA(o.fecha_publicacion)}`);
    if (hasta) partes.push(enDetalle ? `paga, ${hasta}` : hasta);
  }
  return partes.filter(Boolean);
}

// Columna "Para revisar": el número grande, y debajo los descartes sin avisar.
function ParaRevisar({ oferta: o }) {
  const descartes = o.descartes_sin_comunicar > 0 && (
    <span className="fila-busqueda-extra">+ {plural(o.descartes_sin_comunicar, 'descarte sin avisar', 'descartes sin avisar')}</span>
  );
  if (o.plan_busqueda === 'pendiente') return <span className="fila-busqueda-tenue">Esperando activación</span>;
  if (o.aplicaciones_sin_revisar > 0) {
    return (
      <>
        <strong className="fila-busqueda-numero">{o.aplicaciones_sin_revisar}</strong>
        <span className="fila-busqueda-extra">sin revisar</span>
        {descartes}
      </>
    );
  }
  return (
    <>
      <span className="fila-busqueda-tenue">{o.estado === 'pausada' ? 'Pausada' : 'Al día'}</span>
      {descartes}
    </>
  );
}

function Resultado({ oferta: o }) {
  let texto = 'Cerrada sin cubrir';
  if (o.estado === 'cubierta') {
    if (o.contratacion_tipo === 'rookee' && (o.contratados || []).length) texto = `Elegiste a ${listaY(o.contratados)}`;
    else if (o.contratacion_tipo === 'externo') texto = 'La cubriste por fuera de rookee';
    else texto = 'Cubierta';
  }
  return <p className="tarjeta-resultado">{texto}</p>;
}

const ELEMENTOS_PROPIOS = 'button, a, input, label, select, textarea, [role="button"], [role="menu"]';

export default function TarjetaBusquedaEmpresa({
  oferta: o, premium, ubicacion, chipEstado, menu, procesando,
  onReanudar, onRenovar, responsable,
}) {
  const navigate = useNavigate();
  const urlDetalle = `/panel-empresa/ofertas/${o.id}`;
  const accion = accionBusqueda(o, false);
  const alTocar = (e) => {
    if (e.target.closest(ELEMENTOS_PROPIOS)) return;
    if (window.getSelection && String(window.getSelection())) return;
    navigate(urlDetalle);
  };

  // En la lista el único botón relleno es "Nueva búsqueda" (2026-11-23): la
  // fila solo rellena "Marcar como cubierta" cuando está por vencer o venció.
  let botones = null;
  if (accion === 'resolver') {
    botones = (
      <>
        <Link to={`${urlDetalle}?accion=cerrada`} className="btn-secundario-outline btn-chico">Cerrar búsqueda</Link>
        <Link to={`${urlDetalle}?accion=cubierta`} className="btn-primario btn-chico">Marcar como cubierta</Link>
      </>
    );
  } else if (accion === 'descartes') {
    botones = <Link to={`${urlDetalle}?accion=comunicar-descartes`} className="btn-secundario-outline btn-chico">Comunicar descartes</Link>;
  } else if (accion === 'reanudar') {
    botones = (
      <button type="button" className="btn-secundario-outline btn-chico" onClick={onReanudar} disabled={procesando}>
        {procesando ? 'Reanudando...' : 'Reanudar'}
      </button>
    );
  } else if (accion === 'ver') {
    botones = <Link to={urlDetalle} className="btn-secundario-outline btn-chico">Ver rookees</Link>;
  } else if (accion === 'vencida') {
    botones = (
      <>
        {o.renovacion_pedida
          ? <span className="tarjeta-sub">Renovación pedida</span>
          : onRenovar && o.renovable && <button type="button" className="btn-secundario-outline btn-chico" onClick={onRenovar}>{textoRenovar(o)}</button>}
        <Link to={`${urlDetalle}?accion=cubierta`} className="btn-primario btn-chico">Marcar como cubierta</Link>
      </>
    );
  } else if (accion === 'pendiente') {
    botones = <Link to={urlDetalle} className="btn-secundario-outline btn-chico">Ver búsqueda</Link>;
  }
  // Renovar o pasar a paga, al lado de la acción principal (Ronda 87).
  if (onRenovar && accion !== 'vencida' && accion !== 'pendiente' && ofrecerRenovar(o)) {
    botones = (
      <>
        <button type="button" className="btn-secundario-outline btn-chico" onClick={onRenovar}>{textoRenovar(o)}</button>
        {botones}
      </>
    );
  }
  // El chip solo cuando dice algo (2026-11-23): plan con estado si no es
  // "paga y activa"; sin plan (cerradas, cubiertas, las de antes de los
  // planes), el de estado, salvo "Activa".
  const plan = chipPlanRelevante(o);
  const chip = plan
    ? <span className={`chip-plan ${plan.clase}`}>{plan.texto}</span>
    : (!chipPlanConEstado(o) && o.estado !== 'activa' ? chipEstado : null);

  return (
    <article id={`oferta-card-${o.id}`} className={`fila-busqueda${esHistorica(o) ? ' fila-busqueda-historica' : ''}`} onClick={alTocar} data-guia="busqueda-tarjeta">
      <div className="fila-busqueda-titulos">
        <h4 className="fila-busqueda-titulo">
          <Link to={urlDetalle} className="tarjeta-busqueda-link">{o.titulo}</Link>
          {chip}
        </h4>
        <div className="tarjeta-sub">{[...lineaBusqueda(o, ubicacion), responsable].filter(Boolean).map((p) => <span key={p}>{p}</span>)}</div>
        {o.vencida && !esHistorica(o) && o.cierre_por_vencimiento_el && (
          <p className="tarjeta-vencimiento tarjeta-vencimiento-urgente">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            Ya no la ven los rookees · se cierra sola el {formatFechaDMA(o.cierre_por_vencimiento_el)}
          </p>
        )}
        {o.plan_busqueda === 'pendiente' && (
          <p className="tarjeta-vencimiento">La activamos en el día: todavía no la ven los rookees.</p>
        )}
        <AvisoVencimiento oferta={o} />
      </div>
      <div className="fila-busqueda-revisar">
        {esHistorica(o) ? <Resultado oferta={o} /> : <ParaRevisar oferta={o} />}
      </div>
      <div className="fila-busqueda-embudo">
        <EmbudoBusqueda oferta={o} premium={premium} conLinkPreseleccion />
      </div>
      <div className="fila-busqueda-acciones" data-guia="busqueda-accion">
        {botones}
        {menu}
      </div>
    </article>
  );
}
