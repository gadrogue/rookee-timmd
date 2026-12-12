import React from 'react';
import { JERARQUIAS_DISPONIBLES, ESTADOS_ESTUDIO_DISPONIBLES, NIVELES_IDIOMA_DISPONIBLES } from './data/experiencia';

// Encabezado corto para la vista de solo lectura del perfil (no la edición
// — ver ExperienciaLaboralForm.js/etc. para las tarjetas editables). Mismo
// criterio que _encabezado_experiencia/etc. en app/services/cv_generador.py
// del backend (duplicado a propósito: uno arma texto plano para el CV, este
// arma JSX para la pantalla — no vale la pena compartir código entre Python
// y JS acá).
const _MESES_ABREV = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const _fechaCorta = (mes, anio) => (anio ? `${_MESES_ABREV[mes] || ''} ${anio}`.trim() : '');
const _rangoFechasTexto = (mesInicio, anioInicio, mesFin, anioFin, actualmente, textoActualmente = 'Actualidad') => {
  const inicio = _fechaCorta(mesInicio, anioInicio);
  const fin = actualmente ? textoActualmente : _fechaCorta(mesFin, anioFin);
  if (inicio && fin) return `${inicio} – ${fin}`;
  return inicio || fin || '';
};
const _etiquetaJerarquia = (v) => (JERARQUIAS_DISPONIBLES.find((j) => j.value === v) || {}).label;
const _etiquetaEstadoEstudio = (v) => (ESTADOS_ESTUDIO_DISPONIBLES.find((e) => e.value === v) || {}).label;
const _etiquetaNivelIdioma = (v) => (NIVELES_IDIOMA_DISPONIBLES.find((n) => n.value === v) || {}).label;

export default function ResumenEntradas({ entradas, tipo }) {
  if (!entradas || entradas.length === 0) return <p className="resumen-entrada-vacio">—</p>;
  // "idioma"/"habilidad" (2026-08-19) son entradas sin fechas ni
  // descripción — se listan aparte, más livianas que el resto (que sí usan
  // encabezado + rango de fechas + descripción opcional).
  if (tipo === 'idioma') {
    // Chips como los de habilidades (2026-09-19, pedido de Gonzalo): el idioma
    // en negrita y el nivel sin negrita, los dos dentro del mismo chip.
    return (
      <div className="resumen-habilidades-lista">
        {entradas.map((e, i) => (
          <span key={i} className="resumen-habilidad-chip">
            <strong>{e.idioma}</strong>{_etiquetaNivelIdioma(e.nivel) ? ` — ${_etiquetaNivelIdioma(e.nivel)}` : ''}
          </span>
        ))}
      </div>
    );
  }
  if (tipo === 'habilidad') {
    // Chips en fila con wrap (auditoría 2026-08-27, punto 7) — antes era
    // una lista vertical de texto que se confundía con links.
    return (
      <div className="resumen-habilidades-lista">
        {entradas.map((e, i) => (
          <span key={i} className="resumen-habilidad-chip">{e.habilidad}</span>
        ))}
      </div>
    );
  }
  if (tipo === 'hobby') {
    // "Hobbies" (2026-09-18): solo título + descripción, sin fechas — a
    // diferencia de "otra" (más abajo), que sí las tiene.
    return (
      <div className="resumen-entradas">
        {entradas.map((e, i) => (
          <div key={i} className="resumen-entrada-item">
            <p className="resumen-entrada-encabezado"><strong>{e.titulo}</strong></p>
            {e.descripcion && <p className="resumen-entrada-descripcion">{e.descripcion}</p>}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="resumen-entradas">
      {entradas.map((e, i) => {
        let encabezado, rango;
        if (tipo === 'experiencia') {
          const detalle = [e.empresa, _etiquetaJerarquia(e.jerarquia)].filter(Boolean).join(' · ');
          encabezado = detalle ? `${e.puesto} — ${detalle}` : e.puesto;
          rango = _rangoFechasTexto(e.mes_inicio, e.anio_inicio, e.mes_fin, e.anio_fin, e.actualmente);
        } else if (tipo === 'educacion') {
          encabezado = e.institucion ? `${e.titulo} — ${e.institucion}` : e.titulo;
          const base = _rangoFechasTexto(e.mes_inicio, e.anio_inicio, e.mes_fin, e.anio_fin, e.actualmente, 'en curso');
          const estado = !e.actualmente ? _etiquetaEstadoEstudio(e.estado_estudio) : null;
          rango = [base, estado].filter(Boolean).join(', ');
        } else {
          encabezado = e.titulo;
          rango = _rangoFechasTexto(e.mes_inicio, e.anio_inicio, e.mes_fin, e.anio_fin, false);
        }
        return (
          <div key={i} className="resumen-entrada-item">
            <p className="resumen-entrada-encabezado">
              <strong>{encabezado}</strong>{rango ? ` (${rango})` : ''}
            </p>
            {e.descripcion && <p className="resumen-entrada-descripcion">{e.descripcion}</p>}
          </div>
        );
      })}
    </div>
  );
}
