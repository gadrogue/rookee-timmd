import React, { useEffect, useRef, useState } from 'react';
import { API_URL } from './config';
import { limpiarSesion } from './sessionGuard';
import ModalConfirmacion from './ModalConfirmacion';
import './BajaCuenta.css';
import { ERROR_CONEXION } from './textos';

// "Dar de baja la cuenta" (2026-11-05), al final del perfil de rookee, empresa
// y facultad. Pide la contraseña y manda la cuenta a la papelera por 30 días
// (POST /cuenta/baja, ver app/services/cuenta.py).
const EFECTO = {
  alumno: 'Las empresas y las facultades van a dejar de ver tu perfil.',
  empresa: 'Tus ofertas se van a pausar y los rookees van a dejar de ver tu empresa.',
  facultad: 'Tu facultad va a dejar de ver a sus rookees, y las postulaciones que estén por revisar se van a aprobar solas.',
};

export default function BajaCuenta({ rol }) {
  const [abierto, setAbierto] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(false);
  const campo = useRef(null);

  useEffect(() => {
    if (abierto) campo.current?.focus();
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    setPassword('');
    setError('');
  };

  const confirmar = async () => {
    if (!password) {
      setError('Ingresá tu contraseña para confirmar.');
      return;
    }
    setProcesando(true);
    setError('');
    try {
      const respuesta = await fetch(`${API_URL}/cuenta/baja`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: JSON.stringify({ password }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(datos.detail || 'No se pudo dar de baja la cuenta.');
      limpiarSesion();
      // Recarga completa a propósito: corta los pedidos periódicos del panel,
      // que sin sesión mandarían al login antes de mostrar la confirmación.
      const params = new URLSearchParams({ codigo: datos.codigo, hasta: datos.hasta });
      window.location.replace(`/baja-confirmada?${params}`);
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message);
      setProcesando(false);
    }
  };

  return (
    <div className="baja-cuenta">
      <button type="button" className="link-btn baja-cuenta-link" onClick={() => setAbierto(true)}>
        Dar de baja la cuenta
      </button>
      {abierto && (
        <ModalConfirmacion
          titulo="¿Querés dar de baja tu cuenta?"
          textoConfirmar="Dar de baja"
          textoProcesando="Dando de baja..."
          procesando={procesando}
          peligro
          onConfirmar={confirmar}
          onCancelar={cerrar}
        >
          <p>
            Tu cuenta va a quedar en la papelera durante 30 días. {EFECTO[rol]} Si te arrepentís, iniciá sesión dentro
            de ese plazo y la recuperás tal como estaba.
          </p>
          <p>
            Te vamos a mandar un mail para avisarte, con un link por si querés eliminarla definitivamente antes. Pasados
            los 30 días se borra sola, junto con todos sus datos.
          </p>
          <label className="baja-cuenta-rotulo" htmlFor="baja-cuenta-password">Tu contraseña</label>
          <input
            id="baja-cuenta-password"
            ref={campo}
            className="baja-cuenta-campo"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={procesando}
          />
          <a className="baja-cuenta-olvido" href="/recuperar-contrasena" target="_blank" rel="noopener noreferrer">¿Olvidaste tu contraseña?</a>
          {error && <div className="error-message">{error}</div>}
        </ModalConfirmacion>
      )}
    </div>
  );
}
