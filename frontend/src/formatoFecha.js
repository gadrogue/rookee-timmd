// Formato único de fecha de toda la plataforma: dd/mm/aaaa (pedido de
// Gonzalo, 2026-09-19). Las fechas "solo fecha" ("2000-05-14") se parsean como
// hora local (agregando T00:00:00): si no, new Date() las toma como UTC y el
// día se corre hacia atrás en husos horarios negativos como el de Argentina.
export const formatFechaDMA = (fechaISO) => {
  if (!fechaISO) return null;
  const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaISO);
  const fecha = soloFecha ? new Date(`${fechaISO}T00:00:00`) : new Date(fechaISO);
  if (Number.isNaN(fecha.getTime())) return null;
  return fecha.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

// "mm/aaaa" (2026-11-27): la fecha de finalización del profesional se carga
// solo con mes y año, así que no se muestra el día (que se guarda como 01).
export const formatMesAnio = (fechaISO) => {
  if (!fechaISO) return '';
  const [anio, mes] = String(fechaISO).slice(0, 10).split('-');
  return anio && mes ? `${mes}/${anio}` : '';
};
