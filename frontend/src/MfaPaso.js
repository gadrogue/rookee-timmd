import React, { useEffect, useState } from 'react';
import { API_URL } from './config';
import { ERROR_CONEXION } from './textos';

// Segundo factor obligatorio (TOTP). Se muestra después de validar
// contraseña/Google/registro: `mfa` es la respuesta del backend
// ({ modo: 'enrolar' | 'verificar', mfa_token, nombre }). Cuando el código es
// correcto llama a onExito(data) con la sesión completa (access_token, etc.);
// el llamador decide qué hacer (guardar token, redirigir, seguir el registro).
// Reusa las clases de Login.css (form-group, login-btn, error-message).
export default function MfaPaso({ mfa, onExito, onCancelar }) {
  const enrolar = mfa.modo === 'enrolar';
  const [qr, setQr] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [recovery, setRecovery] = useState(null); // { codigos, sesion }
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!enrolar) return;
    let cancelado = false;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/auth/mfa/enrolar/iniciar`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mfa_token: mfa.mfa_token }),
        });
        const data = await res.json();
        if (cancelado) return;
        if (!res.ok) setError(data.detail || 'No se pudo iniciar la configuración de MFA.');
        else setQr(data);
      } catch (e) {
        if (!cancelado) setError(ERROR_CONEXION);
      }
    })();
    return () => { cancelado = true; };
  }, [enrolar, mfa.mfa_token]);

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const ruta = enrolar ? '/auth/mfa/enrolar/confirmar' : '/auth/mfa/verificar';
      const res = await fetch(`${API_URL}${ruta}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mfa_token: mfa.mfa_token, codigo: codigo.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.detail || 'Código incorrecto.'); return; }
      if (data.recovery_codes && data.recovery_codes.length) {
        // Primera vez: hay que mostrar los códigos de recuperación antes de entrar.
        setRecovery({ codigos: data.recovery_codes, sesion: data });
      } else {
        onExito(data);
      }
    } catch (err) {
      setError(ERROR_CONEXION);
    } finally {
      setLoading(false);
    }
  };

  if (recovery) {
    const texto = recovery.codigos.join('\n');
    return (
      <div className="login-form">
        <h2 style={{ fontSize: 18, marginBottom: 8 }}>Guardá tus códigos de recuperación</h2>
        <p style={{ fontSize: 14 }}>
          Si perdés el acceso a tu app autenticadora, cada uno de estos códigos te deja entrar una sola vez.
          Se muestran <strong>únicamente ahora</strong>: guardalos en un lugar seguro.
        </p>
        <pre style={{ background: "var(--neutral-100)", padding: 12, borderRadius: 6, fontSize: 15, lineHeight: 1.7, userSelect: 'all' }}>{texto}</pre>
        <button
          type="button" className="login-btn-secundario" style={{ marginBottom: 8 }}
          onClick={() => { navigator.clipboard?.writeText(texto).then(() => setCopiado(true)).catch(() => {}); }}
        >
          {copiado ? 'Copiados' : 'Copiar códigos'}
        </button>
        <button type="button" className="login-btn" onClick={() => onExito(recovery.sesion)}>
          Ya los guardé, continuar
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="login-form">
      <h2 style={{ fontSize: 18, marginBottom: 8 }}>
        {enrolar ? 'Configurá la verificación en dos pasos' : 'Verificación en dos pasos'}
      </h2>
      {enrolar ? (
        <>
          <p style={{ fontSize: 14 }}>
            Escaneá el QR con una app autenticadora (por ejemplo, Google Authenticator) y escribí el código de 6 dígitos que te muestra.
          </p>
          {qr && (
            <div style={{ textAlign: 'center', margin: '12px 0' }}>
              <img
                alt="Código QR para la app autenticadora" width="200" height="200"
                style={{ background: '#fff', padding: 8, border: '1px solid #ddd' }}
                src={`data:image/svg+xml;utf8,${encodeURIComponent(qr.qr_svg)}`}
              />
              <p style={{ fontSize: 12, marginTop: 8 }}>
                ¿No podés escanear? Ingresá esta clave a mano: <code style={{ userSelect: 'all' }}>{qr.secreto}</code>
              </p>
            </div>
          )}
        </>
      ) : (
        <p style={{ fontSize: 14 }}>
          Ingresá el código de 6 dígitos de tu app autenticadora, o uno de tus códigos de recuperación.
        </p>
      )}
      <div className="form-group">
        <label htmlFor="mfa-codigo">Código</label>
        <input
          id="mfa-codigo" inputMode="text" autoComplete="one-time-code" autoFocus
          placeholder={enrolar ? '123456' : '123456 o código de recuperación'}
          value={codigo} onChange={(e) => setCodigo(e.target.value)} required
        />
      </div>
      {error && <div className="error-message">{error}</div>}
      <button type="submit" className="login-btn" disabled={loading || (enrolar && !qr)}>
        {loading ? 'Verificando...' : enrolar ? 'Activar y continuar' : 'Verificar'}
      </button>
      {onCancelar && (
        <button type="button" className="login-btn-secundario" style={{ marginTop: 8 }} onClick={onCancelar}>
          Volver
        </button>
      )}
    </form>
  );
}
