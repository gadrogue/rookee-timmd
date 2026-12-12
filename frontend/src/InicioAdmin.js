import React, { useCallback, useEffect, useState } from 'react';
import Cargando from './Cargando';
import { saludoSegunHora } from './BienvenidaPanel';
import { api } from './panelComun';
import { textoPedido } from './adminAcciones';
import './InicioRookee.css';

// Inicio del panel de administración (2026-11-19): mismo criterio que los
// Inicios de rookee, empresa y facultad (una frase, un botón y una credencial
// colgada con lo más urgente) en vez de la pared de métricas, que pasó a la
// sección Estadísticas. Lo urgente es lo que espera una decisión del admin,
// en este orden:
//   1. reportes de conversaciones (puede haber alguien pasándola mal),
//   2. pedidos de búsquedas pagas (la empresa pagó o va a pagar y su búsqueda
//      espera pausada),
//   3. facultades por aprobar, 4. documentos de rookees, 5. empresas por verificar.
// Cada cola se revisa de a uno en ModoRevisionAdmin.js (`?seccion=revisar&tipo=`).

const cantidad = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
const dias = (n) => (n === 1 ? 'día' : 'días');

export const COLAS = [
  {
    tipo: 'reportes', icono: 'ia-alert', seccion: 'reportes',
    titulo: (n) => <>Tenés <em>{n}</em> {n === 1 ? 'reporte' : 'reportes'} de conversaciones.</>,
    fila: (n) => cantidad(n, 'reporte de una conversación', 'reportes de conversaciones'),
    texto: 'Alguien reportó un mensaje. Leé la conversación y decidí si hay que suspender a alguien.',
    revisar: 'Revisar reportes', lista: 'Ver reportes',
  },
  {
    tipo: 'pedidos', icono: 'ia-pago', seccion: 'planes',
    titulo: (n) => <>Tenés <em>{n}</em> {n === 1 ? 'pedido' : 'pedidos'} de búsquedas pagas para activar.</>,
    fila: (n) => cantidad(n, 'pedido de búsqueda paga', 'pedidos de búsquedas pagas'),
    texto: 'Activalos cuando hayas cobrado: hasta entonces, la búsqueda espera pausada.',
    revisar: 'Revisar pedidos', lista: 'Ver búsquedas pagas',
  },
  {
    tipo: 'facultades', icono: 'ia-school', seccion: 'facultades',
    titulo: (n) => <>Tenés <em>{n}</em> {n === 1 ? 'facultad' : 'facultades'} por aprobar.</>,
    fila: (n) => cantidad(n, 'facultad por aprobar', 'facultades por aprobar'),
    texto: 'Hasta que la apruebes, la facultad no ve a sus rookees.',
    revisar: 'Revisar facultades', lista: 'Ver facultades',
  },
  {
    tipo: 'documentos', icono: 'ia-doc', seccion: 'verificaciones',
    titulo: (n) => <>Tenés <em>{n}</em> {n === 1 ? 'documento' : 'documentos'} de rookees para revisar.</>,
    fila: (n) => cantidad(n, 'documento de un rookee', 'documentos de rookees'),
    texto: 'Constancias y títulos que la revisión automática no pudo aprobar.',
    revisar: 'Revisar documentos', lista: 'Ver verificaciones',
  },
  {
    tipo: 'empresas', icono: 'ia-building', seccion: 'verificaciones',
    titulo: (n) => <>Tenés <em>{n}</em> {n === 1 ? 'empresa' : 'empresas'} por verificar.</>,
    fila: (n) => cantidad(n, 'empresa por verificar', 'empresas por verificar'),
    texto: 'La verificación automática no alcanzó: sin verificar no pueden publicar.',
    revisar: 'Revisar empresas', lista: 'Ver verificaciones',
  },
];

function Credencial({ encabezado, titulo, cifras, accion }) {
  return (
    <>
      <div className="rk-credencial rk-credencial-atras2" aria-hidden="true" />
      <div className="rk-credencial rk-credencial-atras1" aria-hidden="true" />
      <div className="rk-credencial rk-credencial-frente rk-credencial-fija">
        <span className="rk-ranura" />
        <div className="rk-empresa"><span>{encabezado}</span></div>
        <h3 className="rk-oferta-titulo">{titulo}</h3>
        {cifras && cifras.length > 0 && (
          <div className="rk-cifras">
            {cifras.map((c) => (
              <div key={c.texto} className={c.valor ? '' : 'rk-cifra-cero'}><strong>{c.valor}</strong><span>{c.texto}</span></div>
            ))}
          </div>
        )}
        {accion && <button type="button" className="btn-primario btn-grande rk-cred-accion" onClick={accion.onClick}>{accion.texto}</button>}
      </div>
    </>
  );
}

// Qué muestra la credencial según la cola más urgente.
function credencialDe(cola, d) {
  const c = d[cola.tipo];
  const esperando = c.dias != null && { valor: c.dias, texto: `${dias(c.dias)} esperando` };
  if (cola.tipo === 'reportes' && c.primero) {
    const r = c.primero;
    return {
      encabezado: `Reporte de ${r.reportado_por === 'alumno' ? r.alumno : r.empresa}`,
      titulo: r.motivo_texto,
      cifras: [{ valor: c.total, texto: c.total === 1 ? 'reporte sin resolver' : 'reportes sin resolver' }, esperando].filter(Boolean),
    };
  }
  if (cola.tipo === 'pedidos' && c.primero) {
    return {
      encabezado: c.primero.empresa,
      titulo: textoPedido(c.primero),
      cifras: [{ valor: c.total, texto: c.total === 1 ? 'pedido para activar' : 'pedidos para activar' }, esperando].filter(Boolean),
    };
  }
  if (cola.tipo === 'facultades' && c.primera) {
    return {
      encabezado: c.primera.universidad,
      titulo: c.primera.nombre,
      cifras: [{ valor: c.total, texto: c.total === 1 ? 'facultad por aprobar' : 'facultades por aprobar' }, esperando].filter(Boolean),
    };
  }
  return {
    encabezado: cola.tipo === 'documentos' ? 'Verificación de rookees' : 'Verificación de empresas',
    titulo: cola.fila(c.total),
    cifras: [esperando].filter(Boolean),
  };
}

export default function InicioAdmin({ irA }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(() => {
    setError('');
    api('/admin/inicio').then(setD).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  if (!d && !error) return <Cargando texto="Cargando el inicio" />;

  const revisar = (tipo) => irA('revisar', { tipo });
  const pendientes = d ? COLAS.filter((c) => d[c.tipo].total > 0) : [];
  const principal = pendientes[0];

  let p;
  if (error) {
    p = { titulo: 'No pudimos cargar el inicio.', bajada: error, cta: 'Reintentar', onCta: cargar, vacia: 'Lo pendiente va a aparecer acá' };
  } else if (principal) {
    const n = d[principal.tipo].total;
    p = {
      titulo: principal.titulo(n),
      bajada: principal.texto,
      // La acción principal va en la credencial (como en el Inicio de la
      // facultad); al lado de la frase, solo el camino a la lista.
      secundario: principal.lista, onSecundario: () => irA(principal.seccion),
      credencial: { ...credencialDe(principal, d), accion: { texto: principal.revisar, onClick: () => revisar(principal.tipo) } },
    };
  } else {
    const s = d.semana;
    const partes = [
      s.rookees > 0 && `se ${s.rookees === 1 ? 'sumó' : 'sumaron'} ${cantidad(s.rookees, 'rookee', 'rookees')}`,
      s.empresas > 0 && `${s.empresas === 1 ? 'se sumó' : 'se sumaron'} ${cantidad(s.empresas, 'empresa', 'empresas')}`,
      s.busquedas > 0 && `se ${s.busquedas === 1 ? 'publicó' : 'publicaron'} ${cantidad(s.busquedas, 'búsqueda', 'búsquedas')}`,
    ].filter(Boolean);
    p = {
      titulo: 'Todo al día.',
      bajada: partes.length
        ? `No hay nada esperando una decisión. Esta semana ${partes.join(', ')}.`
        : 'No hay nada esperando una decisión. Te avisamos cuando llegue un reporte, un pedido o algo para verificar.',
      cta: 'Ver estadísticas', onCta: () => irA('estadisticas'),
      credencial: {
        encabezado: 'Últimos 7 días',
        titulo: 'Así viene la semana',
        cifras: [
          { valor: s.rookees, texto: s.rookees === 1 ? 'rookee nuevo' : 'rookees nuevos' },
          { valor: s.empresas, texto: s.empresas === 1 ? 'empresa nueva' : 'empresas nuevas' },
          { valor: s.busquedas, texto: s.busquedas === 1 ? 'búsqueda publicada' : 'búsquedas publicadas' },
          { valor: s.aplicaciones, texto: s.aplicaciones === 1 ? 'aplicación' : 'aplicaciones' },
        ],
      },
    };
  }

  // Filas: el resto de lo pendiente, en el mismo orden de urgencia.
  const filas = pendientes.slice(1).map((c) => {
    const x = d[c.tipo];
    return {
      icono: c.icono, titulo: c.fila(x.total),
      texto: x.dias ? `${c.texto} Esperando desde hace ${x.dias} ${dias(x.dias)}.` : c.texto,
      accion: 'Revisar', onClick: () => revisar(c.tipo),
    };
  });

  return (
    <div className="rk-inicio">
      <section className="rk-hero">
        <div className="rk-hero-texto">
          <p className="rk-saludo">{saludoSegunHora()}</p>
          <h1 className="rk-titular">{p.titulo}</h1>
          <p className="rk-bajada">{p.bajada}</p>
          <div className="rk-acciones">
            {p.cta && <button type="button" className="btn-primario btn-grande" onClick={p.onCta}>{p.cta}</button>}
            {p.secundario && <button type="button" className="btn-secundario-outline btn-grande" onClick={p.onSecundario}>{p.secundario}</button>}
          </div>
        </div>

        <div className="rk-pila">
          <svg className="rk-tira" viewBox="0 0 96 66" aria-hidden="true">
            <path d="M30 0V24Q30 38 44 44M66 0V24Q66 38 52 44" fill="none" stroke="currentColor" strokeWidth="7" />
            <rect x="39" y="40" width="18" height="26" rx="4" fill="currentColor" />
          </svg>
          {p.credencial
            ? <Credencial {...p.credencial} />
            : <div className="rk-credencial-vacia"><span>{p.vacia}</span></div>}
        </div>
      </section>

      {filas.length > 0 && (
        <div className="rk-filas">
          {filas.map((f) => (
            <div className="rk-fila" key={f.icono}>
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
