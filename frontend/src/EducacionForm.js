import React, { useState } from 'react';
import BuscadorSelect from './BuscadorSelect';
import { NACIONALIDADES_DISPONIBLES } from './data/nacionalidades';
import {
  NIVELES_ESTUDIO_DISPONIBLES, ESTADOS_ESTUDIO_DISPONIBLES, MESES_DISPONIBLES, ANIOS_DISPONIBLES,
  ENTRADA_EDUCACION_VACIA,
} from './data/experiencia';

const LARGO_MAXIMO_DESCRIPCION = 1000;

// Entradas repetibles de "Educación" en "Editar perfil" (2026-08-18,
// pedido de Gonzalo — ver claude/diseno-cv-automatico.md, sección de
// entradas estructuradas). Reemplaza al viejo textarea único de
// `educacion` (colegio, cursos, posgrados, carreras previas...) — esto es
// EDUCACIÓN COMPLEMENTARIA, no reemplaza los campos de la carrera
// principal en curso (universidad/carrera/promedio, más arriba en el
// formulario). Mismo patrón de tarjetas reordenables que
// ExperienciaLaboralForm.js.
export default function EducacionForm({ entradas, onChange }) {
  const [arrastrando, setArrastrando] = useState(null);

  const actualizar = (idx, campo, valor) => {
    onChange(entradas.map((e, i) => (i === idx ? { ...e, [campo]: valor } : e)));
  };

  const agregar = () => onChange([...entradas, { ...ENTRADA_EDUCACION_VACIA }]);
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
            <strong>Educación {idx + 1}</strong>
            <div className="entrada-card-acciones">
              <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0} aria-label="Subir"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-up" /></svg></button>
              <button type="button" onClick={() => mover(idx, 1)} disabled={idx === entradas.length - 1} aria-label="Bajar"><svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-arrow-down" /></svg></button>
              <button type="button" className="entrada-card-eliminar" onClick={() => eliminar(idx)}>Eliminar</button>
            </div>
          </div>

          <div className="entrada-card-campos">
            <div className="form-group">
              <label>Título *</label>
              <input type="text" value={entrada.titulo} onChange={(e) => actualizar(idx, 'titulo', e.target.value)} placeholder="ej: Curso de Python en Coderhouse" />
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
              <label>Institución</label>
              <input type="text" value={entrada.institucion} onChange={(e) => actualizar(idx, 'institucion', e.target.value)} placeholder="ej: Coderhouse" />
            </div>
            <div className="form-group">
              <label>Área de estudio</label>
              <input type="text" value={entrada.area_estudio} onChange={(e) => actualizar(idx, 'area_estudio', e.target.value)} placeholder="ej: Programación" />
            </div>
            <div className="form-group">
              <label>Nivel de estudio</label>
              <select value={entrada.nivel_estudio} onChange={(e) => actualizar(idx, 'nivel_estudio', e.target.value)}>
                <option value="">Sin especificar</option>
                {NIVELES_ESTUDIO_DISPONIBLES.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Estado de estudio</label>
              <select value={entrada.estado_estudio} onChange={(e) => actualizar(idx, 'estado_estudio', e.target.value)}>
                <option value="">Sin especificar</option>
                {ESTADOS_ESTUDIO_DISPONIBLES.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
              </select>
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
                <label>Año de finalización (o previsto)</label>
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
Actualmente asisto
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
      <button type="button" className="entrada-agregar-btn" onClick={agregar}>+ Agregar educación</button>
    </div>
  );
}
