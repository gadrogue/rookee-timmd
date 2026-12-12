import React, { useEffect, useRef, useState } from 'react';
import { ResponderPreguntas, faltanRespuestas } from './PreguntasAplicar';
import './CartelRespuesta.css';
import { alTocarFondo } from './rebote';

// Carteles para responder una búsqueda del lado rookee (2026-11-23, boceto
// aprobado https://claude.ai/artifact/BFs9SJz9V8EryruRQku7n2, variante B):
// Aplicar (también "Volver a aplicar" después de un descarte) y No me
// interesa (también "Ya no me interesa", en bloque y "Editar motivo").
// Cada cartel guarda sus respuestas mientras está abierto y se las pasa a
// la pantalla al confirmar. Las piezas de las preguntas (PreguntasAnonimas,
// ParaLaEmpresa) también las usa el modo match, dentro de su tarjeta.
//
// Regla del diseño: lo anónimo (por qué te interesa, cómo la conociste, qué
// cambió) va separado de lo que la empresa lee con el nombre del rookee (sus
// preguntas y la carta), en el recuadro "Para la empresa".

export const pideCarta = (modo) => !!modo && modo !== 'no_incluida';

const LARGO_CARTA = 3000;
const LARGO_COMENTARIO = 200;

// Opciones como pastillas (`unica`: se elige una sola).
export function Pastillas({ opciones, activa, onElegir, etiqueta }) {
  return (
    <div className="cr-pastillas" role="group" aria-label={etiqueta}>
      {opciones.map((op) => (
        <button
          key={op.value}
          type="button"
          className={`btn-secundario-outline btn-chico ${activa(op.value) ? 'btn-activo' : ''}`}
          aria-pressed={activa(op.value)}
          onClick={() => onElegir(op.value)}
        >
          {op.label}
        </button>
      ))}
    </div>
  );
}

function Candado() {
  return (
    <svg className="cr-aviso-icono" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function AvisoAnonimo({ children }) {
  return (
    <p className="cr-aviso">
      <Candado />
      <span>{children}</span>
    </p>
  );
}

function Pregunta({ titulo, children, opcional, cuenta }) {
  return (
    <div className="cr-pregunta">
      <div className="cr-pregunta-titulo">
        <h4>{titulo}{opcional && <span className="cr-opcional"> · opcional</span>}</h4>
        {cuenta}
      </div>
      {children}
    </div>
  );
}

// "¿Por qué te interesa?" y "¿Cómo conociste a la empresa?", con el aviso
// de que son anónimas.
export function PreguntasAnonimas({ motivos, onMotivo, como, onComo, motivosOpciones, comoOpciones, children }) {
  return (
    <div className="cr-grupo">
      <AvisoAnonimo><strong>Anónimas.</strong> La empresa ve solo los totales de todos los rookees.</AvisoAnonimo>
      <Pregunta titulo="¿Por qué te interesa?">
        <Pastillas opciones={motivosOpciones} activa={(v) => motivos.includes(v)} onElegir={onMotivo} etiqueta="¿Por qué te interesa?" />
      </Pregunta>
      <Pregunta titulo="¿Cómo conociste a la empresa?">
        <Pastillas opciones={comoOpciones} activa={(v) => como === v} onElegir={onComo} etiqueta="¿Cómo conociste a la empresa?" />
      </Pregunta>
      {children}
    </div>
  );
}

// Recuadro con lo que la empresa lee con el nombre del rookee. Sin
// preguntas ni carta no se dibuja.
export function ParaLaEmpresa({ preguntas, respuestas, onRespuestas, cartaModo, carta, onCarta, sinRecuadro = false }) {
  const hayPreguntas = preguntas && preguntas.length > 0;
  const conCarta = pideCarta(cartaModo);
  if (!hayPreguntas && !conCarta) return null;
  return (
    <section className={`cr-empresa${sinRecuadro ? ' cr-empresa-sin-recuadro' : ''}`} aria-labelledby="cr-empresa-titulo">
      <div className="cr-empresa-cabecera">
        <h4 id="cr-empresa-titulo">Para la empresa</h4>
        <span className="cr-empresa-chip">La ve con tu nombre</span>
      </div>
      {hayPreguntas && (
        <ResponderPreguntas preguntas={preguntas} respuestas={respuestas} onChange={onRespuestas} titulo="" />
      )}
      {conCarta && (
        <Pregunta
          titulo="Carta de presentación"
          opcional={cartaModo !== 'obligatoria'}
          cuenta={<span className="cr-cuenta">{carta.length} / {LARGO_CARTA}</span>}
        >
          <textarea
            className="cr-carta"
            aria-label="Carta de presentación"
            placeholder="Contale a la empresa por qué te interesa esta búsqueda…"
            value={carta}
            onChange={(e) => onCarta(e.target.value)}
            rows={5}
            maxLength={LARGO_CARTA}
          />
        </Pregunta>
      )}
    </section>
  );
}

// Encabezado: logo, qué se está haciendo, la búsqueda y la empresa.
function Cabecera({ cabecera, etiqueta, idTitulo, onCerrar, cerrarDeshabilitado }) {
  const { titulo, empresa, logo } = cabecera || {};
  return (
    <div className="cr-cabecera">
      {cabecera && (logo ? (
        <img src={logo} alt="" className="cr-logo" />
      ) : (
        <span className="cr-logo cr-logo-inicial" aria-hidden="true">{(empresa || '?').charAt(0).toUpperCase()}</span>
      ))}
      <div className="cr-cabecera-textos">
        <span className="cr-etiqueta">{etiqueta}</span>
        <h3 id={idTitulo}>{titulo}</h3>
        {empresa && <span className="cr-empresa-nombre">{empresa}</span>}
      </div>
      <button type="button" className="cr-cerrar" aria-label="Cerrar" onClick={onCerrar} disabled={cerrarDeshabilitado}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  );
}

// Armazón común: fondo, caja, Escape y el cuerpo que scrollea. Con algo
// respondido (`sucio`), tocar afuera no lo cierra (rebote.js).
function Cartel({ idTitulo, onCerrar, bloqueado, sucio = false, children, cuerpoRef }) {
  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !bloqueado) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [bloqueado, onCerrar]);
  return (
    <div className="modal-overlay" onClick={(e) => { if (!bloqueado) alTocarFondo(e, sucio, onCerrar); }}>
      <div className="cartel-respuesta" role="dialog" aria-modal="true" aria-labelledby={idTitulo} onClick={(e) => e.stopPropagation()} ref={cuerpoRef} tabIndex={-1}>
        {children}
      </div>
    </div>
  );
}

// --- Aplicar ----------------------------------------------------------------

// `volver`: aplicar a una búsqueda que había descartado (suma "¿Qué cambió?").
// onConfirmar({ motivos, como, respuestas, carta, comentario }).
export function CartelAplicar({ cabecera, cartaModo, preguntas = [], volver = false, motivosOpciones, comoOpciones, onCancelar, onConfirmar }) {
  const [paso, setPaso] = useState(1);
  const [motivos, setMotivos] = useState([]);
  const [como, setComo] = useState('');
  const [comentario, setComentario] = useState('');
  const [respuestas, setRespuestas] = useState({});
  const [carta, setCarta] = useState('');
  const [error, setError] = useState('');
  const cajaRef = useRef(null);
  const cuerpoRef = useRef(null);

  // Segundo paso solo si la empresa hizo preguntas o pide carta.
  const conPaso2 = preguntas.length > 0 || pideCarta(cartaModo);

  useEffect(() => {
    if (cuerpoRef.current) cuerpoRef.current.scrollTop = 0;
    if (paso === 2) cajaRef.current?.focus({ preventScroll: true });
  }, [paso]);

  const errorPaso1 = () => {
    if (motivos.length === 0) return 'Contanos por qué te interesa la búsqueda (elegí al menos una opción).';
    if (!como) return 'Contanos cómo conociste a la empresa.';
    return '';
  };
  const errorPaso2 = () => {
    if (faltanRespuestas(preguntas, respuestas)) return 'Contestá las preguntas de la empresa.';
    if (cartaModo === 'obligatoria' && !carta.trim()) return 'Esta búsqueda pide una carta de presentación para poder aplicar.';
    return '';
  };

  const siguiente = () => {
    const e = errorPaso1();
    if (e) { setError(e); return; }
    setError('');
    if (conPaso2) { setPaso(2); return; }
    onConfirmar({ motivos, como, respuestas, carta: '', comentario: comentario.trim() });
  };
  const aplicar = () => {
    const e = errorPaso1() || errorPaso2();
    if (e) { setError(e); return; }
    onConfirmar({ motivos, como, respuestas, carta: carta.trim(), comentario: comentario.trim() });
  };

  const alternarMotivo = (v) => { setError(''); setMotivos((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v])); };
  const avisoContacto = <p className="cr-nota">Si la empresa pide tu contacto, le compartimos tu email y te avisamos.</p>;

  return (
    <Cartel
      idTitulo="cr-aplicar-titulo" onCerrar={onCancelar} cuerpoRef={cajaRef}
      sucio={motivos.length > 0 || !!como || !!comentario.trim() || !!carta.trim() || Object.values(respuestas).some((r) => r !== '' && r != null)}
    >
      <Cabecera cabecera={cabecera} etiqueta={volver ? 'Volver a aplicar a' : 'Aplicar a'} idTitulo="cr-aplicar-titulo" onCerrar={onCancelar} />
      {conPaso2 && (
        <div className="cr-progreso" aria-label={`Paso ${paso} de 2`}>
          <span className="activo" />
          <span className={paso === 2 ? 'activo' : ''} />
        </div>
      )}
      <div className="cr-cuerpo" ref={cuerpoRef}>
        {paso === 1 ? (
          <>
            <PreguntasAnonimas
              motivos={motivos}
              onMotivo={alternarMotivo}
              como={como}
              onComo={(v) => { setError(''); setComo(v); }}
              motivosOpciones={motivosOpciones}
              comoOpciones={comoOpciones}
            >
              {volver && (
                <Pregunta titulo="¿Qué cambió?" opcional cuenta={<span className="cr-cuenta">{comentario.length} / {LARGO_COMENTARIO}</span>}>
                  <input
                    type="text"
                    className="cr-campo"
                    aria-label="¿Qué cambió?"
                    placeholder="Ej.: la empresa mejoró la búsqueda, lo pensé mejor…"
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                    maxLength={LARGO_COMENTARIO}
                  />
                </Pregunta>
              )}
            </PreguntasAnonimas>
            {!conPaso2 && avisoContacto}
          </>
        ) : (
          <>
            <ParaLaEmpresa
              sinRecuadro
              preguntas={preguntas}
              respuestas={respuestas}
              onRespuestas={(r) => { setError(''); setRespuestas(r); }}
              cartaModo={cartaModo}
              carta={carta}
              onCarta={(c) => { setError(''); setCarta(c); }}
            />
            {avisoContacto}
          </>
        )}
        {error && <div className="error-message" role="alert">{error}</div>}
      </div>
      <div className="cr-pie">
        {paso === 1 ? (
          <>
            <button type="button" className="btn-secundario-outline btn-grande" onClick={onCancelar}>Cancelar</button>
            <button type="button" className="btn-primario btn-grande" onClick={siguiente}>{conPaso2 ? 'Siguiente' : 'Aplicar'}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secundario-outline btn-grande" onClick={() => { setError(''); setPaso(1); }}>← Volver</button>
            <button type="button" className="btn-primario btn-grande" onClick={aplicar}>Aplicar</button>
          </>
        )}
      </div>
    </Cartel>
  );
}

// --- No me interesa -----------------------------------------------------------

// modo: 'individual' | 'bloque' | 'editar'. onConfirmar({ motivos, comentario, dejarDeVer }).
// `dejarDeVer` (2026-11-23): texto del tipo de puesto de la búsqueda
// ("búsquedas full-time") si el rookee lo puede dejar de ver; con el motivo
// "Tipo de puesto" elegido, el cartel ofrece sacarlo de lo que busca.
export function CartelNoMeInteresa({
  cabecera, modo = 'individual', cantidad = 0, esCambioDeOpinion = false,
  motivosIniciales = [], comentarioInicial = '', opciones, dejarDeVer = null,
  enviando = false, error: errorExterno = '', onCancelar, onConfirmar,
}) {
  const [motivos, setMotivos] = useState(motivosIniciales);
  const [comentario, setComentario] = useState(comentarioInicial);
  const [dejar, setDejar] = useState(false);
  const [error, setError] = useState('');
  const ofrecerDejar = !!dejarDeVer && motivos.includes('tipo_puesto');

  const bloque = modo === 'bloque';
  const etiqueta = modo === 'editar' ? 'Editar el motivo de' : esCambioDeOpinion ? 'Ya no te interesa' : 'No te interesa';
  const textoBoton = modo === 'editar' ? 'Guardar'
    : bloque ? `Descartar ${cantidad === 1 ? '1 búsqueda' : `${cantidad} búsquedas`}`
    : esCambioDeOpinion ? 'Ya no me interesa' : 'Descartar búsqueda';

  const confirmar = () => {
    if (motivos.length === 0) { setError('Contanos por qué no te interesa (elegí al menos una opción).'); return; }
    onConfirmar({ motivos, comentario: comentario.trim(), dejarDeVer: ofrecerDejar && dejar });
  };

  return (
    <Cartel
      idTitulo="cr-descarte-titulo" onCerrar={onCancelar} bloqueado={enviando}
      sucio={motivos.join(',') !== motivosIniciales.join(',') || comentario !== comentarioInicial}
    >
      <Cabecera
        cabecera={bloque ? { titulo: `${cantidad === 1 ? '1 búsqueda' : `${cantidad} búsquedas`}` } : cabecera}
        etiqueta={bloque ? 'No te interesan' : etiqueta}
        idTitulo="cr-descarte-titulo"
        onCerrar={onCancelar}
        cerrarDeshabilitado={enviando}
      />
      <div className="cr-cuerpo">
        <div className="cr-grupo">
          <Pregunta titulo={esCambioDeOpinion ? '¿Qué cambió?' : '¿Qué no te cerró?'}>
            <Pastillas
              opciones={opciones}
              activa={(v) => motivos.includes(v)}
              onElegir={(v) => { setError(''); setMotivos((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v])); }}
              etiqueta="Motivos"
            />
            {ofrecerDejar && (
              <label className="cr-dejar">
                <input type="checkbox" checked={dejar} onChange={(e) => setDejar(e.target.checked)} />
                <span>
                  <strong>No mostrarme más {dejarDeVer}</strong>
                  <span className="cr-dejar-nota">Lo podés volver a cambiar en Mi Perfil.</span>
                </span>
              </label>
            )}
          </Pregunta>
          <Pregunta titulo="¿Algo más?" opcional cuenta={<span className="cr-cuenta">{comentario.length} / {LARGO_COMENTARIO}</span>}>
            <input
              type="text"
              className="cr-campo"
              aria-label="¿Algo más?"
              placeholder="Ej.: busco algo más cerca de mi casa"
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              maxLength={LARGO_COMENTARIO}
            />
          </Pregunta>
          <AvisoAnonimo><strong>Tus motivos son anónimos.</strong> La empresa ve que no te interesa, pero no por qué.</AvisoAnonimo>
        </div>
        {(error || errorExterno) && <div className="error-message" role="alert">{error || errorExterno}</div>}
      </div>
      <div className="cr-pie">
        <button type="button" className="btn-secundario-outline btn-grande" onClick={onCancelar} disabled={enviando}>Cancelar</button>
        <button type="button" className="btn-primario btn-grande" onClick={confirmar} disabled={enviando}>
          {enviando ? 'Enviando…' : textoBoton}
        </button>
      </div>
    </Cartel>
  );
}
