import React, { useEffect } from 'react';
import Guia from './Guia';
import NumeroAnimado from './NumeroAnimado';
import { useDesplegable } from './FiltrosDesplegables';
import { abreviarCarrera, abreviarUniversidad } from './data/abreviaturas';
import { segmentosEncuesta, TEXTO_ENCUESTA_OCULTA } from './encuestaAgregada';
import './EstadisticasEmpresa.css';
import { Flotante } from './Animado';

// Estadísticas de la empresa (rediseño 2026-11-14, boceto aprobado
// https://claude.ai/artifact/75Bz3u6eNnmgGbGzmuLBLt). Una sola pantalla para
// todas las búsquedas (pestaña "Estadísticas" de PanelEmpresa.js, con el
// selector de búsqueda) y para una búsqueda puntual (pestaña "Estadísticas"
// del detalle, con `ofertaId` fijo y sin selector). Ordenada por las preguntas
// de la empresa: cómo vienen sus búsquedas, si está respondiendo a tiempo,
// quiénes aplican y por qué, y (solo en la general) cómo paga frente al
// mercado, que llega armado en `mercado`.
//
// Todo se calcula acá sobre la lista de rookees de cada búsqueda (la misma de
// GET /empresas/ofertas/{id}/candidatos, que trae fecha_vista_empresa,
// contactado, en_chat, respondio_chat y contratado para esto) y los totales
// anónimos de las encuestas. Se cuentan postulaciones: un rookee compatible
// con dos búsquedas cuenta dos veces, salvo en "Te respondieron", que cuenta
// personas.

export const ETIQUETAS_MOTIVO = {
  sueldo: 'Remuneración', ubicacion: 'Ubicación', presencialidad: 'Modalidad',
  horario: 'Franja horaria', tipo_puesto: 'Tipo de puesto', area: 'Área del puesto', industria: 'Industria de la empresa', duracion: 'Duración',
  empresa: 'La empresa',
};
export const ETIQUETAS_COMO_CONOCIO = {
  redes_sociales: 'Redes sociales', sitio_busqueda_empleo: 'Sitio de empleo', recomendacion: 'Recomendación',
  universidad: 'Su universidad', busqueda_propia: 'Por su cuenta', evento_feria: 'Feria o evento',
  no_conozco: 'No la conocía', otro: 'Otro',
};

const DIA = 24 * 60 * 60 * 1000;
const DIAS_SIN_REVISAR = 10; // mismo plazo que el aviso de la tarea diaria
const aplico = (c) => c.interes_label === 'interesado';
const respondio = (c) => c.interes_label === 'interesado' || c.interes_label === 'no le interesa';
// `sin_revisar` viene del backend (la misma regla que ModoRevision.js y la
// tarjeta de la búsqueda); los datos de muestra no lo traen.
const revisada = (c) => (c.sin_revisar != null ? !c.sin_revisar : !!(c.en_shortlist || c.descartado_por_empresa || c.contactado));
const porcentaje = (a, b) => (b ? Math.round((a / b) * 100) : null);
const plural = (n, uno, varios) => (n === 1 ? uno : varios);

function inicioDeSemana(fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function Tarjeta({ titulo, subtitulo, vacio, className = '', children }) {
  return (
    <div className={`inicio-card est-tarjeta ${className}`.trim()}>
      <div className="inicio-card-cabecera">
        <h4 className="inicio-card-titulo">{titulo}</h4>
        {subtitulo && <p className="inicio-card-subtitulo">{subtitulo}</p>}
      </div>
      <div className="inicio-card-cuerpo">
        {vacio ? <p className="inicio-card-vacio">{vacio}</p> : children}
      </div>
    </div>
  );
}

function Seccion({ titulo, bajada, guia, children }) {
  return (
    <section className="inicio-seccion est-seccion" data-guia={guia}>
      <h3 className="inicio-seccion-titulo">{titulo}</h3>
      {bajada && <p className="est-seccion-bajada">{bajada}</p>}
      {children}
    </section>
  );
}

function Dato({ titulo, valor, detalle, comparacion, tono }) {
  return (
    <div className={`est-dato${tono ? ` est-dato-${tono}` : ''}`}>
      <span className="est-dato-titulo">{titulo}</span>
      <span className="est-dato-valor">{valor}</span>
      {detalle && <span className="est-dato-detalle">{detalle}</span>}
      {comparacion && <span className="est-dato-comparacion">{comparacion}</span>}
    </div>
  );
}

const LeyendaAplicaron = () => (
  <div className="est-leyenda" aria-hidden="true">
    <span><span className="est-muestra est-muestra-aplico" />Aplicaron</span>
    <span><span className="est-muestra est-muestra-resto" />Compatibles que no aplicaron</span>
  </div>
);

// Barras horizontales apiladas: aplicaron / el resto de los compatibles.
function FilasAplicaron({ filas }) {
  const maximo = Math.max(1, ...filas.map((f) => f.total));
  return (
    <ul className="est-filas">
      {filas.map((f) => (
        <li key={f.nombre} className="est-fila est-fila-apilada" title={`${f.nombre}: ${f.aplicaron} de ${f.total} aplicaron`}>
          <span className="est-fila-etiqueta">{f.etiqueta}</span>
          <span className="est-fila-barra">
            {f.aplicaron > 0 && <span className="est-barra-aplico" style={{ width: `${(f.aplicaron / maximo) * 100}%` }} />}
            {f.total - f.aplicaron > 0 && <span className="est-barra-resto" style={{ width: `${((f.total - f.aplicaron) / maximo) * 100}%` }} />}
          </span>
          <span className="est-fila-valor"><strong>{porcentaje(f.aplicaron, f.total)}%</strong> de {f.total}</span>
        </li>
      ))}
    </ul>
  );
}

// Motivos de las encuestas: barras con el % de quienes respondieron (se puede
// marcar más de uno, así que no suman 100).
function FilasEncuesta({ bloque }) {
  const maximo = Math.max(1, ...bloque.segmentos.map((s) => s.valor));
  return (
    <ul className="est-filas">
      {bloque.segmentos.map((s) => (
        <li key={s.clave} className={`est-fila${s.clave === 'sin_respuesta' ? ' est-fila-sin-respuesta' : ''}`}>
          <span className="est-fila-etiqueta">{s.etiqueta}</span>
          <span className="est-fila-barra"><span className="est-barra-simple" style={{ width: `${(s.valor / maximo) * 100}%` }} /></span>
          <span className="est-fila-valor"><strong>{porcentaje(s.valor, bloque.total)}%</strong> ({s.valor})</span>
        </li>
      ))}
    </ul>
  );
}

// Columnas verticales (aplicaciones por semana y matcheabilidad). Cada
// columna: { clave, etiqueta, valor } o, apilada, { aplicaron, resto }.
function Columnas({ columnas, apiladas = false, descripcion }) {
  const total = (c) => (apiladas ? c.aplicaron + c.resto : c.valor);
  const maximo = Math.max(1, ...columnas.map(total));
  return (
    <div className="est-columnas-caja">
      <div className="est-columnas" role="img" aria-label={descripcion}>
        {columnas.map((c) => (
          <div key={c.clave} className="est-columna" title={c.titulo}>
            <span className="est-columna-numero">{total(c) > 0 ? total(c) : ''}</span>
            {apiladas ? (
              <span className="est-columna-pila" style={{ height: `${(total(c) / maximo) * 100}%` }}>
                {c.resto > 0 && <span className="est-barra-resto" style={{ flexGrow: c.resto }} />}
                {c.aplicaron > 0 && <span className="est-barra-aplico" style={{ flexGrow: c.aplicaron }} />}
              </span>
            ) : (
              <span className="est-columna-barra" style={{ height: total(c) > 0 ? `${(total(c) / maximo) * 100}%` : '1px' }} />
            )}
          </div>
        ))}
      </div>
      <div className="est-columnas-ejes" aria-hidden="true">
        {columnas.map((c) => <span key={c.clave}>{c.etiqueta}</span>)}
      </div>
    </div>
  );
}

function resumir(candidatos) {
  const aplicaron = candidatos.filter(aplico);
  const respondieron = candidatos.filter(respondio).length;
  const sinRevisar = aplicaron.filter((c) => !revisada(c));
  const limite = Date.now() - DIAS_SIN_REVISAR * DIA;
  return {
    compatibles: candidatos.length,
    aplicaron: aplicaron.length,
    respondieron,
    revisadas: aplicaron.length - sinRevisar.length,
    sinRevisar: sinRevisar.length,
    sinRevisarViejas: sinRevisar.filter((c) => c.fecha_interaccion && new Date(c.fecha_interaccion).getTime() < limite).length,
    preseleccionados: candidatos.filter((c) => c.en_shortlist).length,
    contactados: candidatos.filter((c) => c.contactado).length,
    entrevistados: candidatos.filter((c) => c.en_shortlist && c.en_entrevista).length,
    contratados: candidatos.filter((c) => c.contratado).length,
  };
}

export default function EstadisticasEmpresa({
  ofertas, candidatosPorOferta, encuestaPorOferta, ofertaId = null,
  onCambiarBusqueda, onAbrirBusqueda, onRevisar, mercado, guia = false,
}) {
  const [desplegable, alternarSelector, cerrarSelector] = useDesplegable();
  const selectorAbierto = desplegable === 'busqueda';
  // Al scrollear la página la lista se cierra: si no, queda flotando sobre
  // el título fijo y la barra superior. Scrollear dentro de la lista no.
  useEffect(() => {
    if (!selectorAbierto) return undefined;
    const alScrollear = (e) => {
      if (e.target instanceof Element && e.target.closest('.est-selector-lista')) return;
      cerrarSelector(null);
    };
    window.addEventListener('scroll', alScrollear, true);
    return () => window.removeEventListener('scroll', alScrollear, true);
  }, [selectorAbierto, cerrarSelector]);
  const ofertaElegida = ofertaId != null ? ofertas.find((o) => String(o.id) === String(ofertaId)) : null;
  const ofertasVista = ofertaElegida ? [ofertaElegida] : ofertas;
  const candidatos = ofertasVista.flatMap((o) => candidatosPorOferta[o.id] || []);
  const r = resumir(candidatos);
  const conMatch = candidatos.filter((c) => c.matcheabilidad != null);
  const matchPromedio = conMatch.length ? Math.round(conMatch.reduce((a, c) => a + c.matcheabilidad, 0) / conMatch.length) : null;

  // Comparación con el resto de las búsquedas, desde el resumen de cada una
  // (GET /empresas/ofertas): sirve igual en el detalle, que no tiene la lista
  // de rookees de las demás.
  const otras = ofertaElegida ? ofertas.filter((o) => o.id !== ofertaElegida.id) : [];
  const sumaOtras = (campo) => otras.reduce((a, o) => a + (o[campo] || 0), 0);
  const pctAplicaOtras = otras.length ? porcentaje(sumaOtras('interesados_actuales'), sumaOtras('alcance_total')) : null;
  const aplicacionesOtras = otras.length ? Math.round(sumaOtras('interesados_actuales') / otras.length) : null;

  const pctAplica = porcentaje(r.aplicaron, r.respondieron);
  const diasPublicada = ofertaElegida?.fecha_publicacion
    ? Math.max(0, Math.floor((Date.now() - new Date(ofertaElegida.fecha_publicacion).getTime()) / DIA))
    : null;

  // --- Recorrido ---
  const pasos = [
    { clave: 'compatibles', etiqueta: 'Compatibles', valor: r.compatibles },
    { clave: 'aplicaron', etiqueta: 'Aplicaron', valor: r.aplicaron },
    { clave: 'revisadas', etiqueta: 'Revisaste', valor: r.revisadas, ayuda: 'Aplicaciones que preseleccionaste, descartaste, en las que escribiste o pediste el contacto' },
    { clave: 'preseleccionados', etiqueta: 'Preseleccionaste', valor: r.preseleccionados },
    { clave: 'contactados', etiqueta: 'Contactaste', valor: r.contactados, ayuda: 'Por el chat o pidiendo su contacto' },
    { clave: 'entrevistados', etiqueta: 'Entrevistaste', valor: r.entrevistados, ayuda: 'Preseleccionados que pasaste a entrevista' },
    { clave: 'contratados', etiqueta: 'Contrataste', valor: r.contratados },
  ];
  const maxPaso = Math.max(1, r.compatibles);

  // --- Aplicaciones por semana ---
  const hoySemana = inicioDeSemana(new Date());
  let cantidadSemanas = 12;
  if (ofertaElegida?.fecha_publicacion) {
    const desde = inicioDeSemana(ofertaElegida.fecha_publicacion);
    cantidadSemanas = Math.min(12, Math.max(4, Math.round((hoySemana - desde) / (7 * DIA)) + 1));
  }
  const semanas = Array.from({ length: cantidadSemanas }, (_, i) => {
    const inicio = new Date(hoySemana);
    inicio.setDate(inicio.getDate() - (cantidadSemanas - 1 - i) * 7);
    const dd = String(inicio.getDate()).padStart(2, '0');
    const mm = String(inicio.getMonth() + 1).padStart(2, '0');
    return { clave: inicio.getTime(), etiqueta: `${dd}/${mm}`, valor: 0 };
  });
  for (const c of candidatos) {
    if (!aplico(c) || !c.fecha_interaccion) continue;
    const s = semanas.find((x) => x.clave === inicioDeSemana(c.fecha_interaccion).getTime());
    if (s) s.valor += 1;
  }
  semanas.forEach((s) => { s.titulo = `Semana del ${s.etiqueta}: ${s.valor} ${plural(s.valor, 'aplicación', 'aplicaciones')}`; });
  const totalSemanas = semanas.reduce((a, s) => a + s.valor, 0);

  // --- Tabla por búsqueda ---
  const filasBusquedas = ofertaElegida ? [] : ofertas.map((o) => {
    const ro = resumir(candidatosPorOferta[o.id] || []);
    const dias = o.fecha_publicacion ? Math.max(0, Math.floor((Date.now() - new Date(o.fecha_publicacion).getTime()) / DIA)) : null;
    return { oferta: o, ...ro, pct: porcentaje(ro.aplicaron, ro.respondieron), dias };
  }).sort((a, b) => b.sinRevisar - a.sinRevisar || b.aplicaron - a.aplicaron);

  // --- Tu respuesta ---
  const demoras = candidatos
    .filter((c) => aplico(c) && c.fecha_vista_empresa && c.fecha_interaccion)
    .map((c) => Math.max(0, (new Date(c.fecha_vista_empresa) - new Date(c.fecha_interaccion)) / DIA));
  const demoraPromedio = demoras.length ? Math.round(demoras.reduce((a, d) => a + d, 0) / demoras.length) : null;
  const enChat = new Map();
  for (const c of candidatos) if (c.en_chat) enChat.set(c.alumno_id, enChat.get(c.alumno_id) || !!c.respondio_chat);
  const conversaciones = enChat.size;
  const conRespuesta = [...enChat.values()].filter(Boolean).length;
  // Revisar: la búsqueda con más aplicaciones esperando (o la elegida).
  const busquedaParaRevisar = ofertaElegida
    ? (r.sinRevisar > 0 ? ofertaElegida.id : null)
    : (filasBusquedas.find((f) => f.sinRevisar > 0 && (f.oferta.estado === 'activa' || f.oferta.estado === 'pausada'))?.oferta.id ?? null);

  // --- Quiénes aplican ---
  const topPor = (campo, abreviar) => {
    const grupos = {};
    for (const c of candidatos) {
      const nombre = c[campo] || 'Sin especificar';
      const g = grupos[nombre] || (grupos[nombre] = { nombre, etiqueta: abreviar(nombre), total: 0, aplicaron: 0 });
      g.total += 1;
      if (aplico(c)) g.aplicaron += 1;
    }
    return Object.values(grupos).sort((a, b) => b.total - a.total).slice(0, 6);
  };
  const carreras = topPor('carrera', abreviarCarrera);
  const universidades = topPor('universidad', abreviarUniversidad);
  const tramos = ['0–20', '20–40', '40–60', '60–80', '80–100'].map((t) => ({ clave: t, etiqueta: t, aplicaron: 0, resto: 0 }));
  for (const c of conMatch) {
    const t = tramos[Math.max(0, Math.min(4, Math.floor(c.matcheabilidad / 20)))];
    if (aplico(c)) t.aplicaron += 1; else t.resto += 1;
  }
  tramos.forEach((t) => { t.titulo = `Matcheabilidad ${t.etiqueta}%: ${t.aplicaron} aplicaron de ${t.aplicaron + t.resto}`; });

  // Encuestas (totales anónimos).
  const sumar = (clave) => {
    const salida = { total: 0, oculto: false, conteos: {}, sin_respuesta: 0 };
    let ocultas = false;
    for (const o of ofertasVista) {
      const b = encuestaPorOferta?.[o.id]?.[clave];
      if (!b) continue;
      if (b.oculto) { ocultas = true; continue; }
      salida.total += b.total;
      salida.sin_respuesta += b.sin_respuesta || 0;
      for (const [k, v] of Object.entries(b.conteos || {})) salida.conteos[k] = (salida.conteos[k] || 0) + v;
    }
    if ((salida.total > 0 && salida.total < 3) || (salida.total === 0 && ocultas)) return { total: salida.total, oculto: true, conteos: {}, sin_respuesta: 0 };
    return salida;
  };
  const motivosInteres = segmentosEncuesta(sumar('interes'), ETIQUETAS_MOTIVO, 'Sin motivo');
  const motivosDescarte = segmentosEncuesta(sumar('descarte'), ETIQUETAS_MOTIVO, 'Sin motivo');
  const comoConocen = segmentosEncuesta(sumar('conocen'), ETIQUETAS_COMO_CONOCIO, 'Sin respuesta');
  const vacioEncuesta = (b, sinNadie) => (b.total === 0 ? sinNadie : b.oculto ? TEXTO_ENCUESTA_OCULTA : null);

  const enCurso = ofertas.filter((o) => o.estado === 'activa' || o.estado === 'pausada');
  const historicas = ofertas.filter((o) => o.estado !== 'activa' && o.estado !== 'pausada');
  const sinRookees = r.compatibles === 0;

  return (
    <div className="est">
      <Guia clave="estadisticas" listo={guia && !sinRookees} />
      {onCambiarBusqueda && ofertas.length > 1 && (
        <div className="est-filtro">
          <div className="orden-dropdown est-selector" data-guia="est-filtro">
            <button
              type="button"
              className={`est-selector-btn${selectorAbierto ? ' abierto' : ''}`}
              aria-haspopup="listbox"
              aria-expanded={selectorAbierto}
              onClick={() => alternarSelector('busqueda')}
            >
              <span className="est-selector-texto">{ofertaElegida ? ofertaElegida.titulo : 'Todas tus búsquedas'}</span>
              <svg className="est-selector-flecha" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            <Flotante abierto={selectorAbierto} como="ul" className="orden-lista est-selector-lista" role="listbox" aria-label="Búsqueda">
                {[null, ...enCurso, ...historicas].map((o) => {
                  const activa = o ? String(o.id) === String(ofertaElegida?.id) : !ofertaElegida;
                  const estado = o && o.estado !== 'activa' ? (o.estado === 'pausada' ? 'Pausada' : 'Terminada') : null;
                  return (
                    <li key={o ? o.id : 'todas'} className={o ? '' : 'est-selector-todas'}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={activa}
                        className={`orden-opcion-btn est-selector-opcion${activa ? ' activa' : ''}`}
                        onClick={() => { cerrarSelector(null); onCambiarBusqueda(o ? String(o.id) : null); }}
                      >
                        <span className="est-selector-texto">{o ? o.titulo : 'Todas tus búsquedas'}</span>
                        {estado && <span className="est-selector-estado">{estado}</span>}
                      </button>
                    </li>
                  );
                })}
              </Flotante>
          </div>
          {ofertaElegida && onAbrirBusqueda && (
            <button type="button" className="btn-secundario-outline" onClick={() => onAbrirBusqueda(ofertaElegida.id)}>Ver la búsqueda</button>
          )}
        </div>
      )}

      <Seccion titulo={ofertaElegida ? 'Cómo viene esta búsqueda' : 'Cómo vienen tus búsquedas'}>
        <div className="est-datos">
          {ofertaElegida ? (
            <Dato titulo="Publicada" valor={diasPublicada != null ? `Hace ${diasPublicada} ${plural(diasPublicada, 'día', 'días')}` : '—'} detalle={ofertaElegida.estado === 'activa' ? 'Activa' : ofertaElegida.estado === 'pausada' ? 'Pausada' : 'Terminada'} />
          ) : (
            <Dato titulo="Búsquedas activas" valor={<NumeroAnimado valor={ofertas.filter((o) => o.estado === 'activa').length} />} detalle={`de ${ofertas.length} en total`} />
          )}
          <Dato
            titulo="Aplicaciones"
            valor={<NumeroAnimado valor={r.aplicaron} />}
            detalle={`de ${r.compatibles} ${plural(r.compatibles, 'rookee compatible', 'rookees compatibles')}`}
            comparacion={aplicacionesOtras != null ? `Tus otras búsquedas: ${aplicacionesOtras} en promedio` : null}
          />
          <Dato
            titulo="Aplican"
            valor={pctAplica != null ? `${pctAplica}%` : '—'}
            detalle={r.respondieron ? `de los ${r.respondieron} que respondieron` : 'Nadie respondió todavía'}
            comparacion={pctAplicaOtras != null ? `Tus otras búsquedas: ${pctAplicaOtras}%` : null}
          />
          <Dato
            titulo="Matcheabilidad promedio"
            valor={matchPromedio != null ? `${matchPromedio}%` : '—'}
            detalle={conMatch.length ? `de ${conMatch.length} ${plural(conMatch.length, 'rookee', 'rookees')}` : 'Sin datos todavía'}
          />
        </div>

        <div className="inicio-grid est-grid">
          <Tarjeta titulo="Recorrido de tus rookees" subtitulo="De los compatibles a los contratados" vacio={sinRookees && 'Todavía no hay rookees compatibles.'}>
            <ul className="est-filas est-recorrido" data-guia="est-recorrido">
              {pasos.map((p, i) => {
                const anterior = i > 0 ? pasos[i - 1].valor : null;
                const pct = i > 0 && anterior ? porcentaje(p.valor, anterior) : null;
                return (
                  <li key={p.clave} className="est-fila" title={p.ayuda}>
                    <span className="est-fila-etiqueta">{p.etiqueta}</span>
                    <span className="est-fila-barra"><span className={`est-barra-simple${p.clave === 'revisadas' ? ' est-barra-clave' : ''}`} style={{ width: `${Math.max((p.valor / maxPaso) * 100, p.valor ? 1.5 : 0)}%` }} /></span>
                    <span className="est-fila-numero">{p.valor}</span>
                    <span className="est-fila-paso">{pct != null && pct <= 100 ? `${pct}% del paso anterior` : ''}</span>
                  </li>
                );
              })}
            </ul>
            {r.sinRevisar > 0 && (
              <div className="est-aviso" role="status">
                <svg className="est-aviso-icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2 20h20L12 4Z" /><path d="M12 10v4M12 17h.01" /></svg>
                <span className="est-aviso-texto">
                  <span>{`Revisaste ${r.revisadas} de ${r.aplicaron} ${plural(r.aplicaron, 'aplicación', 'aplicaciones')}.`}</span>
                  {onRevisar && busquedaParaRevisar != null && (
                    <button type="button" className="link-btn" onClick={() => onRevisar(busquedaParaRevisar)}>Revisar las pendientes</button>
                  )}
                </span>
              </div>
            )}
          </Tarjeta>

          <Tarjeta
            titulo="Aplicaciones por semana"
            subtitulo={ofertaElegida ? 'Desde que la publicaste (hasta 12 semanas)' : 'Las últimas 12 semanas'}
            vacio={sinRookees && 'Todavía no hay rookees compatibles.'}
          >
            <Columnas
              columnas={semanas}
              descripcion={`Aplicaciones por semana: ${semanas.map((s) => `${s.etiqueta}, ${s.valor}`).join('; ')}`}
            />
            {totalSemanas === 0 && <p className="est-nota">No llegaron aplicaciones en estas semanas.</p>}
          </Tarjeta>
        </div>

        {filasBusquedas.length > 1 && (
          <Tarjeta titulo="Tus búsquedas, una al lado de la otra" subtitulo="Ordenadas por aplicaciones sin revisar. Tocá una para ver solo sus estadísticas.">
            <div className="est-tabla-caja">
              <table className="admin-tabla est-tabla">
                <thead>
                  <tr>
                    <th scope="col">Búsqueda</th>
                    <th scope="col" className="est-num">Aplicaron</th>
                    <th scope="col">Aplica, de los que respondieron</th>
                    <th scope="col">Sin revisar</th>
                    <th scope="col" className="est-num">Preseleccionados</th>
                    <th scope="col" className="est-num">Publicada hace</th>
                  </tr>
                </thead>
                <tbody>
                  {filasBusquedas.map((f) => (
                    <tr key={f.oferta.id}>
                      <td>
                        {onCambiarBusqueda ? (
                          <button type="button" className="link-btn est-tabla-titulo" onClick={() => onCambiarBusqueda(String(f.oferta.id))}>{f.oferta.titulo}</button>
                        ) : f.oferta.titulo}
                        {f.oferta.estado !== 'activa' && <span className="est-tabla-estado">{f.oferta.estado === 'pausada' ? 'Pausada' : 'Terminada'}</span>}
                      </td>
                      <td className="est-num">{f.aplicaron}</td>
                      <td>
                        {f.pct != null ? (
                          <span className="est-tabla-pct">
                            <span className="est-tabla-pct-barra"><span style={{ width: `${f.pct}%` }} /></span>
                            {f.pct}%
                          </span>
                        ) : '—'}
                      </td>
                      <td>
                        {f.sinRevisarViejas > 0 ? (
                          <span className="est-chip-alerta">
                            {f.sinRevisarViejas === f.sinRevisar
                              ? `${f.sinRevisar} · hace +${DIAS_SIN_REVISAR} días`
                              : `${f.sinRevisar} · ${f.sinRevisarViejas} hace +${DIAS_SIN_REVISAR} días`}
                          </span>
                        ) : f.sinRevisar > 0 ? f.sinRevisar : <span className="est-al-dia">Al día</span>}
                      </td>
                      <td className="est-num">{f.preseleccionados}</td>
                      <td className="est-num">{f.dias != null ? `${f.dias} ${plural(f.dias, 'día', 'días')}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Tarjeta>
        )}
      </Seccion>

      <Seccion guia="est-respuesta" titulo="Tu respuesta" bajada="Solo lo ves vos. Los rookees eligen empresas que les responden.">
        <div className="est-datos est-datos-3">
          <Dato
            titulo="Hasta abrir una aplicación"
            valor={demoraPromedio != null ? `${demoraPromedio} ${plural(demoraPromedio, 'día', 'días')}` : '—'}
            detalle={demoras.length ? `en promedio, sobre ${demoras.length} que abriste` : 'Todavía no abriste ninguna aplicación'}
          />
          <Dato
            titulo={`Aplicaciones esperando hace más de ${DIAS_SIN_REVISAR} días`}
            valor={<NumeroAnimado valor={r.sinRevisarViejas} />}
            tono={r.sinRevisarViejas > 0 ? 'alerta' : null}
            detalle={r.sinRevisarViejas > 0 && onRevisar && busquedaParaRevisar != null
              ? <button type="button" className="link-btn" onClick={() => onRevisar(busquedaParaRevisar)}>Revisarlas de a una</button>
              : r.sinRevisar > 0 ? `${r.sinRevisar} sin revisar en total` : 'Estás al día'}
          />
          <Dato
            titulo="Te respondieron"
            valor={conversaciones ? `${conRespuesta} de ${conversaciones}` : '—'}
            detalle={conversaciones ? plural(conversaciones, 'conversación que empezaste', 'conversaciones que empezaste') : 'Todavía no le escribiste a ningún rookee'}
          />
        </div>
      </Seccion>

      <Seccion titulo="Quiénes aplican y por qué">
        <div className="inicio-grid est-grid">
          <Tarjeta titulo="Carreras" subtitulo="Las 6 con más rookees compatibles" vacio={sinRookees && 'Todavía no hay rookees compatibles.'}>
            <LeyendaAplicaron />
            <FilasAplicaron filas={carreras} />
          </Tarjeta>
          <Tarjeta titulo="Universidades" subtitulo="Las 6 con más rookees compatibles" vacio={sinRookees && 'Todavía no hay rookees compatibles.'}>
            <LeyendaAplicaron />
            <FilasAplicaron filas={universidades} />
          </Tarjeta>
          <Tarjeta
            titulo="Por qué aplican"
            subtitulo={`% de los ${motivosInteres.total} que aplicaron. Pueden marcar varios motivos.`}
            vacio={vacioEncuesta(motivosInteres, 'Todavía nadie aplicó.')}
          >
            <FilasEncuesta bloque={motivosInteres} />
          </Tarjeta>
          <Tarjeta
            titulo="Por qué no les interesa"
            subtitulo={`% de los ${motivosDescarte.total} que marcaron que no les interesa. Pueden marcar varios motivos.`}
            vacio={vacioEncuesta(motivosDescarte, ofertaElegida ? 'Todavía nadie descartó esta búsqueda.' : 'Todavía nadie descartó tus búsquedas.')}
          >
            <FilasEncuesta bloque={motivosDescarte} />
          </Tarjeta>
          <Tarjeta
            titulo="Cómo te conocieron"
            subtitulo={`% de los ${comoConocen.total} que aplicaron.`}
            vacio={vacioEncuesta(comoConocen, 'Todavía nadie aplicó.')}
          >
            <FilasEncuesta bloque={comoConocen} />
          </Tarjeta>
          <Tarjeta
            titulo="Matcheabilidad de tus rookees"
            subtitulo="Por tramo: ¿aplican los que mejor matchean?"
            vacio={conMatch.length === 0 && 'Todavía no hay matcheabilidad calculada.'}
          >
            <LeyendaAplicaron />
            <Columnas
              columnas={tramos}
              apiladas
              descripcion={`Matcheabilidad por tramo: ${tramos.map((t) => `${t.etiqueta}%, ${t.aplicaron} aplicaron de ${t.aplicaron + t.resto}`).join('; ')}`}
            />
          </Tarjeta>
        </div>
      </Seccion>

      {mercado}
    </div>
  );
}
