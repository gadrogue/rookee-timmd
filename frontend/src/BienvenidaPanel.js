import React from 'react';
import NumeroAnimado from './NumeroAnimado';
import isotipo from './assets/brand/rookee-isotipo.svg';
import './BienvenidaPanel.css';

// Franja de bienvenida con la marca (2026-11-03), arriba de la pantalla de
// entrada de cada panel (Inicio de empresa, Resumen de facultad y admin). `items` = [{ valor, texto, onClick?, destacado? }]:
// los números suben al cargar y, con onClick, llevan a la sección
// correspondiente. `destacado` = algo pendiente de hacer (pastilla blanca).

export function saludoSegunHora(fecha = new Date()) {
  const h = fecha.getHours();
  if (h >= 6 && h < 13) return 'Buen día';
  if (h >= 13 && h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

function fechaLarga(fecha = new Date()) {
  const texto = fecha.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export default function BienvenidaPanel({ nombre, mensaje, items = [] }) {
  return (
    <section className="bienvenida-panel">
      <img src={isotipo} alt="" aria-hidden="true" className="bienvenida-deco" />
      <div className="bienvenida-texto">
        <p className="bienvenida-fecha">{fechaLarga()}</p>
        <h2 className="bienvenida-saludo">{saludoSegunHora()}{nombre ? `, ${nombre}` : ''}</h2>
        {mensaje && <p className="bienvenida-mensaje">{mensaje}</p>}
      </div>
      {items.length > 0 && (
        <div className="bienvenida-items">
          {items.map((it) => {
            const contenido = (
              <>
                <strong><NumeroAnimado valor={it.valor} /></strong>
                <span>{it.texto}</span>
              </>
            );
            const clase = `bienvenida-item ${it.destacado ? 'bienvenida-item-destacado' : ''}`;
            return it.onClick ? (
              <button key={it.texto} type="button" className={clase} onClick={it.onClick}>{contenido}</button>
            ) : (
              <div key={it.texto} className={clase}>{contenido}</div>
            );
          })}
        </div>
      )}
    </section>
  );
}
