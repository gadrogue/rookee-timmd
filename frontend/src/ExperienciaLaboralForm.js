import React, { useState } from 'react';
import BuscadorSelect from './BuscadorSelect';
import { NACIONALIDADES_DISPONIBLES } from './data/nacionalidades';
import { AREAS_DISPONIBLES } from './data/areas';
import { INDUSTRIAS_DISPONIBLES } from './data/industrias';
import {
  JERARQUIAS_DISPONIBLES, MESES_DISPONIBLES, ANIOS_DISPONIBLES, ENTRADA_EXPERIENCIA_VACIA,
} from './data/experiencia';

const LARGO_MAXIMO_DESCRIPCION = 1000;

// Entradas repetibles de "Experiencia laboral" en "Editar perfil"
// (2026-08-18, pedido de Gonzalo — ver claude/diseno-cv-automatico.md,
// sección de entradas estructuradas). Reemplaza al viejo textarea único
// de experiencia_laboral: una tarjeta por puesto, con el mismo layout que
// las capturas de referencia que pasó Gonzalo (puesto, jerarquía, empresa,
// país/industria/área/subárea, fechas con "actualmente trabajo acá",
// descripción). El orden de la lista lo controla el alumno a mano — se
// puede reordenar arrastrando la tarjeta (dragHandle) o con los botones
// ↑/↓, nunca se ordena solo por fecha (decisión explícita de Gonzalo).
//
// `entradas`/`onChange(nuevaLista)`: mismo patrón "controlado desde afuera"
// que BuscadorSelect — PanelAlumno.js es dueño del array completo en
// formPerfil.experiencias_laborales.
export default function ExperienciaLaboralForm({ entradas, onChange }) {
  const [arrastrando, setArrastrando] = useState(null);

  const actualizar = (idx, campo, valor) => {
    onChange(entradas.map((e, i) => (i === idx ? { ...e, [campo]: valor } : e)));
  };

  const agregar = () => onChange([...entradas, { ...ENTRADA_EXPERIENCIA_VACIA }]);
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
              <label>Nombre del puesto / Título *</label>
              <input type="text" value={entrada.puesto} onChange={(e) => actualizar(idx, 'puesto', e.target.value)} placeholder="ej: Analista Jr. de Marketing" />
            </div>
            <div className="form-group">
              <label>Jerarquía</label>
              <select value={entrada.jerarquia} onChange={(e) => actualizar(idx, 'jerarquia', e.target.value)}>
                <option value="">Sin especificar</option>
                {JERARQUIAS_DISPONIBLES.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Nombre de empresa / negocio *</label>
              <input type="text" value={entrada.empresa} onChange={(e) => actualizar(idx, 'empresa', e.target.value)} placeholder="ej: Acme S.A." />
            </div>
            <div className="form-group">
              <label>País</label>
              <BuscadorSelect
                opciones={NACIONALIDADES_DISPONIBLES}
                valor={entrada.pais}
                onChange={(v) => actualizar(idx, 'pais', v)}
                placeholder="Buscar país..."
                permitirVacio
              />
            </div>
            <div className="form-group">
              <label>Tipo de industria</label>
              <BuscadorSelect
                opciones={INDUSTRIAS_DISPONIBLES}
                valor={entrada.industria}
                onChange={(v) => actualizar(idx, 'industria', v)}
                placeholder="Buscar industria..."
                permitirVacio
              />
            </div>
            <div className="form-group">
              <label>Área de trabajo</label>
              <BuscadorSelect
                opciones={AREAS_DISPONIBLES}
                valor={entrada.area}
                onChange={(v) => actualizar(idx, 'area', v)}
                placeholder="Buscar área..."
                permitirVacio
              />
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
Actualmente trabajo acá
              </label>
            </div>

            <div className="form-group entrada-card-descripcion">
              <label>Descripción</label>
              <textarea
                value={entrada.descripcion}
                onChange={(e) => actualizar(idx, 'descripcion', e.target.value.slice(0, LARGO_MAXIMO_DESCRIPCION))}
                placeholder="Contá brevemente qué hacías en este puesto"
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
