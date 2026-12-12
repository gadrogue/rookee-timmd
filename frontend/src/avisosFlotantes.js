import React, { useEffect, useState } from 'react';
import './avisosFlotantes.css';

// Avisos flotantes (2026-11-23, boceto https://claude.ai/artifact/YUTeLnZXEsyqWgAgV4wvKE,
// punto 5). Reemplazan a los alert() del navegador, que frenaban la pantalla:
// salen abajo al centro y se van solos. Se montan una sola vez en App.js
// (<AvisosFlotantes />) y se piden desde cualquier lado:
//
//   avisarOk('Publicaste la búsqueda.', { accion: { texto: 'Ver', onClick } })
//   avisarError('No se pudo guardar el cambio.')
//
// Éxito en el azul oscuro de la marca (nada de verde); error con borde rojo
// claro. Duran 5 s (8 s si tienen un botón o son errores); pasar el mouse los
// deja quietos. Un error para decidir algo (con opciones) no va acá: va en un
// cartel.

const DURACION = 5000;
const DURACION_LARGA = 8000;
const MAXIMO = 3;

let avisos = [];
let siguienteId = 1;
const oyentes = new Set();
const avisar = () => oyentes.forEach((f) => f(avisos));

function quitar(id) {
  avisos = avisos.filter((a) => a.id !== id);
  avisar();
}

function mostrar(texto, tipo, { accion } = {}) {
  if (!texto) return;
  const id = siguienteId++;
  // El mismo texto dos veces seguidas (ej. dos errores de conexión) no se apila.
  avisos = avisos.filter((a) => !(a.texto === texto && a.tipo === tipo));
  avisos = [...avisos, { id, texto: String(texto), tipo, accion }].slice(-MAXIMO);
  avisar();
}

export const avisarOk = (texto, opciones) => mostrar(texto, 'ok', opciones);
export const avisarError = (texto, opciones) => mostrar(texto, 'error', opciones);

function Aviso({ aviso }) {
  const [quieto, setQuieto] = useState(false);
  useEffect(() => {
    if (quieto) return undefined;
    const ms = aviso.accion || aviso.tipo === 'error' ? DURACION_LARGA : DURACION;
    const t = setTimeout(() => quitar(aviso.id), ms);
    return () => clearTimeout(t);
  }, [quieto, aviso]);

  return (
    <div
      className={`aviso-flotante aviso-flotante-${aviso.tipo}`}
      role={aviso.tipo === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setQuieto(true)}
      onMouseLeave={() => setQuieto(false)}
    >
      {aviso.tipo === 'error' && <span className="aviso-flotante-punto" aria-hidden="true" />}
      <span className="aviso-flotante-texto">{aviso.texto}</span>
      {aviso.accion && (
        <button
          type="button"
          className="aviso-flotante-accion"
          onClick={() => { quitar(aviso.id); aviso.accion.onClick(); }}
        >
          {aviso.accion.texto}
        </button>
      )}
      <button type="button" className="aviso-flotante-cerrar" onClick={() => quitar(aviso.id)} aria-label="Cerrar aviso">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  );
}

export function AvisosFlotantes() {
  const [lista, setLista] = useState(avisos);
  useEffect(() => {
    oyentes.add(setLista);
    return () => oyentes.delete(setLista);
  }, []);
  if (!lista.length) return null;
  return (
    <div className="avisos-flotantes">
      {lista.map((a) => <Aviso key={a.id} aviso={a} />)}
    </div>
  );
}
