import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { API_URL } from './config';
import { Marco } from './DocumentoLegal';
import { ERROR_CONEXION, AYUDA_CONTRASENA } from './textos';

// Recuperar la contraseña (2026-11-05), para rookee, empresa y facultad. El
// administrador la cambia con crear_admin.py. El backend responde lo mismo
// exista o no el email, para no revelar quién tiene cuenta.
async function pedir(ruta, cuerpo) {
  let respuesta;
  try {
    respuesta = await fetch(`${API_URL}/cuenta/${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    throw new Error(ERROR_CONEXION);
  }
  if (respuesta.ok) return;
  const datos = await respuesta.json().catch(() => ({}));
  throw new Error(typeof datos.detail === 'string' ? datos.detail : 'Revisá los datos e intentá de nuevo.');
}

export default function RecuperarContrasena() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    setProcesando(true);
    setError('');
    try {
      await pedir('recuperar-contrasena', { email: email.trim() });
      setEnviado(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(false);
    }
  };

  if (enviado) {
    return (
      <Marco titulo="Revisá tu correo">
        <p className="campo-ayuda">
          Si hay una cuenta con ese email, te mandamos un link para elegir una contraseña nueva. Vale por una hora.
          Si no lo ves, mirá en spam.
        </p>
      </Marco>
    );
  }

  return (
    <Marco titulo="Recuperar tu contraseña">
      <form onSubmit={enviar} className="login-form">
        <div className="form-group">
          <label htmlFor="recuperar-email">Email de tu cuenta</label>
          <input id="recuperar-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </div>
        {error && <div className="error-message">{error}</div>}
        <button type="submit" className="registro-btn" disabled={procesando}>
          {procesando ? 'Enviando...' : 'Enviar link'}
        </button>
      </form>
    </Marco>
  );
}

export function NuevaContrasena() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [listo, setListo] = useState(false);
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(false);

  const guardar = async (e) => {
    e.preventDefault();
    if (password !== confirmacion) {
      setError('Las dos contraseñas no coinciden.');
      return;
    }
    setProcesando(true);
    setError('');
    try {
      await pedir('nueva-contrasena', { token: params.get('t') || '', password });
      setListo(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcesando(false);
    }
  };

  if (listo) {
    return (
      <Marco titulo="Cambiaste tu contraseña">
        <p className="campo-ayuda">Ya podés <Link to="/ingresar">iniciar sesión</Link> con la contraseña nueva.</p>
      </Marco>
    );
  }

  return (
    <Marco titulo="Elegí una contraseña nueva">
      <form onSubmit={guardar} className="login-form">
        <p className="campo-ayuda">{AYUDA_CONTRASENA}</p>
        <div className="form-group">
          <label htmlFor="nueva-password">Contraseña nueva</label>
          <input id="nueva-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </div>
        <div className="form-group">
          <label htmlFor="nueva-password-confirmacion">Repetí la contraseña</label>
          <input id="nueva-password-confirmacion" type="password" autoComplete="new-password" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} required />
        </div>
        {error && <div className="error-message">{error}</div>}
        <button type="submit" className="registro-btn" disabled={procesando}>
          {procesando ? 'Guardando...' : 'Guardar contraseña'}
        </button>
      </form>
    </Marco>
  );
}
