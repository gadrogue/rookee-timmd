import React, { useCallback, useEffect, useState } from 'react';
import { olvidarEquipo } from './useEquipo';
import { API_URL } from './config';
import Cargando from './Cargando';
import MenuPuntos from './MenuPuntos';
import ModalConfirmacion from './ModalConfirmacion';
import { formatFechaDMA } from './formatoFecha';
import { ROLES_CONTACTO } from './data/empresas';
import { limpiarSesion } from './sessionGuard';
import './EquipoEmpresa.css';

// Equipo de la empresa (Ronda 97, 2026-11-22): las personas que entran a la
// cuenta. Vive como sección "Equipo" de "Perfil Empresa" (PerfilEmpresaPanel.js),
// no como pantalla aparte. Todos ven la lista; invitar, reenviar, cambiar el rol y
// sacar es del administrador. Cada uno edita sus datos y puede irse.
// API en app/routers/equipo.py.

// Desde la Ronda 101 (2026-12-02) también es el equipo de una facultad
// (`lado="facultad"`, sección "Equipo" del perfil de la facultad, API en
// app/routers/equipo_facultad.py). Lo que cambia entre los dos lados vive en LADOS.
const LADOS = {
  empresa: {
    api: '/empresas/equipo',
    roles: [
      { value: 'miembro', label: 'Miembro', ayuda: 'Publica búsquedas, revisa rookees y habla con ellos.' },
      { value: 'administrador', label: 'Administrador', ayuda: 'Además invita y saca gente, edita el perfil de la empresa y pide búsquedas pagas.' },
    ],
    hacerAdmin: 'Va a poder invitar y sacar gente, editar el perfil de la empresa y pedir búsquedas pagas.',
    pasarMiembro: 'Va a seguir usando la cuenta, pero sin invitar gente, editar el perfil ni pedir búsquedas pagas.',
    loQueHizo: 'búsquedas, mensajes, notas',
    cuenta: 'la cuenta de la empresa',
    puestoTexto: 'Qué hacés en la empresa',
    puestoLibre: false,
  },
  facultad: {
    api: '/facultades/equipo',
    roles: [
      { value: 'miembro', label: 'Miembro', ayuda: 'Revisa aplicaciones y documentos, ve los perfiles de tus rookees y las ofertas.' },
      { value: 'administrador', label: 'Administrador', ayuda: 'Además invita y saca gente, edita el perfil y decide qué empresas tienen acceso limitado.' },
    ],
    hacerAdmin: 'Va a poder invitar y sacar gente, editar el perfil, prender o apagar la revisión de aplicaciones y limitar el acceso de empresas.',
    pasarMiembro: 'Va a seguir revisando aplicaciones y documentos, pero sin invitar gente ni cambiar el perfil o las reglas de la bolsa.',
    loQueHizo: 'aprobaciones y rechazos',
    cuenta: 'la cuenta de la facultad',
    puestoTexto: 'Qué hacés en la bolsa',
    puestoLibre: true,
  },
};
const ETIQUETA_ROL = { administrador: 'Administrador', miembro: 'Miembro' };
const ETIQUETA_PUESTO = Object.fromEntries(ROLES_CONTACTO.map((r) => [r.value, r.label]));

const token = () => localStorage.getItem('token');

async function pedir(ruta, opciones = {}) {
  const r = await fetch(`${API_URL}${ruta}`, {
    ...opciones,
    headers: { Authorization: `Bearer ${token()}`, ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'No se pudo hacer. Probá de nuevo.');
  return d;
}

function Iniciales({ u }) {
  const txt = [u.nombre, u.apellido].filter(Boolean).map((p) => p[0]).join('') || u.email[0];
  return <span className={`eq-avatar${u.pendiente ? ' eq-avatar-pendiente' : ''}`} aria-hidden="true">{txt.toUpperCase()}</span>;
}

function FormInvitar({ conf, onInvitado, onCancelar }) {
  const [form, setForm] = useState({ email: '', nombre: '', apellido: '', rol: 'miembro' });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const cambiar = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      const d = await pedir(conf.api, { method: 'POST', body: JSON.stringify(form) });
      onInvitado(d, form.email.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="eq-invitar perfil-form" onSubmit={enviar}>
      <div className="eq-invitar-fila">
        <div className="form-group eq-invitar-email">
          <label htmlFor="eq-email">Email</label>
          <input id="eq-email" name="email" type="email" value={form.email} onChange={cambiar} required autoFocus />
        </div>
        <div className="form-group">
          <label htmlFor="eq-nombre">Nombre (opcional)</label>
          <input id="eq-nombre" name="nombre" value={form.nombre} onChange={cambiar} />
        </div>
        <div className="form-group">
          <label htmlFor="eq-apellido">Apellido (opcional)</label>
          <input id="eq-apellido" name="apellido" value={form.apellido} onChange={cambiar} />
        </div>
      </div>
      <fieldset className="eq-roles">
        <legend>Rol</legend>
        {conf.roles.map((r) => (
          <label key={r.value} className={`eq-rol-opcion${form.rol === r.value ? ' eq-rol-elegido' : ''}`}>
            <input type="radio" name="rol" value={r.value} checked={form.rol === r.value} onChange={cambiar} />
            <span><strong>{r.label}</strong><span className="eq-rol-ayuda">{r.ayuda}</span></span>
          </label>
        ))}
      </fieldset>
      {error && <div className="error-message">{error}</div>}
      <div className="eq-invitar-acciones">
        <button type="button" className="btn-secundario-outline" onClick={onCancelar} disabled={enviando}>Cancelar</button>
        <button type="submit" className="btn-primario" disabled={enviando}>{enviando ? 'Enviando...' : 'Mandar invitación'}</button>
      </div>
    </form>
  );
}

function FormMisDatos({ conf, yo, onGuardado, onCancelar }) {
  const [form, setForm] = useState({ nombre: yo.nombre || '', apellido: yo.apellido || '', puesto: yo.puesto || '' });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const cambiar = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const enviar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError('');
    try {
      onGuardado(await pedir(`${conf.api}/yo`, { method: 'PUT', body: JSON.stringify({ ...form, puesto: form.puesto || null }) }));
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <form className="eq-mis-datos perfil-form" onSubmit={enviar}>
      <div className="eq-invitar-fila">
        <div className="form-group">
          <label htmlFor="eq-yo-nombre">Nombre</label>
          <input id="eq-yo-nombre" name="nombre" value={form.nombre} onChange={cambiar} required autoFocus />
        </div>
        <div className="form-group">
          <label htmlFor="eq-yo-apellido">Apellido</label>
          <input id="eq-yo-apellido" name="apellido" value={form.apellido} onChange={cambiar} required />
        </div>
        <div className="form-group">
          <label htmlFor="eq-yo-puesto">{conf.puestoTexto}</label>
          {conf.puestoLibre ? (
            <input id="eq-yo-puesto" name="puesto" value={form.puesto} onChange={cambiar} maxLength={100} />
          ) : (
            <select id="eq-yo-puesto" name="puesto" value={form.puesto} onChange={cambiar}>
              <option value="">Sin indicar</option>
              {ROLES_CONTACTO.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          )}
        </div>
      </div>
      {error && <div className="error-message">{error}</div>}
      <div className="eq-invitar-acciones">
        <button type="button" className="btn-secundario-outline" onClick={onCancelar} disabled={guardando}>Cancelar</button>
        <button type="submit" className="btn-primario" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
      </div>
    </form>
  );
}

export default function EquipoEmpresa({ lado = 'empresa', onCambio }) {
  const conf = LADOS[lado];
  const [datos, setDatos] = useState(null);
  // Si cambia el equipo, las menciones y el responsable vuelven a pedirlo (useEquipo.js).
  useEffect(() => {
    if (!datos) return;
    if (lado === 'empresa') olvidarEquipo();
    if (onCambio) onCambio(datos);
  }, [datos]); // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [invitando, setInvitando] = useState(false);
  const [editandoYo, setEditandoYo] = useState(false);
  const [confirmar, setConfirmar] = useState(null); // { titulo, texto, boton, peligro, accion }
  const [procesando, setProcesando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos(await pedir(conf.api));
    } catch (err) {
      setError(err.message);
    }
  }, [conf.api]);
  useEffect(() => { cargar(); }, [cargar]);

  const avisar = (texto) => {
    setAviso(texto);
    setTimeout(() => setAviso(''), 5000);
  };

  const ejecutar = async () => {
    setProcesando(true);
    try {
      await confirmar.accion();
      setConfirmar(null);
    } catch (err) {
      setConfirmar(null);
      setError(err.message);
    } finally {
      setProcesando(false);
    }
  };

  const reenviar = async (u) => {
    setError('');
    try {
      setDatos(await pedir(`${conf.api}/${u.id}/reenviar`, { method: 'POST' }));
      avisar(`Le mandamos la invitación de nuevo a ${u.email}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const pedirCambioRol = (u, rol) => setConfirmar({
    titulo: rol === 'administrador' ? `¿Hacer administrador a ${u.nombre_completo}?` : `¿Pasar a ${u.nombre_completo} a miembro?`,
    texto: rol === 'administrador' ? conf.hacerAdmin : conf.pasarMiembro,
    boton: rol === 'administrador' ? 'Hacer administrador' : 'Pasar a miembro',
    accion: async () => setDatos(await pedir(`${conf.api}/${u.id}/rol`, { method: 'PUT', body: JSON.stringify({ rol }) })),
  });

  const pedirSacar = (u) => setConfirmar({
    titulo: u.pendiente ? `¿Cancelar la invitación a ${u.email}?` : `¿Sacar a ${u.nombre_completo} del equipo?`,
    texto: u.pendiente
      ? 'El link que le llegó deja de funcionar.'
      : `Ya no va a poder entrar a la cuenta y su sesión abierta se corta. Lo que hizo (${conf.loQueHizo}) queda en la cuenta. Le avisamos por mail.`,
    boton: u.pendiente ? 'Cancelar invitación' : 'Sacar del equipo',
    peligro: true,
    accion: async () => setDatos(await pedir(`${conf.api}/${u.id}`, { method: 'DELETE' })),
  });

  const pedirSalir = () => setConfirmar({
    titulo: '¿Irte del equipo?',
    texto: `Ya no vas a poder entrar a ${conf.cuenta} con este email. Para volver, alguien del equipo tiene que invitarte de nuevo.`,
    boton: 'Irme del equipo',
    peligro: true,
    accion: async () => {
      await pedir(`${conf.api}/yo/salir`, { method: 'POST' });
      limpiarSesion();
      window.location.href = '/ingresar';
    },
  });

  if (!datos) return error ? <div className="error-message">{error}</div> : <Cargando texto="Cargando el equipo" />;

  const { usuarios, soy_admin: soyAdmin } = datos;
  const yo = usuarios.find((u) => u.soy_yo);
  const activos = usuarios.filter((u) => !u.pendiente);
  const pendientes = usuarios.filter((u) => u.pendiente);
  const admins = activos.filter((u) => u.rol === 'administrador').length;

  const opciones = (u) => {
    if (u.soy_yo) {
      return [
        { texto: 'Editar mis datos', icono: 'i-pencil', onClick: () => setEditandoYo(true) },
        { texto: 'Irme del equipo', onClick: pedirSalir, peligro: true, disabled: u.rol === 'administrador' && admins <= 1 },
      ];
    }
    if (!soyAdmin) return [];
    if (u.pendiente) {
      return [
        { texto: 'Reenviar invitación', onClick: () => reenviar(u) },
        { texto: 'Cancelar invitación', onClick: () => pedirSacar(u), peligro: true },
      ];
    }
    return [
      u.rol === 'administrador'
        ? { texto: 'Pasar a miembro', onClick: () => pedirCambioRol(u, 'miembro'), disabled: admins <= 1 }
        : { texto: 'Hacer administrador', onClick: () => pedirCambioRol(u, 'administrador') },
      { texto: 'Sacar del equipo', onClick: () => pedirSacar(u), peligro: true },
    ];
  };

  const fila = (u) => (
    <li key={u.id} className="eq-fila">
      <Iniciales u={u} />
      <div className="eq-fila-datos">
        <div className="eq-fila-nombre">
          {u.pendiente ? u.email : u.nombre_completo}
          {u.soy_yo && <span className="eq-vos">(vos)</span>}
        </div>
        <div className="eq-fila-detalle">
          {u.pendiente
            ? `Invitación enviada el ${formatFechaDMA(u.invitado_en)} · todavía no se sumó`
            : [u.email, conf.puestoLibre ? u.puesto : ETIQUETA_PUESTO[u.puesto], u.ultimo_ingreso ? `entró por última vez el ${formatFechaDMA(u.ultimo_ingreso)}` : null].filter(Boolean).join(' · ')}
        </div>
      </div>
      <span className={`eq-chip${u.rol === 'administrador' ? ' eq-chip-admin' : ''}`}>{ETIQUETA_ROL[u.rol]}</span>
      <div className="eq-fila-menu">
        {opciones(u).length > 0 && <MenuPuntos opciones={opciones(u)} etiqueta={`Acciones sobre ${u.nombre_completo}`} />}
      </div>
    </li>
  );

  return (
    <div className="eq">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-pencil" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></symbol>
      </svg>
      <div className="eq-tarjeta">
        <div className="eq-cabecera">
          <div>
            <p className="eq-bajada">
              {lado === 'facultad'
                ? 'Cada persona entra con su email. Lo que aprueba o rechaza queda con su nombre.'
                : 'Cada una entra con su email y su contraseña.'}
              {soyAdmin
                ? (lado === 'empresa' ? ' Sumar gente no tiene costo.' : '')
                : ' Para invitar a alguien, pedíselo a un administrador.'}
            </p>
            {yo && !yo.nombre && !editandoYo && (
              <button type="button" className="link-btn" onClick={() => setEditandoYo(true)}>+ Agregar tu nombre</button>
            )}
          </div>
          {soyAdmin && !invitando && (
            <button type="button" className="btn-secundario-outline btn-chico" onClick={() => { setInvitando(true); setError(''); }}>Invitar a alguien</button>
          )}
        </div>
        {aviso && <div className="eq-aviso" role="status">{aviso}</div>}
        {error && <div className="error-message">{error}</div>}
        {invitando && (
          <FormInvitar
            conf={conf}
            onCancelar={() => setInvitando(false)}
            onInvitado={(d, email) => { setDatos(d); setInvitando(false); avisar(`Le mandamos la invitación a ${email}. El link vale 7 días.`); }}
          />
        )}
        {editandoYo && yo && (
          <FormMisDatos conf={conf} yo={yo} onCancelar={() => setEditandoYo(false)} onGuardado={(d) => { setDatos(d); setEditandoYo(false); }} />
        )}
        <ul className="eq-lista">{activos.map(fila)}</ul>
        {pendientes.length > 0 && (
          <>
            <h4 className="eq-subtitulo">Invitaciones sin aceptar</h4>
            <ul className="eq-lista">{pendientes.map(fila)}</ul>
          </>
        )}
      </div>
      {confirmar && (
        <ModalConfirmacion
          titulo={confirmar.titulo}
          textoConfirmar={confirmar.boton}
          peligro={confirmar.peligro}
          procesando={procesando}
          onConfirmar={ejecutar}
          onCancelar={() => setConfirmar(null)}
        >
          <p>{confirmar.texto}</p>
        </ModalConfirmacion>
      )}
    </div>
  );
}
