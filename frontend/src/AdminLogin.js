import React, { useState } from 'react';
import LogoRookee from './LogoRookee';
import './Login.css';
import { API_URL } from './config';
import MfaPaso from './MfaPaso';
import GoogleSignInButton from './GoogleSignInButton';
import { tomarDestinoAdmin } from './sessionGuard';
import { ERROR_CONEXION } from './textos';

// Login del panel de administración (2026-09-25), en /admin. Mismo flujo que
// el de estudiantes/empresas (contraseña → MFA obligatorio) pero contra
// POST /admin/login. No hay registro: los administradores se crean con
// `python crear_admin.py`. Desde el 2026-11-05 también se entra con Google
// (POST /admin/google), solo si el email ya es de un administrador; el MFA se
// pide igual. La sesión se guarda como role 'admin'.
export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mfa, setMfa] = useState(null);

  const iniciarSesion = (data) => {
    localStorage.setItem('token', data.access_token);
    localStorage.setItem('role', 'admin');
    // Vuelve a donde iba (el link de un aviso), si lo mandamos acá desde el panel.
    window.location.href = tomarDestinoAdmin();
  };

  // Contraseña (POST /admin/login) o Google (POST /admin/google): las dos
  // respuestas tienen la misma forma y siguen igual (sesión directa o MFA).
  const pedirSesion = async (ruta, cuerpo) => {
    setError('');
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}${ruta}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      const data = await response.json();
      if (response.ok) {
        if (data.access_token) iniciarSesion(data);
        else setMfa(data);
      }
      else setError(typeof data.detail === 'string' ? data.detail : 'Error al iniciar sesión');
    } catch (err) {
      setError(ERROR_CONEXION);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (e) => {
    e.preventDefault();
    pedirSesion('/admin/login', { email, password });
  };

  const handleLoginGoogle = (credential) => pedirSesion('/admin/google', { credential });

  return (
    <div className="login-page-bg">
      <div className="login-container">
        <div className="login-box">
          <div className="login-header">
            <h1><LogoRookee className="marca-logo-acceso" /></h1>
            <p>Panel de administración</p>
          </div>
          {mfa ? (
            <MfaPaso mfa={mfa} onExito={iniciarSesion} onCancelar={() => { setMfa(null); setPassword(''); }} />
          ) : (
            <form onSubmit={handleLogin} className="login-form">
              <div className="form-group">
                <label htmlFor="admin-email">Email</label>
                <input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </div>
              <div className="form-group">
                <label htmlFor="admin-password">Contraseña</label>
                <input id="admin-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              {error && <div className="error-message">{error}</div>}
              <button type="submit" className="login-btn" disabled={loading}>
                {loading ? 'Iniciando...' : 'Iniciar sesión'}
              </button>
            </form>
          )}
          {!mfa && (
            <div className="google-signin-wrap" style={{ marginTop: 16 }}>
              <GoogleSignInButton
                onCredential={handleLoginGoogle}
                label={loading ? 'Iniciando...' : 'Iniciar sesión con Google'}
                className="login-btn-google"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
