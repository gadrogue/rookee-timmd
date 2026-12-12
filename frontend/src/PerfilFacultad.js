import React, { useCallback, useEffect, useState } from 'react';
import BajaCuenta from './BajaCuenta';
import Cargando from './Cargando';
import EquipoEmpresa from './EquipoEmpresa';
import ModalConfirmacion from './ModalConfirmacion';
import BuscadorSelect from './BuscadorSelect';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { API_URL } from './config';
import { api, Aviso } from './panelComun';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import { useGuardiaSalida, useHuella } from './salidaSinGuardar';
import { avisarError, avisarOk } from './avisosFlotantes';
import './PerfilFacultad.css';

// Perfil de la facultad (rediseño Ronda 101, 2026-12-02, boceto aprobado
// https://claude.ai/artifact/9uTY9oJtBr9RLdUhxihpRW). Antes era un formulario
// de alta a la vista; ahora es donde se configura la bolsa:
//   1 Tu bolsa de trabajo  2 A quién cubre (rookees por carrera + link y QR de
//   registro)  3 Cómo trabajás con rookee (revisión de aplicaciones, empresas
//   con acceso limitado, avisos)  4 Equipo  5 Datos de la cuenta.
// Se sacaron provincia, localidad, dirección y "Miembro desde" (nadie los
// usaba). Lo que cambia la bolsa (editar, la revisión, el logo, la baja) es
// solo de los administradores del equipo; un miembro lo ve sin poder tocarlo.

function formDesdeCuenta(c) {
  return {
    nombre: c.nombre || '', universidad: c.universidad || '', cuit: c.cuit || '', sigla: c.sigla || '',
    sitio_web: c.sitio_web || '', todas_las_carreras: !!c.todas_las_carreras, carreras: c.carreras || [],
    telefono: c.telefono || '',
  };
}

function formatearCuit(c) {
  return c && c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c;
}

function Dato({ rotulo, children, agregar, onAgregar, ayuda }) {
  if (!children && !onAgregar) return null;
  return (
    <div className="perfil-item">
      <span className="perfil-label">{rotulo}</span>
      <span className="perfil-value">
        {children || (
          <button type="button" className="link-btn facultad-agregar" onClick={onAgregar}>+ {agregar}</button>
        )}
      </span>
      {ayuda && children && <span className="pfac-ayuda">{ayuda}</span>}
    </div>
  );
}

function Seccion({ n, titulo, primera, extra, children }) {
  return (
    <div className={`detalle-seccion${primera ? ' perfil-empresa-primera-seccion' : ''}`}>
      <div className="pfac-seccion-cabecera">
        <h3 className="detalle-seccion-titulo">{n}. {titulo}</h3>
        {extra}
      </div>
      {children}
    </div>
  );
}

// 2. A quién cubre: los rookees de cada carrera (así se ve si el alcance está
// bien configurado) y el link para difundir.
function AlcanceBolsa({ cuenta, alcance, irA }) {
  const [copiado, setCopiado] = useState(false);
  const carreras = alcance?.por_carrera;
  const maximo = carreras ? Math.max(1, ...carreras.map((c) => c.rookees)) : 1;
  const universidad = cuenta.universidad;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(alcance.link_registro);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      document.getElementById('pfac-link')?.select();
      avisarError('No se pudo copiar: el link quedó seleccionado para que lo copies vos.');
    }
  };
  const descargarQR = async () => {
    try {
      const r = await fetch(`${API_URL}/facultades/mi-cuenta/qr`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `registro-rookee-${(cuenta.sigla || 'facultad').toLowerCase().replace(/\s+/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      avisarError('No se pudo descargar el QR. Probá de nuevo.');
    }
  };

  if (!cuenta.aprobada) {
    return (
      <>
        {cuenta.todas_las_carreras
          ? <p className="perfil-value">Todas las carreras de la universidad</p>
          : <div className="facultad-carreras-chips">{cuenta.carreras.map((c) => <span key={c} className="facultad-carrera-chip">{c}</span>)}</div>}
        <p className="pfac-ayuda">Cuando aprobemos la cuenta vas a ver cuántos rookees tenés en cada carrera y el link para sumar a tus estudiantes.</p>
      </>
    );
  }
  if (!alcance) return <Cargando texto="Cargando tus carreras" />;

  return (
    <>
      <p className="pfac-texto">
        Son tus rookees los que estudian o se recibieron en {cuenta.todas_las_carreras ? 'cualquier carrera' : 'estas carreras'} de {universidad}.
        {' '}Hoy son <strong>{alcance.total}</strong>.
        {alcance.total > 0 && <> <button type="button" className="link-btn" onClick={() => irA('estudiantes')}>Ver a todos</button></>}
      </p>
      {carreras.length > 0 && (
        <ul className="pfac-carreras">
          {carreras.map((c) => (
            <li key={c.carrera} className={c.rookees === 0 ? 'pfac-carrera-vacia' : ''}>
              <span className="pfac-carrera-nombre">{c.carrera}</span>
              <span className="pfac-carrera-barra" aria-hidden="true"><span style={{ width: `${Math.round((c.rookees / maximo) * 100)}%` }} /></span>
              <span className="pfac-carrera-cantidad">{c.rookees === 0 ? 'Todavía ningún rookee' : `${c.rookees} ${c.rookees === 1 ? 'rookee' : 'rookees'}`}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="pfac-difundir">
        <div className="pfac-difundir-texto">
          <p className="pfac-difundir-titulo">Sumá a tus estudiantes</p>
          <p className="pfac-ayuda">Quien entra por este link ya tiene elegidas la universidad y tus carreras.</p>
        </div>
        <div className="pfac-difundir-acciones">
          <input id="pfac-link" type="text" readOnly value={alcance.link_registro} aria-label="Link de registro" onFocus={(e) => e.target.select()} />
          <button type="button" className="btn-primario" onClick={copiar}>{copiado ? '¡Copiado!' : 'Copiar link'}</button>
          <button type="button" className="btn-secundario-outline" onClick={descargarQR}>Descargar QR</button>
        </div>
      </div>
    </>
  );
}

// 3. Cómo trabajás con rookee. La revisión de aplicaciones se prendía en
// Postulaciones; desde la Ronda 101 vive acá (Postulaciones solo dice cómo está).
function ReglasBolsa({ cuenta, alcance, esAdmin, irA, onCuentaCambiada }) {
  const [guardando, setGuardando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);

  const cambiar = async (activada) => {
    setGuardando(true);
    try {
      const { aprobadas_automaticamente: aprobadas = 0, ...nueva } = await api(
        '/facultades/mediacion/configuracion', { metodo: 'PUT', cuerpo: { mediacion_activada: activada } },
      );
      onCuentaCambiada(nueva);
      const detalle = aprobadas ? ` Se aprobaron ${aprobadas} aplicaci${aprobadas === 1 ? 'ón pendiente' : 'ones pendientes'}.` : '';
      avisarOk(activada ? 'Ahora revisás las aplicaciones antes de que las vea la empresa.' : `Dejaste de revisar las aplicaciones.${detalle}`);
    } catch (e) {
      avisarError(e.message);
    } finally {
      setGuardando(false);
      setConfirmarApagar(false);
    }
  };

  const limitadas = alcance?.empresas_limitadas || [];
  return (
    <>
      <div className="pfac-reglas">
        <div className="pfac-regla">
          <div className="pfac-regla-texto">
            <p className="pfac-regla-titulo">Revisar las aplicaciones a búsquedas gratis</p>
            <p className="pfac-ayuda">La empresa ve a tu rookee recién cuando lo aprobás. Si no la revisás en 14 días, se aprueba sola.</p>
          </div>
          {esAdmin ? (
            <label className="pfac-interruptor">
              <input
                type="checkbox" role="switch" checked={!!cuenta.mediacion_activada} disabled={guardando}
                aria-label="Revisar las aplicaciones a búsquedas gratis"
                onChange={(e) => (e.target.checked ? cambiar(true) : setConfirmarApagar(true))}
              />
              <span aria-hidden="true" />
            </label>
          ) : (
            <span className="pfac-regla-valor">{cuenta.mediacion_activada ? 'Sí' : 'No'}</span>
          )}
        </div>
        <div className="pfac-regla">
          <div className="pfac-regla-texto">
            <p className="pfac-regla-titulo">Empresas con acceso limitado</p>
            <p className="pfac-ayuda">
              {limitadas.length === 0 ? 'Ninguna.' : (
                <>
                  {limitadas.length} {limitadas.length === 1 ? 'empresa' : 'empresas'}:{' '}
                  {limitadas.map((e, i) => (
                    <React.Fragment key={e.id}>
                      {i > 0 && ', '}
                      <button type="button" className="link-btn" onClick={() => irA('empresas', { ver: e.id })}>{e.nombre}</button>
                    </React.Fragment>
                  ))}
                  .
                </>
              )}
              {esAdmin && ' Se limita desde el perfil de cada empresa.'}
            </p>
          </div>
          <button type="button" className="link-btn" onClick={() => irA('empresas')}>Ver empresas</button>
        </div>
        <div className="pfac-regla">
          <div className="pfac-regla-texto">
            <p className="pfac-regla-titulo">Tus avisos</p>
            <p className="pfac-ayuda">Cada persona del equipo elige qué le llega por mail.</p>
          </div>
          <button type="button" className="link-btn" onClick={() => irA('notificaciones')}>Configurar notificaciones</button>
        </div>
      </div>
      {!esAdmin && <p className="pfac-ayuda pfac-solo-admin">Estas reglas las cambia un administrador del equipo.</p>}
      {confirmarApagar && (
        <ModalConfirmacion
          titulo="¿Dejar de revisar las aplicaciones?"
          textoConfirmar="Dejar de revisar"
          textoProcesando="Guardando..."
          peligro
          procesando={guardando}
          onConfirmar={() => cambiar(false)}
          onCancelar={() => setConfirmarApagar(false)}
        >
          <p>Las aplicaciones pendientes se aprueban solas y las empresas pasan a ver esos perfiles. Las nuevas les llegan sin tu revisión.</p>
        </ModalConfirmacion>
      )}
    </>
  );
}

export default function PerfilFacultad({ cuenta, onGuardada, onCuentaCambiada, irA }) {
  const esAdmin = !!cuenta.usuario_actual?.es_admin;
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState(() => formDesdeCuenta(cuenta));
  const [aviso, setAviso] = useState({ error: '', ok: '' });
  const [guardando, setGuardando] = useState(false);
  const set = (campo) => (e) => setF({ ...f, [campo]: e.target.value });
  const [subiendoLogo, setSubiendoLogo] = useState(false);
  const [errorLogo, setErrorLogo] = useState('');
  const [alcance, setAlcance] = useState(null);
  const [equipo, setEquipo] = useState(cuenta.equipo_cantidad || 1);

  const cargarAlcance = useCallback(() => {
    api('/facultades/mi-cuenta/alcance').then(setAlcance).catch(() => setAlcance(null));
  }, []);
  useEffect(() => { cargarAlcance(); }, [cargarAlcance, cuenta.carreras, cuenta.universidad]);

  // Desde "Equipo" o un aviso (`&ver=equipo`): baja hasta la sección.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('ver') !== 'equipo') return;
    setTimeout(() => document.getElementById('pfac-equipo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }, []);

  const cambiarLogo = async (e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    setErrorLogo('');
    if (!archivo) return;
    if (!/\.(jpe?g|png)$/i.test(archivo.name)) { setErrorLogo('Solo se aceptan imágenes JPG o PNG.'); return; }
    if (archivo.size > 3 * 1024 * 1024) { setErrorLogo('La imagen supera el tamaño máximo permitido (3 MB).'); return; }
    setSubiendoLogo(true);
    try {
      const cuerpo = new FormData();
      cuerpo.append('archivo', archivo);
      const resp = await fetch(`${API_URL}/facultades/logo`, {
        method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, body: cuerpo,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.detail || 'No se pudo subir el logo.');
      onGuardada();
    } catch (err) {
      setErrorLogo(err.message);
    } finally {
      setSubiendoLogo(false);
    }
  };

  const alcanceCambio = f.universidad !== cuenta.universidad
    || f.todas_las_carreras !== cuenta.todas_las_carreras
    || JSON.stringify([...f.carreras].sort()) !== JSON.stringify([...cuenta.carreras].sort());

  // "+ Agregar …" abre la edición con el foco en ese campo (data-campo).
  const [foco, setFoco] = useState(null);
  useEffect(() => {
    if (!editando || !foco) return;
    const grupo = document.querySelector(`.facultad-mi-cuenta [data-campo="${foco}"]`);
    if (grupo) {
      grupo.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const campo = grupo.querySelector('input, textarea, select, button');
      if (campo) setTimeout(() => campo.focus({ preventScroll: true }), 300);
    }
    setFoco(null);
  }, [editando, foco]);

  const empezarEdicion = (campo = null) => {
    setF(formDesdeCuenta(cuenta)); setAviso({ error: '', ok: '' }); setFoco(campo); setEditando(true);
  };
  const agregar = (campo) => (esAdmin ? () => empezarEdicion(campo) : undefined);
  const cancelar = () => { setAviso({ error: '', ok: '' }); setEditando(false); };
  const [confirmarAlcance, setConfirmarAlcance] = useState(false);

  const enviar = async () => {
    setAviso({ error: '', ok: '' });
    setGuardando(true);
    try {
      await api('/facultades/mi-cuenta', { metodo: 'PUT', cuerpo: f });
      setAviso({ error: '', ok: 'Cambios guardados.' });
      setConfirmarAlcance(false);
      setEditando(false);
      onGuardada();
      return true;
    } catch (err) {
      setConfirmarAlcance(false);
      setAviso({ error: err.message, ok: '' });
      return false;
    } finally {
      setGuardando(false);
    }
  };

  // Devuelve si guardó (lo usa también "Guardar y salir"; si hay que
  // confirmar el cambio de universidad o carreras, no sale y pregunta eso).
  const guardar = (e) => {
    e?.preventDefault?.();
    if (!f.universidad) { setAviso({ error: 'Elegí la universidad.', ok: '' }); return false; }
    if (!f.todas_las_carreras && f.carreras.length === 0) { setAviso({ error: 'Elegí al menos una carrera, o marcá que tu bolsa cubre todas.', ok: '' }); return false; }
    if (alcanceCambio && cuenta.aprobada) { setConfirmarAlcance(true); return false; }
    return enviar();
  };

  useGuardiaSalida(useHuella(editando ? f : null), {
    titulo: '¿Guardás los cambios del perfil?',
    texto: 'Estás editando el perfil de la facultad y todavía no guardaste. Si salís sin guardar, se pierde lo que cambiaste.',
    guardar: () => guardar(),
    descartar: cancelar,
  });

  const estadoCuit = cuenta.cuit_afip_valido === true ? 'Verificado en AFIP'
    : cuenta.cuit_afip_valido === false ? 'No figura activo en AFIP' : null;
  const linea = [
    cuenta.universidad,
    cuenta.aprobada ? 'Cuenta aprobada' : 'Pendiente de aprobación',
    `${equipo} ${equipo === 1 ? 'persona' : 'personas'} en el equipo`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="form-card facultad-mi-cuenta">
      <div className="perfil-empresa-header">
        {cuenta.logo_url ? (
          <img src={`${API_URL}${cuenta.logo_url}`} alt="Logo de la facultad" className="perfil-empresa-logo-img" />
        ) : (
          <div className="perfil-empresa-logo-placeholder" aria-hidden="true">
            {(cuenta.sigla || cuenta.nombre || '?').charAt(0).toUpperCase()}
          </div>
        )}
        <div className="pfac-identidad">
          <span className="perfil-empresa-nombre">
            {cuenta.nombre}{cuenta.sigla ? ` (${cuenta.sigla})` : ''}
          </span>
          <span className="pfac-linea">{linea}</span>
        </div>
        {editando && esAdmin && (
          <label className={`cv-upload-btn cv-upload-btn-sm perfil-empresa-cambiar-logo${subiendoLogo ? ' disabled' : ''}`}>
            {subiendoLogo ? 'Subiendo...' : (cuenta.logo_url ? 'Cambiar logo' : 'Cargar logo')}
            <input type="file" accept="image/jpeg,image/png" onChange={cambiarLogo} disabled={subiendoLogo} style={{ display: 'none' }} />
          </label>
        )}
        {!editando && esAdmin && (
          <div className="perfil-encabezado-acciones">
            {!cuenta.logo_url && (
              <label className={`link-btn facultad-agregar${subiendoLogo ? ' disabled' : ''}`}>
                {subiendoLogo ? 'Subiendo...' : '+ Agregar logo'}
                <input type="file" accept="image/jpeg,image/png" onChange={cambiarLogo} disabled={subiendoLogo} style={{ display: 'none' }} />
              </label>
            )}
            <button type="button" className="btn-secundario-outline" onClick={() => empezarEdicion()}>
              <svg className="icon-inline" aria-hidden="true"><use href="#if-pencil" /></svg>Editar perfil
            </button>
          </div>
        )}
      </div>
      {errorLogo && <Aviso error={errorLogo} />}

      {!editando ? (
        <>
          <Seccion n={1} titulo="Tu bolsa de trabajo" primera>
            <div className="perfil-grid">
              <Dato rotulo="Nombre" agregar="Agregar el nombre" onAgregar={agregar('nombre')}>{cuenta.nombre}</Dato>
              <Dato rotulo="Sigla" agregar="Agregar la sigla" onAgregar={agregar('sigla')}>{cuenta.sigla}</Dato>
              <Dato rotulo="Universidad" agregar="Agregar la universidad" onAgregar={agregar('universidad')}>{cuenta.universidad}</Dato>
              <Dato rotulo="Sitio web" agregar="Agregar el sitio web" onAgregar={agregar('sitio_web')}>
                {cuenta.sitio_web && <a href={cuenta.sitio_web} target="_blank" rel="noreferrer">{cuenta.sitio_web.replace(/^https?:\/\//, '')}</a>}
              </Dato>
            </div>
          </Seccion>

          <Seccion n={2} titulo="A quién cubre">
            <AlcanceBolsa cuenta={cuenta} alcance={alcance} irA={irA} />
          </Seccion>

          {cuenta.aprobada && (
            <Seccion n={3} titulo="Cómo trabajás con rookee">
              <ReglasBolsa cuenta={cuenta} alcance={alcance} esAdmin={esAdmin} irA={irA} onCuentaCambiada={onCuentaCambiada} />
            </Seccion>
          )}

          <div id="pfac-equipo">
            <Seccion n={cuenta.aprobada ? 4 : 3} titulo="Equipo">
              <EquipoEmpresa lado="facultad" onCambio={(d) => setEquipo(d.usuarios.filter((u) => !u.pendiente).length)} />
            </Seccion>
          </div>

          <Seccion n={cuenta.aprobada ? 5 : 4} titulo="Datos de la cuenta">
            <div className="perfil-grid">
              <Dato rotulo="CUIT de la universidad" agregar="Agregar el CUIT" onAgregar={agregar('cuit')}>
                {cuenta.cuit && (
                  <>
                    {formatearCuit(cuenta.cuit)}
                    {estadoCuit && <span className="facultad-cuit-estado"> · {estadoCuit}</span>}
                  </>
                )}
              </Dato>
              <Dato rotulo="Email de la bolsa">{cuenta.email}</Dato>
              <Dato rotulo="Teléfono" agregar="Agregar un teléfono" onAgregar={agregar('telefono')}
                ayuda="Solo lo usa el equipo de rookee para comunicarse con ustedes.">
                {cuenta.telefono}
              </Dato>
            </div>
          </Seccion>

          <Aviso ok={aviso.ok} />
          {esAdmin && <BajaCuenta rol="facultad" />}
        </>
      ) : (
        <form className="perfil-form" onSubmit={guardar}>
          <Seccion n={1} titulo="Tu bolsa de trabajo" primera>
            <div className="form-row">
              <div className="form-group" data-campo="nombre">
                <label>Nombre *</label>
                <input type="text" value={f.nombre} onChange={set('nombre')} required />
              </div>
              <div className="form-group" data-campo="sigla">
                <label>Sigla</label>
                <input type="text" value={f.sigla} onChange={set('sigla')} maxLength={30} placeholder="Ej: FIUBA" />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group" data-campo="universidad">
                <label>Universidad *</label>
                <BuscadorSelect
                  id="facultad-universidad" opciones={UNIVERSIDADES_DISPONIBLES} valor={f.universidad}
                  onChange={(v) => setF({ ...f, universidad: v })} placeholder="Buscar universidad..."
                />
              </div>
              <div className="form-group" data-campo="sitio_web">
                <label>Sitio web</label>
                <input type="text" value={f.sitio_web} onChange={set('sitio_web')} placeholder="https://..." />
              </div>
            </div>
          </Seccion>

          <Seccion n={2} titulo="A quién cubre">
            <div className="checkbox-group">
              <label className={`checkbox-option${f.todas_las_carreras ? ' checkbox-option-marcado' : ''}`}>
                <input type="checkbox" checked={f.todas_las_carreras} onChange={(e) => setF({ ...f, todas_las_carreras: e.target.checked })} />
                Mi bolsa cubre todas las carreras de la universidad
              </label>
            </div>
            {!f.todas_las_carreras && (
              <div className="form-group" data-campo="carreras">
                <label>Carreras *</label>
                <BuscadorMultiSelect
                  opciones={CARRERAS_DISPONIBLES} valores={f.carreras}
                  onChange={(lista) => setF({ ...f, carreras: lista })} placeholder="Buscar carrera..."
                />
              </div>
            )}
            <p className="campo-ayuda">Cambiar la universidad o las carreras deja la cuenta pendiente de aprobación de nuevo.</p>
          </Seccion>

          <Seccion n={3} titulo="Datos de la cuenta">
            <div className="form-row">
              <div className="form-group" data-campo="cuit">
                <label>CUIT de la universidad *</label>
                <input type="text" inputMode="numeric" value={f.cuit} onChange={set('cuit')} placeholder="Ej: 30-12345678-9" required />
              </div>
              <div className="form-group" data-campo="telefono">
                <label>Teléfono *</label>
                <input type="tel" value={f.telefono} onChange={set('telefono')} placeholder="Ej: +54 11 1234-5678" required />
                <p className="campo-ayuda">Solo lo usa el equipo de rookee para comunicarse con ustedes.</p>
              </div>
            </div>
          </Seccion>

          <Aviso error={aviso.error} />
          <div className="perfil-form-actions">
            <button type="submit" className="btn-primario" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
            <button type="button" className="btn-secundario-outline" onClick={cancelar} disabled={guardando}>Cancelar</button>
          </div>
        </form>
      )}
      {confirmarAlcance && (
        <ModalConfirmacion
          titulo="¿Cambiar la universidad o las carreras?"
          textoConfirmar="Guardar y pedir aprobación"
          textoProcesando="Guardando..."
          procesando={guardando}
          onConfirmar={enviar}
          onCancelar={() => setConfirmarAlcance(false)}
        >
          <p>Tu cuenta vuelve a quedar pendiente de aprobación: hasta que la revisemos no vas a ver a tus rookees.</p>
        </ModalConfirmacion>
      )}
    </div>
  );
}
