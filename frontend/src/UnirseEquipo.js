import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { API_URL } from './config';
import { Marco } from './DocumentoLegal';
import MfaPaso from './MfaPaso';
import Cargando from './Cargando';
import { guardarConfianza } from './sessionGuard';
import { ROLES_CONTACTO } from './data/empresas';
import { ERROR_CONEXION, AYUDA_CONTRASENA } from './textos';

// Sumarse al equipo de una empresa (Ronda 97, 2026-11-22): página del link que
// manda la invitación (/unirse-equipo?t=). La persona completa su nombre y
// elige su contraseña; después pasa por el MFA como cualquiera de la empresa.
// También puede entrar con Google desde el ingreso con ese mismo email: eso
// acepta la invitación solo. Desde la Ronda 101 (2026-12-02) el mismo link
// sirve para el equipo de una facultad: lo dice `invitacion.tipo`.

const ROL_TEXTO = { administrador: 'administrador', miembro: 'miembro' };

export default function UnirseEquipo() {
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  const [invitacion, setInvitacion] = useState(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [form, setForm] = useState({ nombre: '', apellido: '', puesto: '', password: '' });
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [mfa, setMfa] = useState(null);

  useEffect(() => {
    let vivo = true;
    fetch(`${API_URL}/equipo/invitacion?t=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setErrorCarga(typeof d.detail === 'string' ? d.detail : 'Esta invitación ya no vale.'); return; }
        setInvitacion(d);
        setForm((f) => ({ ...f, nombre: d.nombre || '', apellido: d.apellido || '' }));
      })
      .catch(() => vivo && setErrorCarga(ERROR_CONEXION));
    return () => { vivo = false; };
  }, [token]);

  const entrar = (data) => {
    guardarConfianza(data.user_type, data.token_confianza);
    localStorage.setItem('token', data.access_token);
    localStorage.setItem('role', data.user_type);
    window.location.href = invitacion?.tipo === 'facultad' ? '/panel-facultad' : '/panel-empresa';
  };

  const cambiar = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const enviar = async (e) => {
    e.preventDefault();
    setProcesando(true);
    setError('');
    try {
      const r = await fetch(`${API_URL}/equipo/invitacion/aceptar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...form, puesto: form.puesto || null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(typeof d.detail === 'string' ? d.detail : 'Revisá los datos e intentá de nuevo.');
        return;
      }
      if (d.access_token) entrar(d);
      else setMfa(d);
    } catch {
      setError(ERROR_CONEXION);
    } finally {
      setProcesando(false);
    }
  };

  if (errorCarga) {
    return (
      <Marco titulo="Esta invitación ya no vale">
        <p className="campo-ayuda">{errorCarga}</p>
        <p className="campo-ayuda">Pedile a quien te invitó que te la vuelva a mandar, o <Link to="/ingresar">iniciá sesión</Link> si ya te sumaste.</p>
      </Marco>
    );
  }
  if (!invitacion) return <Marco titulo="Sumate al equipo"><Cargando texto="Cargando la invitación" /></Marco>;
  const esFacultad = invitacion.tipo === 'facultad';
  const cuenta = invitacion.cuenta || invitacion.empresa;

  if (mfa) {
    return (
      <Marco titulo={`Sumate a ${cuenta}`}>
        <MfaPaso mfa={mfa} onExito={entrar} />
      </Marco>
    );
  }

  return (
    <Marco titulo={`Sumate a ${cuenta}`}>
      <form onSubmit={enviar} className="login-form">
        <p className="campo-ayuda">
          {invitacion.invito ? `${invitacion.invito} te invitó` : 'Te invitaron'} a la cuenta de {cuenta} en rookee
          como {ROL_TEXTO[invitacion.rol] || 'miembro'}. Vas a entrar con <strong>{invitacion.email}</strong>.
        </p>
        <div className="form-group">
          <label htmlFor="unirse-nombre">Nombre</label>
          <input id="unirse-nombre" name="nombre" value={form.nombre} onChange={cambiar} required autoFocus autoComplete="given-name" />
        </div>
        <div className="form-group">
          <label htmlFor="unirse-apellido">Apellido</label>
          <input id="unirse-apellido" name="apellido" value={form.apellido} onChange={cambiar} required autoComplete="family-name" />
        </div>
        <div className="form-group">
          <label htmlFor="unirse-puesto">{esFacultad ? 'Qué hacés en la bolsa (opcional)' : 'Qué hacés en la empresa (opcional)'}</label>
          {esFacultad ? (
            <input id="unirse-puesto" name="puesto" value={form.puesto} onChange={cambiar} maxLength={100} />
          ) : (
            <select id="unirse-puesto" name="puesto" value={form.puesto} onChange={cambiar}>
              <option value="">Elegí una opción</option>
              {ROLES_CONTACTO.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          )}
        </div>
        <div className="form-group">
          <label htmlFor="unirse-password">Contraseña</label>
          <input id="unirse-password" name="password" type="password" value={form.password} onChange={cambiar} required autoComplete="new-password" />
          <p className="campo-ayuda">{AYUDA_CONTRASENA}</p>
        </div>
        {error && <div className="error-message">{error}</div>}
        <button type="submit" className="registro-btn" disabled={procesando}>
          {procesando ? 'Entrando...' : 'Sumarme al equipo'}
        </button>
        <p className="campo-ayuda">¿Tu email es de Google? También podés <Link to="/ingresar">entrar con Google</Link> con ese mismo email.</p>
      </form>
    </Marco>
  );
}
