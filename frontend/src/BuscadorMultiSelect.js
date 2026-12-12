import React, { useState } from 'react';
import { abreviarCABA } from './ubicacion';

// Variante multi-selección de BuscadorSelect.js (2026-08-14, pedido de
// Gonzalo: aplicar el mismo dropdown con buscador a "Carreras
// aceptadas"/"Universidades aceptadas", que son de selección múltiple —
// hoy un <select multiple>, tipo lista con Ctrl+Click).
//
// Uso típico:
//   <BuscadorMultiSelect
//     opciones={CARRERAS_DISPONIBLES}
//     valores={datos.carreras_aceptadas}
//     onChange={(nuevaLista) => onCarrerasChange(nuevaLista)}
//     placeholder="Buscar carrera..."
//   />
//
// Diferencias a propósito respecto de BuscadorSelect.js (pedido explícito
// de Gonzalo):
// - Las opciones elegidas se muestran arriba, como chips con una "✕" al
//   lado para sacarlas si se tocaron por error.
// - Elegir una opción de la lista NO la saca de la lista ni cierra el
//   panel — se puede seguir buscando y sumando más. La opción elegida
//   queda marcada en la lista (negrita + fondo celeste, mismo tono
//   `--primary-light` que ya usa el resto del proyecto para "seleccionado"),
//   para que se vea de un vistazo qué ya está tildado sin tener que mirar
//   los chips de arriba. Tocarla de nuevo en la lista la saca (toggle),
//   igual que un checkbox.
// - Enter en la opción resaltada por teclado hace el mismo toggle.
// - (2026-08-14, pedido de Gonzalo, feedback estético sobre "Publicar
//   Oferta") El buscador ya NO vive detrás de un botón colapsable ("N
//   seleccionada(s) — agregar más..."): el input y la lista de opciones
//   quedan siempre visibles directamente, con los chips de lo ya elegido
//   arriba.
//
// No implementa validación HTML5 `required`/"al menos una" — los
// formularios que lo usan validan a mano en su `handleSubmit`, mismo
// criterio que el resto de los grupos de selección múltiple de este
// proyecto (franjas horarias, modalidades de trabajo).
//
// `formatearChip(valor)` (opcional, 2026-09-20): permite mostrar un nombre
// abreviado en los chips de lo ya elegido (el nombre completo queda en el
// tooltip); la lista de opciones sigue mostrando el nombre completo.
export default function BuscadorMultiSelect({
  opciones, valores, onChange, placeholder = 'Buscar...', id,
  formatearChip,
}) {
  const [busqueda, setBusqueda] = useState('');
  const [indiceActivo, setIndiceActivo] = useState(0);
  // Colapsado por default (auditoría 2026-08-27, pedido de Gonzalo): antes
  // el listbox completo quedaba siempre expandido (decisión previa del
  // 2026-08-14, ver comentario de arriba). Ahora solo se muestra la lista
  // de opciones al hacer foco en el input o al escribir — los chips ya
  // elegidos siguen visibles siempre. El timeout en onBlur es a propósito:
  // deja tiempo a que el onClick de una opción de la lista se dispare antes
  // de que el blur la desmonte del DOM.
  const [enfocado, setEnfocado] = useState(false);
  const mostrarLista = enfocado || busqueda.length > 0;

  const valoresSeleccionados = valores || [];

  const normalizar = (s) =>
    (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const opcionesOrdenadas = [...opciones].sort((a, b) => a.localeCompare(b, 'es'));
  const opcionesFiltradas = busqueda
    ? opcionesOrdenadas.filter((o) => normalizar(o).includes(normalizar(busqueda)) || normalizar(abreviarCABA(o)).includes(normalizar(busqueda)))
    : opcionesOrdenadas;

  const toggleOpcion = (opcion) => {
    if (valoresSeleccionados.includes(opcion)) {
      onChange(valoresSeleccionados.filter((v) => v !== opcion));
    } else {
      onChange([...valoresSeleccionados, opcion]);
    }
  };

  const quitarChip = (opcion) => {
    onChange(valoresSeleccionados.filter((v) => v !== opcion));
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndiceActivo((i) => Math.min(i + 1, opcionesFiltradas.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndiceActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (opcionesFiltradas[indiceActivo]) toggleOpcion(opcionesFiltradas[indiceActivo]);
    }
  };

  return (
    <div className="buscador-select buscador-multi-select buscador-multi-select-siempre-abierto">
      {valoresSeleccionados.length > 0 && (
        <div className="buscador-multi-chips">
          {valoresSeleccionados.map((v) => (
            <span key={v} className="buscador-multi-chip" title={v}>
              {formatearChip ? formatearChip(v) : abreviarCABA(v)}
              <span
                className="buscador-multi-chip-quitar"
                role="button"
                aria-label={`Sacar ${v}`}
                onClick={() => quitarChip(v)}
              >
                <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-x" /></svg>
              </span>
            </span>
          ))}
        </div>
      )}
      <div className="buscador-select-panel buscador-select-panel-fijo">
        <input
          id={id}
          type="text"
          className={`buscador-select-buscador${mostrarLista ? ' buscador-select-buscador-con-lista' : ''}`}
          placeholder={placeholder}
          value={busqueda}
          onFocus={() => setEnfocado(true)}
          onBlur={() => setTimeout(() => setEnfocado(false), 150)}
          onChange={(e) => {
            setBusqueda(e.target.value);
            setIndiceActivo(0);
          }}
          onKeyDown={onKeyDown}
        />
        {mostrarLista && (
          <ul className="buscador-select-lista">
            {opcionesFiltradas.length === 0 ? (
              <li className="buscador-select-sin-resultados">Sin resultados</li>
            ) : (
              opcionesFiltradas.map((o, i) => {
                const elegida = valoresSeleccionados.includes(o);
                return (
                  <li
                    key={o}
                    className={`buscador-select-opcion buscador-multi-opcion ${i === indiceActivo ? 'activa' : ''} ${elegida ? 'seleccionada' : ''}`}
                    onMouseEnter={() => setIndiceActivo(i)}
                    onClick={() => toggleOpcion(o)}
                  >
                    <span className="buscador-multi-check">{elegida ? <svg className="icon-inline" style={{ margin: 0 }} aria-hidden="true"><use href="#i-check" /></svg> : ''}</span>
                    {abreviarCABA(o)}
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
