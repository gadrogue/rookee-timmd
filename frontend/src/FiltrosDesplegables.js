import React, { useState } from 'react';
import { useCierreDesplegable } from './cierreDesplegable';
import { Plegable } from './Animado';

// Piezas comunes de "Filtros" del rookee y de la empresa (2026-11-09). Los campos son filas con flechita, separadas por una línea;
// las opciones de un campo se abren debajo, en un bloque hundido y con
// casillas, así no se confunden con los campos.

// Desplegable de la barra de filtros: 'filtros' | 'orden' | null. Uno solo a
// la vez; se cierra al tocar fuera de un .orden-dropdown, con Escape o al
// scrollear.
export function useDesplegable() {
  const [abierto, setAbierto] = useState(null);
  useCierreDesplegable(abierto, () => setAbierto(null), '.orden-dropdown');
  const alternar = (nombre) => setAbierto((actual) => (actual === nombre ? null : nombre));
  return [abierto, alternar, setAbierto];
}

const normalizar = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Opciones de un campo. `opciones`: [{ value, label }]. Con `unica`, se elige
// una sola (círculo); si no, varias (casilla). Con más de 8, suma un buscador.
export function OpcionesFiltro({ opciones, valores, onAlternar, unica = false }) {
  const [busqueda, setBusqueda] = useState('');
  if (opciones.length === 0) return <p className="filtros-sin-opciones">No hay opciones para filtrar todavía.</p>;
  const texto = normalizar(busqueda.trim());
  const visibles = texto ? opciones.filter((o) => normalizar(`${o.label} ${o.value}`).includes(texto)) : opciones;
  return (
    <>
      {opciones.length > 8 && (
        <input className="filtros-campo filtros-buscador" type="text" placeholder="Buscar..." aria-label="Buscar opción" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      )}
      <div className="filtros-opciones-lista">
        {visibles.map((o) => {
          const elegido = valores.includes(o.value);
          return (
            <button key={o.value} type="button" className={`filtros-opcion ${elegido ? 'elegida' : ''}`} aria-pressed={elegido} onClick={() => onAlternar(o.value)}>
              <span className={`filtros-marca ${unica ? 'filtros-marca-unica' : ''}`} aria-hidden="true">
                {elegido && !unica && <svg className="icon-inline icon-inline-standalone"><use href="#i-check" /></svg>}
              </span>
              <span>{o.label}</span>
            </button>
          );
        })}
        {visibles.length === 0 && <p className="filtros-sin-opciones">Sin resultados.</p>}
      </div>
    </>
  );
}

// Lista de campos, uno abierto por vez. Cada campo:
// { clave, titulo, contenido: () => nodo, elegidos?, resumen?, bloqueado?, grupo? }
// `elegidos` muestra un numerito; `resumen`, lo elegido en texto ("Remoto, Híbrido").
// `grupo` pone un subtítulo cuando cambia respecto del campo anterior.
export function CamposDesplegables({ campos, className = '' }) {
  const [abierto, setAbierto] = useState(null);
  return (
    <ul className={`filtros-campos ${className}`}>
      {campos.map((c, i) => {
        const esAbierto = abierto === c.clave;
        const nuevoGrupo = c.grupo && c.grupo !== campos[i - 1]?.grupo;
        return (
          <React.Fragment key={c.clave}>
            {nuevoGrupo && <li className="filtros-grupo">{c.grupo}</li>}
            <li className={`filtros-campo-item ${esAbierto ? 'abierto' : ''}`}>
              <button
                type="button"
                className={`filtros-campo-fila${c.bloqueado ? ' bloque-premium-bloqueado' : ''}`}
                aria-expanded={esAbierto}
                disabled={c.bloqueado}
                title={c.bloqueado ? 'Solo en búsquedas pagas' : undefined}
                onClick={() => setAbierto(esAbierto ? null : c.clave)}
              >
                <span className="filtros-campo-titulo">
                  {c.bloqueado && <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>}
                  {c.titulo}
                  {c.elegidos > 0 && <span className="filtros-cuenta">{c.elegidos}</span>}
                </span>
                {c.resumen !== undefined && (
                  <span className={`filtros-campo-resumen ${c.resumen ? 'con-valor' : ''}`}>{c.resumen || 'Cualquiera'}</span>
                )}
                <svg className="filtros-campo-flecha" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
              <Plegable abierto={esAbierto} interiorClassName="filtros-opciones">{c.contenido()}</Plegable>
            </li>
          </React.Fragment>
        );
      })}
    </ul>
  );
}
