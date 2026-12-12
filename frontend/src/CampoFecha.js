import React, { useEffect, useRef, useState } from 'react';
import './CampoFecha.css';

// Campo de fecha en dd/mm/aaaa. El <input type="date"> del navegador
// muestra el formato del idioma del navegador (en uno en inglés,
// mm/dd/aaaa), así que se escribe en texto y el calendario queda
// como ayuda opcional. Recibe y devuelve la fecha como "aaaa-mm-dd"
// (lo que espera la API); mientras está incompleta o no existe
// devuelve '' y el campo se marca al salir.

const aTexto = (iso) => {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}/${a}` : '';
};

const aISO = (texto) => {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!partes) return '';
  const [, d, m, a] = partes;
  const fecha = new Date(Number(a), Number(m) - 1, Number(d));
  if (fecha.getFullYear() !== Number(a) || fecha.getMonth() !== Number(m) - 1 || fecha.getDate() !== Number(d)) return '';
  return `${a}-${m}-${d}`;
};

const enmascarar = (crudo) => {
  const digitos = crudo.replace(/\D/g, '').slice(0, 8);
  let texto = digitos.slice(0, 2);
  if (digitos.length > 2) texto += `/${digitos.slice(2, 4)}`;
  if (digitos.length > 4) texto += `/${digitos.slice(4)}`;
  return texto;
};

export default function CampoFecha({ id, name, value, onChange, min, max, className = '', ...resto }) {
  const [texto, setTexto] = useState(aTexto(value));
  const [tocado, setTocado] = useState(false);
  const selectorRef = useRef(null);

  // Si la fecha cambia desde afuera (borrador, CV, "Empezar de cero"),
  // se muestra; si es la misma que ya está escrita, no se pisa lo que
  // la persona está tipeando.
  useEffect(() => {
    if ((value || '') !== aISO(texto)) setTexto(aTexto(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const avisar = (iso) => onChange({ target: { name, value: iso } });

  const cambiar = (e) => {
    const nuevo = enmascarar(e.target.value);
    setTexto(nuevo);
    setTocado(false);
    avisar(aISO(nuevo));
  };

  const abrirCalendario = () => {
    const selector = selectorRef.current;
    if (!selector) return;
    try { selector.showPicker(); } catch { selector.focus(); }
  };

  const invalida = tocado && texto !== '' && !aISO(texto);

  return (
    <div className={`campo-fecha ${className}`.trim()}>
      <div className="campo-fecha-caja">
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        autoComplete="off"
        value={texto}
        onChange={cambiar}
        onBlur={() => setTocado(true)}
        aria-invalid={invalida || undefined}
        className={invalida ? 'campo-con-error' : undefined}
        {...resto}
      />
      <button type="button" className="campo-fecha-calendario" onClick={abrirCalendario} aria-label="Elegir en el calendario" tabIndex={-1}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      </button>
      <input
        ref={selectorRef}
        type="date"
        className="campo-fecha-selector"
        tabIndex={-1}
        aria-hidden="true"
        value={aISO(texto)}
        min={min}
        max={max}
        onChange={(e) => { setTexto(aTexto(e.target.value)); setTocado(false); avisar(e.target.value); }}
      />
      </div>
      {invalida && <p className="campo-error-texto">Revisá la fecha: va como día/mes/año.</p>}
    </div>
  );
}
