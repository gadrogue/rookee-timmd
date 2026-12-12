import React, { useState } from 'react';
import { API_URL } from './config';
import { ERROR_CONEXION } from './textos';
import { leerConfianza } from './sessionGuard';
import './ConfirmarEmail.css';

// Pantalla del código de 6 dígitos para confirmar el email del rookee
// (2026-12-02). Sin el email confirmado no hay sesión: la muestran el
// registro (al crear la cuenta o al "Continuar ese registro") y el login.
// `confirmacion` = respuesta del backend con `confirmar_email`
// ({ confirmar_token, email }). `password` solo viene de "Continuar ese
// registro": al confirmar reemplaza a la contraseña vieja. Cuando el código
// es correcto llama a onExito(data) con la sesión (access_token).
export default function ConfirmarEmail({ confirmacion, password, onExito, onVolver, textoVolver = 'Volver' }) {
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [reenviando, setReenviando] = useState(false);

  const confirmar = async (e) => {
    e.preventDefault();
    const limpio = codigo.replace(/\D/g, '');
    if (limpio.length !== 6) { setError('El código tiene 6 números.'); return; }
    setError('');
    setMensaje('');
    setEnviando(true);
    try {
      const res = await fetch(`${API_URL}/auth/email/confirmar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmar_token: confirmacion.confirmar_token, codigo: limpio,
          password: password || null, mfa_confianza: leerConfianza('alumno'),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(typeof data.detail === 'string' ? data.detail : 'Código incorrecto o vencido.'); return; }
      onExito(data);
    } catch (err) {
      setError(ERROR_CONEXION);
    } finally {
      setEnviando(false);
    }
  };

  const reenviar = async () => {
    setError('');
    setMensaje('');
    setReenviando(true);
    try {
      const res = await fetch(`${API_URL}/auth/email/reenviar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmar_token: confirmacion.confirmar_token }),
      });
      const data = await res.json();
      if (!res.ok) { setError(typeof data.detail === 'string' ? data.detail : 'No se pudo reenviar el código.'); return; }
      setMensaje(data.mensaje);
      setCodigo('');
    } catch (err) {
      setError(ERROR_CONEXION);
    } finally {
      setReenviando(false);
    }
  };

  return (
    <form onSubmit={confirmar} className="confirmar-email" noValidate>
      <h2 className="confirmar-email-titulo">Confirmá tu email</h2>
      <p className="confirmar-email-texto">
        Te mandamos un código de 6 números a <strong>{confirmacion.email}</strong>.
        Si no lo ves, revisá la carpeta de spam.
      </p>
      <div className="form-group">
        <label htmlFor="codigo-email">Código</label>
        <input
          id="codigo-email" className="confirmar-email-codigo"
          inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7}
          value={codigo} onChange={(e) => setCodigo(e.target.value)}
        />
      </div>
      {error && <div className="error-message">{error}</div>}
      {mensaje && <p className="confirmar-email-aviso" role="status">{mensaje}</p>}
      <button type="submit" className="btn-primario btn-grande confirmar-email-btn" disabled={enviando}>
        {enviando ? 'Confirmando…' : 'Confirmar y entrar'}
      </button>
      <div className="confirmar-email-pie">
        <button type="button" className="link-btn" onClick={reenviar} disabled={reenviando}>
          {reenviando ? 'Reenviando…' : 'Mandame otro código'}
        </button>
        {onVolver && (
          <button type="button" className="link-btn" onClick={onVolver}>{textoVolver}</button>
        )}
      </div>
    </form>
  );
}
