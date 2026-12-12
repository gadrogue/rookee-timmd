import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { API_URL } from './config';
import logoColor from './assets/brand/rookee-logo-color-reducido.svg';
import './Landing.css';

// Landing pública, en "/" (el login está en "/ingresar"). Rehecha el
// 2026-11-23 sobre el boceto aprobado
// https://claude.ai/artifact/BppLGfwoLSs33gJahkU7cX, tomando el estilo de
// Ualá, Lemon y Mercado Pago: títulos cortos, una línea debajo y objetos de
// producto grandes. Reglas de los textos: pocas palabras, sin explicar el
// mecanismo; al rookee no se le habla solo de pasantías ni a la empresa de
// "pasantes"; a la empresa se la invita a publicar sin destacar lo gratis
// (gratis o paga se elige adentro). Siempre en claro. Los formularios mandan a
// POST /contacto, que manda un mail a EMAIL_CONTACTO.

const PANELES = { alumno: '/panel-alumno', empresa: '/panel-empresa', facultad: '/panel-facultad', admin: '/panel-admin' };

// Completar con los links reales cuando existan las cuentas; sin url no se muestran.
const REDES = [
  { nombre: 'Instagram', url: '' },
  { nombre: 'LinkedIn', url: '' },
];

const FAQ_ROOKEES = [
  ['¿Cuánto cuesta?', 'Nada.'],
  ['¿Quién puede usarlo?', 'Mayores de 18 que estudian una carrera universitaria o se recibieron hace menos de 3 años.'],
  ['¿Qué tipo de trabajos hay?', 'Pasantías, part-time y full-time.'],
  ['¿Necesito el mail de la facu?', 'No. Con el mail de la facu te verificás solo. Si no, subís tu constancia de alumno regular.'],
  ['¿Qué ve la empresa de mí?', 'Tu perfil y tu CV. Tu mail y tu LinkedIn, recién cuando te escribe o te pide el contacto.'],
  ['¿Me avisan si no quedo?', 'Sí, cuando la empresa elige a otra persona o cierra la búsqueda.'],
  ['¿Puedo borrar mi cuenta?', 'Sí, cuando quieras, desde tu perfil.'],
];

const FAQ_EMPRESAS = [
  ['¿Cuánto sale?', 'Escribinos y te pasamos el precio de una búsqueda y de un programa.'],
  ['¿A quién le llega mi búsqueda?', 'A los estudiantes y recién recibidos que cumplen los requisitos que marcaste como excluyentes.'],
  ['¿Cuánto dura una búsqueda?', '60 días. Se puede renovar.'],
  ['¿Cómo funciona un programa?', 'Publicás una sola vez con varios perfiles. Cada rookee aplica una vez y vos lo ves en los perfiles para los que encaja.'],
  ['¿Puedo hablar con los rookees?', 'Sí, por chat, con una búsqueda paga.'],
  ['¿Puede entrar todo mi equipo?', 'Sí, cada uno con su usuario y sin costo extra.'],
];

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function enviarContacto(datos) {
  const resp = await fetch(`${API_URL}/contacto`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  });
  if (!resp.ok) {
    const cuerpo = await resp.json().catch(() => ({}));
    const detalle = typeof cuerpo.detail === 'string' ? cuerpo.detail : null;
    throw new Error(detalle || (resp.status === 422 ? 'Revisá que el mail esté bien escrito.' : 'No pudimos enviar tu mensaje. Probá de nuevo en un rato.'));
  }
}

// La cabecera mide 30 px (25 en el celular): va el dibujo reducido de la credencial.
function Logo() {
  return <img src={logoColor} alt="rookee" className="ld-logo" />;
}

function Persona() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="40" r="20" fill="currentColor" />
      <path d="M12 104 Q12 68 50 68 Q88 68 88 104 Z" fill="currentColor" />
    </svg>
  );
}

// Cartel con el formulario de contacto. "premium" es el tipo que el backend
// usa para precios, búsquedas pagas y programas.
function CartelContacto({ tipoInicial, onCerrar }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [email, setEmail] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [sitio, setSitio] = useState('');
  const [estado, setEstado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const primerCampo = useRef(null);

  useEffect(() => {
    primerCampo.current?.focus();
    const alTeclear = (e) => { if (e.key === 'Escape') onCerrar(); };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [onCerrar]);

  const paraEmpresa = tipo === 'premium';
  const enviar = async (e) => {
    e.preventDefault();
    const mail = email.trim();
    if (paraEmpresa && !mail) return setEstado({ ok: false, texto: 'Dejanos tu mail para escribirte.' });
    if (!paraEmpresa && !mensaje.trim()) return setEstado({ ok: false, texto: 'Escribí tu mensaje.' });
    if (mail && !EMAIL_VALIDO.test(mail)) return setEstado({ ok: false, texto: 'Revisá que el mail esté bien escrito.' });
    setEnviando(true);
    setEstado(null);
    try {
      await enviarContacto({ tipo, email: mail || null, mensaje: mensaje.trim() || null, sitio: sitio || null });
      setEstado({ ok: true, texto: mail ? '¡Gracias! Te respondemos a tu mail.' : '¡Gracias! Lo recibimos.' });
      setMensaje('');
    } catch (err) {
      setEstado({ ok: false, texto: err.message });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="ld-cartel-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="ld-cartel" role="dialog" aria-modal="true" aria-labelledby="ld-cartel-titulo">
        <div className="ld-cartel-cab">
          <h2 id="ld-cartel-titulo">Escribinos</h2>
          <button type="button" className="ld-cartel-cerrar" onClick={onCerrar} aria-label="Cerrar">×</button>
        </div>
        <form className="ld-form" onSubmit={enviar} noValidate>
          <div className="ld-campo">
            <label htmlFor="ld-contacto-tipo">¿Sobre qué?</label>
            <select id="ld-contacto-tipo" ref={primerCampo} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="premium">Precios y programas para mi empresa</option>
              <option value="consulta">Una consulta</option>
              <option value="sugerencia">Una idea sobre rookee</option>
            </select>
          </div>
          <div className="ld-campo">
            <label htmlFor="ld-contacto-mensaje">Mensaje{paraEmpresa && <small> (opcional)</small>}</label>
            <textarea id="ld-contacto-mensaje" value={mensaje} maxLength={3000} onChange={(e) => setMensaje(e.target.value)}
              placeholder={paraEmpresa ? 'Qué buscás y cuántas búsquedas pensás publicar.' : ''} />
          </div>
          <div className="ld-campo">
            <label htmlFor="ld-contacto-email">Tu mail{!paraEmpresa && <small> (si querés que te respondamos)</small>}</label>
            <input id="ld-contacto-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="ld-trampa" aria-hidden="true">
            <label htmlFor="ld-contacto-sitio">No completar</label>
            <input id="ld-contacto-sitio" tabIndex={-1} autoComplete="off" value={sitio} onChange={(e) => setSitio(e.target.value)} />
          </div>
          <button className="ld-btn ld-btn-noche" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar'}</button>
          {estado && <p className={`ld-estado ${estado.ok ? 'ld-estado-ok' : 'ld-estado-error'}`} role="status">{estado.texto}</p>}
        </form>
      </div>
    </div>
  );
}

function FormFacultades() {
  const [institucion, setInstitucion] = useState('');
  const [email, setEmail] = useState('');
  const [sitio, setSitio] = useState('');
  const [estado, setEstado] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    if (!institucion.trim() || !EMAIL_VALIDO.test(email.trim())) {
      return setEstado({ ok: false, texto: 'Completá la facultad y un mail válido.' });
    }
    setEnviando(true);
    setEstado(null);
    try {
      await enviarContacto({ tipo: 'facultad', institucion: institucion.trim(), email: email.trim(), sitio: sitio || null });
      setEstado({ ok: true, texto: '¡Gracias! Te escribimos en estos días.' });
    } catch (err) {
      setEstado({ ok: false, texto: err.message });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="ld-form-fac" onSubmit={enviar} noValidate>
      {/* Que se lea como un formulario y diga qué pasa después (2026-11-24):
          "Quiero saber más" era un link gris debajo de dos campos sin título. */}
      <p className="ld-form-fac-ayuda">Te escribimos para contarte cómo funciona.</p>
      <input id="ld-fac-institucion" type="text" placeholder="Facultad" aria-label="Facultad"
        autoComplete="organization" value={institucion} onChange={(e) => setInstitucion(e.target.value)} />
      <input id="ld-fac-email" type="email" placeholder="Tu mail" aria-label="Tu mail"
        autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <div className="ld-trampa" aria-hidden="true">
        <input id="ld-fac-sitio" tabIndex={-1} autoComplete="off" value={sitio} onChange={(e) => setSitio(e.target.value)} />
      </div>
      <button className="ld-btn ld-btn-linea ld-btn-chico ld-btn-fac" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Quiero saber más'}</button>
      {estado && <p className={`ld-estado ${estado.ok ? 'ld-estado-ok' : 'ld-estado-error'}`} role="status">{estado.texto}</p>}
    </form>
  );
}

function Preguntas({ onEscribir }) {
  const [publico, setPublico] = useState('rookees');
  const lista = publico === 'rookees' ? FAQ_ROOKEES : FAQ_EMPRESAS;
  return (
    <section className="ld-seccion ld-ancho ld-faq-grid" id="preguntas" aria-labelledby="ld-faq-titulo">
      <div>
        <h2 className="ld-titulo-sec" id="ld-faq-titulo">Preguntas</h2>
        <div className="ld-pestanas" role="tablist" aria-label="Preguntas por público">
          <button type="button" role="tab" id="ld-tab-rookees" aria-selected={publico === 'rookees'} aria-controls="ld-faq-lista" onClick={() => setPublico('rookees')}>Busco trabajo</button>
          <button type="button" role="tab" id="ld-tab-empresas" aria-selected={publico === 'empresas'} aria-controls="ld-faq-lista" onClick={() => setPublico('empresas')}>Soy empresa</button>
        </div>
      </div>
      <div className="ld-faq" id="ld-faq-lista" role="tabpanel" aria-labelledby={publico === 'rookees' ? 'ld-tab-rookees' : 'ld-tab-empresas'}>
        {lista.map(([pregunta, respuesta], i) => (
          <details key={`${publico}-${pregunta}`} open={i === 0}>
            <summary>{pregunta}</summary>
            <p>
              {respuesta}
              {pregunta === '¿Cuánto sale?' && <> <button type="button" className="ld-link" onClick={onEscribir}>Escribinos</button></>}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

// Qué sección de la cabecera está a la vista: se marca "Rookees" o "Empresas"
// mientras su sección cruza el medio de la pantalla.
function useSeccionVisible(ids) {
  const [visible, setVisible] = useState(null);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const enVista = new Set();
    const obs = new IntersectionObserver((entradas) => {
      entradas.forEach((e) => { if (e.isIntersecting) enVista.add(e.target.id); else enVista.delete(e.target.id); });
      setVisible(ids.find((id) => enVista.has(id)) || null);
    }, { rootMargin: '-45% 0px -50% 0px' });
    ids.forEach((id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [ids]);
  return visible;
}

const SECCIONES_CABECERA = ['rookees', 'empresas'];

export default function Landing() {
  const [contacto, setContacto] = useState(null); // tipo del cartel abierto
  const seccion = useSeccionVisible(SECCIONES_CABECERA);

  let token = null;
  let role = null;
  try {
    token = localStorage.getItem('token');
    role = localStorage.getItem('role');
  } catch (e) { /* sin almacenamiento: se muestra la landing */ }
  if (token && PANELES[role]) return <Navigate to={PANELES[role]} replace />;

  const redes = REDES.filter((r) => r.url);

  return (
    <div className="landing">
      <header className="ld-cabecera">
        <div className="ld-ancho">
          <a href="#inicio" aria-label="rookee, inicio"><Logo /></a>
          <div className="ld-cab-der">
            <nav className="ld-cab-secciones ld-ocultable" aria-label="Secciones">
              <a className={`ld-cab-seccion${seccion === 'rookees' ? ' ld-activa' : ''}`} href="#rookees" aria-current={seccion === 'rookees' ? 'true' : undefined}>Rookees</a>
              <a className={`ld-cab-seccion${seccion === 'empresas' ? ' ld-activa' : ''}`} href="#empresas" aria-current={seccion === 'empresas' ? 'true' : undefined}>Empresas</a>
            </nav>
            <Link className="ld-cab-link" to="/ingresar">Ingresar</Link>
            <Link className="ld-btn ld-btn-noche ld-btn-chico" to="/crear-cuenta">Crear cuenta</Link>
          </div>
        </div>
      </header>

      <main id="inicio">
        <section className="ld-hero">
          <div className="ld-ancho ld-hero-grid">
            <div className="ld-hero-texto">
              <h1>Que buscar trabajo no sea un trabajo.</h1>
              <p className="ld-hero-linea">Cargá tu perfil y te mostramos las pasantías, part-time y full-time que <b>encajan con vos</b>.</p>
              <div><Link className="ld-btn ld-btn-noche" to="/crear-cuenta">Crear mi cuenta gratis</Link></div>
            </div>
            <div className="ld-escena" role="img" aria-label="Una búsqueda de ejemplo con el botón Aplicar, al lado de la credencial de rookee">
              <div className="ld-mazo" aria-hidden="true">
                <div className="ld-oferta ld-atras2" />
                <div className="ld-oferta ld-atras" />
                <div className="ld-oferta ld-frente">
                  <div className="ld-of-cab"><span className="ld-of-logo">L</span><div><strong>Analista de Datos</strong><small>Logística Austral</small></div></div>
                  <p className="ld-of-desc">Armar tableros de ventas y ayudar a planificar la demanda de los depósitos.</p>
                  <div className="ld-of-datos"><span>$650.000</span><span>4 hs/día</span><span>3x2</span><span>CABA</span></div>
                  <div className="ld-of-match"><b>87%</b><span>de coincidencia con tu perfil</span></div>
                  <div className="ld-of-pie">
                    <span className="ld-si">
                      Aplicar
                      <svg className="ld-cursor" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#0E2F52" strokeWidth="1.6" strokeLinejoin="round" /></svg>
                    </span>
                  </div>
                </div>
              </div>
              <div className="ld-colgante" aria-hidden="true">
                <div className="ld-cordon" />
                <div className="ld-broche" />
                <div className="ld-credencial">
                  <div className="ld-ranura" />
                  <div className="ld-foto"><Persona /></div>
                  <div className="ld-cred-pie" />
                </div>
              </div>
              <div className="ld-pastilla ld-p-arriba" aria-hidden="true"><span className="ld-ic">14</span><span><b>14 búsquedas para vos</b>Esta semana</span></div>
              <div className="ld-pastilla ld-p-abajo" aria-hidden="true"><span className="ld-ic">✓</span><span><b>Aplicaste</b>Analista de Datos</span></div>
            </div>
          </div>
        </section>

        <section className="ld-seccion ld-ancho" id="rookees" aria-labelledby="ld-rookees-titulo">
          <h2 className="ld-titulo-sec" id="ld-rookees-titulo">Sin cargar lo mismo<br />veinte veces.</h2>
          <div className="ld-tarjetas">
            <article className="ld-tarjeta ld-t-cielo">
              <h3>Tu CV arma tu perfil.</h3>
              <div className="ld-objeto ld-cv-perfil" aria-hidden="true">
                <div className="ld-campo-cv"><span>Carrera</span><b>Ing. Industrial</b></div>
                <div className="ld-campo-cv"><span>Universidad</span><b>UBA</b></div>
                <div className="ld-campo-cv"><span>Habilidades</span><b>SQL, Power BI, Python</b></div>
                <div className="ld-campo-cv"><span>Idiomas</span><b>Inglés avanzado</b></div>
              </div>
            </article>
            <article className="ld-tarjeta ld-t-noche">
              <h3>Ves las búsquedas que encajan con vos.</h3>
              <div className="ld-objeto ld-lista-match" aria-hidden="true">
                <div className="ld-fila-match"><b style={{ '--p': 92 }}>92</b><div><strong>Trainee de Finanzas</strong><small>Full-time · Rosario</small></div></div>
                <div className="ld-fila-match"><b style={{ '--p': 87 }}>87</b><div><strong>Analista de Datos</strong><small>Part-time · CABA</small></div></div>
                <div className="ld-fila-match"><b style={{ '--p': 74 }}>74</b><div><strong>Soporte de Producto</strong><small>Pasantía · Remoto</small></div></div>
              </div>
            </article>
            <article className="ld-tarjeta ld-t-celeste">
              <h3>Aplicás con un botón.</h3>
              <div className="ld-objeto ld-mini-oferta" aria-hidden="true">
                <div><strong>Analista de Datos</strong><small>Logística Austral · 87%</small></div>
                <div className="ld-of-pie"><span className="ld-si">Aplicar</span></div>
              </div>
            </article>
            <article className="ld-tarjeta ld-t-gris">
              <h3>La empresa te escribe.</h3>
              <div className="ld-chat" aria-hidden="true">
                <div className="ld-burbuja"><small>Logística Austral</small>Hola Lucía, ¿charlamos el jueves?</div>
                <div className="ld-burbuja ld-mia">¡Dale! A las 15 puedo.</div>
              </div>
            </article>
          </div>
        </section>

        <section className="ld-empresas" id="empresas" aria-labelledby="ld-empresas-titulo">
          <div className="ld-ancho">
            <div className="ld-cabeza-sec">
              <div>
                <h2 className="ld-titulo-sec" id="ld-empresas-titulo">¿Buscás talento joven?</h2>
                <p className="ld-sub-sec">Publicás y <b>ves al instante a quiénes cumplen</b> lo que pedís.</p>
              </div>
              <Link className="ld-btn ld-btn-blanco" to="/crear-cuenta">Publicar una búsqueda</Link>
            </div>
            <div className="ld-tarjetas">
              <article className="ld-tarjeta ld-clara">
                <h3>Todos los que cumplen, desde el primer día.</h3>
                <div className="ld-objeto ld-embudo" aria-hidden="true">
                  <div>Cumplen tus requisitos<b>186</b><i style={{ '--w': '100%' }} /></div>
                  <div>Aplicaron<b>41</b><i style={{ '--w': '22%' }} /></div>
                  <div>Preseleccionaste<b>6</b><i style={{ '--w': '4%' }} /></div>
                </div>
              </article>
              <article className="ld-tarjeta">
                <h3>Ordenados por lo que te importa.</h3>
                <div className="ld-objeto ld-pesos" aria-hidden="true">
                  <div className="ld-peso">Habilidades duras<em>30%</em><i style={{ '--w': '30%' }} /></div>
                  <div className="ld-peso">Experiencia<em>25%</em><i style={{ '--w': '25%' }} /></div>
                  <div className="ld-peso">Académico<em>25%</em><i style={{ '--w': '25%' }} /></div>
                  <div className="ld-peso">Habilidades blandas<em>20%</em><i style={{ '--w': '20%' }} /></div>
                </div>
              </article>
              <article className="ld-tarjeta">
                <h3>Revisás de a uno.</h3>
                <div className="ld-objeto" aria-hidden="true">
                  <div className="ld-rev-cab">
                    <span className="ld-rev-foto"><Persona /></span>
                    <div><strong>Lucía Fernández</strong><small>Ing. Industrial · UBA · 92%</small></div>
                  </div>
                  <div className="ld-rev-botones"><span className="ld-no">Descartar</span><span className="ld-si">Preseleccionar</span></div>
                </div>
              </article>
              <article className="ld-tarjeta ld-clara">
                <h3>Decidís con tu equipo.</h3>
                <div className="ld-objeto ld-notas-eq" aria-hidden="true">
                  <div className="ld-nota-eq"><span className="ld-av">A</span><div><b>Ana</b><span>La entrevistaría.</span></div></div>
                  <div className="ld-nota-eq"><span className="ld-av">M</span><div><b>Martín</b><span>Me gusta su proyecto final.</span></div></div>
                </div>
              </article>
            </div>

            <div className="ld-publicar">
              <div className="ld-publicar-busqueda">
                <h3>Publicá tu búsqueda</h3>
                <p>Creás la cuenta y publicás en minutos. Las herramientas que querés sumar las elegís al publicar.</p>
                <div className="ld-acciones"><Link className="ld-btn ld-btn-noche" to="/crear-cuenta">Crear cuenta de empresa</Link></div>
              </div>
              <div className="ld-publicar-programa">
                <h3>¿Armás un programa?</h3>
                <p>Pasantías o jóvenes profesionales, con varios perfiles en una sola publicación. Lo armás desde tu cuenta, como una búsqueda.</p>
                <div className="ld-acciones"><Link className="ld-btn ld-btn-blanco" to="/crear-cuenta">Armar mi programa</Link></div>
              </div>
            </div>
          </div>
        </section>

        <section className="ld-seccion ld-ancho ld-nosotros" id="nosotros" aria-labelledby="ld-nosotros-titulo">
          <div className="ld-nosotros-izq">
            <h2 className="ld-titulo-sec" id="ld-nosotros-titulo">Lo hicimos porque nos pasó.</h2>
          </div>
          <div className="ld-historia">
            <p>Nosotros también estuvimos ahí. Cuando salimos a buscar nuestro primer trabajo, cargamos el mismo CV en decenas de formularios. De la mayoría de las búsquedas nunca supimos nada, ni siquiera si alguien lo había leído.</p>
            <p>Después hablamos con empresas y vimos que del otro lado tampoco funcionaba. Publicaban una búsqueda, les llegaban cientos de CVs y se pasaban días <b>separando a los que cumplían de los que no</b>.</p>
            <p>rookee es lo que nos hubiera gustado tener. <b>Cargás tu perfil una vez</b> y ves las búsquedas que encajan con vos. La empresa ve a quienes cumplen lo que pide y decide más rápido. Y vos te enterás de qué pasó con cada aplicación.</p>
            <p>¿Querés contarnos algo? <button type="button" className="ld-link" onClick={() => setContacto('sugerencia')}>Escribinos</button>: leemos todos los mensajes.</p>
          </div>
        </section>

        <Preguntas onEscribir={() => setContacto('premium')} />

        <section className="ld-cierre" aria-labelledby="ld-cierre-titulo">
          <div className="ld-ancho">
            <h2 id="ld-cierre-titulo">Tu próximo trabajo<br />está acá.</h2>
            <div className="ld-acciones">
              <Link className="ld-btn ld-btn-blanco" to="/crear-cuenta">Crear mi cuenta</Link>
              <Link className="ld-btn ld-btn-linea" to="/crear-cuenta">Soy empresa</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="ld-ancho ld-pie">
        <div className="ld-pie-grid">
          <div className="ld-pie-col"><Logo /></div>
          <nav className="ld-pie-col" aria-label="rookee">
            <h3>rookee</h3>
            <a href="#empresas">Empresas</a>
            <Link to="/ingresar">Ingresar</Link>
            <button type="button" className="ld-link" onClick={() => setContacto('consulta')}>Escribinos</button>
            {redes.map((r) => <a key={r.nombre} href={r.url} target="_blank" rel="noopener noreferrer">{r.nombre}</a>)}
          </nav>
          <div className="ld-pie-col" id="facultades">
            <h3>Facultades</h3>
            <FormFacultades />
          </div>
          <nav className="ld-pie-col" aria-label="Legales">
            <h3>Legales</h3>
            <Link to="/terminos">Términos</Link>
            <Link to="/privacidad">Privacidad</Link>
            <Link to="/arrepentimiento">Botón de arrepentimiento</Link>
            <Link to="/baja-servicio">Botón de baja</Link>
          </nav>
        </div>
        <div className="ld-pie-abajo">© {new Date().getFullYear()} rookee</div>
      </footer>

      {contacto && <CartelContacto tipoInicial={contacto} onCerrar={() => setContacto(null)} />}
    </div>
  );
}
