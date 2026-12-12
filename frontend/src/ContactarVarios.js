import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_URL } from './config';
import './ModalConfirmacion.css';
import './ContactarVarios.css';
import { alTocarFondo } from './rebote';
import { ERROR_CONEXION } from './textos';

// Escribirles a varios rookees de una preselección a la vez (2026-11-09).
// El campo es un contentEditable para poder meter la variable del nombre
// como un chip: el botón "Insertar nombre" la pone donde está el cursor, y se
// borra con Backspace/Supr o con la x del chip. Al enviar, el texto se arma
// con "{nombre}" en el lugar de cada chip y el backend lo reemplaza por el
// nombre de pila de cada rookee (POST /chat/empresa/ofertas/{id}/contactar-varios).

const VARIABLE = '{nombre}';
const ZWSP = '​'; // deja un lugar para el cursor después de un chip

const esChip = (nodo) => nodo && nodo.nodeType === 1 && nodo.dataset && nodo.dataset.variable === 'nombre';

// Texto del editor, con "{nombre}" en lugar de cada chip.
const leerTexto = (raiz) => {
  let texto = '';
  const recorrer = (nodo) => {
    nodo.childNodes.forEach((hijo) => {
      if (hijo.nodeType === 3) texto += hijo.nodeValue.replace(/​/g, '');
      else if (esChip(hijo)) texto += VARIABLE;
      else if (hijo.nodeName === 'BR') texto += '\n';
      else {
        // Chrome a veces envuelve líneas en <div>.
        if ((hijo.nodeName === 'DIV' || hijo.nodeName === 'P') && texto && !texto.endsWith('\n')) texto += '\n';
        recorrer(hijo);
      }
    });
  };
  recorrer(raiz);
  return texto;
};

const crearChip = (alQuitar) => {
  const chip = document.createElement('span');
  chip.className = 'variable-chip';
  chip.contentEditable = 'false';
  chip.dataset.variable = 'nombre';
  const etiqueta = document.createElement('span');
  etiqueta.textContent = 'Nombre';
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'variable-chip-quitar';
  x.setAttribute('aria-label', 'Quitar la variable nombre');
  x.textContent = '×';
  x.addEventListener('mousedown', (e) => e.preventDefault());
  x.addEventListener('click', (e) => { e.preventDefault(); alQuitar(chip); });
  chip.append(etiqueta, x);
  return chip;
};

// El chip pegado al cursor hacia `direccion` ('atras' | 'adelante'), salteando
// los espacios invisibles. null si no hay.
const chipJuntoAlCursor = (raiz, direccion) => {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const { startContainer: cont, startOffset: off } = sel.getRangeAt(0);
  if (!raiz.contains(cont)) return null;
  const atras = direccion === 'atras';
  let vecino;
  if (cont.nodeType === 3) {
    const resto = atras ? cont.nodeValue.slice(0, off) : cont.nodeValue.slice(off);
    if (resto.replace(/​/g, '') !== '') return null;
    vecino = atras ? cont.previousSibling : cont.nextSibling;
  } else {
    vecino = atras ? cont.childNodes[off - 1] : cont.childNodes[off];
  }
  while (vecino && vecino.nodeType === 3 && vecino.nodeValue.replace(/​/g, '') === '') {
    vecino = atras ? vecino.previousSibling : vecino.nextSibling;
  }
  return esChip(vecino) ? vecino : null;
};

export default function ContactarVarios({ ofertaId, rookees, excluidos = [], onCerrar, onEnviado }) {
  const navigate = useNavigate();
  const editorRef = useRef(null);
  const rangoRef = useRef(null); // última posición del cursor dentro del campo
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    const alTecla = (e) => { if (e.key === 'Escape' && !enviando) onCerrar(); };
    document.addEventListener('keydown', alTecla);
    return () => document.removeEventListener('keydown', alTecla);
  }, [enviando, onCerrar]);

  useEffect(() => { if (editorRef.current) editorRef.current.focus(); }, []);

  const actualizar = () => { if (editorRef.current) setTexto(leerTexto(editorRef.current)); };

  const guardarCursor = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current && editorRef.current.contains(sel.getRangeAt(0).startContainer)) {
      rangoRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const quitarChip = (chip) => {
    const editor = editorRef.current;
    if (!editor || !editor.contains(chip)) return;
    const siguiente = chip.nextSibling;
    if (siguiente && siguiente.nodeType === 3 && siguiente.nodeValue === ZWSP) siguiente.remove();
    const rango = document.createRange();
    rango.setStartBefore(chip);
    rango.collapse(true);
    chip.remove();
    editor.focus();
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(rango);
    guardarCursor();
    actualizar();
  };

  const insertarNombre = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    let rango = rangoRef.current;
    if (!rango || !editor.contains(rango.startContainer)) {
      rango = document.createRange();
      rango.selectNodeContents(editor);
      rango.collapse(false);
    }
    rango.deleteContents();
    const chip = crearChip(quitarChip);
    const despues = document.createTextNode(ZWSP);
    rango.insertNode(despues);
    rango.insertNode(chip);
    const cursor = document.createRange();
    cursor.setStart(despues, 1);
    cursor.collapse(true);
    sel.removeAllRanges();
    sel.addRange(cursor);
    guardarCursor();
    actualizar();
  };

  const alTeclear = (e) => {
    if (e.key === 'Backspace' || e.key === 'Delete') {
      const chip = chipJuntoAlCursor(editorRef.current, e.key === 'Backspace' ? 'atras' : 'adelante');
      if (chip) { e.preventDefault(); quitarChip(chip); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      document.execCommand('insertLineBreak');
      actualizar();
    }
  };

  // Pegar siempre como texto plano (sin formato de otra página).
  const alPegar = (e) => {
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    actualizar();
  };

  const contenido = texto.trim();
  const usaNombre = texto.includes(VARIABLE);
  const ejemplo = rookees[0] ? texto.split(VARIABLE).join(rookees[0].nombre) : '';

  const enviar = async () => {
    if (!contenido) { setError('Escribí el mensaje.'); return; }
    if (contenido.length > 4000) { setError('El mensaje es demasiado largo (máximo 4000 caracteres).'); return; }
    setEnviando(true);
    setError('');
    try {
      const res = await fetch(`${API_URL}/chat/empresa/ofertas/${ofertaId}/contactar-varios`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ alumno_ids: rookees.map((r) => r.alumno_id), mensaje: contenido }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const detalle = data && data.detail;
        setError(typeof detalle === 'string' ? detalle : Array.isArray(detalle) ? detalle.map((d) => d.msg).join(' ') : 'No se pudo enviar el mensaje.');
        return;
      }
      setResultado(data);
      if (onEnviado) onEnviado(data);
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  if (resultado) {
    const { enviados = [], no_enviados: noEnviados = [] } = resultado;
    const nombreDe = (n) => n.nombre || (rookees.find((r) => r.alumno_id === n.alumno_id) || {}).nombreCompleto || 'Un rookee';
    return (
      <div className="modal-overlay" onClick={onCerrar}>
        <div className="modal-confirmacion contactar-varios" role="dialog" aria-modal="true" aria-labelledby="contactar-varios-titulo" onClick={(e) => e.stopPropagation()}>
          <h3 id="contactar-varios-titulo">
            {enviados.length === 0 ? 'No se envió el mensaje'
              : enviados.length === 1 ? 'Le escribiste a 1 rookee' : `Les escribiste a ${enviados.length} rookees`}
          </h3>
          <div className="modal-confirmacion-texto">
            {enviados.length > 0 && <p>Las conversaciones están en Mensajes.</p>}
            {noEnviados.length > 0 && (
              <>
                <p>{noEnviados.length === 1 ? 'A este rookee no se le pudo enviar:' : 'A estos rookees no se les pudo enviar:'}</p>
                <ul className="contactar-varios-fallidos">
                  {noEnviados.map((n) => <li key={n.alumno_id}><strong>{nombreDe(n)}</strong>: {n.motivo}</li>)}
                </ul>
              </>
            )}
          </div>
          <div className="modal-confirmacion-acciones">
            <button type="button" className="btn-secundario-outline" onClick={onCerrar}>Cerrar</button>
            {enviados.length > 0 && (
              <button type="button" className="btn-primario" onClick={() => navigate('/panel-empresa?tab=mensajes')}>Ir a Mensajes</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={(e) => { if (!enviando) alTocarFondo(e, !!contenido, onCerrar); }}>
      <div className="modal-confirmacion contactar-varios" role="dialog" aria-modal="true" aria-labelledby="contactar-varios-titulo" onClick={(e) => e.stopPropagation()}>
        <h3 id="contactar-varios-titulo">
          {rookees.length === 1 ? `Escribirle a ${rookees[0].nombreCompleto}` : `Escribirles a ${rookees.length} rookees`}
        </h3>
        {rookees.length > 1 && (
          <p className="contactar-varios-destinatarios">{rookees.map((r) => r.nombreCompleto).join(', ')}</p>
        )}
        {excluidos.length > 0 && (
          <p className="contactar-varios-destinatarios">
            {excluidos.length === 1 ? `${excluidos[0]} no lo va a recibir` : `${excluidos.join(', ')} no lo van a recibir`}: su facultad limitó el acceso de tu empresa.
          </p>
        )}
        <div className="contactar-varios-barra">
          <label htmlFor="contactar-varios-campo" className="contactar-varios-label">Mensaje</label>
          <button
            type="button"
            className="btn-secundario-outline btn-chico"
            onMouseDown={(e) => e.preventDefault()}
            onClick={insertarNombre}
            disabled={enviando}
          >
            + Insertar nombre
          </button>
        </div>
        <div
          id="contactar-varios-campo"
          ref={editorRef}
          className={`contactar-varios-campo${texto === '' ? ' vacio' : ''}`}
          contentEditable={!enviando}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          data-placeholder="Hola, te escribimos por la búsqueda…"
          onInput={actualizar}
          onKeyDown={alTeclear}
          onKeyUp={guardarCursor}
          onMouseUp={guardarCursor}
          onBlur={guardarCursor}
          onPaste={alPegar}
        />
        <p className="contactar-varios-ayuda">
          {usaNombre && ejemplo
            ? <>Así lo va a leer {rookees[0].nombre}: <em>“{ejemplo.trim()}”</em></>
            : 'Con "Insertar nombre", cada rookee lee su propio nombre en ese lugar.'}
        </p>
        {error && <p className="error-message">{error}</p>}
        <div className="modal-confirmacion-acciones">
          <button type="button" className="btn-secundario-outline" onClick={onCerrar} disabled={enviando}>Cancelar</button>
          <button type="button" className="btn-primario" onClick={enviar} disabled={enviando || !contenido}>
            {enviando ? 'Enviando...' : 'Enviar'}
          </button>
        </div>
      </div>
    </div>
  );
}
