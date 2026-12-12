// Preguntas propias al aplicar (Ronda 94, 2026-11-21; reglas en
// app/services/preguntas.py). La empresa suma hasta 3 preguntas a una
// búsqueda: Sí/No, con una respuesta esperada opcional, o texto corto. El
// rookee las contesta todas al aplicar; si no da la respuesta esperada aplica
// igual y la empresa lo ve marcado ("No cumple: …"). La respuesta esperada
// nunca le llega al rookee ni a la facultad.
import React from 'react';
import { Pastillas } from './CamposBusqueda';
import './PreguntasAplicar.css';

export const MAX_PREGUNTAS = 3;
export const LARGO_PREGUNTA = 200;
export const LARGO_RESPUESTA = 500;

const TIPOS = [
  { value: 'si_no', label: 'Sí / No' },
  { value: 'texto', label: 'Respuesta corta' },
];
const ESPERADAS = [
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
  { value: '', label: 'Cualquiera' },
];
const SI_NO = [
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
];

let siguienteClave = 0;
const nuevaPregunta = () => ({ _k: `n${siguienteClave++}`, texto: '', tipo: 'si_no', esperada: '' });

// Para el payload: sin la clave local de React.
export const preguntasParaGuardar = (lista) =>
  (lista || []).map(({ id, texto, tipo, esperada }) => ({
    ...(id ? { id } : {}), texto: (texto || '').trim(), tipo, esperada: tipo === 'si_no' ? (esperada || null) : null,
  }));

// Desde una búsqueda guardada. `sinIds` para "Publicar una parecida": son
// preguntas nuevas de otra búsqueda.
export const preguntasDesdeOferta = (o, sinIds = false) =>
  (o?.preguntas_aplicar || []).map((p) => ({
    _k: `g${siguienteClave++}`, ...(sinIds ? {} : { id: p.id }),
    texto: p.texto || '', tipo: p.tipo || 'si_no', esperada: p.esperada || '',
  }));

export const errorPreguntas = (lista) =>
  (lista || []).some((p) => !(p.texto || '').trim()) ? 'Completá el texto de cada pregunta o sacala.' : '';

// --- Empresa: armar las preguntas ------------------------------------------

export function EditorPreguntas({ preguntas, onChange }) {
  const lista = preguntas || [];
  const cambiar = (i, cambios) => onChange(lista.map((p, j) => (j === i ? { ...p, ...cambios } : p)));
  const sacar = (i) => onChange(lista.filter((_, j) => j !== i));
  return (
    <div className="pa-editor">
      {lista.map((p, i) => (
        <div className="pa-pregunta" key={p.id || p._k}>
          <div className="pa-pregunta-cab">
            <input
              type="text"
              className="pa-pregunta-texto"
              value={p.texto}
              maxLength={LARGO_PREGUNTA}
              placeholder={p.tipo === 'si_no' ? 'Ej.: ¿Podés empezar en marzo?' : 'Ej.: ¿Qué herramientas de análisis de datos usaste?'}
              aria-label={`Pregunta ${i + 1}`}
              onChange={(e) => cambiar(i, { texto: e.target.value })}
            />
            <button type="button" className="pa-sacar" aria-label={`Sacar la pregunta ${i + 1}`} title="Sacar la pregunta" onClick={() => sacar(i)}>×</button>
          </div>
          <div className="pa-pregunta-opciones">
            <Pastillas opciones={TIPOS} valor={p.tipo} onElegir={(v) => cambiar(i, { tipo: v, esperada: v === 'si_no' ? p.esperada : '' })} etiqueta="Tipo de respuesta" />
            {p.tipo === 'si_no' && (
              <span className="pa-esperada">
                <span className="pa-esperada-rotulo">Respuesta esperada</span>
                <Pastillas opciones={ESPERADAS} valor={p.esperada || ''} onElegir={(v) => cambiar(i, { esperada: v })} etiqueta="Respuesta esperada" />
              </span>
            )}
          </div>
        </div>
      ))}
      {lista.length < MAX_PREGUNTAS && (
        <button type="button" className="link-btn pa-agregar" onClick={() => onChange([...lista, nuevaPregunta()])}>
          + Agregar una pregunta
        </button>
      )}
    </div>
  );
}

// --- Rookee: contestarlas al aplicar ---------------------------------------

export const faltanRespuestas = (preguntas, respuestas) =>
  (preguntas || []).some((p) => !((respuestas || {})[p.id] || '').trim());

export function ResponderPreguntas({ preguntas, respuestas, onChange, titulo = 'Preguntas de la empresa' }) {
  if (!preguntas || preguntas.length === 0) return null;
  const valores = respuestas || {};
  const poner = (id, valor) => onChange({ ...valores, [id]: valor });
  return (
    <fieldset className="pa-responder">
      {titulo ? <legend>{titulo}</legend> : null}
      {preguntas.map((p) => (
        <div className="pa-responder-item" key={p.id}>
          <p className="pa-responder-texto" id={`pa-${p.id}`}>{p.texto}</p>
          {p.tipo === 'si_no' ? (
            <Pastillas opciones={SI_NO} valor={valores[p.id] || ''} onElegir={(v) => poner(p.id, v)} etiqueta={p.texto} />
          ) : (
            <textarea
              rows={2}
              maxLength={LARGO_RESPUESTA}
              value={valores[p.id] || ''}
              aria-labelledby={`pa-${p.id}`}
              onChange={(e) => poner(p.id, e.target.value)}
            />
          )}
        </div>
      ))}
    </fieldset>
  );
}

// --- Empresa y facultad: ver lo que contestó --------------------------------

const textoValor = (r) => {
  if (r.valor == null) return null;
  if (r.tipo === 'si_no') return r.valor === 'si' ? 'Sí' : 'No';
  return r.valor;
};

// `respuestas` = lista de {texto, tipo, valor, esperada?, cumple?} del backend.
export function RespuestasRookee({ respuestas, className = '', sinRespuesta = 'Aplicó antes de que sumaras esta pregunta.' }) {
  if (!respuestas || respuestas.length === 0) return null;
  return (
    <dl className={`pa-respuestas ${className}`}>
      {respuestas.map((r, i) => (
        <div className={`pa-respuesta${r.cumple === false ? ' pa-no-cumple' : ''}`} key={i}>
          <dt>{r.texto}</dt>
          <dd>
            {textoValor(r) ?? <span className="pa-sin-respuesta">{sinRespuesta}</span>}
            {r.cumple === false && <span className="pa-marca"> · No es la respuesta que esperabas</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
