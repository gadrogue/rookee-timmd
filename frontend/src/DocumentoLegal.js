import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import LogoRookee from './LogoRookee';
import { API_URL } from './config';
import './Registro.css';
import { ERROR_CONEXION } from './textos';

// Páginas públicas de los documentos legales (2026-11-05). El texto todavía
// está en revisión con un abogado: al aprobarlo, publicarlo acá y subir
// VERSION_TERMINOS / VERSION_DATOS en app/services/cuenta.py. No abrir la
// plataforma al público con este aviso provisorio.
const TITULOS = {
  terminos: 'Términos y Condiciones',
  privacidad: 'Política de Privacidad',
};

export function Marco({ titulo, children }) {
  return (
    <div className="registro-container">
      <div className="registro-box registro-box-angosta">
        <div className="registro-header">
          <h1><Link to="/"><LogoRookee className="marca-logo-acceso" /></Link></h1>
          <p>{titulo}</p>
        </div>
        {children}
        <div className="registro-footer">
          <p><Link to="/">Ir al inicio</Link></p>
        </div>
      </div>
    </div>
  );
}

export default function DocumentoLegal({ documento }) {
  return (
    <Marco titulo={TITULOS[documento]}>
      <p className="campo-ayuda">
        Estamos terminando este documento. Va a estar publicado acá antes de que la plataforma se abra al público.
      </p>
    </Marco>
  );
}

export function BajaConfirmada() {
  const [params] = useSearchParams();
  return (
    <Marco titulo="Tu cuenta está en la papelera">
      <p className="campo-ayuda">
        Se va a borrar el {params.get('hasta')}. Si cambiás de idea, iniciá sesión antes de esa fecha y la recuperás tal
        como estaba. Te mandamos un mail con un link por si querés eliminarla definitivamente antes.
      </p>
      <p className="campo-ayuda">Código de la baja: <strong>{params.get('codigo')}</strong></p>
    </Marco>
  );
}

// Destino del link del mail. Pide confirmar con un botón a propósito: los
// filtros de correo abren los links solos, y eso no puede borrar una cuenta.
// Link de "¿sigue vigente?" (Ronda 74). Pide un click porque los filtros de
// correo abren los links solos.
export function BusquedaVigente() {
  const [params] = useSearchParams();
  const [estado, setEstado] = useState('inicial');
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');

  const confirmar = async () => {
    setEstado('procesando');
    setError('');
    try {
      const respuesta = await fetch(`${API_URL}/empresas/busqueda-vigente`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: params.get('t') || '' }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(datos.detail || 'No se pudo confirmar.');
      setResultado(datos);
      setEstado('listo');
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message);
      setEstado('inicial');
    }
  };

  if (estado === 'listo') {
    if (resultado.vencida) {
      return (
        <Marco titulo="Esta búsqueda venció">
          <p className="campo-ayuda">
            {`"${resultado.titulo}" cumplió su plazo de publicación. Para que la vuelvan a ver los rookees, renovala desde la búsqueda en tu panel.`}
          </p>
        </Marco>
      );
    }
    const activa = resultado.estado === 'activa' || resultado.estado === 'pausada';
    return (
      <Marco titulo={activa ? '¡Gracias por confirmar!' : 'Esta búsqueda ya terminó'}>
        <p className="campo-ayuda">
          {activa
            ? `"${resultado.titulo}" sigue publicada. Te volvemos a preguntar si pasa un mes sin actividad.`
            : `"${resultado.titulo}" ya no está activa. Si querés retomarla, reactivala desde Búsquedas → Cerradas en tu panel.`}
        </p>
      </Marco>
    );
  }

  return (
    <Marco titulo="¿Tu búsqueda sigue vigente?">
      <p className="campo-ayuda">Si sigue abierta, confirmalo y la mantenemos publicada. Si estaba pausada por falta de actividad, se reactiva.</p>
      {error && <div className="error-message">{error}</div>}
      <button type="button" className="registro-btn" onClick={confirmar} disabled={estado === 'procesando'}>
        {estado === 'procesando' ? 'Confirmando...' : 'Sí, sigue vigente'}
      </button>
    </Marco>
  );
}

// Link de "¿Seguís buscando?" (Ronda 75). Con botones, porque los filtros de
// correo abren los links solos.
export function SeguisBuscando() {
  const [params] = useSearchParams();
  const [resultado, setResultado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const responder = async (buscando) => {
    setEnviando(true);
    setError('');
    try {
      const respuesta = await fetch(`${API_URL}/alumnos/seguis-buscando`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: params.get('t') || '', buscando }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(datos.detail || 'No se pudo guardar tu respuesta.');
      setResultado(buscando);
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message);
    } finally {
      setEnviando(false);
    }
  };

  if (resultado !== null) {
    return (
      <Marco titulo={resultado ? '¡Gracias por contarnos!' : 'Listo, ya lo anotamos'}>
        <p className="campo-ayuda">
          {resultado
            ? 'Las empresas siguen viéndote en sus listas y te seguimos mandando ofertas.'
            : 'Las empresas dejan de verte en sus listas y no te mandamos ofertas nuevas. Podés cambiarlo cuando quieras desde Mi Perfil.'}
        </p>
      </Marco>
    );
  }

  return (
    <Marco titulo="¿Seguís buscando?">
      <p className="campo-ayuda">Contanos, así las empresas saben si pueden contar con vos.</p>
      {error && <div className="error-message">{error}</div>}
      <button type="button" className="registro-btn" onClick={() => responder(true)} disabled={enviando}>Sí, sigo buscando</button>
      <button type="button" className="registro-btn-secundario" onClick={() => responder(false)} disabled={enviando}>Ya no estoy buscando</button>
    </Marco>
  );
}

export function EliminarCuenta() {
  const [params] = useSearchParams();
  const [estado, setEstado] = useState('inicial');
  const [error, setError] = useState('');

  const eliminar = async () => {
    setEstado('procesando');
    setError('');
    try {
      const respuesta = await fetch(`${API_URL}/cuenta/eliminar-definitiva`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: params.get('t') || '' }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(datos.detail || 'No se pudo eliminar la cuenta.');
      setEstado('listo');
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message);
      setEstado('inicial');
    }
  };

  if (estado === 'listo') {
    return (
      <Marco titulo="Tu cuenta fue eliminada">
        <p className="campo-ayuda">Borramos tu cuenta y sus datos definitivamente.</p>
      </Marco>
    );
  }

  return (
    <Marco titulo="Eliminar tu cuenta definitivamente">
      <p className="campo-ayuda">
        Se van a borrar ahora tu cuenta y todos sus datos, y ya no vas a poder recuperarla. Si cambiaste de idea, no
        hagas nada e iniciá sesión para volver a usarla.
      </p>
      {error && <div className="error-message">{error}</div>}
      <button type="button" className="registro-btn" onClick={eliminar} disabled={estado === 'procesando'}>
        {estado === 'procesando' ? 'Eliminando...' : 'Eliminar definitivamente'}
      </button>
    </Marco>
  );
}

// Botones de arrepentimiento y de baja de servicio (Disp. 954/2025, revisión
// legal 2026-11-24): sin sesión ni registro previo, y el código del pedido
// sale en el momento. Lo atiende una persona (POST /contacto/tramite).
const TRAMITES = {
  arrepentimiento: {
    titulo: 'Arrepentimiento de una compra',
    texto: 'Tenés 10 días desde que compraste una búsqueda paga o un pack para arrepentirte, sin dar motivos.',
    detalle: '¿Qué compraste? (opcional)',
  },
  baja: {
    titulo: 'Baja de un servicio',
    texto: 'Pedí la baja de una búsqueda paga, un pack o tu cuenta. Para borrar tu cuenta también podés hacerlo desde el final de tu perfil.',
    detalle: '¿De qué querés la baja? (opcional)',
  },
};

export function TramiteConsumidor({ tipo }) {
  const t = TRAMITES[tipo];
  const [form, setForm] = useState({ nombre: '', email: '', empresa: '', detalle: '', sitio: '' });
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const cambiar = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      const respuesta = await fetch(`${API_URL}/contacto/tramite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, ...form, empresa: form.empresa || null, detalle: form.detalle || null }),
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        const detalle = Array.isArray(datos.detail) ? 'Revisá tu nombre y tu email.' : datos.detail;
        throw new Error(detalle || 'No se pudo enviar el pedido.');
      }
      setCodigo(datos.codigo);
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? ERROR_CONEXION : err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (codigo) {
    return (
      <Marco titulo="Recibimos tu pedido">
        <p className="campo-ayuda">Tu código es <strong>{codigo}</strong>. Te lo mandamos también por email, y te escribimos ahí para confirmar el pedido.</p>
      </Marco>
    );
  }

  return (
    <Marco titulo={t.titulo}>
      <p className="campo-ayuda">{t.texto}</p>
      <form onSubmit={enviar} className="registro-form">
        <div className="form-group">
          <label htmlFor="tr-nombre">Nombre y apellido</label>
          <input id="tr-nombre" name="nombre" value={form.nombre} onChange={cambiar} required minLength={2} maxLength={150} />
        </div>
        <div className="form-group">
          <label htmlFor="tr-email">Email</label>
          <input id="tr-email" name="email" type="email" value={form.email} onChange={cambiar} required />
        </div>
        <div className="form-group">
          <label htmlFor="tr-empresa">Empresa o CUIT (opcional)</label>
          <input id="tr-empresa" name="empresa" value={form.empresa} onChange={cambiar} maxLength={200} />
        </div>
        <div className="form-group">
          <label htmlFor="tr-detalle">{t.detalle}</label>
          <textarea id="tr-detalle" name="detalle" rows={3} value={form.detalle} onChange={cambiar} maxLength={2000} />
        </div>
        <input type="text" name="sitio" value={form.sitio} onChange={cambiar} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ display: 'none' }} />
        {error && <div className="error-message">{error}</div>}
        <button type="submit" className="registro-btn" disabled={enviando}>{enviando ? 'Enviando...' : 'Enviar pedido'}</button>
      </form>
    </Marco>
  );
}
