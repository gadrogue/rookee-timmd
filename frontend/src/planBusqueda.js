import { formatFechaDMA } from './formatoFecha';

// Búsqueda paga de 60 días (Ronda 87, 2026-11-15, boceto aprobado
// https://claude.ai/artifact/GHFn1sNm4bLEGCeFVPqKzw). Las reglas viven en
// app/services/planes.py; acá solo los precios que se muestran y cómo se dice
// el plan de cada búsqueda.

// Precios a validar (+ IVA, pesos de noviembre de 2026). Todavía no hay pago
// online: la empresa pide y la administración activa después de cobrar.
export const PRECIO_BUSQUEDA = 79000;
export const PRECIO_RENOVACION_30 = 39500;
export const PACKS = [
  { cantidad: 3, total: 199000 },
  { cantidad: 6, total: 349000 },
  { cantidad: 10, total: 499000 },
];
export const MAX_CARRERAS_GRATIS = 5;
const DIAS_AVISO = 7;
const DIA = 86400000;

export const formatoPesos = (n) => `$${Math.round(n).toLocaleString('es-AR')}`;
export const porBusqueda = (p) => formatoPesos(Math.round(p.total / p.cantidad / 100) * 100);

const diasHasta = (f) => Math.ceil((new Date(f).getTime() - Date.now()) / DIA);

// La primera búsqueda paga de regalo (Ronda 100) se dice "De regalo".
const tipoPlan = (o) => {
  if (o.plan_busqueda !== 'paga') return 'Gratis';
  return o.de_regalo ? 'De regalo' : 'Paga';
};

// Chip del plan en la tarjeta y el detalle de una búsqueda. Solo mientras está
// activa o pausada; las cerradas no lo necesitan.
export function chipPlan(o) {
  if (!o || !o.plan_busqueda || o.estado === 'cerrada' || o.estado === 'cubierta') return null;
  if (o.plan_busqueda === 'pendiente') return { texto: 'Esperando activación', clase: 'chip-plan-pendiente' };
  const tipo = tipoPlan(o);
  if (!o.vence_el) return { texto: tipo, clase: 'chip-plan-neutro' };
  if (o.vencida) return { texto: `${tipo} · venció el ${formatFechaDMA(o.vence_el)}`, clase: 'chip-plan-neutro' };
  const faltan = diasHasta(o.vence_el);
  if (faltan <= DIAS_AVISO) {
    return { texto: `${tipo} · vence en ${faltan} ${faltan === 1 ? 'día' : 'días'}`, clase: 'chip-plan-urgente' };
  }
  return {
    texto: `${tipo} · hasta el ${formatFechaDMA(o.vence_el)}`,
    clase: o.plan_busqueda === 'paga' ? 'chip-plan-paga' : 'chip-plan-neutro',
  };
}

// Se puede renovar (o pasar a paga) y conviene ofrecerlo: gratis activa, paga
// a 7 días o menos de vencer, o vencida sin cubrir.
export function ofrecerRenovar(o) {
  if (!o || !o.renovable || o.renovacion_pedida) return false;
  if (o.plan_busqueda === 'gratis') return true;
  return o.vencida || (o.vence_el && diasHasta(o.vence_el) <= DIAS_AVISO);
}

// Encabezado del detalle de una búsqueda (2026-11-19, pedido de Gonzalo): un
// solo chip con el plan y el estado ("Paga · activa hasta el 18/01"), en vez
// del chip del plan más el de "Activa". Las cerradas y cubiertas, y las de
// antes de los planes, siguen con el chip de estado (devuelve null).
export function chipPlanConEstado(o) {
  const chip = chipPlan(o);
  if (!chip) return null;
  if (o.plan_busqueda === 'pendiente' || o.vencida || !o.vence_el) {
    return o.estado === 'pausada' && !o.vencida && o.plan_busqueda !== 'pendiente'
      ? { ...chip, texto: `${chip.texto} · pausada` }
      : chip;
  }
  const tipo = tipoPlan(o);
  const estado = o.estado === 'pausada' ? 'pausada' : 'activa';
  const faltan = diasHasta(o.vence_el);
  if (faltan <= DIAS_AVISO) return { ...chip, texto: `${tipo} · ${estado}, vence en ${faltan} ${faltan === 1 ? 'día' : 'días'}` };
  // "Pausada hasta el…" se leería como que se reanuda ese día: para una
  // pausada se dice cuándo vence.
  const cuando = estado === 'activa' ? `activa hasta el ${formatFechaDMA(o.vence_el)}` : `pausada, vence el ${formatFechaDMA(o.vence_el)}`;
  return { ...chip, texto: `${tipo} · ${cuando}` };
}

// Una búsqueda paga, activa y lejos de vencer es el caso de siempre: el chip
// repetido en todas las filas era ruido (2026-11-23, boceto
// https://claude.ai/artifact/Q9mW1reapfqCs8ggqcze9y). En ese caso no hay chip
// y la fecha va en la línea gris (`vigenciaNormal`).
export const vigenciaNormal = (o) => !!o && o.plan_busqueda === 'paga' && !o.de_regalo && o.estado === 'activa' && !o.vencida
  && !!o.vence_el && diasHasta(o.vence_el) > DIAS_AVISO;
export function chipPlanRelevante(o) {
  return vigenciaNormal(o) ? null : chipPlanConEstado(o);
}

export const textoRenovar =(o) => (o.plan_busqueda === 'paga' ? 'Renovar' : 'Pasar a paga');
