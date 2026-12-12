import { useEffect, useState } from 'react';
import { API_URL } from './config';

// Total de mensajes sin leer de la empresa (2026-09-20), para el numerito de
// "Mensajes" del sidebar en las páginas que no cargan la bandeja completa
// (detalle de oferta / de candidato). Mismo criterio de polling que la
// bandeja de PanelEmpresa.js: cada 8 s, pausado con la pestaña en segundo
// plano, refresco inmediato al volver. `activo=false` no hace ningún pedido
// (lo usa PanelEmpresa, que ya calcula el total desde su propia bandeja).
export default function useNoLeidosEmpresa(activo = true) {
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!activo) return undefined;
    const token = localStorage.getItem('token');
    if (!token) return undefined;
    let cancelado = false;
    const cargar = async () => {
      try {
        const res = await fetch(`${API_URL}/chat/empresa/no-leidos`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const datos = await res.json();
        if (!cancelado) setTotal(datos.total || 0);
      } catch {
        // Sin red: se deja el último valor, el próximo tick reintenta.
      }
    };
    cargar();
    const intervalo = setInterval(() => { if (!document.hidden) cargar(); }, 8000);
    const alVolverVisible = () => { if (!document.hidden) cargar(); };
    document.addEventListener('visibilitychange', alVolverVisible);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolverVisible);
    };
  }, [activo]);

  return total;
}
