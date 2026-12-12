import React, { useState } from 'react';
import { MESES_DISPONIBLES, ANIOS_DISPONIBLES, ENTRADA_OTRA_EXPERIENCIA_VACIA } from './data/experiencia';

const LARGO_MAXIMO_DESCRIPCION = 1000;

// Entradas repetibles de "Otras experiencias" (viajes, voluntariados, etc.)
// en "Editar perfil" y en el registro (2026-08-18, pedido de Gonzalo — ver
// claude/diseno-cv-automatico.md, sección de entradas estructuradas). A
// pedido explícito de Gonzalo es la más simple de las tres: solo
// título/nombre, fechas de inicio y fin, y una descripción a desarrollar —
// sin jerarquía/país/industria/área como ExperienciaLaboralForm.js.
// "Actual" (2026-09-18, pedido de Gonzalo: "una cajita que diga 'actual',
// la cual en caso de seleccionarla desaparece la fecha de fin") se agregó
// después — mismo campo/comportamiento que "actualmente" en
// ExperienciaLaboralForm.js/EducacionForm.js, con label propio ("Actual" en
// vez de "Actualmente trabajo acá"/"Actualmente asisto", que no aplican
// acá). Mismo patrón de tarjetas reordenables (drag & drop + botones ↑/↓).
export default function OtraExperienciaForm({ entradas, onChange }) {
  const [arrastrando, setArrastrando] = useState(null);

  const actualizar = (idx, campo, valor) => {
    onChange(entradas.map((e, i) => (i === idx ? { ...e, [campo]: valor } : e)));
  };

  const agregar = () => onChange([...entradas, { ...ENTRADA_OTRA_EXPERIENCIA_VACIA }]);
  const eliminar = (idx) => onChange(entradas.filter((_, i) => i !== idx));

  const mover = (idx, delta) => {
    const destino = idx + delta;
    if (destino < 0 || destino >= entradas.length) return;
    const nuevas = [...entradas];
    [nuevas[idx], nuevas[destino]] = [nuevas[destino], nuevas[idx]];
    onChange(nuevas);
  };

  const onDrop = (idx) => (e) => {
    e.preventDefault();
    if (arrastrando === null || arrastrando === idx) return;
    const nuevas = [...entradas];
    const [movida] = nuevas.splice(arrastrando, 1);
    nuevas.splice(idx, 0, movida);
    onChange(nuevas);
    setArrastrando(null);
  };

  return (
    <div className="entradas-lista">
      {entradas.map((entrada, idx) => (
        <div
          key={idx}
          className={`entrada-card ${arrastrando === idx ? 'arrastrando' : ''}`}
          draggable
          onDragStart={() => setArrastrando(idx)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop(idx)}
          onDragEnd={() => setArrastrando(null)}
        >
          <div className="entrada-card-header">
            <span className="entrada-card-drag" title="Arrastrá para reordenar">⠿</span>
            <strong>Experiencia {idx + 1}</strong>
            <div className="entrada-card-acciones">
              <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0} aria-label="Subir"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-up" /></svg></button>
              <button type="button" onClick={() => mover(idx, 1)} disabled={idx === entradas.length - 1} aria-label="Bajar"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-down" /></svg></button>
              <button type="button" className="entrada-card-eliminar" onClick={() => eliminar(idx)}>Eliminar</button>
            </div>
          </div>

          <div className="entrada-card-campos">
            <div className="form-group">
              <label>Título / Nombre *</label>
              <input type="text" value={entrada.titulo} onChange={(e) => actualizar(idx, 'titulo', e.target.value)} placeholder="ej: Voluntariado en ONG ambiental" />
            </div>

            <div className="form-group entrada-card-fecha">
              <label>Fecha de inicio</label>
              <div className="entrada-card-fecha-selects">
                <select value={entrada.mes_inicio} onChange={(e) => actualizar(idx, 'mes_inicio', e.target.value)}>
                  <option value="">Mes</option>
                  {MESES_DISPONIBLES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <select value={entrada.anio_inicio} onChange={(e) => actualizar(idx, 'anio_inicio', e.target.value)}>
                  <option value="">Año</option>
                  {ANIOS_DISPONIBLES.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
            </div>

            {!entrada.actualmente && (
              <div className="form-group entrada-card-fecha">
                <label>Fecha de finalización</label>
                <div className="entrada-card-fecha-selects">
                  <select value={entrada.mes_fin} onChange={(e) => actualizar(idx, 'mes_fin', e.target.value)}>
                    <option value="">Mes</option>
                    {MESES_DISPONIBLES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                  <select value={entrada.anio_fin} onChange={(e) => actualizar(idx, 'anio_fin', e.target.value)}>
                    <option value="">Año</option>
                    {ANIOS_DISPONIBLES.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div className="form-group entrada-card-checkbox">
              <label className="checkbox-option">
                <input
                  type="checkbox"
                  checked={entrada.actualmente}
                  onChange={(e) => actualizar(idx, 'actualmente', e.target.checked)}
                />
Actual
              </label>
            </div>

            <div className="form-group entrada-card-descripcion">
              <label>Descripción</label>
              <textarea
                value={entrada.descripcion}
                onChange={(e) => actualizar(idx, 'descripcion', e.target.value.slice(0, LARGO_MAXIMO_DESCRIPCION))}
                placeholder="Contá brevemente de qué se trató"
                rows={3}
                maxLength={LARGO_MAXIMO_DESCRIPCION}
                className="textarea-autoajustable"
                ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } }}
              />
              <p className="entrada-card-contador">{(entrada.descripcion || '').length}/{LARGO_MAXIMO_DESCRIPCION}</p>
            </div>
          </div>
        </div>
      ))}
      <button type="button" className="entrada-agregar-btn" onClick={agregar}>+ Agregar experiencia</button>
    </div>
  );
}
