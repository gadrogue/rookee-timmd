import { useEffect, useState } from 'react';
import { API_URL } from './config';

// Personas del equipo de la empresa que ya se sumaron (Ronda 99): para
// mencionar con @ en las notas y elegir el responsable de una búsqueda.
// Se pide una vez por carga de la página y se comparte entre componentes.
// `varios` = hay más de una persona: con una sola no se muestran menciones
// ni responsables (serían siempre la misma).
let pedido = null;

function pedirEquipo() {
  if (!pedido) {
    const token = localStorage.getItem('token');
    pedido = fetch(`${API_URL}/empresas/equipo`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) { pedido = null; return { personas: [], yo: null }; }
        const personas = (d.usuarios || []).filter((u) => !u.pendiente)
          .map((u) => ({ id: u.id, nombre: u.nombre_completo, rol: u.rol, soyYo: u.soy_yo }));
        return { personas, yo: d.yo };
      })
      .catch(() => { pedido = null; return { personas: [], yo: null }; });
  }
  return pedido;
}

// Para cuando cambia el equipo (invitar, sacar): la próxima lectura vuelve a pedirlo.
export function olvidarEquipo() { pedido = null; }

export default function useEquipo() {
  const [equipo, setEquipo] = useState({ personas: [], yo: null, cargado: false });
  useEffect(() => {
    let vivo = true;
    pedirEquipo().then((d) => { if (vivo) setEquipo({ ...d, cargado: true }); });
    return () => { vivo = false; };
  }, []);
  return { ...equipo, varios: equipo.personas.length > 1 };
}
