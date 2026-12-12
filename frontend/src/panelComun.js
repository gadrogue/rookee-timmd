import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from './config';
import NumeroAnimado from './NumeroAnimado';

// Piezas compartidas por los paneles de administración y de facultad (2026-09-25):
// llamada autenticada a la API, avisos, paginación, lista paginada con filtros,
// buscador con debounce y tarjeta de métrica. Las clases `admin-*` viven en PanelAdmin.css.

export function textoError(data, fallback) {
  if (!data) return fallback;
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) return data.detail.map((d) => d.msg).join(' ');
  return fallback;
}

// Llamada autenticada a la API. Devuelve el JSON (o null si no hay cuerpo) y
// lanza Error con el mensaje del backend si la respuesta no es 2xx. Un 401
// lo maneja el interceptor global (sessionGuard.js) redirigiendo al login.
export async function api(ruta, { metodo = 'GET', cuerpo, blob } = {}) {
  const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_URL}${ruta}`, {
    method: metodo, headers, body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  if (!res.ok) {
    let data = null;
    try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
    throw new Error(textoError(data, 'No se pudo completar la acción.'));
  }
  if (blob) return res.blob();
  if (res.status === 204) return null;
  return res.json();
}

export function Aviso({ error, ok }) {
  if (error) return <div className="admin-aviso admin-aviso-error">{error}</div>;
  if (ok) return <div className="admin-aviso admin-aviso-ok">{ok}</div>;
  return null;
}

// Números de página a mostrar: la primera, la última y dos a cada lado de la
// actual; los huecos van como "…" (null). Ej. 1 … 6 7 8 9 10 … 20.
function numerosPagina(pagina, paginas) {
  const visibles = new Set([1, paginas]);
  for (let p = pagina - 2; p <= pagina + 2; p += 1) if (p >= 1 && p <= paginas) visibles.add(p);
  const orden = [...visibles].sort((a, b) => a - b);
  const salida = [];
  orden.forEach((p, i) => {
    if (i > 0 && p - orden[i - 1] === 2) salida.push(p - 1); // un solo hueco: mejor el número
    else if (i > 0 && p - orden[i - 1] > 2) salida.push(null);
    salida.push(p);
  });
  return salida;
}

export function Paginacion({ total, porPagina, pagina, onCambiar }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  // Sin resultados ya lo dice la lista ("No hay…"): "0 resultados" sobraba.
  if (!total) return null;
  return (
    <div className="admin-paginacion">
      <span>{total} resultado{total === 1 ? '' : 's'}</span>
      {paginas > 1 && (
        <nav className="admin-paginacion-botones" aria-label="Páginas">
          <button type="button" className="btn-secundario-outline btn-chico" aria-label="Página anterior" disabled={pagina <= 1} onClick={() => onCambiar(pagina - 1)}>
            <span aria-hidden="true" className="admin-paginacion-flecha">‹</span><span className="admin-paginacion-texto">Anterior</span>
          </button>
          {numerosPagina(pagina, paginas).map((p, i) => (p === null
            ? <span key={`salto-${i}`} className="admin-paginacion-salto" aria-hidden="true">…</span>
            : (
              <button key={p} type="button" aria-current={p === pagina ? 'page' : undefined}
                className={`btn-secundario-outline btn-chico admin-paginacion-numero${p === pagina ? ' btn-activo' : ''}`}
                onClick={() => p !== pagina && onCambiar(p)}>
                {p}
              </button>
            )))}
          <button type="button" className="btn-secundario-outline btn-chico" aria-label="Página siguiente" disabled={pagina >= paginas} onClick={() => onCambiar(pagina + 1)}>
            <span className="admin-paginacion-texto">Siguiente</span><span aria-hidden="true" className="admin-paginacion-flecha">›</span>
          </button>
        </nav>
      )}
    </div>
  );
}

// Hook común de las listas paginadas con búsqueda (estudiantes/empresas/ofertas).
export function useListaPaginada(ruta, filtros) {
  const [datos, setDatos] = useState({ total: 0, por_pagina: 25, items: [] });
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const clave = JSON.stringify(filtros);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const params = new URLSearchParams({ ...filtros, pagina });
      setDatos(await api(`${ruta}?${params}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta, clave, pagina]);

  useEffect(() => { setPagina(1); }, [clave]);
  useEffect(() => { cargar(); }, [cargar]);
  return { datos, pagina, setPagina, cargando, error, recargar: cargar };
}

export function Buscador({ valor, onCambiar, placeholder }) {
  // Debounce simple: el texto se aplica 350 ms después de dejar de tipear.
  const [texto, setTexto] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => onCambiar(texto), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);
  return (
    <input
      className="admin-input admin-buscador" type="search" placeholder={placeholder}
      aria-label={placeholder}
      value={texto} onChange={(e) => setTexto(e.target.value)}
    />
  );
}

// `icono`: id de un <symbol> del sprite del panel (opcional).
export function Metrica({ valor, rotulo, icono }) {
  return (
    <div className="admin-metrica">
      {icono && (
        <span className="admin-metrica-icono" aria-hidden="true">
          <svg className="icon-inline"><use href={`#${icono}`} /></svg>
        </span>
      )}
      <div className="admin-metrica-valor"><NumeroAnimado valor={valor} /></div>
      <div className="admin-metrica-rotulo">{rotulo}</div>
    </div>
  );
}
