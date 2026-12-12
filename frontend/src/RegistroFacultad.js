import React, { useEffect, useRef, useState } from 'react';
import LogoRookee from './LogoRookee';
import { Link, useNavigate } from 'react-router-dom';
import './Registro.css';
import AceptacionLegal, { errorAceptacionLegal } from './AceptacionLegal';
import BuscadorSelect from './BuscadorSelect';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import { API_URL } from './config';
import MfaPaso from './MfaPaso';
import { guardarConfianza } from './sessionGuard';
import { ERROR_CONEXION, AYUDA_CONTRASENA } from './textos';
import { claseGrupo, ErrorCampo, resumenErrores, llevarAlPrimero, errorContrasena, errorEmail } from './erroresFormulario';

// Alta de una facultad o bolsa de trabajo (2026-09-25). Una cuenta = una bolsa:
// en la UBA cada facultad tiene la suya (FIUBA, Económicas...), en la UCA hay
// una sola para toda la universidad ("cubre todas las carreras"). La cuenta
// queda pendiente hasta que un administrador la aprueba (ver PanelFacultad.js).
// 2026-09-28: se sumaron CUIT de la universidad (se consulta en AFIP), sigla,
// sitio web, teléfono y ubicación — lo que el admin usa para decidir si
// aprobarla. Provincia, localidad y dirección se sacaron en la Ronda 101 (no
// las usaba nadie). Misma tarjeta ancha que los registros
// de estudiante y empresa (.registro-box-ancha).

const FORM_INICIAL = {
  nombre: '', sigla: '', universidad: '', cuit: '', sitio_web: '',
  todas_las_carreras: false, carreras: [],
  email: '', password: '',
  telefono: '',
  acepta_representacion: false,
  acepta_terminos: false,
  acepta_datos: false,
};

function CampoPassword({ id, rotulo, valor, onChange }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor={id}>{rotulo}</label>
      <div className="password-field">
        <input id={id} type={visible ? 'text' : 'password'} autoComplete="new-password" value={valor} onChange={onChange} />
        <button
          type="button" className="toggle-password-btn" onClick={() => setVisible((v) => !v)} tabIndex={-1}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        >
          <svg className="icon-inline" style={{ margin: 0 }} aria-hidden="true"><use href={visible ? '#i-eye-off' : '#i-eye'} /></svg>
        </button>
      </div>
    </>
  );
}

export default function RegistroFacultad() {
  const navigate = useNavigate();
  const [form, setForm] = useState(FORM_INICIAL);
  const [error, setError] = useState('');
  // Desde el primer intento de enviar, los errores se marcan en cada campo
  // (erroresFormulario.js) en vez de los carteles del navegador.
  const [intentado, setIntentado] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mfaPendiente, setMfaPendiente] = useState(null);

  // Logo (2026-09-28), mismo widget y mismo flujo que RegistroEmpresa.js: se
  // guarda en memoria y se sube a POST /facultades/logo recién cuando la
  // cuenta existe (después del MFA). El círculo+botón toma el alto de la
  // columna Nombre+Sigla de al lado (ResizeObserver).
  const [logoArchivo, setLogoArchivo] = useState(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState(null);
  const [errorLogo, setErrorLogo] = useState('');
  const nombreSiglaColRef = useRef(null);
  const logoWidgetRef = useRef(null);

  useEffect(() => {
    const colEl = nombreSiglaColRef.current;
    const widgetEl = logoWidgetRef.current;
    if (!colEl || !widgetEl) return undefined;
    const ajustarAltura = () => {
      widgetEl.style.height = window.innerWidth <= 480 ? '' : `${colEl.offsetHeight}px`;
    };
    ajustarAltura();
    const observador = new ResizeObserver(ajustarAltura);
    observador.observe(colEl);
    window.addEventListener('resize', ajustarAltura);
    return () => {
      observador.disconnect();
      window.removeEventListener('resize', ajustarAltura);
    };
  }, [mfaPendiente]);

  const handleSeleccionLogo = (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    setErrorLogo('');
    if (!archivo) return;
    if (!/\.(jpe?g|png)$/i.test(archivo.name)) { setErrorLogo('Solo se aceptan imágenes JPG o PNG.'); return; }
    if (archivo.size > 3 * 1024 * 1024) { setErrorLogo('La imagen supera el tamaño máximo permitido (3 MB).'); return; }
    setLogoArchivo(archivo);
    setLogoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(archivo);
    });
  };

  // Prefill al llegar desde "Iniciar sesión con Google" en Login.js sin
  // cuenta creada (ver POST /auth/google/facultad): solo el email. Mismo
  // patrón de sessionStorage que RegistroEmpresa.js.
  useEffect(() => {
    const crudo = sessionStorage.getItem('googleRegistroFacultadPrefill');
    if (!crudo) return;
    sessionStorage.removeItem('googleRegistroFacultadPrefill');
    try {
      const { email } = JSON.parse(crudo);
      if (email) setForm((f) => ({ ...f, email }));
    } catch { /* prefill inválido, se ignora */ }
  }, []);

  // Invitación del panel admin (2026-11-21): el mail trae
  // /registro-facultad?email=… para que llegue con el email cargado.
  useEffect(() => {
    const email = new URLSearchParams(window.location.search).get('email');
    if (email) setForm((f) => (f.email ? f : { ...f, email }));
  }, []);

  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });

  const completarRegistro = async (data) => {
    guardarConfianza('facultad', data.token_confianza);
    localStorage.setItem('token', data.access_token);
    localStorage.setItem('role', 'facultad');
    if (logoArchivo) {
      try {
        const cuerpo = new FormData();
        cuerpo.append('archivo', logoArchivo);
        await fetch(`${API_URL}/facultades/logo`, {
          method: 'POST', headers: { Authorization: `Bearer ${data.access_token}` }, body: cuerpo,
        });
      } catch (err) {
        // No bloquea el alta: se puede volver a cargar desde el perfil.
        console.error('No se pudo guardar el logo de la facultad:', err);
      }
    }
    navigate('/panel-facultad');
  };

  const calcularErrores = () => {
    const e = {};
    if (!form.nombre.trim()) e.nombre = 'Completá el nombre.';
    if (!form.universidad) e.universidad = 'Elegí la universidad.';
    const cuit = form.cuit.replace(/[-\s.]/g, '');
    if (!/^\d{11}$/.test(cuit)) e.cuit = cuit ? 'El CUIT tiene 11 números.' : 'Ingresá el CUIT de la universidad.';
    if (!form.todas_las_carreras && form.carreras.length === 0) e.carreras = 'Elegí al menos una carrera, o marcá que tu bolsa cubre todas.';
    const errMail = errorEmail(form.email);
    if (errMail) e.email = errMail;
    const errClave = errorContrasena(form.password);
    if (errClave) e.password = errClave;
    if (!form.telefono.trim()) e.telefono = 'Ingresá un teléfono de contacto.';
    if (!form.acepta_representacion) e.representacion = 'Tenés que declarar que representás a la institución.';
    const legal = errorAceptacionLegal(form);
    if (legal) e.legales = legal;
    return e;
  };
  const errores = intentado ? calcularErrores() : {};

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const errs = calcularErrores();
    if (Object.keys(errs).length) {
      setIntentado(true);
      llevarAlPrimero(errs);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/auth/registro/facultad`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (response.ok) {
        if (data.access_token) completarRegistro(data);
        else setMfaPendiente(data);
      } else {
        setError(Array.isArray(data.detail) ? data.detail.map((d) => d.msg.replace(/^Value error, /, '')).join(' ') : (data.detail || 'Error al registrarte.'));
      }
    } catch (err) {
      setError(ERROR_CONEXION);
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

  return (
    <div className="registro-container">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-eye-off" viewBox="0 0 24 24"><path d="M3 3l18 18" /><path d="M9.9 5.2C10.6 5.1 11.3 5 12 5c6.5 0 10 7 10 7-.6 1.1-1.5 2.4-2.7 3.5M6.4 6.4C3.8 8.1 2 12 2 12s3.5 7 10 7c1.1 0 2.1-.2 3-.5" /></symbol>
      </svg>
      <div className="registro-box registro-box-ancha registro-facultad">
        <div className="registro-pasos-encabezado">
          <LogoRookee className="marca-logo-acceso registro-pasos-logo" />
        </div>
        <div className="registro-intro">
          <h2 className="registro-pasos-titulo">Creá la cuenta de tu facultad</h2>
          <p className="registro-pasos-bajada">La revisamos antes de habilitarla. Mientras tanto podés entrar y completar tu perfil.</p>
        </div>

        <form onSubmit={handleSubmit} className="registro-form perfil-form" noValidate>
          <div className="detalle-seccion perfil-empresa-primera-seccion">
            <h3 className="detalle-seccion-titulo">1. Tu facultad o bolsa de trabajo</h3>
            <div className="registro-foto-nombre-row">
              <div className="registro-foto-widget" ref={logoWidgetRef}>
                <input type="file" id="registro-logo-input" accept="image/jpeg,image/png" onChange={handleSeleccionLogo} style={{ display: 'none' }} />
                <label htmlFor="registro-logo-input" className="registro-foto-circulo">
                  {logoPreviewUrl ? (
                    <img src={logoPreviewUrl} alt="Vista previa del logo" />
                  ) : (
                    <span className="registro-foto-placeholder-texto">Menor a 3MB<br />JPG o PNG</span>
                  )}
                </label>
                <label htmlFor="registro-logo-input" className="registro-foto-btn">
                  {logoArchivo ? 'Cambiar logo' : 'Cargar logo'}
                </label>
                {errorLogo && <div className="error-message">{errorLogo}</div>}
              </div>
              <div className="registro-nombre-apellido-col" ref={nombreSiglaColRef}>
                <div className={claseGrupo(errores, 'nombre')} data-campo="nombre">
                  <label htmlFor="nombre">Nombre</label>
                  <input id="nombre" type="text" placeholder="Ej: Facultad de Ingeniería" value={form.nombre} onChange={set('nombre')} />
                  <ErrorCampo errores={errores} campo="nombre" />
                </div>
                <div className="form-group">
                  <label htmlFor="sigla">Sigla <span className="registro-opcional">(opcional)</span></label>
                  <input id="sigla" type="text" placeholder="Ej: FIUBA" value={form.sigla} onChange={set('sigla')} maxLength={30} />
                </div>
              </div>
            </div>
            <div className="form-row">
              <div className={claseGrupo(errores, 'universidad')} data-campo="universidad">
                <label htmlFor="universidad">Universidad</label>
                <BuscadorSelect
                  id="universidad" opciones={UNIVERSIDADES_DISPONIBLES} valor={form.universidad}
                  onChange={(v) => setForm({ ...form, universidad: v })} placeholder="Buscar universidad..."
                />
                <ErrorCampo errores={errores} campo="universidad" />
              </div>
              <div className={claseGrupo(errores, 'cuit')} data-campo="cuit">
                <label htmlFor="cuit">CUIT de la universidad</label>
                <input id="cuit" type="text" inputMode="numeric" placeholder="Ej: 30-12345678-9" value={form.cuit} onChange={set('cuit')} />
                <ErrorCampo errores={errores} campo="cuit" />
              </div>
            </div>
            <p className="campo-ayuda">Las facultades usan el CUIT de su universidad. Lo verificamos en el padrón de AFIP.</p>
            <div className="form-group">
              <label htmlFor="sitio_web">Sitio web <span className="registro-opcional">(opcional)</span></label>
              <input id="sitio_web" type="text" placeholder="https://..." value={form.sitio_web} onChange={set('sitio_web')} />
            </div>
          </div>

          <div className="detalle-seccion">
            <h3 className="detalle-seccion-titulo">2. Carreras que cubre</h3>
            <div className="checkbox-group">
              <label className={`checkbox-option${form.todas_las_carreras ? ' checkbox-option-marcado' : ''}`}>
                <input
                  type="checkbox" checked={form.todas_las_carreras}
                  onChange={(e) => setForm({ ...form, todas_las_carreras: e.target.checked })}
                />
                Mi bolsa cubre todas las carreras de la universidad
              </label>
            </div>
            {!form.todas_las_carreras && (
              <div className={claseGrupo(errores, 'carreras')} data-campo="carreras">
                <label htmlFor="carreras">Carreras</label>
                <BuscadorMultiSelect
                  id="carreras" opciones={CARRERAS_DISPONIBLES} valores={form.carreras}
                  onChange={(lista) => setForm({ ...form, carreras: lista })} placeholder="Buscar carrera..."
                />
                <ErrorCampo errores={errores} campo="carreras" />
              </div>
            )}
            <p className="campo-ayuda">Solo vas a ver a los estudiantes y jóvenes profesionales de tu universidad de estas carreras.</p>
          </div>

          <div className="detalle-seccion">
            <h3 className="detalle-seccion-titulo">3. Cuenta y contacto</h3>
            <div className={claseGrupo(errores, 'email')} data-campo="email">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" placeholder="bolsa@facultad.edu.ar" value={form.email} onChange={set('email')} />
              <ErrorCampo errores={errores} campo="email" />
              <p className="campo-ayuda">Usá el email institucional de la bolsa (por ejemplo, @fi.uba.ar).</p>
            </div>
            <div className="form-row">
              <div className={claseGrupo(errores, 'password')} data-campo="password">
                <CampoPassword id="password" rotulo="Contraseña" valor={form.password} onChange={set('password')} />
                {errores.password
                  ? <ErrorCampo errores={errores} campo="password" />
                  : <p className="campo-ayuda">{AYUDA_CONTRASENA}</p>}
              </div>
              <div className={claseGrupo(errores, 'telefono')} data-campo="telefono">
                <label htmlFor="telefono">Teléfono</label>
                <input id="telefono" type="tel" autoComplete="tel" placeholder="Ej: +54 11 1234-5678" value={form.telefono} onChange={set('telefono')} />
                <ErrorCampo errores={errores} campo="telefono" />
              </div>
            </div>
            <div className="checkbox-group" data-campo="representacion">
              <label className={`checkbox-option${form.acepta_representacion ? ' checkbox-option-marcado' : ''}${errores.representacion ? ' checkbox-option-falta' : ''}`}>
                <input
                  type="checkbox" checked={form.acepta_representacion}
                  onChange={(e) => setForm({ ...form, acepta_representacion: e.target.checked })}
                />
                Declaro que represento a esta institución y que puedo gestionar su bolsa de trabajo.
              </label>
              <ErrorCampo errores={errores} campo="representacion" />
            </div>
          </div>

          <AceptacionLegal form={form} error={errores.legales} onCambio={(campo, valor) => setForm((f) => ({ ...f, [campo]: valor }))} />

          {(error || resumenErrores(errores)) && <div className="error-message" role="alert">{error || resumenErrores(errores)}</div>}
          <button type="submit" className="registro-btn" disabled={loading}>
            {loading ? 'Creando cuenta...' : 'Crear cuenta'}
          </button>
        </form>

        <div className="registro-footer">
          <p>¿Ya tenés cuenta? <Link to="/ingresar">Iniciá sesión</Link></p>
        </div>
      </div>
    </div>
  );
}
