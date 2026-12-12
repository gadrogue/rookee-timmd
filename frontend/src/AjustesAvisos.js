import React, { useEffect, useRef, useState } from 'react';
import { useCierreDesplegable } from './cierreDesplegable';
import { API_URL } from './config';
import { IconoAviso } from './CampanaAvisos';
import Cargando from './Cargando';
import './AjustesAvisos.css';
import { Flotante } from './Animado';

// Página "Notificaciones" de los cuatro paneles (Ronda 70, 2026-11-04).
// Reemplaza a PreferenciasNotificaciones.js (la pestaña de Mi Perfil /
// Perfil Empresa). El catálogo de avisos, los textos y las opciones vienen
// del backend (GET /avisos/preferencias, app/services/avisos.py), así que
// sumar un aviso no toca este archivo. Cada cambio se guarda al instante; si
// falla, se revierte y se avisa.

const ICONO_GRUPO = {
  Mensajes: 'chat', Ofertas: 'oferta', 'Tus búsquedas': 'oferta', Rookees: 'persona',
  'Tu facultad': 'facultad', 'Tu cuenta': 'escudo', 'Para revisar': 'check',
  'Lo que les llega a tus rookees': 'estrella',
};

const pedir = async (metodo, cuerpo) => {
  const res = await fetch(`${API_URL}/avisos/preferencias`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (!res.ok) throw new Error('fallo');
  return res.json();
};

export function Interruptor({ activo, onCambiar, etiqueta, deshabilitado }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      className={`ajustes-avisos-switch ${activo ? 'activo' : ''}`}
      onClick={() => onCambiar(!activo)}
      disabled={deshabilitado}
    >
      <span className="ajustes-avisos-switch-bolita" />
    </button>
  );
}

// Control de cada aviso (2026-11-19, pedido de Gonzalo: las pastillas
// rellenas pesaban como acciones). Con dos opciones (sí/no) es un
// interruptor; con más, un desplegable sin color con la misma lista que
// "Ordenar" (.orden-lista). La opción "nunca" es la que apaga el interruptor.
function ControlFrecuencia({ categoria: c, onCambiar }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);

  // Al scrollear se cierra: si no, la lista quedaba flotando encima del
  // título fijo de la sección (captura de Gonzalo, 2026-11-19).
  useCierreDesplegable(abierto, () => setAbierto(false), caja);

  if (c.opciones.length === 2) {
    const apagado = c.opciones.find((o) => o.valor === 'nunca') || c.opciones[1];
    const prendido = c.opciones.find((o) => o !== apagado);
    return (
      <Interruptor
        activo={c.valor !== apagado.valor}
        onCambiar={(v) => onCambiar(v ? prendido.valor : apagado.valor)}
        etiqueta={c.titulo}
      />
    );
  }

  const actual = c.opciones.find((o) => o.valor === c.valor);
  return (
    <div className="ajustes-avisos-desplegable" ref={caja}>
      <button
        type="button"
        className="ajustes-avisos-desplegable-btn"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={`${c.titulo}: ${actual ? actual.texto : ''}`}
        onClick={() => setAbierto((a) => !a)}
      >
        {actual ? actual.texto : 'Elegir'}
        <span className="ajustes-avisos-desplegable-flecha" aria-hidden="true">{abierto ? '▴' : '▾'}</span>
      </button>
      <Flotante abierto={abierto} como="ul" className="orden-lista ajustes-avisos-lista" role="listbox" aria-label={c.titulo}>
          {c.opciones.map((o) => (
            <li key={o.valor}>
              <button
                type="button"
                role="option"
                aria-selected={c.valor === o.valor}
                className={`orden-opcion-btn ${c.valor === o.valor ? 'activa' : ''}`}
                onClick={() => { setAbierto(false); if (c.valor !== o.valor) onCambiar(o.valor); }}
              >
                {o.texto}
              </button>
            </li>
          ))}
        </Flotante>
    </div>
  );
}

export default function AjustesAvisos() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelado = false;
    pedir('GET')
      .then((d) => { if (!cancelado) setDatos(d); })
      .catch(() => { if (!cancelado) setError('No se pudieron cargar tus notificaciones.'); });
    return () => { cancelado = true; };
  }, []);

  // Cambio optimista: se ve al toque y se revierte si el servidor falla.
  const cambiar = async (clave, valor, aplicarLocal) => {
    const anterior = datos;
    setDatos(aplicarLocal(datos));
    setError('');
    try {
      setDatos(await pedir('PUT', { clave, valor }));
    } catch (e) {
      setDatos(anterior);
      setError('No se pudo guardar el cambio. Probá de nuevo.');
    }
  };

  const cambiarCategoria = (clave, valor) => cambiar(clave, valor, (d) => ({
    ...d,
    grupos: d.grupos.map((g) => ({
      ...g, categorias: g.categorias.map((c) => (c.clave === clave ? { ...c, valor } : c)),
    })),
  }));

  const cambiarAjuste = (clave, valor) => cambiar(clave, valor, (d) => ({
    ...d, ajustes: d.ajustes.map((a) => (a.clave === clave ? { ...a, valor } : a)),
  }));

  // La pausa general de mails se sacó de la página (2026-11-05, pedido de
  // Gonzalo, junto con la tarjeta de introducción). Si alguien la había
  // dejado prendida no tendría forma de apagarla: se apaga sola al entrar.
  useEffect(() => {
    if (datos && datos.pausado) {
      pedir('PUT', { clave: 'pausar_mails', valor: false }).then(setDatos).catch(() => {});
    }
  }, [datos]);

  if (!datos) {
    return error ? <div className="error-message">{error}</div> : <Cargando texto="Cargando notificaciones" />;
  }

  // Ajustes agrupados (hoy solo la empresa tiene uno).
  const gruposAjustes = [];
  (datos.ajustes || []).forEach((a) => {
    const g = gruposAjustes.find((x) => x.titulo === a.grupo);
    if (g) g.items.push(a); else gruposAjustes.push({ titulo: a.grupo, items: [a] });
  });

  return (
    <div className="ajustes-avisos">
      {error && <div className="error-message">{error}</div>}

      {datos.grupos.map((g) => (
        <section key={g.titulo} className="ajustes-avisos-tarjeta">
          <h3 className="ajustes-avisos-grupo">
            <span className="ajustes-avisos-grupo-icono"><IconoAviso nombre={ICONO_GRUPO[g.titulo]} /></span>
            {g.titulo}
          </h3>
          {g.categorias.map((c) => (
            <div key={c.clave} className="ajustes-avisos-fila">
              <div className="ajustes-avisos-fila-info">
                <span className="ajustes-avisos-fila-titulo">{c.titulo}</span>
                <span className="ajustes-avisos-fila-detalle">{c.detalle}</span>
              </div>
              {c.fija ? (
                <span className="ajustes-avisos-fija">Siempre por mail</span>
              ) : (
                <ControlFrecuencia categoria={c} onCambiar={(v) => cambiarCategoria(c.clave, v)} />
              )}
            </div>
          ))}
        </section>
      ))}

      {gruposAjustes.map((g) => (
        <section key={g.titulo} className="ajustes-avisos-tarjeta">
          <h3 className="ajustes-avisos-grupo">
            <span className="ajustes-avisos-grupo-icono"><IconoAviso nombre={ICONO_GRUPO[g.titulo]} /></span>
            {g.titulo}
          </h3>
          {g.items.map((a) => (
            <label key={a.clave} className="ajustes-avisos-fila">
              <span className="ajustes-avisos-fila-info">
                <span className="ajustes-avisos-fila-titulo">{a.titulo}</span>
                <span className="ajustes-avisos-fila-detalle">{a.detalle}</span>
                {a.editable === false && (
                  <span className="ajustes-avisos-fila-detalle">Vale para toda la empresa: lo cambia un administrador.</span>
                )}
              </span>
              <Interruptor activo={a.valor} onCambiar={(v) => cambiarAjuste(a.clave, v)} etiqueta={a.titulo} deshabilitado={a.editable === false} />
            </label>
          ))}
        </section>
      ))}
    </div>
  );
}
