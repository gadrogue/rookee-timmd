import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { API_URL } from './config';
import { Pastillas } from './CartelRespuesta';
import { alTocarFondo } from './rebote';
import { avisarOk } from './avisosFlotantes';
import { ERROR_CONEXION } from './textos';
import './ModalConfirmacion.css';
import './BotonComentarios.css';

// Botón flotante de comentarios (2026-11-27): rookees, empresas y facultades
// cargan un error o una sugerencia desde cualquier pantalla de su panel, con
// hasta 3 capturas (de la pantalla tal como se ve, adjuntadas o pegadas con
// Ctrl+V). POST /comentarios (app/routers/comentarios.py); el admin los ve en
// la sección "Comentarios" del panel admin.
//
// Se prende con REACT_APP_COMENTARIOS=true. Se monta una sola vez en App.js.
// El botón se arrastra a cualquier lado (como el "Mago" de Mercado Pago) y al
// soltarlo se pega al borde más cercano, izquierdo o derecho. Nunca tapa la
// barra de arriba ni la lateral (se miden en vivo: la lateral cambia de ancho
// al expandirse). Lado y altura quedan en localStorage.
// Lo que lleve `data-sin-captura` no sale en la captura.

const ACTIVO = process.env.REACT_APP_COMENTARIOS === 'true';
const ROLES = ['alumno', 'empresa', 'facultad'];
const MAX_CAPTURAS = 3;
const CLAVE_LUGAR = 'rookee-comentarios-lugar';
const TIPOS = [
  { value: 'error', label: 'Algo no funciona' },
  { value: 'sugerencia', label: 'Una idea o mejora' },
  { value: 'otro', label: 'Otra cosa' },
];
const MARGEN = 16;

// { lado: 'izquierda' | 'derecha', abajo: px desde el borde de abajo }.
// Desde abajo, así al achicar la ventana no se va hacia el medio.
function lugarGuardado() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_LUGAR));
    if (v && (v.lado === 'izquierda' || v.lado === 'derecha') && Number.isFinite(v.abajo)) return v;
  } catch (e) { /* nada guardado */ }
  return { lado: 'derecha', abajo: 96 };
}

// Dónde puede estar el botón: debajo de la barra de arriba y a la derecha de
// la lateral (salvo que esté flotando abierta en el celular, que tapa todo).
function medirLimites(tam) {
  const barra = document.querySelector('.app-topbar');
  const lateral = document.querySelector('.sidebar:not(.sidebar-flotante)');
  const rb = barra && barra.getBoundingClientRect();
  const rl = lateral && lateral.getBoundingClientRect();
  const arriba = (rb && rb.height ? rb.bottom : 0) + MARGEN;
  const izquierda = (rl && rl.width && rl.left < 10 ? rl.right : 0) + MARGEN;
  const derecha = window.innerWidth - tam - MARGEN;
  const abajo = window.innerHeight - tam - MARGEN;
  return { arriba, izquierda, derecha: Math.max(derecha, izquierda), abajo: Math.max(abajo, arriba) };
}

const entre = (v, min, max) => Math.min(Math.max(v, min), max);

// Las tipografías vienen de Google Fonts (otro dominio): la librería no puede
// leer esa hoja sola, así que se la pasamos nosotros, solo con el subconjunto
// latino (las demás letras no se usan y harían más lenta la captura).
let cssTipografias = null;
async function tipografias() {
  if (cssTipografias !== null) return cssTipografias;
  try {
    const link = document.querySelector('link[rel="stylesheet"][href*="fonts.googleapis.com"]');
    const texto = link ? await (await fetch(link.href)).text() : '';
    cssTipografias = (texto.match(/\/\* latin \*\/\s*@font-face\s*{[^}]*}/g) || []).join('\n');
  } catch (e) {
    cssTipografias = '';
  }
  return cssTipografias;
}

async function capturarPantalla() {
  const [{ domToBlob }, cssText] = await Promise.all([import('modern-screenshot'), tipografias()]);
  return domToBlob(document.body, {
    font: cssText ? { cssText, preferredFormat: 'woff2' } : undefined,
    width: window.innerWidth,
    height: window.innerHeight,
    scale: Math.min(window.devicePixelRatio || 1, 1.5),
    backgroundColor: getComputedStyle(document.body).backgroundColor || '#fff',
    type: 'image/jpeg',
    quality: 0.85,
    // En la copia el body pierde el reset de márgenes y todo se corría 8 px.
    style: { margin: '0' },
    // Las fotos y logos de la API ya están en la caché del navegador sin la
    // cabecera de CORS (los cargó un <img>): se vuelven a pedir.
    fetch: { requestInit: { cache: 'no-cache' } },
    filter: (nodo) => !(nodo instanceof Element && (
      nodo.tagName === 'NOSCRIPT' || nodo.hasAttribute('data-sin-captura') || nodo.classList.contains('modal-saliendo'))),
  });
}

function Cartel({ onCerrar }) {
  const [tipo, setTipo] = useState('');
  const [texto, setTexto] = useState('');
  const [capturas, setCapturas] = useState([]); // { id, archivo, url }
  const [capturando, setCapturando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const inputArchivo = useRef(null);
  const sucio = Boolean(tipo || texto.trim() || capturas.length);

  const sumar = useCallback((archivos) => {
    setError('');
    setCapturas((prev) => {
      const nuevas = [...prev];
      for (const archivo of archivos) {
        if (!archivo.type.startsWith('image/')) { setError('Solo se pueden sumar imágenes.'); continue; }
        if (archivo.size > 6 * 1024 * 1024) { setError('Cada captura puede pesar hasta 6 MB.'); continue; }
        if (nuevas.length >= MAX_CAPTURAS) { setError(`Podés sumar hasta ${MAX_CAPTURAS} capturas.`); break; }
        nuevas.push({ id: `${Date.now()}-${Math.random()}`, archivo, url: URL.createObjectURL(archivo) });
      }
      return nuevas;
    });
  }, []);

  // Ctrl+V con una imagen en el portapapeles la suma.
  useEffect(() => {
    const alPegar = (e) => {
      const imagenes = [...(e.clipboardData?.items || [])]
        .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
        .map((i) => i.getAsFile()).filter(Boolean);
      if (imagenes.length) { e.preventDefault(); sumar(imagenes); }
    };
    document.addEventListener('paste', alPegar);
    return () => document.removeEventListener('paste', alPegar);
  }, [sumar]);

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !enviando && !capturando) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [enviando, capturando, onCerrar]);

  // Las URLs de las miniaturas se liberan al cerrar.
  const capturasRef = useRef(capturas);
  capturasRef.current = capturas;
  useEffect(() => () => capturasRef.current.forEach((c) => URL.revokeObjectURL(c.url)), []);

  const quitar = (id) => setCapturas((prev) => {
    const c = prev.find((x) => x.id === id);
    if (c) URL.revokeObjectURL(c.url);
    return prev.filter((x) => x.id !== id);
  });

  const capturar = async () => {
    setError('');
    setCapturando(true);
    try {
      const blob = await capturarPantalla();
      sumar([new File([blob], 'pantalla.jpg', { type: 'image/jpeg' })]);
    } catch (e) {
      setError('No pudimos sacar la captura. Podés sacarla vos y pegarla acá con Ctrl+V.');
    } finally {
      setCapturando(false);
    }
  };

  const enviar = async () => {
    if (!tipo) { setError('Elegí de qué se trata.'); return; }
    if (!texto.trim()) { setError(tipo === 'error' ? 'Contanos qué pasó.' : 'Contanos tu idea.'); return; }
    setError('');
    setEnviando(true);
    const datos = new FormData();
    datos.append('tipo', tipo);
    datos.append('texto', texto.trim());
    datos.append('pantalla', `${window.location.pathname}${window.location.search}`);
    datos.append('tamano_pantalla', `${window.innerWidth}×${window.innerHeight}`);
    capturas.forEach((c, i) => datos.append('capturas', c.archivo, c.archivo.name || `captura-${i + 1}.png`));
    try {
      const res = await fetch(`${API_URL}/comentarios`, {
        method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, body: datos,
      });
      if (!res.ok) {
        let data = null;
        try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
        setError(typeof data?.detail === 'string' ? data.detail : 'No se pudo enviar el comentario.');
        return;
      }
      onCerrar();
      avisarOk('¡Gracias! Lo recibimos y lo vamos a revisar.');
    } catch (e) {
      setError(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="modal-overlay" data-sin-captura onClick={(e) => alTocarFondo(e, sucio, onCerrar)}>
      <div className="modal-confirmacion modal-confirmacion-cerrable comentarios-cartel" role="dialog" aria-modal="true" aria-labelledby="comentarios-titulo">
        <button type="button" className="modal-confirmacion-cerrar" onClick={onCerrar} disabled={enviando} aria-label="Cerrar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <h3 id="comentarios-titulo">¿Qué encontraste?</h3>

        <div className="comentarios-campo">
          <Pastillas opciones={TIPOS} activa={(v) => tipo === v} onElegir={setTipo} etiqueta="De qué se trata" />
        </div>

        <div className="comentarios-campo">
          <textarea
            className="comentarios-texto" rows={5} maxLength={4000} value={texto}
            onChange={(e) => setTexto(e.target.value)} aria-label="Tu comentario"
            placeholder={tipo === 'error' ? 'Qué estabas haciendo y qué pasó' : 'Qué cambiarías o sumarías'}
          />
        </div>

        <div className="comentarios-campo">
          <span className="comentarios-rotulo">Capturas <span className="comentarios-opcional">· hasta {MAX_CAPTURAS}</span></span>
          {capturas.length > 0 && (
            <div className="comentarios-miniaturas">
              {capturas.map((c) => (
                <div key={c.id} className="comentarios-miniatura">
                  <img src={c.url} alt="Captura adjunta" />
                  <button type="button" onClick={() => quitar(c.id)} aria-label="Quitar captura">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
              ))}
            </div>
          )}
          {capturas.length < MAX_CAPTURAS && (
            <div className="comentarios-captura-acciones">
              <button type="button" className="btn-secundario-outline btn-chico" onClick={capturar} disabled={capturando || enviando}>
                {capturando ? 'Capturando…' : 'Capturar esta pantalla'}
              </button>
              <button type="button" className="btn-secundario-outline btn-chico" onClick={() => inputArchivo.current?.click()} disabled={enviando}>
                Adjuntar imagen
              </button>
              <input
                ref={inputArchivo} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden
                onChange={(e) => { sumar([...e.target.files]); e.target.value = ''; }}
              />
            </div>
          )}
          <span className="comentarios-ayuda">También podés pegar una imagen con Ctrl+V.</span>
        </div>

        {error && <p className="error-message comentarios-error">{error}</p>}

        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-secundario-outline" onClick={onCerrar} disabled={enviando}>Cancelar</button>
          <button type="button" className="btn-primario" onClick={enviar} disabled={enviando || capturando}>
            {enviando ? 'Enviando…' : 'Enviar'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function BotonComentarios() {
  const { pathname } = useLocation();
  const [abierto, setAbierto] = useState(false);
  const [lugar, setLugar] = useState(lugarGuardado);
  const [lim, setLim] = useState(null);
  const [arrastrando, setArrastrando] = useState(null); // { x, y } mientras se arrastra
  const arrastre = useRef(null);
  const boton = useRef(null);

  const role = localStorage.getItem('role');
  const visible = Boolean(ACTIVO && localStorage.getItem('token') && ROLES.includes(role) && pathname.startsWith('/panel-'));

  // Las barras aparecen después de cargar el panel y la lateral cambia de
  // ancho al expandirse: se miden al cambiar la ventana y cada medio segundo
  // (son dos getBoundingClientRect, no pesa).
  useEffect(() => {
    if (!visible) return undefined;
    const medir = () => {
      const tam = boton.current ? boton.current.offsetWidth : 48;
      const nuevo = medirLimites(tam);
      setLim((prev) => (prev && Object.keys(nuevo).every((k) => prev[k] === nuevo[k]) ? prev : nuevo));
    };
    medir();
    const t = setInterval(medir, 500);
    window.addEventListener('resize', medir);
    return () => { clearInterval(t); window.removeEventListener('resize', medir); };
  }, [visible, pathname]);

  if (!visible) return null;

  const tam = boton.current ? boton.current.offsetWidth : 48;
  let posicion;
  if (arrastrando) {
    posicion = arrastrando;
  } else if (lim) {
    posicion = {
      x: lugar.lado === 'izquierda' ? lim.izquierda : lim.derecha,
      y: entre(window.innerHeight - tam - lugar.abajo, lim.arriba, lim.abajo),
    };
  }

  // Arrastrar: si se movió más de 5 px es arrastre y no abre el cartel.
  const alApretar = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    arrastre.current = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, movido: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const alMover = (e) => {
    const a = arrastre.current;
    if (!a || !lim) return;
    const dx = e.clientX - a.px;
    const dy = e.clientY - a.py;
    if (!a.movido && Math.hypot(dx, dy) < 5) return;
    a.movido = true;
    setArrastrando({ x: entre(a.x + dx, lim.izquierda, lim.derecha), y: entre(a.y + dy, lim.arriba, lim.abajo) });
  };
  const alSoltar = () => {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a) return;
    if (!a.movido || !arrastrando) {
      setArrastrando(null);
      if (!a.movido) setAbierto(true);
      return;
    }
    // Se pega al borde más cercano.
    const centro = arrastrando.x + tam / 2;
    const nuevo = {
      lado: centro < (lim.izquierda + lim.derecha + tam) / 2 ? 'izquierda' : 'derecha',
      abajo: Math.round(window.innerHeight - tam - arrastrando.y),
    };
    localStorage.setItem(CLAVE_LUGAR, JSON.stringify(nuevo));
    setLugar(nuevo);
    setArrastrando(null);
  };

  return (
    <>
      <button
        ref={boton}
        type="button"
        className={`boton-comentarios${arrastrando ? ' boton-comentarios-arrastrando' : ''}`}
        data-sin-captura
        style={posicion ? { left: `${posicion.x}px`, top: `${posicion.y}px` } : undefined}
        onPointerDown={alApretar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={() => { arrastre.current = null; setArrastrando(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAbierto(true); } }}
        aria-label="Contanos un error o una idea"
        title="¿Encontraste un error o tenés una idea? Contanos"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5h16v11H9l-5 4V5Z" />
          <path d="M12 8.5v3M12 14h.01" />
        </svg>
      </button>
      {abierto && <Cartel onCerrar={() => setAbierto(false)} />}
    </>
  );
}
