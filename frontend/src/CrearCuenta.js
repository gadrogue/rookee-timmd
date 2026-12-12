import React from 'react';
import { Link } from 'react-router-dom';
import LogoRookee from './LogoRookee';
import './Login.css';

// "¿Cómo vas a usar rookee?" (2026-11-11): el rol se elige acá, antes del
// registro, y no en el login. Las facultades no se registran solas: se
// coordina por mail (REACT_APP_EMAIL_CONTACTO; sin la variable no se muestra
// la línea). /registro-facultad sigue andando para mandarles el link a mano.
const EMAIL_CONTACTO = process.env.REACT_APP_EMAIL_CONTACTO;

export default function CrearCuenta() {
  return (
    <div className="login-page-bg">
      <div className="login-container crear-cuenta-container">
        <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
          <symbol id="i-school" viewBox="0 0 24 24"><path d="M2 9.5 12 4l10 5.5-10 5.5L2 9.5Z" /><path d="M6 12v4.5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5V12" /></symbol>
          <symbol id="i-building" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M9 7h.01M13 7h.01M9 11h.01M13 11h.01M9 15h.01M13 15h.01" /></symbol>
        </svg>
        <div className="login-box">
          <div className="login-header">
            <h1><LogoRookee className="marca-logo-acceso" /></h1>
          </div>
          <h2 className="crear-cuenta-titulo">¿Cómo vas a usar rookee?</h2>
          <div className="crear-cuenta-opciones">
            <Link className="crear-cuenta-opcion" to="/registro">
              <span className="crear-cuenta-icono"><svg className="icon-inline" aria-hidden="true"><use href="#i-school" /></svg></span>
              <span className="crear-cuenta-opcion-titulo">Busco trabajo o pasantía</span>
              <span className="crear-cuenta-opcion-texto">Para estudiantes y jóvenes profesionales. Te mostramos las búsquedas que encajan con vos.</span>
              <span className="crear-cuenta-opcion-ir">Crear cuenta de rookee →</span>
            </Link>
            <Link className="crear-cuenta-opcion" to="/registro-empresa">
              <span className="crear-cuenta-icono"><svg className="icon-inline" aria-hidden="true"><use href="#i-building" /></svg></span>
              <span className="crear-cuenta-opcion-titulo">Busco talento para mi empresa</span>
              <span className="crear-cuenta-opcion-texto">Publicá búsquedas y recibí rookees que cumplen lo que pedís.</span>
              <span className="crear-cuenta-opcion-ir">Crear cuenta de empresa →</span>
            </Link>
          </div>
          {EMAIL_CONTACTO && (
            <p className="crear-cuenta-facultad">
              ¿Sos de una facultad o bolsa de trabajo? Escribinos a <a href={`mailto:${EMAIL_CONTACTO}`}>{EMAIL_CONTACTO}</a>
            </p>
          )}
          <div className="login-footer">
            <p>¿Ya tenés cuenta? <Link to="/ingresar">Iniciá sesión</Link></p>
          </div>
        </div>
      </div>
    </div>
  );
}
