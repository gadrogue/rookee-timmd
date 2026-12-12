import React, { useRef, useState } from 'react';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import { ERROR_CONEXION } from './textos';
import './VerificacionEmpresa.css';

// "Verificá tu empresa" en Perfil Empresa (Ronda 103, 2026-12-02), solo para
// administradores de una cuenta sin verificar. Se verifica sola con el CUIT
// activo en AFIP a nombre de la razón social + un email del dominio del sitio
// web confirmado con un código. Sin dominio propio, sube la constancia de
// inscripción de AFIP y la revisa una persona.

// El CUIT y la razón social no los edita la empresa (solo la administración).
const EMAIL_CONTACTO = process.env.REACT_APP_EMAIL_CONTACTO;
const escribinos = EMAIL_CONTACTO
  ? <> Si está mal cargado, escribinos a <a href={`mailto:${EMAIL_CONTACTO}`}>{EMAIL_CONTACTO}</a>.</>
  : null;

const extraer = (data) => (typeof data?.detail === 'string' ? data.detail : 'No pudimos hacerlo. Probá de nuevo.');

async function pedir(url, opciones = {}) {
  const res = await fetch(`${API_URL}${url}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}`, ...(opciones.headers || {}) },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(extraer(data));
  return data;
}

function Paso({ hecho, titulo, children }) {
  return (
    <li className={`ve-paso${hecho ? ' ve-paso-hecho' : ''}`}>
      <span className="ve-marca" aria-hidden="true">
        {hecho && <svg viewBox="0 0 24 24"><path d="M5 13l4 4 10-11" /></svg>}
      </span>
      <div className="ve-paso-cuerpo">
        <p className="ve-paso-titulo">{titulo}</p>
        {children}
      </div>
    </li>
  );
}

export default function VerificacionEmpresa({ empresa, onActualizado, onVerificada, onEditarCampo }) {
  const [email, setEmail] = useState(empresa.verificacion_email_pendiente || empresa.email || '');
  const [codigoEnviado, setCodigoEnviado] = useState(!!empresa.verificacion_email_pendiente);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const inputDoc = useRef(null);

  const hacer = async (clave, fn) => {
    setOcupado(clave);
    setError('');
    setMensaje('');
    try {
      await fn();
    } catch (err) {
      setError(err.message || ERROR_CONEXION);
    } finally {
      setOcupado('');
    }
  };

  const actualizar = (data) => {
    onActualizado(data);
    if (data.verificada) onVerificada?.();
  };

  const mandarCodigo = (e) => {
    e.preventDefault();
    hacer('email', async () => {
      const data = await pedir('/empresas/verificacion/email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }),
      });
      setCodigoEnviado(true);
      setCodigo('');
      setMensaje(`${data.mensaje} Si no lo ves, revisá la carpeta de spam.`);
    });
  };

  const confirmar = (e) => {
    e.preventDefault();
    hacer('codigo', async () => {
      actualizar(await pedir('/empresas/verificacion/email/confirmar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: codigo.replace(/\D/g, '') }),
      }));
      setCodigoEnviado(false);
    });
  };

  const consultarAfip = () => hacer('afip', async () => actualizar(await pedir('/empresas/verificar', { method: 'POST' })));

  const subirDocumento = (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    hacer('doc', async () => {
      const cuerpo = new FormData();
      cuerpo.append('archivo', archivo);
      actualizar(await pedir('/empresas/verificacion/documento', { method: 'POST', body: cuerpo }));
    });
  };

  const cuitOk = empresa.verificacion_cuit_valido === true && empresa.verificacion_cuit_razon_social_coincide;
  const dominioOk = !!empresa.verificacion_email_dominio && empresa.verificacion_dominio_email_coincide === true;
  const sinSitio = !empresa.sitio_web;
  const doc = empresa.documento_verificacion;

  let cuitTexto;
  if (empresa.verificacion_cuit_valido === false) {
    cuitTexto = <p className="ve-texto">El CUIT {empresa.cuit} no figura activo en AFIP.{escribinos}</p>;
  } else if (empresa.verificacion_cuit_valido === true && !empresa.verificacion_cuit_razon_social_coincide) {
    cuitTexto = (
      <p className="ve-texto">
        AFIP lo tiene a nombre de <b>{empresa.verificacion_cuit_razon_social_afip}</b> y tu cuenta dice <b>{empresa.razon_social}</b>.
        {escribinos || ' Subí la constancia de AFIP y la revisamos.'}
      </p>
    );
  } else if (cuitOk) {
    cuitTexto = <p className="ve-texto">Activo a nombre de {empresa.verificacion_cuit_razon_social_afip || empresa.razon_social}.</p>;
  } else {
    cuitTexto = (
      <p className="ve-texto">
        Todavía no lo pudimos consultar.{' '}
        <button type="button" className="link-btn" onClick={consultarAfip} disabled={ocupado === 'afip'}>
          {ocupado === 'afip' ? 'Consultando…' : 'Consultar de nuevo'}
        </button>
      </p>
    );
  }

  return (
    <section className="ve" aria-labelledby="ve-titulo">
      <h3 id="ve-titulo" className="ve-titulo">Verificá tu empresa para publicar búsquedas</h3>
      {empresa.verificacion_rechazo_admin && empresa.verificacion_motivo && (
        <p className="ve-rechazo">No pudimos verificarla: {empresa.verificacion_motivo}</p>
      )}
      <ol className="ve-pasos">
        <Paso hecho={cuitOk} titulo="CUIT en AFIP">{cuitTexto}</Paso>
        <Paso hecho={dominioOk} titulo="Un email de tu empresa">
          {dominioOk ? (
            <p className="ve-texto">Confirmaste {empresa.verificacion_email_dominio}.</p>
          ) : sinSitio ? (
            <p className="ve-texto">
              Cargá el sitio web de tu empresa y confirmá un email de ese dominio.{' '}
              <button type="button" className="link-btn" onClick={() => onEditarCampo?.('sitio_web')}>Cargar el sitio web</button>
            </p>
          ) : !codigoEnviado ? (
            <form className="ve-form" onSubmit={mandarCodigo} noValidate>
              <label className="ve-texto" htmlFor="ve-email">Te mandamos un código a un email del dominio de tu sitio web.</label>
              <div className="ve-fila">
                <input id="ve-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="rrhh@tuempresa.com.ar" />
                <button type="submit" className="btn-primario" disabled={ocupado === 'email' || !email.trim()}>
                  {ocupado === 'email' ? 'Mandando…' : 'Mandarme el código'}
                </button>
              </div>
            </form>
          ) : (
            <form className="ve-form" onSubmit={confirmar} noValidate>
              <label className="ve-texto" htmlFor="ve-codigo">Escribí el código que mandamos a <b>{email}</b>.</label>
              <div className="ve-fila">
                <input id="ve-codigo" className="ve-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
                <button type="submit" className="btn-primario" disabled={ocupado === 'codigo' || codigo.replace(/\D/g, '').length !== 6}>
                  {ocupado === 'codigo' ? 'Confirmando…' : 'Confirmar'}
                </button>
                <button type="button" className="link-btn" onClick={() => { setCodigoEnviado(false); setMensaje(''); }}>Cambiar el email</button>
              </div>
            </form>
          )}
          {!dominioOk && (
            <p className="ve-alternativa">
              {doc
                ? <>Recibimos tu constancia de AFIP el {formatFechaDMA(doc.fecha_subida)}: la estamos revisando. </>
                : <>¿Tu empresa no tiene dominio propio? </>}
              <button type="button" className="link-btn" onClick={() => inputDoc.current?.click()} disabled={ocupado === 'doc'}>
                {ocupado === 'doc' ? 'Subiendo…' : doc ? 'Subir otra' : 'Subí la constancia de inscripción de AFIP'}
              </button>
              <input ref={inputDoc} type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={subirDocumento} hidden />
            </p>
          )}
        </Paso>
      </ol>
      {mensaje && <p className="ve-mensaje" role="status">{mensaje}</p>}
      {error && <div className="error-message">{error}</div>}
    </section>
  );
}
