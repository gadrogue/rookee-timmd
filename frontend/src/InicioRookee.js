import React, { useEffect, useState } from 'react';
import { API_URL } from './config';
import Cargando, { PantallaCarga } from './Cargando';
import { DatosOferta } from './TarjetaOferta';
import { saludoSegunHora } from './BienvenidaPanel';
import { etiquetaTipoPuesto } from './tipoPuesto';
import { abreviarCABA } from './ubicacion';
import './InicioRookee.css';

// Inicio del rookee (2026-11-09, boceto aprobado
// https://claude.ai/artifact/2DHmknKJ2op2unTwqWAsQu): no es un tablero sino la
// puerta a matchear. Una frase, un botón y la mejor oferta colgada como la
// credencial del logo. Lo que cambia según la situación está en `principal`.

export const sinResponder = (o) => o.estado_interaccion !== 'interesado' && o.estado_interaccion !== 'descartado';

// La bienvenida dura hasta que responde su primera búsqueda. También se mira la
// lista para que se vaya apenas responde, sin esperar a que se recargue el perfil.
export const esPrimeraVez = (alumno, ofertas) => !alumno?.respondio_alguna_busqueda && ofertas.every(sinResponder);

// La carga inicial suele ser corta. Si se hace larga (la primera vez, cuando
// todavía no hay nada calculado), dice qué está pasando.
export function CargaInicial() {
  const [lenta, setLenta] = useState(false);
  useEffect(() => {
    const temporizador = setTimeout(() => setLenta(true), 1500);
    return () => clearTimeout(temporizador);
  }, []);
  return <PantallaCarga texto={lenta ? 'Estamos comparando tu perfil con las búsquedas abiertas' : 'Cargando'} />;
}

// Lo mismo, dentro del contenido, mientras llegan las búsquedas (Inicio, modo
// match y Búsquedas): la barra lateral y la superior ya se pueden usar.
export function CargaBusquedas() {
  const [lenta, setLenta] = useState(false);
  useEffect(() => {
    const temporizador = setTimeout(() => setLenta(true), 1500);
    return () => clearTimeout(temporizador);
  }, []);
  return (
    <div className="rk-carga-busquedas">
      <Cargando texto={lenta ? 'Estamos comparando tu perfil con las búsquedas abiertas' : 'Cargando'} />
    </div>
  );
}

// Las de mayor matcheabilidad primero, intercalando cada 2 una sin puntaje: las
// de plan tradicional no tienen, y al final casi no recibirían aplicaciones.
export function ordenarParaMatchear(ofertas) {
  const fecha = (o) => new Date(o.fecha_publicacion || 0).getTime();
  const conPuntaje = ofertas.filter((o) => o.matcheabilidad != null).sort((a, b) => b.matcheabilidad - a.matcheabilidad);
  const sinPuntaje = ofertas.filter((o) => o.matcheabilidad == null).sort((a, b) => fecha(b) - fecha(a));
  const cola = [];
  while (conPuntaje.length || sinPuntaje.length) {
    cola.push(...conPuntaje.splice(0, 2), ...sinPuntaje.splice(0, 1));
  }
  return cola;
}

// Los criterios en los que mejor le fue, con la justificación que ya calculó la IA.
// Solo los criterios que son un punto a favor (2026-11-23): con un match bajo
// hasta el mejor criterio solía decir "no se relaciona directamente…", y eso
// era lo primero que se leía de "la que más encaja".
const PUNTAJE_A_FAVOR = 70;
export const criteriosAFavor = (oferta, cantidad) => (oferta.matcheabilidad_detalle || [])
  .filter((c) => c.score != null && c.score >= PUNTAJE_A_FAVOR && c.explicacion && c.peso_efectivo)
  .sort((a, b) => (a.clave === 'academico') - (b.clave === 'academico') || b.score - a.score)
  .slice(0, cantidad);

export function PorQueEncaja({ oferta, cantidad }) {
  const criterios = criteriosAFavor(oferta, cantidad);
  if (!criterios.length) return null;
  return (
    <div className="rk-encaja">
      {criterios.map((c) => <p key={c.clave}><strong>{c.nombre}:</strong> {c.explicacion}</p>)}
    </div>
  );
}

export function EmpresaOferta({ oferta }) {
  return (
    <div className="rk-empresa">
      {oferta.logo_empresa ? (
        <img src={`${API_URL}${oferta.logo_empresa}`} alt="" className="oferta-empresa-logo" />
      ) : (
        <span className="oferta-empresa-logo-placeholder" aria-hidden="true">{(oferta.nombre_empresa || '?').charAt(0).toUpperCase()}</span>
      )}
      <span>{oferta.nombre_empresa}</span>
    </div>
  );
}

const cantidad = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;

function principal({ alumno, error, pendientes, ofertas, primeraVez, onIr, onEmpezar, onReanudar, onEditarPerfil, recargar }) {
  if (!alumno.perfil_completo) {
    return {
      titulo: 'Completá tu perfil y empezamos.',
      bajada: 'Con tu perfil completo te mostramos las búsquedas compatibles con vos y qué tanto encaja cada una.',
      cta: 'Completar mi perfil', onCta: () => onIr('perfil'),
      vacia: 'Tu primera búsqueda va a aparecer acá',
    };
  }
  if (error) {
    return {
      titulo: 'No pudimos cargar tus búsquedas.',
      bajada: error,
      cta: 'Reintentar', onCta: recargar,
      vacia: 'Tus búsquedas van a aparecer acá',
    };
  }
  if (alumno.estado_busqueda !== 'activo') {
    return {
      titulo: alumno.estado_busqueda === 'no_disponible' ? 'Marcaste que ya conseguiste trabajo.' : 'Tu búsqueda está en pausa.',
      bajada: 'Las empresas no te ven y no te mandamos búsquedas nuevas.',
      cta: 'Volver a buscar', onCta: onReanudar,
      secundario: 'Ver búsquedas', onSecundario: () => onIr('ofertas'),
      vacia: 'Tu búsqueda está en pausa',
    };
  }
  if (pendientes.length > 0) {
    const n = pendientes.length;
    const hayPuntaje = pendientes.some((o) => o.matcheabilidad != null);
    if (primeraVez) {
      return {
        antetitulo: 'Tu cuenta está lista',
        titulo: `Ya sos rookee, ${alumno.nombre}.`,
        bajada: <>Encontramos <b>{n === 1 ? 'una búsqueda compatible' : `${n} búsquedas compatibles`}</b> con tu perfil.</>,
        pasos: true,
        cta: 'Empezar a matchear', onCta: onEmpezar,
        secundario: 'Ver todas las búsquedas', onSecundario: () => onIr('ofertas'),
      };
    }
    return {
      titulo: <>Tenés <em>{n}</em> {n === 1 ? 'búsqueda' : 'búsquedas'} para matchear.</>,
      bajada: n === 1 ? 'Te queda una sola por responder.'
        : hayPuntaje ? 'Arrancamos por la que más encaja con tu perfil. Las vas respondiendo de a una.'
          : 'Las vas respondiendo de a una.',
      cta: 'Empezar a matchear', onCta: onEmpezar,
      secundario: 'Ver todas las búsquedas', onSecundario: () => onIr('ofertas'),
    };
  }
  if (ofertas.length > 0) {
    return {
      titulo: 'Respondiste todas tus búsquedas.',
      bajada: 'Te avisaremos cuando aparezca una nueva compatible con vos.',
      cta: 'Ver mis aplicaciones', onCta: () => onIr('intereses'),
      secundario: 'Mejorar mi perfil', onSecundario: () => onIr('perfil'),
      vacia: 'No queda ninguna por responder',
    };
  }
  if (primeraVez) {
    return {
      antetitulo: 'Tu cuenta está lista',
      titulo: `Ya sos rookee, ${alumno.nombre}.`,
      bajada: 'Estamos sumando empresas. Cuando aparezca una búsqueda para tu perfil, te avisamos por mail. Mientras tanto, armá tu CV.',
      loQueBuscas: true,
      cta: 'Armar mi CV', onCta: () => onIr('mi-cv'),
      secundario: 'Ampliar lo que busco', onSecundario: onEditarPerfil,
      vacia: 'Tu primera búsqueda va a aparecer acá',
    };
  }
  return {
    titulo: 'Todavía no hay búsquedas para vos.',
    bajada: 'Estamos sumando empresas y te avisamos por mail cuando aparezca una. Mientras tanto, armá tu CV.',
    cta: 'Armar mi CV', onCta: () => onIr('mi-cv'),
    secundario: 'Mejorar mi perfil', onSecundario: () => onIr('perfil'),
    vacia: 'Tu primera búsqueda va a aparecer acá',
  };
}

const ETIQUETAS_BUSCA = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido', MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche', FLEXIBLE: 'Flexible' };

// Lo que hoy filtra sus búsquedas, para que vea qué puede ampliar. Son
// requisitos: dentro de cada fila alcanza con una opción ("o") y tienen que
// cumplirse todas las filas (2026-11-27: con chips sueltos no se entendía si
// eran requisitos o "abierto a").
function zonaBuscada(provincia) {
  if (!provincia) return null;
  const p = abreviarCABA(provincia);
  // CABA y la provincia de Buenos Aires cuentan como una sola zona (matching.py).
  if (p === 'CABA' || p === 'Buenos Aires') return ['CABA', 'Buenos Aires'];
  return [p];
}

function LoQueBuscas({ alumno }) {
  const filas = [
    { rotulo: 'Puesto', valores: (alumno.tipos_puesto_preferidos || []).map(etiquetaTipoPuesto) },
    { rotulo: 'Modalidad', valores: (alumno.modalidades_disponibles || []).map((m) => ETIQUETAS_BUSCA[m] || m) },
    { rotulo: 'Horario', valores: (alumno.franjas_disponibles || []).map((f) => ETIQUETAS_BUSCA[f] || f) },
    { rotulo: 'Zona', valores: zonaBuscada(alumno.provincia) || [], aclaracion: 'si no es remota' },
  ].filter((f) => f.valores.length);
  if (!filas.length) return null;
  return (
    <div className="rk-busca">
      <p>Solo te mostramos búsquedas que encajen con esto</p>
      <dl className="rk-busca-filas">
        {filas.map((f) => (
          <div key={f.rotulo} className="rk-busca-fila">
            <dt>{f.rotulo}</dt>
            <dd>
              {f.valores.map((v, k) => (
                <React.Fragment key={v}>
                  {k > 0 && <span className="rk-busca-o">o</span>}
                  <span className="rk-busca-chip">{v}</span>
                </React.Fragment>
              ))}
              {f.aclaracion && <span className="rk-busca-aclaracion">{f.aclaracion}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Icono({ id }) {
  return <svg className="icon-inline" aria-hidden="true"><use href={`#${id}`} /></svg>;
}

export default function InicioRookee({ alumno, ofertas, error, conversaciones, ayudas, onIr, onEmpezar, onReanudar, onAbrirConversacion, onEditarPerfil, onVerComoEmpresa, recargar }) {
  const pendientes = ordenarParaMatchear(ofertas.filter(sinResponder));
  const aplicadas = ofertas.filter((o) => o.estado_interaccion === 'interesado');
  const idsAplicadas = new Set(aplicadas.map((o) => o.id));
  const primeraVez = esPrimeraVez(alumno, ofertas);
  const p = principal({ alumno, error, pendientes, ofertas, primeraVez, onIr, onEmpezar, onReanudar, onEditarPerfil, recargar });
  const mejor = !p.vacia ? pendientes[0] : null;

  // Hay match cuando aplicó a una oferta y esa empresa le escribió: se festeja
  // mientras el mensaje esté sin leer.
  const conMatch = (conversaciones || []).find((c) => c.no_leidos > 0 && !c.cerrada && idsAplicadas.has(c.oferta_id));
  const otrosSinLeer = (conversaciones || []).reduce((total, c) => (c === conMatch ? total : total + (c.no_leidos || 0)), 0);

  const perfilListo = alumno.perfil_completo;
  const filas = [];
  if (perfilListo && otrosSinLeer > 0) {
    filas.push({ icono: 'i-chat', titulo: `${cantidad(otrosSinLeer, 'mensaje', 'mensajes')} sin leer`, texto: 'Respondé a las empresas que te escribieron.', accion: 'Ver mensajes', vista: 'mensajes' });
  }
  if (perfilListo && aplicadas.length > 0) {
    filas.push({ icono: 'i-star', titulo: cantidad(aplicadas.length, 'aplicación', 'aplicaciones'), texto: 'Seguí en qué estado está cada una.', accion: 'Ver mis búsquedas', vista: 'intereses' });
  }
  if (perfilListo && primeraVez && pendientes.length > 0 && alumno.estado_busqueda === 'activo') {
    filas.push({ icono: 'i-user', titulo: 'Mirá cómo te ve una empresa', texto: 'Es tu perfil tal como lo reciben.', accion: 'Ver mi perfil', onClick: onVerComoEmpresa });
    if (alumno.estado_verificacion_estudiante === 'sin_verificar') {
      filas.push({
        icono: 'i-doc',
        titulo: alumno.situacion === 'graduado' ? 'Subí tu título o analítico' : 'Subí tu constancia de alumno regular',
        texto: 'Así las empresas ven que tu situación está verificada.',
        accion: 'Subir', vista: 'perfil',
      });
    }
  } else if (perfilListo && !alumno.habilidades_lista?.length) {
    filas.push({ icono: 'i-doc', titulo: 'Cargá tus habilidades', texto: 'Es uno de los criterios de tu matcheabilidad.', accion: 'Agregar', vista: 'perfil' });
  } else if (perfilListo && !alumno.idiomas_lista?.length) {
    filas.push({ icono: 'i-doc', titulo: 'Sumá tus idiomas', texto: 'Las empresas lo ven en tu perfil.', accion: 'Agregar', vista: 'perfil' });
  }

  return (
    <div className="rk-inicio">
      {conMatch && (
        <button type="button" className="rk-match-aviso" onClick={() => onAbrirConversacion(conMatch.id)}>
          <span>
            <strong>Hiciste match con {conMatch.otra_parte_nombre}</strong>
            <span>Aplicaste a su oferta y te escribieron por el chat.</span>
          </span>
          <span className="rk-match-aviso-accion">Ver mensaje</span>
        </button>
      )}

      <section className="rk-hero">
        <div className="rk-hero-texto">
          {p.antetitulo
            ? <p className="rk-antetitulo">{p.antetitulo}</p>
            : <p className="rk-saludo">{saludoSegunHora()}, {alumno.nombre}</p>}
          <h1 className="rk-titular">{p.titulo}</h1>
          <p className="rk-bajada">{p.bajada}</p>
          {p.pasos && (
            <ol className="rk-pasos">
              <li>Mirás cada búsqueda y qué tanto encaja con vos.</li>
              <li>Aplicás, o la descartás si no te cierra.</li>
              <li>Si la empresa te escribe, hiciste match.</li>
            </ol>
          )}
          {p.loQueBuscas && <LoQueBuscas alumno={alumno} />}
          <div className="rk-acciones">
            <button type="button" className="btn-primario btn-grande" onClick={p.onCta}>{p.cta}</button>
            {p.secundario && <button type="button" className="btn-secundario-outline btn-grande" onClick={p.onSecundario}>{p.secundario}</button>}
          </div>
        </div>

        <div className="rk-pila">
          <svg className="rk-tira" viewBox="0 0 96 66" aria-hidden="true">
            <path d="M30 0V24Q30 38 44 44M66 0V24Q66 38 52 44" fill="none" stroke="currentColor" strokeWidth="7" />
            <rect x="39" y="40" width="18" height="26" rx="4" fill="currentColor" />
          </svg>
          {mejor ? (
            <>
              <div className="rk-credencial rk-credencial-atras2" aria-hidden="true" />
              <div className="rk-credencial rk-credencial-atras1" aria-hidden="true" />
              <button type="button" className="rk-credencial rk-credencial-frente" onClick={onEmpezar} aria-label={`Empezar por ${mejor.titulo}, de ${mejor.nombre_empresa}`}>
                <span className="rk-ranura" />
                <div className="rk-cred-cab">
                  <EmpresaOferta oferta={mejor} />
                  {ayudas.gauge(mejor, 72)}
                </div>
                <h3 className="rk-oferta-titulo">{mejor.titulo}</h3>
                <DatosOferta destacado={ayudas.sueldo(mejor)} datos={ayudas.datos(mejor)} />
                {criteriosAFavor(mejor, 1).length
                  ? <PorQueEncaja oferta={mejor} cantidad={1} />
                  : mejor.descripcion && <p className="rk-encaja rk-cred-descripcion">{mejor.descripcion}</p>}
              </button>
            </>
          ) : (
            <div className="rk-credencial-vacia"><span>{p.vacia}</span></div>
          )}
        </div>
      </section>

      {filas.length > 0 && (
        <div className="rk-filas">
          {filas.map((f) => (
            <div className="rk-fila" key={f.titulo}>
              <span className="rk-fila-icono"><Icono id={f.icono} /></span>
              <div className="rk-fila-texto"><strong>{f.titulo}</strong><span>{f.texto}</span></div>
              <button type="button" className="btn-secundario-outline btn-grande" onClick={f.onClick || (() => onIr(f.vista))}>{f.accion}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
