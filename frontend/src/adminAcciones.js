import React, { useState } from 'react';
import ModalConfirmacion from './ModalConfirmacion';
import { api } from './panelComun';
import { formatFechaDMA } from './formatoFecha';
import { PRECIO_BUSQUEDA, PRECIO_RENOVACION_30, PACKS } from './planBusqueda';

// Acciones del panel de administración (2026-11-19), compartidas entre las
// listas de PanelAdmin.js y el perfil de una cuenta (PerfilCuentaAdmin.js).
// Todo pasa por ConfirmarAccion: ningún window.confirm.

export const ETIQUETA_ESTADO_OFERTA = { activa: 'Activa', pausada: 'Pausada', cerrada: 'Cerrada', cubierta: 'Cubierta' };

// --- Cartel de confirmación ---------------------------------------------------
// `motivo`: 'obligatorio' u 'opcional' suma un campo (el texto le llega al
// usuario). `escribir`: para lo irreversible, hay que escribir ese texto para
// habilitar el botón. `numero`: {rotulo, min, max, inicial} suma un campo
// numérico. `ejecutar(motivo, numero)`; si falla, el error queda en el cartel.

export function ConfirmarAccion({ titulo, texto, textoConfirmar = 'Confirmar', peligro, motivo, ayudaMotivo, escribir, numero, ejecutar, onCerrar }) {
  const [valorMotivo, setValorMotivo] = useState('');
  const [escrito, setEscrito] = useState('');
  const [valorNumero, setValorNumero] = useState(numero ? String(numero.inicial ?? numero.min ?? 1) : '');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const faltaMotivo = motivo === 'obligatorio' && valorMotivo.trim().length < 5;
  const faltaEscribir = escribir && escrito.trim().toLowerCase() !== escribir.trim().toLowerCase();
  const n = Number(valorNumero);
  const numeroInvalido = numero && (!Number.isInteger(n) || n < (numero.min ?? 1) || n > (numero.max ?? Infinity));

  const confirmar = async () => {
    setProcesando(true);
    setError('');
    try {
      await ejecutar(valorMotivo.trim() || null, numero ? n : undefined);
      onCerrar();
    } catch (e) {
      setError(e.message);
      setProcesando(false);
    }
  };

  return (
    <ModalConfirmacion
      titulo={titulo} textoConfirmar={textoConfirmar} peligro={peligro}
      procesando={procesando} deshabilitado={faltaMotivo || faltaEscribir || numeroInvalido}
      onConfirmar={confirmar} onCancelar={onCerrar}
    >
      {texto}
      {numero && (
        <label className="admin-confirmar-campo">
          <span>{numero.rotulo}</span>
          <input
            className="admin-input admin-confirmar-numero" type="number" min={numero.min} max={numero.max} autoFocus
            value={valorNumero} onChange={(e) => setValorNumero(e.target.value)}
          />
        </label>
      )}
      {motivo && (
        <label className="admin-confirmar-campo">
          <span>Motivo{motivo === 'opcional' ? ' (opcional)' : ''}</span>
          <textarea
            className="admin-input" rows={3} maxLength={500} autoFocus={!numero}
            value={valorMotivo} onChange={(e) => setValorMotivo(e.target.value)}
          />
          <small>{ayudaMotivo || 'Se lo mandamos al usuario en el aviso, así que escribilo para que lo lea.'}</small>
        </label>
      )}
      {escribir && (
        <label className="admin-confirmar-campo">
          <span>Para confirmar, escribí <strong>{escribir}</strong></span>
          <input className="admin-input" value={escrito} onChange={(e) => setEscrito(e.target.value)} autoFocus={!motivo && !numero} />
        </label>
      )}
      {error && <div className="admin-aviso admin-aviso-error admin-confirmar-error">{error}</div>}
    </ModalConfirmacion>
  );
}

// Estado del cartel: `pedir(config)` lo abre; al confirmar bien,
// `alTerminar(config.ok, resultado)` muestra el aviso y recarga (o, si la
// config trae su propio `alTerminar`, se llama ese: ej. salir del perfil
// de una cuenta que se acaba de eliminar).
export function useConfirmar(alTerminar) {
  const [conf, setConf] = useState(null);
  const modal = conf && (
    <ConfirmarAccion
      {...conf}
      ejecutar={async (m, n) => {
        const r = await conf.ejecutar(m, n);
        if (conf.alTerminar) conf.alTerminar(r); else alTerminar(conf.ok, r);
      }}
      onCerrar={() => setConf(null)}
    />
  );
  return [modal, setConf];
}

// --- Cuentas ----------------------------------------------------------------
// Suspender / reactivar / eliminar (rookee, empresa o facultad).
// `ruta` = '/admin/estudiantes' | '/admin/empresas' | '/admin/facultades'.
export function confirmacionCuenta(tipoAccion, { ruta, id, nombre, enPapelera }) {
  if (tipoAccion === 'suspender') {
    return {
      titulo: `Suspender a ${nombre}`, textoConfirmar: 'Suspender', peligro: true, motivo: 'obligatorio',
      texto: <p>No va a poder iniciar sesión hasta que la reactives. Le avisamos por mail con el motivo.</p>,
      ejecutar: (m) => api(`${ruta}/${id}/suspender`, { metodo: 'POST', cuerpo: { motivo: m } }),
      ok: 'Cuenta suspendida. Le avisamos al usuario.',
    };
  }
  if (tipoAccion === 'reactivar') {
    return {
      titulo: `Reactivar a ${nombre}`, textoConfirmar: 'Reactivar', motivo: 'opcional',
      texto: <p>Va a poder volver a iniciar sesión. Le avisamos por mail.</p>,
      ejecutar: (m) => api(`${ruta}/${id}/reactivar`, { metodo: 'POST', cuerpo: { motivo: m } }),
      ok: 'Cuenta reactivada. Le avisamos al usuario.',
    };
  }
  return {
    titulo: `Eliminar a ${nombre}`, textoConfirmar: 'Eliminar para siempre', peligro: true, escribir: nombre,
    texto: (
      <p>
        Se borra ya, sin pasar por la papelera de 30 días: perfil, archivos, aplicaciones y conversaciones. No se puede deshacer.
        {enPapelera && ' Esta cuenta ya está en la papelera: si no hacés nada, se borra sola cuando termine el plazo.'}
      </p>
    ),
    ejecutar: () => api(`${ruta}/${id}`, { metodo: 'DELETE' }),
    ok: 'Cuenta eliminada.',
  };
}

// Opciones del menú de tres puntitos de una cuenta (lista o perfil).
export function opcionesCuenta(c, { ruta, nombre, pedir }) {
  const datos = { ruta, id: c.id, nombre, enPapelera: c.en_papelera };
  return [
    c.suspendido
      ? { texto: 'Reactivar la cuenta', onClick: () => pedir(confirmacionCuenta('reactivar', datos)) }
      : { texto: 'Suspender la cuenta', onClick: () => pedir(confirmacionCuenta('suspender', datos)) },
    { texto: 'Eliminar la cuenta', peligro: true, onClick: () => pedir(confirmacionCuenta('eliminar', datos)) },
  ];
}

export function confirmacionAprobarFacultad(f) {
  return {
    titulo: `Aprobar a ${f.nombre}`, textoConfirmar: 'Aprobar',
    texto: <p>Va a ver el perfil completo de los estudiantes y jóvenes profesionales de {f.universidad} que cubre, y las ofertas dirigidas a sus carreras. Le avisamos por mail.</p>,
    ejecutar: () => api(`/admin/facultades/${f.id}/aprobar`, { metodo: 'POST' }),
    ok: 'Facultad aprobada. Le avisamos.',
  };
}

// Nombre de una cuenta que lleva a su perfil del panel (`seccion` =
// 'estudiantes' | 'empresas' | 'facultades'). Sin `onVerCuenta`, texto suelto.
export function EnlaceCuenta({ seccion, id, onVerCuenta, children }) {
  if (!onVerCuenta || !id) return <>{children}</>;
  return (
    <a
      className="facultad-enlace" href={`/panel-admin?seccion=${seccion}&ver=${id}`}
      onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); onVerCuenta(seccion, id); }}
    >
      {children}
    </a>
  );
}

// "19/11/2026 14:05" (hora de Argentina del navegador): para mensajes y registros.
export function formatFechaHora(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${formatFechaDMA(iso)} ${hora}`;
}

export function ChipPapelera({ c }) {
  if (!c.en_papelera) return null;
  return <span className="admin-chip admin-chip-rojo">En la papelera{c.se_borra_el ? ` · se borra el ${formatFechaDMA(c.se_borra_el)}` : ''}</span>;
}

// --- Búsquedas (moderación) ----------------------------------------------------
// Pasa por el mismo cambio de estado que usa la empresa: los rookees que
// aplicaron reciben el aviso de pausa, cierre o reactivación.
const EFECTO_OFERTA = {
  pausada: 'Deja de aparecerles a los rookees y les avisamos a los que aplicaron. La empresa la puede reanudar.',
  cerrada: 'Se termina la búsqueda y les avisamos a los rookees que aplicaron. La empresa la puede volver a publicar.',
  activa: 'Vuelve a aparecerles a los rookees compatibles.',
};

export function confirmacionOferta(o, nuevo) {
  const verbo = { pausada: 'Pausar', cerrada: 'Cerrar', activa: 'Reactivar' }[nuevo];
  return {
    titulo: `${verbo} “${o.titulo}”`, textoConfirmar: verbo, peligro: nuevo === 'cerrada',
    motivo: nuevo === 'activa' ? 'opcional' : 'obligatorio',
    ayudaMotivo: `Se lo mandamos a ${o.empresa} en el aviso.`,
    texto: <p>{EFECTO_OFERTA[nuevo]}</p>,
    ejecutar: (m) => api(`/admin/ofertas/${o.id}/estado`, { metodo: 'POST', cuerpo: { estado: nuevo, motivo: m } }),
    ok: `Búsqueda actualizada. Le avisamos a ${o.empresa}.`,
  };
}

// Pausar / Cerrar / Reactivar que corresponden al estado de una búsqueda.
export function opcionesOferta(o, pedir) {
  return [
    (o.estado === 'pausada' || o.estado === 'cerrada') && !o.no_reactivable
      && { texto: 'Reactivar', onClick: () => pedir(confirmacionOferta(o, 'activa')) },
    o.estado === 'activa' && { texto: 'Pausar', onClick: () => pedir(confirmacionOferta(o, 'pausada')) },
    (o.estado === 'activa' || o.estado === 'pausada')
      && { texto: 'Cerrar', peligro: true, onClick: () => pedir(confirmacionOferta(o, 'cerrada')) },
  ].filter(Boolean);
}

// --- Pedidos de búsquedas pagas -------------------------------------------------

export const TIPO_PEDIDO = {
  busqueda: () => 'Búsqueda paga (60 días)',
  renovacion: (p) => `Renovación (${p.dias} días)`,
  programa: (p) => `Programa (${p.cantidad} búsqueda${p.cantidad > 1 ? 's' : ''} suelta${p.cantidad > 1 ? 's' : ''} para cobrar)`,
  creditos: (p) => `${p.cantidad} ${p.cantidad === 1 ? 'búsqueda' : 'búsquedas'} para usar`,
};

export const textoPedido = (p) => (TIPO_PEDIDO[p.tipo] ? TIPO_PEDIDO[p.tipo](p) : p.tipo);

// Precio de lista del pedido (+ IVA), con los mismos precios que ve la empresa
// (planBusqueda.js). Es lo que hay que haber cobrado antes de activarlo.
export function precioPedido(p) {
  if (p.tipo === 'busqueda') return PRECIO_BUSQUEDA;
  if (p.tipo === 'renovacion') return p.dias === 30 ? PRECIO_RENOVACION_30 : PRECIO_BUSQUEDA;
  if (p.tipo === 'programa') return (p.cantidad || 0) * PRECIO_BUSQUEDA;
  if (p.tipo === 'creditos') {
    const pack = PACKS.find((x) => x.cantidad === p.cantidad);
    return pack ? pack.total : (p.cantidad || 0) * PRECIO_BUSQUEDA;
  }
  return null;
}

// Sumar búsquedas a mano a una empresa (cortesía, acuerdo cerrado por fuera).
export function confirmacionSumarBusquedas(empresa) {
  return {
    titulo: `Sumarle búsquedas a ${empresa.nombre}`, textoConfirmar: 'Sumar',
    numero: { rotulo: 'Cantidad de búsquedas', min: 1, max: 50, inicial: 1 },
    motivo: 'opcional', ayudaMotivo: 'Queda como nota interna (ej.: "cortesía piloto"). La empresa recibe un aviso con la cantidad.',
    texto: <p>Las puede usar durante los próximos 12 meses.</p>,
    ejecutar: (m, n) => api(`/admin/empresas/${empresa.id}/creditos`, { metodo: 'POST', cuerpo: { cantidad: n, nota: m } }),
    ok: 'Búsquedas sumadas. Le avisamos a la empresa.',
  };
}

export function confirmacionPlanManual(empresa, darlo) {
  return darlo ? {
    titulo: `Darle premium de cortesía a ${empresa.nombre}`, textoConfirmar: 'Dar premium', motivo: 'obligatorio',
    texto: <p>Tiene todas las funciones premium en todas sus búsquedas, sin vencimiento, hasta que se lo saques.</p>,
    ejecutar: (m) => api(`/admin/empresas/${empresa.id}/plan`, { metodo: 'POST', cuerpo: { premium: true, motivo: m } }),
    ok: 'Premium de cortesía activado. Le avisamos a la empresa.',
  } : {
    titulo: `Sacarle el premium de cortesía a ${empresa.nombre}`, textoConfirmar: 'Sacar premium', peligro: true, motivo: 'obligatorio',
    texto: <p>Sus búsquedas pagas siguen vigentes hasta que venzan; las gratis vuelven a tener las funciones del plan gratis.</p>,
    ejecutar: (m) => api(`/admin/empresas/${empresa.id}/plan`, { metodo: 'POST', cuerpo: { premium: false, motivo: m } }),
    ok: 'Premium de cortesía desactivado. Le avisamos a la empresa.',
  };
}

// Verificación de empresa (Ronda 103): rechazarla a mano, con motivo, y abrir
// la constancia de AFIP que subió.
export function confirmacionRechazarEmpresa({ id, nombre }) {
  return {
    titulo: `Rechazar la verificación de ${nombre}`, textoConfirmar: 'Rechazar', peligro: true, motivo: 'obligatorio',
    ayudaMotivo: 'Se lo mandamos a la empresa: decile qué falta (ej.: "La constancia de AFIP es de otra razón social").',
    texto: <p>No puede publicar búsquedas. Vuelve a revisión si confirma un email de su dominio o sube otra constancia.</p>,
    ejecutar: (m) => api(`/admin/empresas/${id}/rechazar-verificacion`, { metodo: 'POST', cuerpo: { motivo: m } }),
    ok: 'Verificación rechazada. Le avisamos a la empresa.',
  };
}

export async function abrirDocumentoEmpresa(empresaId, documentoId) {
  const blob = await api(`/admin/empresas/${empresaId}/documento-verificacion/${documentoId}`, { blob: true });
  window.open(URL.createObjectURL(blob), '_blank');
}
