import { useEffect, useRef, useState } from 'react';
import { API_URL } from './config';

// Cuántos rookees verían una búsqueda con estos requisitos (POST
// /empresas/ofertas/compatibles, no guarda nada). Lo usan "Nueva búsqueda" y
// cada perfil de un programa (CamposPrograma.js).
export const CAMPOS_CONTADOR = [
  'carreras_aceptadas', 'universidades_aceptadas', 'provincia_trabajo', 'modalidad', 'franja_horaria_trabajo',
  'tipo_puesto', 'dirigida_a', 'porcentaje_minimo_materias', 'promedio_minimo', 'anio_carrera_minimo',
  'fecha_egreso_tipo', 'fecha_egreso_referencia', 'filtro_duro_porcentaje_minimo', 'filtro_duro_promedio_minimo',
  'filtro_duro_anio_carrera_minimo', 'filtro_duro_franja_horaria', 'filtro_duro_modalidad', 'filtro_duro_fecha_egreso',
];

export function useContadorCompatibles(payload) {
  const [estado, setEstado] = useState({ cargando: false, datos: null });
  const clave = JSON.stringify(CAMPOS_CONTADOR.map((c) => payload[c]));
  const ultimo = useRef(0);
  useEffect(() => {
    if (!payload.carreras_aceptadas || payload.carreras_aceptadas.length === 0) {
      setEstado({ cargando: false, datos: null });
      return undefined;
    }
    const pedido = ++ultimo.current;
    setEstado((e) => ({ ...e, cargando: true }));
    const t = setTimeout(async () => {
      try {
        const cuerpo = {};
        CAMPOS_CONTADOR.forEach((c) => { if (payload[c] !== undefined && payload[c] !== '') cuerpo[c] = payload[c]; });
        const res = await fetch(`${API_URL}/empresas/ofertas/compatibles`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
          body: JSON.stringify(cuerpo),
        });
        const data = res.ok ? await res.json() : null;
        if (pedido === ultimo.current) setEstado({ cargando: false, datos: data });
      } catch (err) {
        if (pedido === ultimo.current) setEstado({ cargando: false, datos: null });
      }
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
  return estado;
}

