import React, { useState, useEffect } from 'react';
import LogoRookee from './LogoRookee';
import { Link, useNavigate } from 'react-router-dom';
import './Registro.css';
import './RegistroEmpresa.css';
import { claseGrupo, ErrorCampo, resumenErrores, llevarAlPrimero, errorContrasena, errorEmail } from './erroresFormulario';
import AceptacionLegal, { errorAceptacionLegal } from './AceptacionLegal';
import BuscadorSelect from './BuscadorSelect';
import GoogleSignInButton from './GoogleSignInButton';
import { INDUSTRIAS_DISPONIBLES } from './data/industrias';
import { OTRA_OPCION } from './data/ubicaciones';
import SedesForm, { SEDE_VACIA, errorSedes, sedesParaEnviar } from './SedesForm';
import { API_URL } from './config';
import MfaPaso from './MfaPaso';
import { guardarConfianza } from './sessionGuard';
import { CANTIDAD_EMPLEADOS_OPCIONES, TIPO_EMPRESA_OPCIONES, ROLES_CONTACTO } from './data/empresas';
import { ERROR_CONEXION, AYUDA_CONTRASENA } from './textos';

// Registro de empresa en dos pasos (Ronda 84, 2026-11-12, boceto aprobado
// https://claude.ai/artifact/K4DhfeTRpZ8dpNzuwburZp), con el mismo armazón que
// el del rookee (Registro.js): 1 Tu cuenta (quién la crea) y 2 Tu empresa
// (datos para verificarla, cómo la ven los rookees, dónde está y cómo es).
// Teléfono, descripción, redes y otras sedes se completan después desde
// "Perfil Empresa".

const OTRO_RUBRO = 'Otro (no está en la lista)';

const FORM_INICIAL = {
  contacto_nombre: '',
  contacto_apellido: '',
  contacto_rol: '',
  email: '',
  password: '',
  acepta_terminos: false,
  acepta_datos: false,
  acepta_representacion: false,
  cuit: '',
  razon_social: '',
  sitio_web: '',
  nombre_comercial: '',
  industria: '',
  industria_otra: '',
  sedes: [{ ...SEDE_VACIA, principal: true }],
  tipo_empresa: '',
  cantidad_empleados: '',
};

export default function RegistroEmpresa() {
  const navigate = useNavigate();
  const [paso, setPaso] = useState(1);
  const [mfaPendiente, setMfaPendiente] = useState(null);
  const [form, setForm] = useState(FORM_INICIAL);
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // El logo se guarda en memoria y se sube a POST /empresas/logo recién
  // cuando la cuenta existe (después del MFA).
  const [logoArchivo, setLogoArchivo] = useState(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState(null);
  const [errorLogo, setErrorLogo] = useState('');

  // Prefill desde "Continuar con Google" en el login (cuenta inexistente).
  useEffect(() => {
    const crudo = sessionStorage.getItem('googleRegistroEmpresaPrefill');
    if (!crudo) return;
    sessionStorage.removeItem('googleRegistroEmpresaPrefill');
    try {
      const { email, nombre, apellido } = JSON.parse(crudo);
      setForm((f) => ({
        ...f,
        email: email || f.email,
        contacto_nombre: nombre || f.contacto_nombre,
        contacto_apellido: apellido || f.contacto_apellido,
      }));
    } catch { /* prefill inválido, se ignora */ }
  }, []);

  const cambiar = (campo, valor) => {
    setForm((f) => ({ ...f, [campo]: valor }));
    setError('');
  };
  const handleChange = (e) => cambiar(e.target.name, e.target.value);

  const handleSeleccionLogo = (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    setErrorLogo('');
    if (!archivo) return;
    if (!/\.(jpe?g|png)$/i.test(archivo.name)) {
      setErrorLogo('Solo se aceptan imágenes JPG o PNG.');
      return;
    }
    if (archivo.size > 3 * 1024 * 1024) {
      setErrorLogo('La imagen supera el tamaño máximo permitido (3 MB).');
      return;
    }
    setLogoArchivo(archivo);
    setLogoPreviewUrl((prevUrl) => {
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      return URL.createObjectURL(archivo);
    });
  };

  // "Continuar con Google": si ya hay una empresa con ese email manda a
  // iniciar sesión; si no, completa nombre, apellido y email.
  const registroConGoogle = async (credential) => {
    setError('');
    try {
      const res = await fetch(`${API_URL}/auth/google/empresa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.detail || 'No se pudo usar tu cuenta de Google.'); return; }
      if (!data.requiere_registro) {
        setError('Ya hay una cuenta de empresa con ese email. Iniciá sesión.');
        return;
      }
      setForm((f) => ({
        ...f,
        contacto_nombre: data.nombre || f.contacto_nombre,
        contacto_apellido: data.apellido || f.contacto_apellido,
        email: data.email || f.email,
      }));
    } catch (err) {
      setError(ERROR_CONEXION);
      console.error(err);
    }
  };

  // Devuelven { campo: mensaje } en el orden de la pantalla (erroresFormulario.js).
  const erroresPaso1 = () => {
    const e = {};
    if (!form.contacto_nombre.trim()) e.contacto_nombre = 'Completá tu nombre.';
    if (!form.contacto_apellido.trim()) e.contacto_apellido = 'Completá tu apellido.';
    const errMail = errorEmail(form.email, 'Ingresá tu email laboral.');
    if (errMail) e.email = errMail;
    const errClave = errorContrasena(form.password);
    if (errClave) e.password = errClave;
    return e;
  };

  const cuitLimpio = form.cuit.replace(/[-\s]/g, '');
  const erroresPaso2 = () => {
    const e = {};
    if (!/^\d{11}$/.test(cuitLimpio)) e.cuit = cuitLimpio ? 'El CUIT tiene 11 números.' : 'Ingresá el CUIT.';
    if (!form.razon_social.trim()) e.razon_social = 'Completá la razón social.';
    if (!form.industria || (form.industria === OTRA_OPCION && !form.industria_otra.trim())) e.industria = 'Elegí el rubro de la empresa.';
    const errSedes = errorSedes(form.sedes);
    if (errSedes) e.sedes = errSedes;
    const legal = errorAceptacionLegal(form, 'empresa');
    if (legal) e.legales = legal;
    return e;
  };

  const [intentados, setIntentados] = useState({});
  const errores = intentados[paso] ? (paso === 1 ? erroresPaso1() : erroresPaso2()) : {};

  const irAlPaso2 = (e) => {
    e.preventDefault();
    setError('');
    const errs = erroresPaso1();
    if (Object.keys(errs).length) {
      setIntentados((i) => ({ ...i, 1: true }));
      llevarAlPrimero(errs);
      return;
    }
    setPaso(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const volverAlPaso1 = () => {
    setError('');
    setPaso(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Se ejecuta recién cuando el MFA quedó confirmado (MfaPaso).
  const completarRegistro = async (data) => {
    guardarConfianza('empresa', data.token_confianza);
    localStorage.setItem('token', data.access_token);
    localStorage.setItem('role', 'empresa');

    if (logoArchivo) {
      try {
        const cuerpoLogo = new FormData();
        cuerpoLogo.append('archivo', logoArchivo);
        await fetch(`${API_URL}/empresas/logo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${data.access_token}` },
          body: cuerpoLogo,
        });
      } catch (errLogo) {
        console.error('No se pudo guardar el logo de la empresa:', errLogo);
      }
    }

    navigate('/panel-empresa');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const errs1 = erroresPaso1();
    if (Object.keys(errs1).length) {
      setIntentados({ 1: true });
      setPaso(1);
      llevarAlPrimero(errs1);
      return;
    }
    const errs = erroresPaso2();
    if (Object.keys(errs).length) {
      setIntentados((i) => ({ ...i, 2: true }));
      llevarAlPrimero(errs);
      return;
    }

    setLoading(true);
    try {
      const body = {
        acepta_terminos: form.acepta_terminos,
        acepta_datos: form.acepta_datos,
        acepta_representacion: form.acepta_representacion,
        contacto_nombre: form.contacto_nombre.trim(),
        contacto_apellido: form.contacto_apellido.trim(),
        contacto_rol: form.contacto_rol || null,
        email: form.email.trim(),
        password: form.password,
        cuit: cuitLimpio,
        razon_social: form.razon_social.trim(),
        sitio_web: form.sitio_web.trim() || null,
        nombre_comercial: form.nombre_comercial.trim() || null,
        industria: form.industria === OTRA_OPCION ? form.industria_otra.trim() : form.industria,
        sedes: sedesParaEnviar(form.sedes),
        tipo_empresa: form.tipo_empresa || null,
        cantidad_empleados: form.cantidad_empleados || null,
      };

      const response = await fetch(`${API_URL}/auth/registro/empresa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();

      if (response.ok) {
        // MFA obligatorio: el registro devuelve un token intermedio, no una sesión.
        if (data.access_token) await completarRegistro(data);
        else setMfaPendiente(data);
      } else {
        const detalle = Array.isArray(data.detail)
          ? data.detail.map((d) => (d.msg || '').replace(/^Value error, /, '')).join(' ')
          : (data.detail || 'Error al registrar la empresa.');
        setError(detalle);
      }
    } catch (err) {
      setError(ERROR_CONEXION);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  if (mfaPendiente) {
    return (
      <div className="registro-container">
        <div className="registro-box registro-box-angosta">
          <div className="registro-header">
            <h1><LogoRookee className="marca-logo-acceso" /></h1>
            <p>Un paso más: protegé tu cuenta</p>
          </div>
          <MfaPaso mfa={mfaPendiente} onExito={completarRegistro} />
        </div>
      </div>
    );
  }

  const dominioEmail = form.email.includes('@') ? form.email.split('@')[1].trim() : '';

  return (
    <div className="registro-container">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-eye-off" viewBox="0 0 24 24"><path d="M3 3l18 18" /><path d="M9.9 5.2C10.6 5.1 11.3 5 12 5c6.5 0 10 7 10 7-.6 1.1-1.5 2.4-2.7 3.5M6.4 6.4C3.8 8.1 2 12 2 12s3.5 7 10 7c1.1 0 2.1-.2 3-.5" /></symbol>
        <symbol id="i-escudo" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></symbol>
      </svg>
      <div className="registro-box registro-pasos registro-empresa">
        <div className="registro-pasos-encabezado">
          <LogoRookee className="marca-logo-acceso registro-pasos-logo" />
          <ol className="registro-pasos-lista" aria-label="Pasos">
            <li className={paso === 1 ? 'activo' : 'hecho'} aria-current={paso === 1 ? 'step' : undefined}><span>{paso === 1 ? '1' : '✓'}</span>Tu cuenta</li>
            <li className="registro-pasos-raya" aria-hidden="true" />
            <li className={paso === 2 ? 'activo' : ''} aria-current={paso === 2 ? 'step' : undefined}><span>2</span>Tu empresa</li>
          </ol>
        </div>

        {paso === 1 ? (
          <form onSubmit={irAlPaso2} className="registro-form" noValidate>
            <div>
              <h2 className="registro-pasos-titulo">Creá la cuenta de tu empresa</h2>
              <p className="registro-pasos-bajada">Te lleva unos minutos.</p>
            </div>

            {process.env.REACT_APP_GOOGLE_CLIENT_ID && (
              <>
                <GoogleSignInButton onCredential={registroConGoogle} label="Continuar con Google" className="login-btn-google" />
                <div className="registro-separador" aria-hidden="true"><span>o con tu email</span></div>
              </>
            )}

            <div className="form-row">
              <div className={claseGrupo(errores, 'contacto_nombre')} data-campo="contacto_nombre">
                <label htmlFor="contacto_nombre">Nombre</label>
                <input id="contacto_nombre" name="contacto_nombre" type="text" autoComplete="given-name" value={form.contacto_nombre} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="contacto_nombre" />
              </div>
              <div className={claseGrupo(errores, 'contacto_apellido')} data-campo="contacto_apellido">
                <label htmlFor="contacto_apellido">Apellido</label>
                <input id="contacto_apellido" name="contacto_apellido" type="text" autoComplete="family-name" value={form.contacto_apellido} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="contacto_apellido" />
              </div>
            </div>

            <fieldset className="registro-empresa-grupo">
              <legend>Tu rol en la empresa <span className="registro-opcional">(opcional)</span></legend>
              <div className="registro-empresa-pastillas">
                {ROLES_CONTACTO.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    className={form.contacto_rol === r.value ? 'activo' : ''}
                    aria-pressed={form.contacto_rol === r.value}
                    onClick={() => cambiar('contacto_rol', form.contacto_rol === r.value ? '' : r.value)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className={claseGrupo(errores, 'email')} data-campo="email">
              <label htmlFor="email">Email laboral</label>
              <input id="email" name="email" type="email" autoComplete="email" placeholder="nombre@tuempresa.com" value={form.email} onChange={handleChange} />
              <ErrorCampo errores={errores} campo="email" />
              <p className="campo-ayuda">Con el de la empresa (no Gmail ni Hotmail) te verificamos más rápido.</p>
            </div>

            <div className={claseGrupo(errores, 'password')} data-campo="password">
              <label htmlFor="password">Contraseña</label>
              <div className="password-field">
                <input
                  id="password"
                  name="password"
                  type={mostrarPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={handleChange}
                />
                <button
                  type="button"
                  className="toggle-password-btn"
                  onClick={() => setMostrarPassword((v) => !v)}
                  tabIndex={-1}
                  aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  <svg className="icon-inline" style={{ margin: 0 }} aria-hidden="true"><use href={mostrarPassword ? '#i-eye-off' : '#i-eye'} /></svg>
                </button>
              </div>
              {errores.password
                ? <ErrorCampo errores={errores} campo="password" />
                : <p className="campo-ayuda">{AYUDA_CONTRASENA}</p>}
            </div>

            {(error || resumenErrores(errores)) && <div className="error-message" role="alert">{error || resumenErrores(errores)}</div>}

            <button type="submit" className="registro-btn">Siguiente</button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="registro-form" noValidate>
            <div>
              <h2 className="registro-pasos-titulo">Tu empresa</h2>
              <p className="registro-pasos-bajada">Con esto la verificamos. Lo demás lo sumás después desde el perfil.</p>
            </div>

            <h3 className="registro-seccion-titulo">Para verificarla</h3>
            <div className="form-row">
              <div className={claseGrupo(errores, 'cuit')} data-campo="cuit">
                <label htmlFor="cuit">CUIT</label>
                <input id="cuit" name="cuit" type="text" inputMode="numeric" placeholder="30-12345678-9" value={form.cuit} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="cuit" />
              </div>
              <div className={claseGrupo(errores, 'razon_social')} data-campo="razon_social">
                <label htmlFor="razon_social">Razón social</label>
                <input id="razon_social" name="razon_social" type="text" placeholder="Ej: Acme S.A." value={form.razon_social} onChange={handleChange} />
                <ErrorCampo errores={errores} campo="razon_social" />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="sitio_web">Sitio web <span className="registro-opcional">(opcional)</span></label>
              <input id="sitio_web" name="sitio_web" type="text" placeholder="https://..." value={form.sitio_web} onChange={handleChange} />
            </div>
            <p className="registro-empresa-verificacion">
              <svg className="icon-inline" aria-hidden="true"><use href="#i-escudo" /></svg>
              <span>
                Comparamos el CUIT con AFIP y el sitio web con tu email
                {dominioEmail ? <> (<strong>{dominioEmail}</strong>)</> : null}. Si coinciden, la cuenta queda
                verificada al instante; si no, la revisamos a mano.
              </span>
            </p>

            <h3 className="registro-seccion-titulo">Cómo la ven los rookees</h3>
            <div className="registro-empresa-identidad">
              <div className="registro-foto-widget">
                <input type="file" id="registro-logo-input" accept="image/jpeg,image/png" onChange={handleSeleccionLogo} style={{ display: 'none' }} />
                <label htmlFor="registro-logo-input" className="registro-foto-circulo">
                  {logoPreviewUrl ? (
                    <img src={logoPreviewUrl} alt="Vista previa del logo" />
                  ) : (
                    <span className="registro-foto-placeholder-texto">JPG o PNG<br />hasta 3 MB</span>
                  )}
                </label>
                <label htmlFor="registro-logo-input" className="registro-foto-btn">
                  {logoArchivo ? 'Cambiar logo' : 'Cargar logo'}
                </label>
              </div>
              <div className="registro-empresa-identidad-campos">
                <div className="form-group">
                  <label htmlFor="nombre_comercial">Nombre comercial <span className="registro-opcional">(opcional)</span></label>
                  <input id="nombre_comercial" name="nombre_comercial" type="text" placeholder="Cómo te conocen los rookees" value={form.nombre_comercial} onChange={handleChange} />
                </div>
                <div className={claseGrupo(errores, 'industria')} data-campo="industria">
                  <label htmlFor="industria">Rubro</label>
                  <BuscadorSelect
                    id="industria"
                    opciones={INDUSTRIAS_DISPONIBLES}
                    valor={form.industria === OTRA_OPCION ? OTRO_RUBRO : form.industria}
                    onChange={(v) => cambiar('industria', v === OTRO_RUBRO ? OTRA_OPCION : v)}
                    placeholder="Buscá tu rubro"
                    opcionExtra={OTRO_RUBRO}
                  />
                  {form.industria === OTRA_OPCION && (
                    <input aria-label="¿Cuál es tu rubro?" name="industria_otra" type="text" placeholder="¿Cuál?" value={form.industria_otra} onChange={handleChange} />
                  )}
                  <ErrorCampo errores={errores} campo="industria" />
                </div>
              </div>
            </div>
            {errorLogo && <div className="error-message">{errorLogo}</div>}

            <h3 className="registro-seccion-titulo">Dónde está</h3>
            <div data-campo="sedes">
              <SedesForm soloUna sedes={form.sedes} onChange={(sedes) => cambiar('sedes', sedes)} />
              <ErrorCampo errores={errores} campo="sedes" />
            </div>

            <h3 className="registro-seccion-titulo">Cómo es</h3>
            {/* En pastillas, como la cantidad de empleados (2026-11-24): las
                tarjetas ocupaban unos 250 px más en el celular. */}
            <fieldset className="registro-empresa-grupo">
              <legend>Tipo de empresa <span className="registro-opcional">(opcional)</span></legend>
              <div className="registro-empresa-pastillas">
                {TIPO_EMPRESA_OPCIONES.map((op) => (
                  <button
                    key={op}
                    type="button"
                    className={form.tipo_empresa === op ? 'activo' : ''}
                    aria-pressed={form.tipo_empresa === op}
                    onClick={() => cambiar('tipo_empresa', form.tipo_empresa === op ? '' : op)}
                  >
                    {op}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="registro-empresa-grupo">
              <legend>Cantidad de empleados <span className="registro-opcional">(opcional)</span></legend>
              <div className="registro-empresa-pastillas">
                {CANTIDAD_EMPLEADOS_OPCIONES.map((op) => (
                  <button
                    key={op}
                    type="button"
                    className={form.cantidad_empleados === op ? 'activo' : ''}
                    aria-pressed={form.cantidad_empleados === op}
                    onClick={() => cambiar('cantidad_empleados', form.cantidad_empleados === op ? '' : op)}
                  >
                    {op}
                  </button>
                ))}
              </div>
            </fieldset>

            {/* Las casillas legales van al final, junto a "Crear cuenta", como en
                el registro del rookee: en el paso 1 parecía que ahí terminaba. */}
            <AceptacionLegal rol="empresa" form={form} error={errores.legales} onCambio={cambiar} />

            {(error || resumenErrores(errores)) && <div className="error-message" role="alert">{error || resumenErrores(errores)}</div>}

            <div className="registro-pasos-acciones">
              <button type="button" className="btn-secundario-outline btn-grande" onClick={volverAlPaso1} disabled={loading}>← Atrás</button>
              <button type="submit" className="registro-btn" disabled={loading}>
                {loading ? 'Creando cuenta...' : 'Crear cuenta'}
              </button>
            </div>
          </form>
        )}

        <div className="registro-footer">
          <p>¿Ya tenés cuenta? <Link to="/ingresar">Iniciá sesión</Link></p>
          <p>¿Buscás trabajo o pasantía? <Link to="/registro">Creá tu cuenta de rookee</Link></p>
        </div>
      </div>
    </div>
  );
}
