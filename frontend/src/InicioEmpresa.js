import React, { useEffect, useState } from 'react';
import Guia from './Guia';
import { useNavigate } from 'react-router-dom';
import { API_URL } from './config';
import Cargando from './Cargando';
import { DatosOferta } from './TarjetaOferta';
import { saludoSegunHora } from './BienvenidaPanel';
import { formatModalidadOferta, formatTipoYHoras } from './tipoPuesto';
import './InicioRookee.css';

// Inicio de la empresa (2026-11-09): mismo criterio que InicioRookee.js, una
// frase, un botón y la búsqueda que más espera colgada como la credencial del
// logo; las aplicaciones se revisan de a una en ModoRevision.js. Las
// estadísticas están en su propia sección (`?tab=estadisticas`). Qué dice lo
// decide `principal` según la situación de la empresa.

const DIAS_SIN_MOVIMIENTO = 14;
const cantidad = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
const dias = (fecha) => (fecha ? Math.floor((Date.now() - new Date(fecha).getTime()) / 86400000) : null);


function Camino({ verificada, enRevision, regalo }) {
  return (
    <ul className="rk-camino">
      <li className="rk-paso-hecho"><span className="rk-marca-paso"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4 10-11" /></svg></span><span>Cuenta creada</span></li>
      <li className={verificada ? 'rk-paso-hecho' : 'rk-paso-actual'}>
        <span className="rk-marca-paso">{verificada && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4 10-11" /></svg>}</span>
        <span>Verificación</span>
        {!verificada && <span className="rk-etiqueta">{enRevision ? 'En revisión' : 'Con problemas'}</span>}
      </li>
      <li className={verificada ? 'rk-paso-actual' : ''}><span className="rk-marca-paso" /><span>{regalo ? 'Primera búsqueda paga, de regalo' : 'Primera búsqueda publicada'}</span></li>
    </ul>
  );
}

// La credencial muestra la búsqueda y su tarea pendiente, no a un rookee
// (decisión de Gonzalo, 2026-11-09): destacar a una persona en la portada por
// su matcheabilidad le daba una importancia que no se ganó.
// La acción principal va en la credencial; el texto de la izquierda lleva las
// salidas secundarias (Mis Búsquedas y el detalle de esta búsqueda).
function CredencialBusqueda({ oferta, cifras, accion }) {
  const publicada = dias(oferta.fecha_publicacion);
  return (
    <>
      <div className="rk-credencial rk-credencial-atras2" aria-hidden="true" />
      <div className="rk-credencial rk-credencial-atras1" aria-hidden="true" />
      <div className="rk-credencial rk-credencial-frente rk-credencial-fija">
        <span className="rk-ranura" />
        <div className="rk-empresa">
          <span>{publicada == null ? 'Tu búsqueda' : publicada === 0 ? 'Publicada hoy' : `Publicada hace ${cantidad(publicada, 'día', 'días')}`}</span>
        </div>
        <h3 className="rk-oferta-titulo">{oferta.titulo}</h3>
        <DatosOferta destacado={formatTipoYHoras(oferta)} datos={[formatModalidadOferta(oferta)]} />
        <div className="rk-cifras">
          {cifras.map((c) => (
            <div key={c.texto} className={c.valor ? '' : 'rk-cifra-cero'}><strong>{c.valor}</strong><span>{c.texto}</span></div>
          ))}
        </div>
        <button type="button" className="btn-primario btn-grande rk-cred-accion" onClick={accion.onClick}>{accion.texto}</button>
      </div>
    </>
  );
}

export default function InicioEmpresa({ empresa, ofertas, ofertasListas, errorOfertas, conversaciones, onIr, onAbrirConversacion, recargar }) {
  const navigate = useNavigate();
  const [candidatos, setCandidatos] = useState(null);
  const activas = ofertas.filter((o) => o.estado === 'activa');
  const idsActivas = activas.map((o) => o.id).join(',');

  useEffect(() => {
    if (!ofertasListas) return undefined;
    let cancelado = false;
    const token = localStorage.getItem('token');
    Promise.all(idsActivas.split(',').filter(Boolean).map(async (id) => {
      try {
        const res = await fetch(`${API_URL}/empresas/ofertas/${id}/candidatos?incluir_no_aplican=false&con_matcheabilidad=false`, { headers: { Authorization: `Bearer ${token}` } });
        return [id, res.ok ? (await res.json()).candidatos || [] : []];
      } catch (err) {
        console.error(err);
        return [id, []];
      }
    })).then((lista) => { if (!cancelado) setCandidatos(Object.fromEntries(lista)); });
    return () => { cancelado = true; };
  }, [ofertasListas, idsActivas]);

  if (!empresa || (!errorOfertas && (!ofertasListas || candidatos === null))) return <Cargando texto="Cargando tu inicio" />;

  const todos = activas.flatMap((o) => (candidatos?.[o.id] || []).map((c) => ({ ...c, oferta: o })));
  // "Sin revisar" lo calcula el backend (`sin_revisar`: aplicó, sin
  // preselección, descarte, chat ni contacto pedido; 2026-11-20).
  const sinDecidir = (c) => !c.en_shortlist && !c.descartado_por_empresa && !c.contactado;
  const porRevisar = todos.filter((c) => c.sin_revisar);
  const compatibles = todos.filter((c) => c.interes_label === 'no dijo nada' && c.plan_premium && sinDecidir(c));
  const rookeesCompatibles = new Set(compatibles.map((c) => c.alumno_id)).size;
  const aplicaciones = todos.filter((c) => c.interes_label === 'interesado');

  // La búsqueda con más pendientes: el botón y la credencial llevan al mismo lugar.
  const elegir = (lista) => {
    const porBusqueda = {};
    lista.forEach((c) => { (porBusqueda[c.oferta.id] = porBusqueda[c.oferta.id] || []).push(c); });
    return Object.values(porBusqueda).sort((a, b) => b.length - a.length)[0] || null;
  };
  const grupo = elegir(porRevisar.length ? porRevisar : compatibles);
  const destacado = grupo?.[0] || null;
  const irABusqueda = (id) => navigate(`/panel-empresa/ofertas/${id}`);
  const irARevisar = (id) => navigate(`/panel-empresa?tab=revisar&busqueda=${id}`);
  const masVieja = grupo && porRevisar.length
    ? Math.max(...grupo.map((c) => dias(c.fecha_interaccion) ?? 0))
    : null;
  const cifras = !destacado ? [] : porRevisar.length ? [
    { valor: grupo.length, texto: grupo.length === 1 ? 'aplicación sin revisar' : 'aplicaciones sin revisar' },
    { valor: masVieja, texto: masVieja === 1 ? 'día esperando la más antigua' : 'días esperando la más antigua' },
    { valor: destacado.oferta.shortlist_count || 0, texto: destacado.oferta.shortlist_count === 1 ? 'preseleccionado' : 'preseleccionados' },
  ] : [
    { valor: grupo.length, texto: grupo.length === 1 ? 'rookee compatible sin aplicar' : 'rookees compatibles sin aplicar' },
    { valor: destacado.oferta.shortlist_count || 0, texto: destacado.oferta.shortlist_count === 1 ? 'preseleccionado' : 'preseleccionados' },
  ];
  const irACrear = () => onIr('crear');
  const irABusquedas = () => onIr('mis-ofertas');
  const verificada = empresa.verificada;
  const enRevision = empresa.estado_verificacion_empresa !== 'rechazado';
  const nombre = empresa.nombre_comercial || empresa.razon_social;
  // Primera búsqueda paga de regalo (Ronda 100): la recibe al verificarse.
  const ep = empresa.estado_plan || {};
  const regalo = verificada ? !!ep.regalo_disponible : !!ep.regalo_al_verificar;

  let p;
  if (errorOfertas) {
    p = { titulo: 'No pudimos cargar tus búsquedas.', bajada: errorOfertas, cta: 'Reintentar', onCta: recargar, vacia: 'Tus búsquedas van a aparecer acá' };
  } else if (ofertas.length === 0 && !verificada) {
    p = enRevision ? {
      antetitulo: 'Tu cuenta está creada',
      titulo: 'Estamos verificando tu empresa.',
      bajada: empresa.verificacion_motivo || (regalo
        ? 'Cuando terminemos vas a poder publicar, y tu primera búsqueda paga va de regalo. Mientras tanto, podés ir armándola.'
        : 'Te avisamos por mail cuando esté lista. Mientras tanto, podés ir armando tu búsqueda y publicarla cuando te verifiquemos.'),
      camino: true,
      cta: 'Ir armando mi búsqueda', onCta: irACrear, secundario: 'Ver qué falta', onSecundario: () => onIr('perfil'),
      vacia: 'Tu primer rookee va a aparecer acá',
    } : {
      antetitulo: 'Tu cuenta está creada',
      titulo: 'No pudimos verificar tu empresa.',
      bajada: empresa.verificacion_motivo || 'Revisá tus datos para poder publicar búsquedas.',
      camino: true,
      cta: 'Ver qué falta', onCta: () => onIr('perfil'),
      vacia: 'Tu primer rookee va a aparecer acá',
    };
  } else if (ofertas.length === 0) {
    p = {
      antetitulo: 'Tu empresa está verificada',
      titulo: 'Publicá tu primera búsqueda.',
      bajada: regalo
        ? 'Tu primera búsqueda paga va de regalo: te mostramos a todos los rookees compatibles y podés escribirles por el chat.'
        : 'Contanos qué perfil necesitás y te mostramos a los rookees compatibles.',
      camino: true,
      cta: regalo ? 'Publicar mi búsqueda de regalo' : 'Nueva búsqueda', onCta: irACrear,
      vacia: 'Tu primer rookee va a aparecer acá',
    };
  } else if (porRevisar.length > 0) {
    const n = porRevisar.length;
    const busquedas = new Set(porRevisar.map((c) => c.oferta.id)).size;
    p = {
      titulo: <>Tenés <em>{n}</em> {n === 1 ? 'aplicación' : 'aplicaciones'} para revisar.</>,
      bajada: <>
        {busquedas === 1 ? <>{n === 1 ? 'Es' : 'Son'} de la búsqueda <b>{destacado.oferta.titulo}</b>.</> : <>Arrancamos por <b>{destacado.oferta.titulo}</b>, la búsqueda que tiene más.</>}
        {' '}Las ves de a una, por orden de llegada.
      </>,
      tarjeta: { texto: 'Revisar aplicaciones', onClick: () => irARevisar(destacado.oferta.id) },
      botones: [
        { texto: 'Ver mis búsquedas', onClick: irABusquedas },
        { texto: `Ver ${destacado.oferta.titulo}`, onClick: () => irABusqueda(destacado.oferta.id), busqueda: true },
      ],
    };
  } else if (rookeesCompatibles > 0) {
    p = {
      titulo: <>Hay <em>{rookeesCompatibles}</em> {rookeesCompatibles === 1 ? 'rookee compatible' : 'rookees compatibles'} con tus búsquedas.</>,
      bajada: 'Todavía no aplicaron, pero ya podés ver sus perfiles y escribirles.',
      tarjeta: { texto: 'Ver rookees', onClick: () => irABusqueda(destacado.oferta.id) },
      botones: [{ texto: 'Ver mis búsquedas', onClick: irABusquedas }],
    };
  } else if (activas.length > 0 && aplicaciones.length > 0) {
    p = {
      titulo: 'Revisaste todas tus aplicaciones.',
      bajada: 'Te avisamos cuando un rookee nuevo aplique a tus búsquedas.',
      cta: 'Ver mis búsquedas', onCta: irABusquedas,
      secundario: 'Nueva búsqueda', onSecundario: irACrear,
      vacia: 'No queda ninguna por revisar',
    };
  } else if (activas.length > 0) {
    p = {
      titulo: 'Tus búsquedas ya están publicadas.',
      bajada: 'Te avisamos cuando un rookee aplique.',
      cta: 'Ver mis búsquedas', onCta: irABusquedas,
      secundario: 'Nueva búsqueda', onSecundario: irACrear,
      vacia: 'Tu próximo rookee va a aparecer acá',
    };
  } else {
    p = {
      titulo: 'No tenés búsquedas activas.',
      bajada: 'Publicá una nueva para volver a recibir rookees, o reactivá una anterior.',
      cta: 'Nueva búsqueda', onCta: irACrear,
      secundario: 'Ver históricas', onSecundario: () => onIr('historicas'),
      vacia: 'Tu próximo rookee va a aparecer acá',
    };
  }

  const conRespuesta = (conversaciones || []).find((c) => c.no_leidos > 0 && !c.cerrada);
  const otrosSinLeer = (conversaciones || []).reduce((total, c) => (c === conRespuesta ? total : total + (c.no_leidos || 0)), 0);
  const preseleccionados = ofertas.reduce((total, o) => total + (o.shortlist_count || 0), 0);
  const conAplicacionesPendientes = new Set(porRevisar.map((c) => c.oferta.id));
  const sinMovimiento = activas.filter((o) => {
    const d = dias(o.fecha_publicacion);
    return d != null && d >= DIAS_SIN_MOVIMIENTO && !o.shortlist_count && !conAplicacionesPendientes.has(o.id);
  });

  const filas = [];
  if (otrosSinLeer > 0) filas.push({ icono: 'i-chat', titulo: `${cantidad(otrosSinLeer, 'mensaje', 'mensajes')} sin leer`, texto: 'Rookees que te respondieron.', accion: 'Ver mensajes', onClick: () => onIr('mensajes') });
  if (preseleccionados > 0) {
    // La preselección es un bloque del detalle de cada búsqueda (2026-11-19):
    // con una sola búsqueda se va directo ahí; con varias, a Búsquedas.
    const conPreseleccion = ofertas.filter((o) => o.shortlist_count > 0);
    const una = conPreseleccion.length === 1 ? conPreseleccion[0] : null;
    filas.push({
      icono: 'i-star', titulo: cantidad(preseleccionados, 'preseleccionado', 'preseleccionados'),
      texto: una ? `En "${una.titulo}".` : `En ${conPreseleccion.length} búsquedas.`,
      accion: una ? 'Ver preseleccionados' : 'Ver mis búsquedas',
      onClick: una ? () => navigate(`/panel-empresa/ofertas/${una.id}?bloque=preseleccionados`) : irABusquedas,
    });
  }
  if (sinMovimiento.length > 0) {
    filas.push({
      icono: 'i-doc',
      titulo: sinMovimiento.length === 1 ? `"${sinMovimiento[0].titulo}" no tiene preseleccionados` : `${sinMovimiento.length} búsquedas sin preseleccionados`,
      texto: `Llevan más de ${DIAS_SIN_MOVIMIENTO} días publicadas.`,
      accion: sinMovimiento.length === 1 ? 'Ver búsqueda' : 'Ver mis búsquedas',
      onClick: sinMovimiento.length === 1 ? () => irABusqueda(sinMovimiento[0].id) : irABusquedas,
    });
  }

  return (
    <div className="rk-inicio">
      <Guia clave="inicio-empresa" />
      {conRespuesta && (
        <button type="button" className="rk-match-aviso" onClick={() => onAbrirConversacion(conRespuesta.id)}>
          <span>
            <strong>{conRespuesta.otra_parte_nombre} te respondió</strong>
            <span>Tenés un mensaje nuevo en el chat.</span>
          </span>
          <span className="rk-match-aviso-accion">Ver mensaje</span>
        </button>
      )}

      <section className="rk-hero">
        <div className="rk-hero-texto" data-guia="inicio-frase">
          {p.antetitulo
            ? <p className="rk-antetitulo">{p.antetitulo}</p>
            : <p className="rk-saludo">{saludoSegunHora()}, {nombre}</p>}
          <h1 className="rk-titular">{p.titulo}</h1>
          <p className="rk-bajada">{p.bajada}</p>
          {p.camino && <Camino verificada={verificada} enRevision={enRevision} regalo={regalo} />}
          <div className="rk-acciones">
            {/* En el celular la credencial queda debajo del primer pantallazo:
                su acción sube acá, como botón principal (2026-11-24). */}
            {p.botones && p.tarjeta && destacado && (
              <button type="button" className="btn-primario btn-grande rk-accion-movil" onClick={p.tarjeta.onClick}>{p.tarjeta.texto}</button>
            )}
            {p.botones ? p.botones.map((b) => (
              <button key={b.texto} type="button" className={`btn-secundario-outline btn-grande ${b.busqueda ? 'rk-btn-busqueda' : ''}`} title={b.busqueda ? b.texto : undefined} onClick={b.onClick}>{b.texto}</button>
            )) : (
              <>
                <button type="button" className="btn-primario btn-grande" onClick={p.onCta}>{p.cta}</button>
                {p.secundario && <button type="button" className="btn-secundario-outline btn-grande" onClick={p.onSecundario}>{p.secundario}</button>}
              </>
            )}
          </div>
        </div>

        <div className="rk-pila" data-guia="inicio-credencial">
          <svg className="rk-tira" viewBox="0 0 96 66" aria-hidden="true">
            <path d="M30 0V24Q30 38 44 44M66 0V24Q66 38 52 44" fill="none" stroke="currentColor" strokeWidth="7" />
            <rect x="39" y="40" width="18" height="26" rx="4" fill="currentColor" />
          </svg>
          {destacado && !p.vacia
            ? <CredencialBusqueda oferta={destacado.oferta} cifras={cifras} accion={p.tarjeta} />
            : <div className="rk-credencial-vacia"><span>{p.vacia}</span></div>}
        </div>
      </section>

      {filas.length > 0 && (
        <div className="rk-filas">
          {filas.map((f) => (
            <div className="rk-fila" key={f.titulo}>
              <span className="rk-fila-icono"><svg className="icon-inline" aria-hidden="true"><use href={`#${f.icono}`} /></svg></span>
              <div className="rk-fila-texto"><strong>{f.titulo}</strong><span>{f.texto}</span></div>
              <button type="button" className="btn-secundario-outline btn-grande" onClick={f.onClick}>{f.accion}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
