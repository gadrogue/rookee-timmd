import React, { useEffect, useRef, useState } from 'react';
import { API_URL } from './config';
import { DatosOferta } from './TarjetaOferta';
import { EmpresaOferta, PorQueEncaja, ordenarParaMatchear, sinResponder } from './InicioRookee';
import { faltanRespuestas } from './PreguntasAplicar';
import { Pastillas, PreguntasAnonimas, ParaLaEmpresa } from './CartelRespuesta';
import { ERROR_CONEXION } from './textos';

// Modo match (2026-11-09, `?vista=matchear`): las ofertas sin responder, de a
// una. Las preguntas obligatorias del modal de aplicación se responden en la
// misma tarjeta, con las mismas opciones. "Después" no guarda nada: la oferta
// sigue sin responder y vuelve a aparecer la próxima vez.

const FORM_VACIO = { motivos: [], como: '', carta: '', respuestas: {}, error: '' };
const UMBRAL_DESLIZAR = 90;

function duracionSalida() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  const segundos = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t-entrada'));
  return Number.isNaN(segundos) ? 350 : segundos * 1000;
}


export default function ModoMatch({ ofertas, ayudas, primeraVez, motivosInteres, motivosDescarte, comoConocio, onRespondida, onSalir, onVerAplicaciones }) {
  // La cola queda fija al entrar: al responder, la lista del panel cambia.
  const [cola] = useState(() => ordenarParaMatchear(ofertas.filter(sinResponder)));
  // Se fija al entrar: al responder la primera, deja de ser la primera vez.
  const [esPrimeraVez] = useState(primeraVez);
  const [logro, setLogro] = useState(false);
  const [indice, setIndice] = useState(0);
  const [panel, setPanel] = useState(null); // 'aplicar' | 'descartar'
  const [form, setForm] = useState(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [salida, setSalida] = useState('');
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [totales, setTotales] = useState({ aplicadas: 0, descartadas: 0, despues: 0 });
  const tarjetaRef = useRef(null);
  const selloSiRef = useRef(null);
  const selloNoRef = useRef(null);
  const arrastre = useRef(null);
  const temporizador = useRef(null);

  const oferta = cola[indice];
  const terminado = indice >= cola.length;

  useEffect(() => () => clearTimeout(temporizador.current), []);

  useEffect(() => {
    tarjetaRef.current?.focus({ preventScroll: true });
    tarjetaRef.current?.closest('.rk-modo')?.scrollIntoView({ block: 'start' });
  }, [indice, panel]);

  const abrirPanel = (tipo) => {
    setPanel(tipo);
    setForm(FORM_VACIO);
  };

  const avanzar = (direccion, clave, conLogro = false) => {
    setSalida(direccion);
    temporizador.current = setTimeout(() => {
      setSalida('');
      setPanel(null);
      setForm(FORM_VACIO);
      setDetalleAbierto(false);
      setTotales((t) => ({ ...t, [clave]: t[clave] + 1 }));
      setIndice((i) => i + 1);
      if (conLogro) setLogro(true);
    }, duracionSalida());
  };

  useEffect(() => {
    if (terminado || logro) return undefined;
    const alTeclear = (e) => {
      if (e.key === 'Escape' && panel && !enviando) setPanel(null);
      if (panel || enviando || salida || e.target.matches('input, textarea, select')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); abrirPanel('aplicar'); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); abrirPanel('descartar'); }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [panel, enviando, salida, terminado, logro]);

  const validar = () => {
    if (panel === 'descartar') return form.motivos.length ? '' : 'Contanos por qué no te interesa (elegí al menos una opción).';
    if (!form.motivos.length) return 'Contanos por qué te interesa la búsqueda (elegí al menos una opción).';
    if (!form.como) return 'Contanos cómo conociste a la empresa.';
    if (faltanRespuestas(oferta.preguntas_aplicar, form.respuestas)) return 'Contestá las preguntas de la empresa.';
    if (oferta.carta_presentacion_modo === 'obligatoria' && !form.carta.trim()) return 'Esta búsqueda pide una carta de presentación para aplicar.';
    return '';
  };

  const confirmar = async () => {
    const error = validar();
    if (error) { setForm((f) => ({ ...f, error })); return; }
    const aplica = panel === 'aplicar';
    setEnviando(true);
    setForm((f) => ({ ...f, error: '' }));
    try {
      const res = await fetch(`${API_URL}/alumnos/ofertas/${oferta.id}/${aplica ? 'interes' : 'descarte'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify(aplica ? {
          comentario_reconsideracion: null,
          carta_presentacion: form.carta.trim() || null,
          como_conocio_empresa: form.como,
          motivo_interes: form.motivos.join(','),
          respuestas_preguntas: oferta.preguntas_aplicar?.length ? form.respuestas : null,
        } : { motivo_descarte: form.motivos.join(','), comentario: null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setForm((f) => ({ ...f, error: typeof data.detail === 'string' ? data.detail : 'No pudimos guardar tu respuesta. Probá de nuevo.' }));
        return;
      }
      onRespondida(oferta.id, aplica ? 'interesado' : 'descartado');
      // La primera aplicación cierra el ciclo, salvo que ya sea la última: ahí lo hace el resumen.
      const conLogro = esPrimeraVez && aplica && totales.aplicadas + totales.descartadas === 0 && indice + 1 < cola.length;
      avanzar(aplica ? 'derecha' : 'izquierda', aplica ? 'aplicadas' : 'descartadas', conLogro);
    } catch (err) {
      console.error(err);
      setForm((f) => ({ ...f, error: ERROR_CONEXION }));
    } finally {
      setEnviando(false);
    }
  };

  // Deslizar la tarjeta con el dedo o el mouse: es otra forma de abrir las preguntas.
  const empezarArrastre = (e) => {
    if (panel || salida || e.target.closest('button, a, textarea')) return;
    arrastre.current = { x: e.clientX, dx: 0 };
    tarjetaRef.current.style.transition = 'none';
    tarjetaRef.current.setPointerCapture(e.pointerId);
  };
  const moverArrastre = (e) => {
    if (!arrastre.current) return;
    const dx = e.clientX - arrastre.current.x;
    arrastre.current.dx = dx;
    tarjetaRef.current.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    selloSiRef.current.style.opacity = Math.max(0, Math.min(1, dx / UMBRAL_DESLIZAR));
    selloNoRef.current.style.opacity = Math.max(0, Math.min(1, -dx / UMBRAL_DESLIZAR));
  };
  const soltarArrastre = () => {
    if (!arrastre.current) return;
    const { dx } = arrastre.current;
    arrastre.current = null;
    tarjetaRef.current.style.transition = '';
    tarjetaRef.current.style.transform = '';
    selloSiRef.current.style.opacity = '';
    selloNoRef.current.style.opacity = '';
    if (dx > UMBRAL_DESLIZAR) abrirPanel('aplicar');
    else if (dx < -UMBRAL_DESLIZAR) abrirPanel('descartar');
  };

  if (cola.length === 0) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">No tenés búsquedas para responder.</h1>
        <div className="rk-acciones"><button type="button" className="btn-primario btn-grande" onClick={onSalir}>Volver al Inicio</button></div>
      </div>
    );
  }

  if (terminado) {
    return (
      <div className="rk-modo rk-modo-fin">
        <h1 className="rk-titular">Terminaste por ahora.</h1>
        <div className="rk-resumen">
          <span><b>{totales.aplicadas}</b> {totales.aplicadas === 1 ? 'aplicación' : 'aplicaciones'}</span>
          <span><b>{totales.descartadas}</b> {totales.descartadas === 1 ? 'descartada' : 'descartadas'}</span>
          {totales.despues > 0 && <span><b>{totales.despues}</b> para después</span>}
        </div>
        <p className="rk-bajada">Las seguís desde Búsquedas. Te avisamos si una empresa te escribe.</p>
        <div className="rk-acciones">
          <button type="button" className="btn-primario btn-grande" onClick={onSalir}>Volver al Inicio</button>
          <button type="button" className="btn-secundario-outline btn-grande" onClick={onVerAplicaciones}>Ver aplicaciones</button>
        </div>
      </div>
    );
  }

  if (logro) {
    return (
      <div className="rk-modo rk-modo-fin">
        <p className="rk-antetitulo">Primera aplicación</p>
        <h1 className="rk-titular">Listo, ya aplicaste.</h1>
        <p className="rk-bajada">Te avisamos por mail si la empresa te escribe. La seguís desde Búsquedas.</p>
        <div className="rk-acciones">
          <button type="button" className="btn-primario btn-grande" onClick={() => setLogro(false)}>Seguir con la próxima</button>
          <button type="button" className="btn-secundario-outline btn-grande" onClick={onSalir}>Volver al Inicio</button>
        </div>
      </div>
    );
  }

  const elegirMotivo = (valor) => setForm((f) => ({
    ...f, error: '', motivos: f.motivos.includes(valor) ? f.motivos.filter((v) => v !== valor) : [...f.motivos, valor],
  }));
  const pideCarta = oferta.carta_presentacion_modo && oferta.carta_presentacion_modo !== 'no_incluida';
  const sinAcciones = panel || salida;
  const mostrarAyuda = esPrimeraVez && indice === 0 && !panel;

  return (
    <div className="rk-modo">
      <div className="rk-modo-cab">
        <button type="button" className="btn-secundario-outline btn-grande" onClick={onSalir}>Salir</button>
        <div className="rk-progreso">
          <span aria-live="polite">Búsqueda {indice + 1} de {cola.length}</span>
          <div className="rk-barra"><i style={{ width: `${(indice / cola.length) * 100}%` }} /></div>
        </div>
      </div>

      <div className="rk-escena">
        <article
          key={oferta.id}
          ref={tarjetaRef}
          tabIndex={-1}
          className={`rk-tarjeta ${panel ? 'rk-tarjeta-preguntas' : ''} ${salida ? `rk-sale-${salida}` : ''}`}
          onPointerDown={empezarArrastre}
          onPointerMove={moverArrastre}
          onPointerUp={soltarArrastre}
          onPointerCancel={soltarArrastre}
        >
          <span className="rk-ranura" />
          <span ref={selloNoRef} className="rk-sello rk-sello-no" aria-hidden="true">No me interesa</span>
          <span ref={selloSiRef} className="rk-sello rk-sello-si" aria-hidden="true">Aplicar</span>
          <div className="rk-cred-cab">
            <EmpresaOferta oferta={oferta} />
            {ayudas.gauge(oferta, 72)}
          </div>
          {mostrarAyuda && oferta.matcheabilidad != null && (
            <p className="rk-globo rk-globo-gauge">Este número dice qué tanto encaja tu perfil con lo que pide esta búsqueda.</p>
          )}
          <h1 className="rk-oferta-titulo rk-oferta-titulo-grande">{oferta.titulo}</h1>
          <DatosOferta destacado={ayudas.sueldo(oferta)} datos={ayudas.datos(oferta)} />

          {!panel && (
            <>
              {oferta.descripcion && <p className="rk-descripcion">{oferta.descripcion}</p>}
              <PorQueEncaja oferta={oferta} cantidad={2} />
              <div>
                <button type="button" className="btn-secundario-outline btn-grande" aria-expanded={detalleAbierto} onClick={() => setDetalleAbierto((v) => !v)}>
                  {detalleAbierto ? 'Ocultar detalle' : 'Ver detalle completo'}
                </button>
              </div>
              {detalleAbierto && ayudas.detalle(oferta)}
            </>
          )}

          {panel === 'aplicar' && (
            <div className="rk-preguntas">
              {/* Mismo orden que el cartel de Aplicar (CartelRespuesta.js,
                  2026-11-23): primero lo anónimo y después, en su recuadro,
                  lo que la empresa lee con tu nombre. */}
              <PreguntasAnonimas
                motivos={form.motivos}
                onMotivo={elegirMotivo}
                como={form.como}
                onComo={(v) => setForm((f) => ({ ...f, como: v, error: '' }))}
                motivosOpciones={motivosInteres}
                comoOpciones={comoConocio}
              />
              <ParaLaEmpresa
                preguntas={oferta.preguntas_aplicar}
                respuestas={form.respuestas}
                onRespuestas={(respuestas) => setForm((f) => ({ ...f, respuestas, error: '' }))}
                cartaModo={pideCarta ? oferta.carta_presentacion_modo : null}
                carta={form.carta}
                onCarta={(carta) => setForm((f) => ({ ...f, carta }))}
              />
              <p className="rk-nota">Si la empresa pide tu contacto, le compartimos tu email y te avisamos.</p>
            </div>
          )}

          {panel === 'descartar' && (
            <div className="rk-preguntas">
              <div className="rk-pregunta">
                <h3>¿Qué no te cerró?</h3>
                <Pastillas opciones={motivosDescarte} activa={(v) => form.motivos.includes(v)} onElegir={elegirMotivo} etiqueta="¿Qué no te cerró?" />
              </div>
            </div>
          )}

          {panel && (
            <>
              {form.error && <div className="error-message" role="alert">{form.error}</div>}
              <div className="rk-preguntas-pie">
                <button type="button" className="btn-secundario-outline btn-grande" disabled={enviando} onClick={() => setPanel(null)}>Volver</button>
                <button type="button" className="btn-primario btn-grande" disabled={enviando} onClick={confirmar}>
                  {enviando ? 'Enviando...' : panel === 'aplicar' ? 'Confirmar aplicación' : 'Confirmar'}
                </button>
              </div>
            </>
          )}
        </article>
      </div>

      {!panel && (
        <>
          {mostrarAyuda && <p className="rk-globo rk-globo-aplicar">Aplicar no te ata a nada: podés cambiar de opinión después.</p>}
          <div className="rk-decidir">
            <button type="button" className="btn-secundario-outline btn-grande" disabled={!!sinAcciones} onClick={() => abrirPanel('descartar')}>No me interesa</button>
            <button type="button" className="btn-secundario-outline btn-grande rk-despues" disabled={!!sinAcciones} onClick={() => avanzar('abajo', 'despues')}>Después</button>
            <button type="button" className="btn-primario btn-grande" disabled={!!sinAcciones} onClick={() => abrirPanel('aplicar')}>Aplicar</button>
          </div>
          <p className="rk-ayuda-teclado">También con las flechas ← y → del teclado.</p>
        </>
      )}
    </div>
  );
}
