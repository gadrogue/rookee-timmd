import React, { useCallback, useEffect, useState } from 'react';
import Guia from './Guia';
import Cargando from './Cargando';
import { DatosOferta } from './TarjetaOferta';
import { saludoSegunHora } from './BienvenidaPanel';
import { formatModalidadOferta, formatTipoYHoras } from './tipoPuesto';
import { api } from './panelComun';
import './InicioRookee.css';

// Inicio de la facultad (2026-11-09): mismo criterio que InicioRookee.js e
// InicioEmpresa.js, una frase, un botón y una credencial colgada con lo más
// urgente. Para la facultad lo urgente es revisar: primero las postulaciones
// (se aprueban solas a los N días) y después los documentos que la IA no
// aprobó; las dos cosas se revisan de a una en ModoRevisionFacultad.js
// (`?seccion=revisar&tipo=postulaciones|documentos`). Las estadísticas que
// antes estaban en "Resumen" viven en `?seccion=estadisticas`.
// Primera vez = cuenta aprobada sin ningún rookee todavía.

const cantidad = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;
const TILDE = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4 10-11" /></svg>;

function Camino() {
  return (
    <ul className="rk-camino">
      <li className="rk-paso-hecho"><span className="rk-marca-paso">{TILDE}</span><span>Cuenta creada</span></li>
      <li className="rk-paso-actual"><span className="rk-marca-paso" /><span>Aprobación de rookee</span><span className="rk-etiqueta">En revisión</span></li>
      <li><span className="rk-marca-paso" /><span>Tus primeros rookees</span></li>
    </ul>
  );
}

function Credencial({ encabezado, titulo, datos, cifras, accion }) {
  return (
    <>
      <div className="rk-credencial rk-credencial-atras2" aria-hidden="true" />
      <div className="rk-credencial rk-credencial-atras1" aria-hidden="true" />
      <div className="rk-credencial rk-credencial-frente rk-credencial-fija">
        <span className="rk-ranura" />
        <div className="rk-empresa"><span>{encabezado}</span></div>
        <h3 className="rk-oferta-titulo">{titulo}</h3>
        {datos && <DatosOferta destacado={datos.destacado} datos={datos.resto} />}
        {cifras && cifras.length > 0 && (
          <div className="rk-cifras">
            {cifras.map((c) => (
              <div key={c.texto} className={c.valor ? '' : 'rk-cifra-cero'}><strong>{c.valor}</strong><span>{c.texto}</span></div>
            ))}
          </div>
        )}
        {/* Con borde cuando la frase de arriba ya tiene su botón relleno: dos
            rellenos competían (2026-11-24). */}
        {accion && <button type="button" className={`${accion.secundaria ? 'btn-secundario-outline' : 'btn-primario'} btn-grande rk-cred-accion`} onClick={accion.onClick}>{accion.texto}</button>}
      </div>
    </>
  );
}

const datosOferta = (o) => ({ destacado: formatTipoYHoras(o), resto: [formatModalidadOferta(o)] });

export default function InicioFacultad({ cuenta, irA }) {
  const aprobada = !!cuenta.aprobada;
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [copiado, setCopiado] = useState(false);

  const cargar = useCallback(() => {
    setError('');
    api('/facultades/inicio').then(setD).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { if (aprobada) cargar(); }, [aprobada, cargar]);

  if (aprobada && !d && !error) return <Cargando texto="Cargando tu inicio" />;

  const nombre = cuenta.sigla || cuenta.nombre;
  // Con la facultad (Ronda 101): el registro llega con su universidad y carreras.
  const linkRegistro = `${window.location.origin}/registro?f=${cuenta.id}`;
  // El link también se ve en un campo de solo lectura (2026-11-23, boceto
  // https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE, punto 8): si el
  // navegador no deja copiar, queda seleccionado ahí en vez de abrir un
  // window.prompt.
  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(linkRegistro);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch (e) {
      const campo = document.getElementById('link-registro-facultad');
      if (campo) { campo.focus(); campo.select(); }
    }
  };
  const irARevisar = (tipo) => irA('revisar', { tipo });

  let p;
  if (!aprobada) {
    p = {
      antetitulo: 'Tu cuenta está creada',
      titulo: 'Estamos revisando tu facultad.',
      bajada: 'Un administrador de rookee confirma que la cuenta es de tu facultad. Te avisamos por mail cuando esté aprobada; mientras tanto podés revisar tus datos.',
      camino: true,
      cta: 'Revisar mis datos', onCta: () => irA('cuenta'),
      vacia: 'Tus primeros rookees van a aparecer acá',
    };
  } else if (error) {
    p = { titulo: 'No pudimos cargar tu inicio.', bajada: error, cta: 'Reintentar', onCta: cargar, vacia: 'Lo pendiente va a aparecer acá' };
  } else if (d.rookees.total === 0) {
    const ultima = d.ofertas.ultima;
    p = {
      antetitulo: 'Tu facultad ya está en rookee',
      titulo: 'Contales a tus estudiantes que existe rookee.',
      bajada: 'Todavía no se registró ninguno de tus estudiantes ni jóvenes profesionales. Así funciona:',
      pasos: [
        'Se registran con el link de abajo y eligen tu universidad y su carrera.',
        'Vos revisás sus constancias y títulos, y si querés también sus postulaciones.',
        'Seguís cómo les va desde Estadísticas.',
      ],
      cta: copiado ? '¡Link copiado!' : 'Copiar link de registro', onCta: copiarLink,
      link: linkRegistro,
      secundario: d.ofertas.activas > 0 ? 'Ver ofertas para tus carreras' : 'Revisar mis datos',
      onSecundario: () => irA(d.ofertas.activas > 0 ? 'ofertas' : 'cuenta'),
      credencial: ultima && {
        encabezado: `${ultima.empresa} · la más reciente`,
        titulo: ultima.titulo,
        datos: datosOferta(ultima),
        cifras: [{ valor: d.ofertas.activas, texto: d.ofertas.activas === 1 ? 'oferta activa para tus carreras' : 'ofertas activas para tus carreras' }],
        accion: { texto: 'Ver oferta', secundaria: true, onClick: () => irA('ofertas', { ver: ultima.id }) },
      },
      vacia: 'Tus primeros rookees van a aparecer acá',
    };
  } else if (d.postulaciones.pendientes > 0) {
    const n = d.postulaciones.pendientes;
    const mv = d.postulaciones.mas_vieja;
    p = {
      titulo: <>Tenés <em>{n}</em> {n === 1 ? 'postulación' : 'postulaciones'} para revisar.</>,
      bajada: <>
        {n === 1 ? 'Es' : 'Arrancamos por la que espera hace más:'} <b>{mv.oferta.titulo}</b>, de <b>{mv.oferta.empresa}</b>.
        {' '}Si no decidís, se aprueban solas a los {d.dias_aprobacion_automatica} días.
      </>,
      botones: [
        { texto: 'Ver postulaciones', onClick: () => irA('postulaciones') },
        { texto: `Ver ${mv.oferta.titulo}`, onClick: () => irA('ofertas', { ver: mv.oferta.id }), recortar: true },
      ],
      credencial: {
        encabezado: mv.oferta.empresa,
        titulo: mv.oferta.titulo,
        datos: datosOferta(mv.oferta),
        cifras: [
          { valor: n, texto: n === 1 ? 'postulación para revisar' : 'postulaciones para revisar' },
          { valor: mv.dias_esperando, texto: mv.dias_esperando === 1 ? 'día esperando la más antigua' : 'días esperando la más antigua' },
          { valor: mv.dias_para_aprobarse, texto: mv.dias_para_aprobarse === 1 ? 'día para que se apruebe sola' : 'días para que se apruebe sola' },
        ],
        accion: { texto: 'Revisar postulaciones', onClick: () => irARevisar('postulaciones') },
      },
    };
  } else if (d.documentos.pendientes > 0) {
    const n = d.documentos.pendientes;
    p = {
      titulo: <>Tenés <em>{n}</em> {n === 1 ? 'documento' : 'documentos'} para revisar.</>,
      bajada: 'Constancias y títulos que la revisión automática no pudo aprobar. Los ves de a uno, con el documento al lado y el motivo.',
      botones: [{ texto: 'Ver rookees', onClick: () => irA('estudiantes', { verificacion: 'pendiente_revision' }) }],
      credencial: {
        encabezado: 'Verificación de tus rookees',
        titulo: n === 1 ? 'Un documento espera tu revisión' : `${n} documentos esperan tu revisión`,
        cifras: [
          { valor: n, texto: n === 1 ? 'documento para revisar' : 'documentos para revisar' },
          d.documentos.dias_mas_viejo != null && { valor: d.documentos.dias_mas_viejo, texto: d.documentos.dias_mas_viejo === 1 ? 'día esperando el más antiguo' : 'días esperando el más antiguo' },
        ].filter(Boolean),
        accion: { texto: 'Revisar documentos', onClick: () => irARevisar('documentos') },
      },
    };
  } else {
    const ultima = d.ofertas.ultima;
    const r = d.rookees;
    const semana = [
      r.nuevos_7_dias > 0 && `se ${r.nuevos_7_dias === 1 ? 'sumó' : 'sumaron'} ${cantidad(r.nuevos_7_dias, 'rookee nuevo', 'rookees nuevos')}`,
      r.aplicaron_7_dias > 0 && `${cantidad(r.aplicaron_7_dias, 'rookee tuyo aplicó', 'rookees tuyos aplicaron')} a ofertas`,
    ].filter(Boolean);
    // Postulaciones que la empresa ya ve y nadie revisó (2026-11-19): no son
    // urgentes, pero antes decía "No hay nada para revisar" con ellas abajo.
    const sinRevisar = d.postulaciones.sin_revisar;
    p = {
      titulo: sinRevisar > 0 ? 'No hay nada urgente.' : 'No hay nada para revisar.',
      bajada: sinRevisar > 0
        ? `${sinRevisar === 1 ? 'Hay una postulación que la empresa ya ve y nadie revisó' : `Hay ${sinRevisar} postulaciones que las empresas ya ven y nadie revisó`}. Si querés, revisalas de a una.`
        : semana.length
          ? `Esta semana ${semana.join(' y ')}.`
          : 'Te avisamos cuando llegue una postulación o un documento para revisar.',
      cta: sinRevisar > 0 ? 'Revisar postulaciones' : 'Ver ofertas',
      onCta: sinRevisar > 0 ? () => irARevisar('postulaciones') : () => irA('ofertas'),
      secundario: sinRevisar > 0 ? 'Ver ofertas' : 'Ver estadísticas',
      onSecundario: sinRevisar > 0 ? () => irA('ofertas') : () => irA('estadisticas'),
      credencial: ultima && {
        encabezado: `${ultima.empresa} · la oferta más reciente`,
        titulo: ultima.titulo,
        datos: datosOferta(ultima),
        cifras: [
          { valor: ultima.aplicaron, texto: ultima.aplicaron === 1 ? 'rookee tuyo aplicó' : 'rookees tuyos aplicaron' },
          { valor: d.ofertas.activas, texto: d.ofertas.activas === 1 ? 'oferta activa para tus carreras' : 'ofertas activas para tus carreras' },
        ],
        accion: { texto: 'Ver oferta', secundaria: true, onClick: () => irA('ofertas', { ver: ultima.id }) },
      },
      vacia: 'Las ofertas para tus carreras van a aparecer acá',
    };
  }

  // Filas de apoyo: lo que también está pendiente pero no es lo principal.
  const filas = [];
  if (aprobada && d && d.rookees.total > 0) {
    if (d.postulaciones.pendientes > 0 && d.documentos.pendientes > 0) {
      const n = d.documentos.pendientes;
      filas.push({ icono: 'if-doc', titulo: cantidad(n, 'documento para revisar', 'documentos para revisar'), texto: 'Constancias y títulos que la revisión automática no aprobó.', accion: 'Revisar documentos', onClick: () => irARevisar('documentos') });
    }
    // Fila solo si lo principal es otra cosa: si no hay nada urgente, las
    // "sin revisar" ya son el botón de arriba.
    const principalEsSinRevisar = d.postulaciones.pendientes === 0 && d.documentos.pendientes === 0;
    if (d.postulaciones.sin_revisar > 0 && !principalEsSinRevisar) {
      const n = d.postulaciones.sin_revisar;
      filas.push({ icono: 'if-check', titulo: `${cantidad(n, 'postulación', 'postulaciones')} sin revisar`, texto: 'La empresa ya las ve, pero podés aceptarlas o rechazarlas igual.', accion: 'Revisar', onClick: () => irARevisar('postulaciones') });
    }
    if (d.rookees.nuevos_7_dias > 0) {
      const n = d.rookees.nuevos_7_dias;
      filas.push({ icono: 'if-user', titulo: cantidad(n, 'rookee nuevo esta semana', 'rookees nuevos esta semana'), texto: 'Estudiantes y jóvenes profesionales de tu facultad que se registraron.', accion: 'Ver rookees', onClick: () => irA('estudiantes') });
    }
    if (d.ofertas.nuevas_7_dias > 0) {
      const n = d.ofertas.nuevas_7_dias;
      filas.push({ icono: 'if-building', titulo: cantidad(n, 'oferta nueva esta semana', 'ofertas nuevas esta semana'), texto: 'Publicadas para tus carreras.', accion: 'Ver ofertas', onClick: () => irA('ofertas') });
    }
  }

  return (
    <div className="rk-inicio">
      <Guia clave="inicio-facultad" />
      <section className="rk-hero">
        <div className="rk-hero-texto" data-guia="inicio-frase">
          {p.antetitulo
            ? <p className="rk-antetitulo">{p.antetitulo}</p>
            : <p className="rk-saludo">{saludoSegunHora()}, {nombre}</p>}
          <h1 className="rk-titular">{p.titulo}</h1>
          <p className="rk-bajada">{p.bajada}</p>
          {p.camino && <Camino />}
          {p.pasos && <ol className="rk-pasos">{p.pasos.map((x) => <li key={x}>{x}</li>)}</ol>}
          {p.link && (
            <input
              id="link-registro-facultad"
              className="rk-link-registro"
              type="text"
              readOnly
              value={p.link}
              aria-label="Link de registro para tus estudiantes"
              onFocus={(e) => e.target.select()}
            />
          )}
          <div className="rk-acciones">
            {p.botones ? p.botones.map((b) => (
              <button key={b.texto} type="button" className={`btn-secundario-outline btn-grande ${b.recortar ? 'rk-btn-busqueda' : ''}`} title={b.recortar ? b.texto : undefined} onClick={b.onClick}>{b.texto}</button>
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
          {p.credencial
            ? <Credencial {...p.credencial} />
            : <div className="rk-credencial-vacia"><span>{p.vacia}</span></div>}
        </div>
      </section>

      {filas.length > 0 && (
        <div className="rk-filas" data-guia="inicio-filas">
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
