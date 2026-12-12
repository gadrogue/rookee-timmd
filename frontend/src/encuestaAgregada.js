// Encuestas de "Me interesa" / "No me interesa", vistas por la empresa
// (2026-11-07). Son anónimas: el backend ya no manda la respuesta de cada
// rookee, solo totales por búsqueda (`encuesta` de GET
// /empresas/ofertas/{id}/candidatos, ver _encuesta_agregada en
// app/routers/empresas.py). Con menos de `minimo` respuestas un bloque viene
// `oculto`, para que no se pueda adivinar quién contestó.
//
// Bloque: { total, oculto, conteos: {clave: cantidad}, sin_respuesta }.

export const MINIMO_RESPUESTAS_ENCUESTA = 3;

const BLOQUE_VACIO = { total: 0, oculto: false, conteos: {}, sin_respuesta: 0 };

// Solo para los datos de MUESTRA del plan tradicional (demoEstadisticas.js),
// que sí traen la respuesta de cada rookee inventado: arma lo mismo que el
// backend.
export function agregarEncuestaLocal(candidatos) {
  const bloque = (estado, campo, multiple) => {
    const respuestas = candidatos.filter((c) => c.estado_interaccion === estado);
    const conteos = {};
    let sinRespuesta = 0;
    for (const c of respuestas) {
      const valor = (c[campo] || '').trim();
      if (!valor) { sinRespuesta += 1; continue; }
      const claves = multiple ? valor.split(',').map((m) => m.trim()).filter(Boolean) : [valor];
      for (const clave of claves) conteos[clave] = (conteos[clave] || 0) + 1;
    }
    return { total: respuestas.length, oculto: false, conteos, sin_respuesta: sinRespuesta };
  };
  return {
    minimo: MINIMO_RESPUESTAS_ENCUESTA,
    descarte: bloque('descartado', 'motivo_descarte', true),
    interes: bloque('interesado', 'motivo_interes', true),
    conocen: bloque('interesado', 'como_conocio_empresa', false),
  };
}

// Suma las encuestas de varias búsquedas (dashboard de Inicio). Las que
// vienen ocultas no suman sus respuestas; si el total queda por debajo del
// mínimo, el bloque se oculta también.
export function sumarEncuestas(encuestas) {
  const sumarBloque = (clave) => {
    const salida = { total: 0, oculto: false, conteos: {}, sin_respuesta: 0 };
    let hayOcultas = false;
    for (const e of encuestas) {
      const b = e?.[clave];
      if (!b) continue;
      if (b.oculto) { hayOcultas = true; continue; }
      salida.total += b.total;
      salida.sin_respuesta += b.sin_respuesta || 0;
      for (const [k, v] of Object.entries(b.conteos || {})) salida.conteos[k] = (salida.conteos[k] || 0) + v;
    }
    if (salida.total > 0 && salida.total < MINIMO_RESPUESTAS_ENCUESTA) {
      return { total: salida.total, oculto: true, conteos: {}, sin_respuesta: 0 };
    }
    if (salida.total === 0 && hayOcultas) return { ...BLOQUE_VACIO, oculto: true };
    return salida;
  };
  return {
    minimo: MINIMO_RESPUESTAS_ENCUESTA,
    descarte: sumarBloque('descarte'),
    interes: sumarBloque('interes'),
    conocen: sumarBloque('conocen'),
  };
}

// Rampa azul de la marca para los gráficos (2026-11-08, pedido de Gonzalo:
// se volvió a los azules después de probar una paleta de varios colores).
// La opción con más respuestas va en el azul más oscuro y las siguientes
// van aclarando. "Sin respuesta" va en gris.
export const RAMPA_AZUL = ['#0d366b', '#184f95', '#1c5cab', '#256abf', '#2a78d6', '#3987e5', '#5598e7', '#6da7ec'];
export const COLOR_SIN_RESPUESTA = 'var(--neutral-300)';
export const colorRampa = (i) => RAMPA_AZUL[Math.min(i, RAMPA_AZUL.length - 1)];

// Segmentos para las tortas, de mayor a menor. Quien no respondió va al final.
// Cada segmento trae `valor` y `cantidad` (las dos tortas de la plataforma
// usan nombres distintos) y su azul según el lugar que ocupa.
export function segmentosEncuesta(bloque, etiquetas, sinRespuestaEtiqueta) {
  const b = bloque || BLOQUE_VACIO;
  const segmentos = Object.entries(b.conteos || {})
    .sort((x, y) => y[1] - x[1])
    .map(([clave, valor], i) => ({ clave, etiqueta: etiquetas[clave] || clave, valor, cantidad: valor, color: colorRampa(i) }));
  if (b.sin_respuesta > 0) {
    segmentos.push({ clave: 'sin_respuesta', etiqueta: sinRespuestaEtiqueta, valor: b.sin_respuesta, cantidad: b.sin_respuesta, color: COLOR_SIN_RESPUESTA });
  }
  return { total: b.total, oculto: !!b.oculto, segmentos };
}

export const TEXTO_ENCUESTA_OCULTA = `Para cuidar el anonimato, se muestra cuando haya al menos ${MINIMO_RESPUESTAS_ENCUESTA} respuestas.`;
