import React, { useEffect, useRef, useState } from 'react';
import { abreviarCABA } from './ubicacion';

// Select desplegable con buscador arriba de la lista (2026-08-13, pedido de
// Gonzalo: que los campos con listas largas —provincia, carrera,
// universidad, nacionalidad, industria de la empresa, área de la oferta—
// se puedan buscar en vez de scrollear un <select> nativo a mano).
// Reemplaza a esos <select> puntuales; el resto del formulario sigue igual.
//
// Uso típico (mismo patrón `handleChange({target:{name,value}})` que ya usa
// el resto de los formularios de este proyecto, así no hace falta reescribir
// los handlers existentes):
//   <BuscadorSelect
//     opciones={PROVINCIAS}
//     valor={form.provincia}
//     onChange={(v) => handleChange({ target: { name: 'provincia', value: v } })}
//     placeholder="Buscar provincia..."
//   />
//
// - Ordena `opciones` alfabéticamente (localeCompare 'es') antes de
//   mostrarlas, sin mutar el array original.
// - El buscador filtra en vivo, sin distinguir mayúsculas ni acentos
//   ("cordoba" encuentra "Córdoba").
// - Flechas arriba/abajo navegan entre los resultados filtrados, Enter
//   confirma el resaltado, Escape cierra sin cambiar nada.
// - `opcionExtra` (ej. "Otra") queda siempre fijada al final de la lista,
//   sin importar el orden alfabético ni el filtro — mismo criterio que ya
//   usaban los <select> nativos que reemplaza.
// - `permitirVacio`: si el campo es opcional, muestra una "✕" para volver a
//   dejarlo sin elegir nada.
//
// No implementa validación HTML5 `required` (a diferencia de un <select>
// nativo) — los formularios que lo usan ya validan a mano en su
// `handleSubmit` los campos que son obligatorios (mismo criterio que ya
// usa este proyecto para los grupos de checkboxes de franjas/modalidades,
// que tampoco pueden usar `required` nativo).
export default function BuscadorSelect({
  opciones, valor, onChange, placeholder = 'Buscar...', id, opcionExtra, permitirVacio = false,
}) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [indiceActivo, setIndiceActivo] = useState(0);
  const contenedorRef = useRef(null);
  const inputRef = useRef(null);

  const normalizar = (s) =>
    (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const opcionesOrdenadas = [...opciones].sort((a, b) => a.localeCompare(b, 'es'));
  const opcionesFiltradas = busqueda
    ? opcionesOrdenadas.filter((o) => normalizar(o).includes(normalizar(busqueda)) || normalizar(abreviarCABA(o)).includes(normalizar(busqueda)))
    : opcionesOrdenadas;
  const opcionesVisibles = opcionExtra ? [...opcionesFiltradas, opcionExtra] : opcionesFiltradas;

  useEffect(() => {
    if (!abierto) return undefined;
    const cerrarSiEsAfuera = (e) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', cerrarSiEsAfuera);
    return () => document.removeEventListener('mousedown', cerrarSiEsAfuera);
  }, [abierto]);

  const abrir = () => {
    setAbierto(true);
    setBusqueda('');
    setIndiceActivo(0);
    setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
  };

  const elegir = (opcion) => {
    onChange(opcion);
    setAbierto(false);
    setBusqueda('');
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndiceActivo((i) => Math.min(i + 1, opcionesVisibles.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndiceActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (opcionesVisibles[indiceActivo]) elegir(opcionesVisibles[indiceActivo]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setAbierto(false);
    }
  };

  return (
    <div className="buscador-select" ref={contenedorRef}>
      <button
        type="button"
        id={id}
        className="buscador-select-boton"
        onClick={() => (abierto ? setAbierto(false) : abrir())}
      >
        <span className={valor ? 'buscador-select-valor' : 'buscador-select-placeholder'}>
          {abreviarCABA(valor) || placeholder}
        </span>
        {permitirVacio && valor && (
          <span
            className="buscador-select-limpiar"
            role="button"
            aria-label="Limpiar selección"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
          >
            <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-x" /></svg>
          </span>
        )}
        <span className="buscador-select-flecha">{abierto ? '▲' : '▼'}</span>
      </button>
      {abierto && (
        <div className="buscador-select-panel">
          <input
            ref={inputRef}
            type="text"
            className="buscador-select-buscador buscador-select-buscador-con-lista"
            placeholder={placeholder}
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setIndiceActivo(0);
            }}
            onKeyDown={onKeyDown}
          />
          <ul className="buscador-select-lista">
            {opcionesVisibles.length === 0 ? (
              <li className="buscador-select-sin-resultados">Sin resultados</li>
            ) : (
              opcionesVisibles.map((o, i) => (
                <li
                  key={o}
                  className={`buscador-select-opcion ${i === indiceActivo ? 'activa' : ''} ${o === valor ? 'seleccionada' : ''}`}
                  onMouseEnter={() => setIndiceActivo(i)}
                  onClick={() => elegir(o)}
                >
                  {abreviarCABA(o)}
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
