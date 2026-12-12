import React, { useState, useEffect } from 'react';
import LogoRookee from './LogoRookee';
import { Link } from 'react-router-dom';
import './Login.css';
import { consumirAvisoSesionExpirada, guardarConfianza, leerConfianza } from './sessionGuard';
import { API_URL } from './config';
import GoogleSignInButton from './GoogleSignInButton';
import MfaPaso from './MfaPaso';
import ConfirmarEmail from './ConfirmarEmail';
import { ERROR_CONEXION } from './textos';

// Login único (2026-11-11): sin elegir rol. El backend (POST /auth/login y
// /auth/google) busca el email en rookees, empresas y facultades; solo si el
// email tiene más de una cuenta devuelve `cuentas` y se pregunta con cuál
// entrar. El registro se elige antes, en /crear-cuenta.

const ROLES = ['alumno', 'empresa', 'facultad'];
const ETIQUETA_TIPO = { alumno: 'Rookee', empresa: 'Empresa', facultad: 'Facultad' };
const PANEL = { alumno: '/panel-alumno', empresa: '/panel-empresa', facultad: '/panel-facultad' };

const confianzas = () => {
  const out = {};
  ROLES.forEach((r) => { const t = leerConfianza(r); if (t) out[r] = t; });
  return out;
};

function IconoTipo({ tipo }) {
  const id = { alumno: 'i-user', empresa: 'i-building', facultad: 'i-school' }[tipo];
  return <svg className="icon-inline" aria-hidden="true"><use href={`#${id}`} /></svg>;
}

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // MFA: tras contraseña/Google el backend devuelve un token intermedio y la
  // sesión recién se guarda cuando MfaPaso lo confirma.
  const [mfa, setMfa] = useState(null);
  // Rookee que no confirmó su email: { confirmar_token, email }.
  const [confirmacion, setConfirmacion] = useState(null);
  // Email con varias cuentas: { cuentas, reintentar(tipo) }.
  const [eleccion, setEleccion] = useState(null);

  // sessionGuard.js redirige acá sin React Router; el aviso viaja por
  // sessionStorage y se consume una sola vez.
  const [avisoSesionExpirada, setAvisoSesionExpirada] = useState(false);
  useEffect(() => {
    if (consumirAvisoSesionExpirada()) setAvisoSesionExpirada(true);
  }, []);

  const iniciarSesion = (data) => {
    guardarConfianza(data.user_type, data.token_confianza);
    localStorage.setItem('token', data.access_token);
    localStorage.setItem('role', data.user_type);
    window.location.href = PANEL[data.user_type] || '/';
  };

  // Respuesta común de /auth/login y /auth/google (AccesoOutput).
  const procesarAcceso = (data, reintentar) => {
    if (data.mfa) {
      setEleccion(null);
      if (data.mfa.confirmar_email) { setConfirmacion(data.mfa); return; }
      if (data.mfa.access_token) { iniciarSesion(data.mfa); return; }
      setMfa(data.mfa);
      return;
    }
    if (data.cuentas) {
      setEleccion({ cuentas: data.cuentas, reintentar });
      return;
    }
    if (data.requiere_registro) {
      // Google sin cuenta: se prellena el alta que elija en /crear-cuenta.
      sessionStorage.setItem('googleRegistroPrefill', JSON.stringify({
        nombre: data.nombre || '', apellido: data.apellido || '', email: data.email || '',
      }));
      sessionStorage.setItem('googleRegistroEmpresaPrefill', JSON.stringify({
        nombre: data.nombre || '', apellido: data.apellido || '', email: data.email || '',
      }));
      window.location.href = '/crear-cuenta';
    }
  };

  const pedir = async (ruta, cuerpo, reintentar) => {
    setError('');
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}${ruta}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...cuerpo, mfa_confianza: confianzas() }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.detail || 'No se pudo iniciar sesión.');
        return;
      }
      procesarAcceso(data, reintentar);
    } catch (err) {
      setError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loginConPassword = (tipo = null) =>
    pedir('/auth/login', { email, password, tipo }, loginConPassword);

  const loginConGoogle = (credential) => {
    const conTipo = (tipo = null) => pedir('/auth/google', { credential, tipo }, conTipo);
    return conTipo();
  };

  const handleLogin = (e) => {
    e.preventDefault();
    loginConPassword();
  };

  const volverAlFormulario = () => {
    setEleccion(null);
    setMfa(null);
    setConfirmacion(null);
    setPassword('');
    setError('');
  };

  return (
    <div className="login-page-bg">
    <div className="login-container">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-eye-off" viewBox="0 0 24 24"><path d="M3 3l18 18" /><path d="M9.9 5.2C10.6 5.1 11.3 5 12 5c6.5 0 10 7 10 7-.6 1.1-1.5 2.4-2.7 3.5M6.4 6.4C3.8 8.1 2 12 2 12s3.5 7 10 7c1.1 0 2.1-.2 3-.5" /></symbol>
        <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></symbol>
        <symbol id="i-school" viewBox="0 0 24 24"><path d="M2 9.5 12 4l10 5.5-10 5.5L2 9.5Z" /><path d="M6 12v4.5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5V12" /><path d="M22 9.5V15" /></symbol>
        <symbol id="i-building" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01" /></symbol>
      </svg>
      <div className="login-box">
        <div className="login-header">
          <h1><LogoRookee className="marca-logo-acceso" /></h1>
        </div>
        {avisoSesionExpirada && (
          <div className="info-message">Tu sesión expiró — iniciá sesión de nuevo.</div>
        )}

        {confirmacion ? (
          <ConfirmarEmail confirmacion={confirmacion} onExito={iniciarSesion} onVolver={volverAlFormulario} />
        ) : mfa ? (
          <MfaPaso mfa={mfa} onExito={iniciarSesion} onCancelar={volverAlFormulario} />
        ) : eleccion ? (
          <div className="login-elegir-cuenta">
            <h2 className="login-subtitulo">¿Con qué cuenta entrás?</h2>
            <p className="login-bajada">Tu email tiene más de una cuenta en rookee.</p>
            <div className="login-cuentas">
              {eleccion.cuentas.map((c) => (
                <button
                  key={c.tipo}
                  type="button"
                  className="login-cuenta"
                  disabled={loading}
                  onClick={() => eleccion.reintentar(c.tipo)}
                >
                  <span className="login-cuenta-icono"><IconoTipo tipo={c.tipo} /></span>
                  <span className="login-cuenta-texto">
                    <strong>{ETIQUETA_TIPO[c.tipo]}</strong>
                    <span>{[c.nombre, c.detalle].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              ))}
            </div>
            {error && <div className="error-message">{error}</div>}
            <div className="login-footer">
              <p><button type="button" className="link-btn" onClick={volverAlFormulario}>← Volver</button></p>
            </div>
          </div>
        ) : (<>
        <form onSubmit={handleLogin} className="login-form">
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <div className="login-etiqueta-fila">
              <label htmlFor="password">Contraseña</label>
              <Link className="login-olvide" to="/recuperar-contrasena">¿Olvidaste tu contraseña?</Link>
            </div>
            <div className="password-field">
              <input
                id="password"
                type={mostrarPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="toggle-password-btn"
                onClick={() => setMostrarPassword((v) => !v)}
                tabIndex={-1}
                aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {mostrarPassword ? <svg className="icon-inline" style={{ margin: 0 }} aria-hidden="true"><use href="#i-eye-off" /></svg> : <svg className="icon-inline" style={{ margin: 0 }} aria-hidden="true"><use href="#i-eye" /></svg>}
              </button>
            </div>
          </div>
          {error && <div className="error-message">{error}</div>}
          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? 'Iniciando...' : 'Iniciar sesión'}
          </button>
        </form>
        {process.env.REACT_APP_GOOGLE_CLIENT_ID && (<>
          <div className="login-separador" aria-hidden="true"><span>o</span></div>
          <div className="google-signin-wrap">
            <GoogleSignInButton
              onCredential={loginConGoogle}
              label={loading ? 'Iniciando...' : 'Continuar con Google'}
              className="login-btn-google"
            />
          </div>
        </>)}
        <div className="login-footer">
          <p>¿No tenés cuenta? <Link to="/crear-cuenta">Crear cuenta</Link></p>
        </div>
        </>)}
      </div>
    </div>
    </div>
  );
}
