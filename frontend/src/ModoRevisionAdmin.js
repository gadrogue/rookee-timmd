import React, { useEffect, useRef, useState } from 'react';
import Cargando from './Cargando';
import { DatosOferta } from './TarjetaOferta';
import { api } from './panelComun';
import { formatFechaDMA } from './formatoFecha';
import { TIPOS_DOCUMENTO } from './situacion';
import { formatoPesos } from './planBusqueda';
import {
  useConfirmar, confirmacionCuenta, EnlaceCuenta, formatFechaHora, textoPedido, precioPedido,
  confirmacionRechazarEmpresa, abrirDocumentoEmpresa,
} from './adminAcciones';
import { COLAS } from './InicioAdmin';
import './InicioRookee.css';

// Modo revisión del admin (2026-11-19, `?seccion=revisar&tipo=…`): las colas
// del Inicio de a una, la más vieja primero, como ModoRevisionFacultad.js.
// Usa los endpoints de siempre de cada sección. Lo que le llega a un usuario
// o mueve plata pasa por el cartel de confirmación (activar o rechazar un
// pedido, rechazar un documento, suspender); aprobar o verificar va directo,
// porque la tarjeta ya es la revisión. Como todo avisa a alguien, no hay
// "Deshacer": se corrige desde el perfil de la cuenta. "Después" no guarda nada.

const TEXTOS = {
  reportes: { unidad: 'Reporte', vacio: 'No quedan reportes para revisar.', ayuda: 'Resolver cierra el reporte (la nota es interna). Suspender le avisa a la cuenta con el motivo.' },
  pedidos: { unidad: 'Pedido', vacio: 'No quedan pedidos para activar.', ayuda: 'Activá solo lo que ya cobraste. Activar y rechazar le avisan a la empresa.' },
  facultades: { unidad: 'Facultad', vacio: 'No quedan facultades por aprobar.', ayuda: 'Aprobar le avisa a la facultad. Para rechazarla, suspendé o eliminá la cuenta desde su perfil.' },
  documentos: { unidad: 'Documento', vacio: 'No quedan documentos para revisar.', ayuda: 'Aprobar deja al rookee verificado; rechazar le avisa para que suba otro.' },
  empresas: { unidad: 'Empresa', vacio: 'No quedan empresas por verificar.', ayuda: 'Verificar le avisa a la empresa y la deja publicar. Si falta algo, rechazala con el motivo: se lo mandamos.' },
};

// Cada cola: de dónde sale, en qué orden y cómo se identifica cada ítem.
const fecha = (x) => new Date(x || 0).getTime();
const CARGAR = {
  reportes: () => api('/admin/reportes?resueltos=false').then((d) => d.items),
  pedidos: () => api('/admin/planes').then((d) => d.pendientes),
  facultades: () => api('/admin/facultades?estado=pendientes').then((d) => [...d.items].sort((a, b) => fecha(a.fecha_registro) - fecha(b.fecha_registro))),
  documentos: () => api('/admin/constancias-pendientes').then((d) => [...d].sort((a, b) => fecha(a.fecha_subida) - fecha(b.fecha_subida))),
  empresas: () => api('/admin/empresas-pendientes-verificacion').then((d) => d.filter((e) => !e.rechazo_admin).sort((a, b) => fecha(a.verificacion_fecha) - fecha(b.verificacion_fecha))),
};
const CLAVE = { reportes: (x) => x.id, pedidos: (x) => x.id, facultades: (x) => x.id, documentos: (x) => x.constancia_id, empresas: (x) => x.empresa_id };

const SI_NO = (v) => (v === null || v === undefined ? 'Sin dato' : v ? 'Sí' : 'No');

const hace = (f) => {
  if (!f) return '';
  const d = Math.floor((Date.now() - new Date(f).getTime()) / 86400000);
  if (d <= 0) return 'hoy';
  if (d === 1) return 'ayer';
  return `hace ${d} días`;
};

function duracionSalida() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  const segundos = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t-entrada'));
  return Number.isNaN(segundos) ? 350 : segundos * 1000;
}

function VisorDocumento({ constanciaId, nombre }) {
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let url = null;
    let cancelado = false;
    api(`/admin/constancias/${constanciaId}/ver`, { blob: true })
      .then((blob) => {
        if (cancelado) return;
        const esImagen = (blob.type || '').startsWith('image/') || /\.(jpe?g|png)$/i.test(nombre || '');
        url = URL.createObjectURL(new Blob([blob], { type: blob.type || (esImagen ? 'image/jpeg' : 'application/pdf') }));
        setArchivo({ url, esImagen });
      })
      .catch((e) => { if (!cancelado) setError(e.message); });
    return () => { cancelado = true; if (url) URL.revokeObjectURL(url); };
  }, [constanciaId, nombre]);
  if (error) return <div className="rkf-visor rkf-visor-vacio">{error}</div>;
  if (!archivo) return <div className="rkf-visor rkf-visor-vacio"><Cargando texto="Cargando el documento" /></div>;
  return (
    <div className="rkf-visor">
      {archivo.esImagen ? <img src={archivo.url} alt={`Documento de ${nombre || 'el rookee'}`} /> : <iframe src={archivo.url} title="Documento del rookee" />}
      <a className="link-btn" href={archivo.url} target="_blank" rel="noreferrer">Abrir en otra pestaña</a>
    </div>
  );
}

function Conversacion({ reporte }) {
  const [mensajes, setMensajes] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/admin/reportes/${reporte.id}/mensajes`).then(setMensajes).catch((e) => setError(e.message));
  }, [reporte.id]);
  if (error) return <div className="error-message">{error}</div>;
  if (!mensajes) return <Cargando texto="Cargando la conversación" />;
  if (mensajes.length === 0) return <p className="rk-nota">La conversación no tiene mensajes.</p>;
  return (
    <div className="admin-mensajes">
      {mensajes.map((m) => (
        <div key={m.id} className={`admin-mensaje admin-mensaje-${m.remitente}`}>
          <div className="admin-mensaje-meta">{m.remitente === 'alumno' ? reporte.alumno : reporte.empresa} · {formatFechaHora(m.fecha)}</div>
          <div>{m.eliminado ? <em>Mensaje eliminado</em> : m.contenido}</div>
          {m.versiones && m.versiones.length > 0 && (
            <div className="admin-mensaje-versiones">
              <div className="admin-mensaje-meta">Editado. Antes decía:</div>
              {m.versiones.map((v, i) => <div key={i} className="admin-mensaje-version">“{v.contenido}”</div>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function ModoRevisionAdmin({ tipo, irA, onSalir, onVerCuenta }) {
  const t = TEXTOS[tipo] || TEXTOS.reportes;
  const cola_ = COLAS.find((c) => c.tipo === tipo) || COLAS[0];
  const [cola, setCola] = useState(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [indice, setIndice] = useState(0);
  const [salida, setSalida] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [nota, setNota] = useState('');
  const [totales, setTotales] = useState({ hechos: 0, despues: 0 });
  const tarjetaRef = useRef(null);
  const temporizador = useRef(null);

  useEffect(() => {
    let cancelado = false;
    (CARGAR[tipo] || CARGAR.reportes)()
      .then((items) => { if (!cancelado) setCola(items || []); })
      .catch((e) => { if (!cancelado) setErrorCarga(e.message || 'No pudimos cargar lo pendiente.'); });
    return () => { cancelado = true; };
  }, [tipo]);
  useEffect(() => () => clearTimeout(temporizador.current), []);
  useEffect(() => {
    tarjetaRef.current?.focus({ preventScroll: true });
    tarjetaRef.current?.closest('.rk-modo')?.scrollIntoView({ block: 'start' });
  }, [indice]);

  const avanzar = (direccion, hecho) => {
    setSalida(direccion);
    temporizador.current = setTimeout(() => {
      setSalida('');
      setError('');
      setNota('');
      setTotales((x) => ({ ...x, [hecho ? 'hechos' : 'despues']: x[hecho ? 'hechos' : 'despues'] + 1 }));
      setIndice((i) => i + 1);
    }, duracionSalida());
  };
  // Las acciones con cartel avanzan cuando el cartel termina bien.
  const [modal, pedir] = useConfirmar(() => avanzar('derecha', true));

  // Acción directa (sin cartel): POST y avanzar.
  const hacer = async (ruta, direccion = 'derecha', cuerpo) => {
    if (enviando || salida) return;
    setEnviando(true);
    setError('');
    try {
      await api(ruta, { metodo: 'POST', cuerpo });
      avanzar(direccion, true);
    } catch (e) {
      setError(e.message || 'No pudimos guardar. Probá de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  const fin = (titulo, bajada) => (
    <div className="rk-modo rk-modo-fin">
      <h1 className="rk-titular">{titulo}</h1>
      {bajada}
      <div className="rk-acciones">
        <button type="button" className="btn-primario btn-grande" onClick={onSalir}>Volver al Inicio</button>
        <button type="button" className="btn-secundario-outline btn-grande" onClick={() => irA(cola_.seccion)}>{cola_.lista}</button>
      </div>
    </div>
  );

  if (errorCarga) return fin(errorCarga);
  if (cola === null) return <Cargando texto="Cargando lo pendiente" />;
  if (cola.length === 0) return fin(t.vacio);
  if (indice >= cola.length) {
    return fin('Terminaste por ahora.', (
      <div className="rk-resumen">
        <span><b>{totales.hechos}</b> {totales.hechos === 1 ? 'resuelto' : 'resueltos'}</span>
        {totales.despues > 0 && <span><b>{totales.despues}</b> para después</span>}
      </div>
    ));
  }

  const item = cola[indice];
  const sinAcciones = !!(salida || enviando);
  let cab; let titulo; let datos; let cuerpo; let decidir;

  if (tipo === 'reportes') {
    const contra = item.reportado_por === 'alumno'
      ? { nombre: item.empresa, ruta: '/admin/empresas', id: item.empresa_id, tipo: 'la empresa', seccion: 'empresas' }
      : { nombre: item.alumno, ruta: '/admin/estudiantes', id: item.alumno_id, tipo: 'el rookee', seccion: 'estudiantes' };
    const resolver = (texto) => api(`/admin/reportes/${item.id}/resolver`, { metodo: 'POST', cuerpo: { nota: texto } });
    cab = `Reportado ${hace(item.fecha)} · ${formatFechaDMA(item.fecha)}`;
    titulo = item.motivo_texto;
    datos = { destacado: `Contra ${contra.tipo} ${contra.nombre}`, resto: [`Reportó ${item.reportado_por === 'alumno' ? 'el rookee' : 'la empresa'} ${item.reportado_por === 'alumno' ? item.alumno : item.empresa}`, item.bloqueada_por ? 'Conversación bloqueada' : null] };
    cuerpo = (
      <>
        {item.detalle && <div className="rk-bloque"><h3>Lo que escribió quien reportó</h3><p className="rk-descripcion">“{item.detalle}”</p></div>}
        <div className="rk-bloque"><h3>La conversación</h3><Conversacion reporte={item} /></div>
        <p className="rk-nota">
          Perfiles: <EnlaceCuenta seccion="estudiantes" id={item.alumno_id} onVerCuenta={onVerCuenta}>{item.alumno}</EnlaceCuenta>
          {' · '}<EnlaceCuenta seccion="empresas" id={item.empresa_id} onVerCuenta={onVerCuenta}>{item.empresa}</EnlaceCuenta>
        </p>
        <label className="admin-confirmar-campo">
          <span>Nota interna (opcional)</span>
          <input className="admin-input" value={nota} maxLength={1000} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: no hay nada fuera de lugar" />
        </label>
      </>
    );
    decidir = [
      {
        texto: `Suspender a ${contra.tipo}`, peligro: true,
        onClick: () => {
          const conf = confirmacionCuenta('suspender', contra);
          pedir({
            ...conf,
            texto: <>{conf.texto}<p>El reporte queda resuelto con el motivo como nota.</p></>,
            ejecutar: async (m) => { await conf.ejecutar(m); await resolver(`Suspendió a ${contra.tipo}: ${m}`); },
          });
        },
      },
      { texto: 'Después', despues: true },
      { texto: 'Resolver', primario: true, onClick: () => hacer(`/admin/reportes/${item.id}/resolver`, 'derecha', { nota }) },
    ];
  } else if (tipo === 'pedidos') {
    const precio = precioPedido(item);
    cab = `Pedido ${hace(item.creado_en)} · ${formatFechaDMA(item.creado_en)}`;
    titulo = textoPedido(item);
    datos = { destacado: item.empresa, resto: [item.oferta, item.email] };
    cuerpo = (
      <div className="rk-bloque">
        <h3>Qué cobrar</h3>
        <p className="rk-descripcion">{precio !== null ? <><b>{formatoPesos(precio)} + IVA</b> (precio de lista)</> : 'Sin precio de lista para este pedido.'}</p>
        <p className="rk-nota">Activalo solo si ya cobraste. <EnlaceCuenta seccion="empresas" id={item.empresa_id} onVerCuenta={onVerCuenta}>Ver la empresa</EnlaceCuenta></p>
      </div>
    );
    decidir = [
      {
        texto: 'Rechazar', peligro: true,
        onClick: () => pedir({
          titulo: `Rechazar el pedido de ${item.empresa}`, textoConfirmar: 'Rechazar', peligro: true, motivo: 'opcional',
          ayudaMotivo: 'Se lo mandamos a la empresa junto con "No pudimos activar tu pedido".',
          texto: <p>La empresa puede volver a pedirlo cuando quiera.</p>,
          ejecutar: (m) => api(`/admin/pedidos-plan/${item.id}/rechazar`, { metodo: 'POST', cuerpo: { motivo: m } }),
        }),
      },
      { texto: 'Después', despues: true },
      {
        texto: 'Ya cobré, activar', primario: true,
        onClick: () => pedir({
          titulo: `Activar el pedido de ${item.empresa}`, textoConfirmar: 'Activar',
          texto: <p>{textoPedido(item)}{precio !== null ? ` por ${formatoPesos(precio)} + IVA` : ''}. Se activa en el momento y le avisamos a la empresa.</p>,
          ejecutar: () => api(`/admin/pedidos-plan/${item.id}/aprobar`, { metodo: 'POST' }),
        }),
      },
    ];
  } else if (tipo === 'facultades') {
    cab = `Se registró ${hace(item.fecha_registro)} · ${formatFechaDMA(item.fecha_registro)}`;
    titulo = `${item.nombre}${item.sigla ? ` (${item.sigla})` : ''}`;
    datos = { destacado: item.universidad, resto: [item.email, item.telefono, item.sitio_web] };
    cuerpo = (
      <>
        <div className="rk-bloque">
          <h3>Carreras que cubre</h3>
          <p className="rk-descripcion">{item.todas_las_carreras ? 'Todas las carreras de la universidad' : item.carreras.join(' · ')}</p>
        </div>
        <div className="rk-bloque">
          <h3>Señales</h3>
          <p className="rk-descripcion">
            Email {item.dominio_institucional ? 'institucional' : <b>no institucional</b>}
            {' · '}CUIT {item.cuit || 'sin cargar'}
            {item.cuit_afip_valido === true && ` · AFIP: ${item.cuit_razon_social_afip || 'activo'}${item.cuit_coincide_universidad ? '' : ' (no coincide con la universidad)'}`}
            {item.cuit_afip_valido === false && ` · ${item.cuit_motivo || 'CUIT inválido en AFIP'}`}
            {item.cuit_afip_valido == null && item.cuit && ' · sin consultar en AFIP'}
          </p>
          <p className="rk-nota"><EnlaceCuenta seccion="facultades" id={item.id} onVerCuenta={onVerCuenta}>Ver su perfil</EnlaceCuenta></p>
        </div>
      </>
    );
    decidir = [
      { texto: 'Después', despues: true },
      { texto: 'Aprobar', primario: true, onClick: () => hacer(`/admin/facultades/${item.id}/aprobar`) },
    ];
  } else if (tipo === 'documentos') {
    cab = `Subió el documento ${hace(item.fecha_subida)} · ${formatFechaDMA(item.fecha_subida)}`;
    titulo = item.alumno_nombre;
    datos = { destacado: item.carrera, resto: [item.universidad, item.situacion === 'graduado' ? 'Profesional' : 'Estudiante', item.alumno_email] };
    cuerpo = (
      <div className="rkf-documento">
        <div className="rk-bloque">
          <h3>{TIPOS_DOCUMENTO[item.tipo_documento] || 'Documento'}</h3>
          <p className="rk-descripcion">{item.revision_ia_detalle || 'Sin comentarios de la revisión automática.'}</p>
          <p className="rk-nota">Fijate que el nombre, la universidad, la carrera y las fechas coincidan. <EnlaceCuenta seccion="estudiantes" id={item.alumno_id} onVerCuenta={onVerCuenta}>Ver su perfil</EnlaceCuenta></p>
        </div>
        <VisorDocumento key={item.constancia_id} constanciaId={item.constancia_id} nombre={item.nombre_original} />
      </div>
    );
    decidir = [
      {
        texto: 'Rechazar', peligro: true,
        onClick: () => pedir({
          titulo: `Rechazar el documento de ${item.alumno_nombre}`, textoConfirmar: 'Rechazar', peligro: true, motivo: 'obligatorio',
          ayudaMotivo: 'Se lo mandamos al rookee: decile qué tiene que subir.',
          texto: <p>Vuelve a quedar sin certificado y puede subir otro documento desde Mi Perfil.</p>,
          ejecutar: (m) => api(`/admin/alumnos/${item.alumno_id}/rechazar-documento`, { metodo: 'POST', cuerpo: { motivo: m } }),
        }),
      },
      { texto: 'Después', despues: true },
      { texto: 'Aprobar', primario: true, onClick: () => hacer(`/admin/alumnos/${item.alumno_id}/verificar-estudiante`) },
    ];
  } else {
    cab = item.verificacion_fecha ? `Última revisión automática ${hace(item.verificacion_fecha)}` : 'Sin revisión automática';
    titulo = item.razon_social;
    datos = { destacado: `CUIT ${item.cuit}`, resto: [item.email, item.sitio_web || 'Sin sitio web'] };
    cuerpo = (
      <div className="rk-bloque">
        <h3>Señales</h3>
        <p className="rk-descripcion">
          CUIT válido en AFIP: <b>{SI_NO(item.verificacion_cuit_valido)}</b>
          {' · '}Razón social coincide: <b>{SI_NO(item.verificacion_cuit_razon_social_coincide)}</b>
          {item.verificacion_cuit_razon_social_afip ? ` (AFIP: ${item.verificacion_cuit_razon_social_afip})` : ''}
          {' · '}Email del dominio confirmado: <b>{item.email_dominio || (item.verificacion_dominio_email_coincide === null ? 'no tiene sitio web' : 'No')}</b>
        </p>
        {item.verificacion_motivo && <p className="rk-nota">{item.verificacion_motivo}</p>}
        {item.documento_id && (
          <p className="rk-nota">
            Subió su constancia de AFIP el {formatFechaDMA(item.documento_fecha)}.{' '}
            <button type="button" className="link-btn" onClick={() => abrirDocumentoEmpresa(item.empresa_id, item.documento_id).catch((e) => setError(e.message))}>Ver la constancia</button>
          </p>
        )}
        <p className="rk-nota"><EnlaceCuenta seccion="empresas" id={item.empresa_id} onVerCuenta={onVerCuenta}>Ver su perfil</EnlaceCuenta></p>
      </div>
    );
    decidir = [
      ...(item.rechazo_admin ? [] : [{
        texto: 'Rechazar', peligro: true,
        onClick: () => pedir(confirmacionRechazarEmpresa({ id: item.empresa_id, nombre: item.razon_social })),
      }]),
      { texto: 'Después', despues: true },
      { texto: 'Verificar', primario: true, onClick: () => hacer(`/admin/empresas/${item.empresa_id}/verificar-manual`) },
    ];
  }

  return (
    <div className={`rk-modo rk-modo-revision ${tipo === 'documentos' ? 'rkf-modo-documentos' : ''}`}>
      {modal}
      <div className="rk-modo-cab">
        <button type="button" className="btn-secundario-outline btn-grande" onClick={onSalir}>Salir</button>
        <div className="rk-progreso">
          <span aria-live="polite">{t.unidad} {indice + 1} de {cola.length}</span>
          <div className="rk-barra"><i style={{ width: `${(indice / cola.length) * 100}%` }} /></div>
        </div>
      </div>

      <div className="rk-escena">
        <article
          key={CLAVE[tipo](item)} ref={tarjetaRef} tabIndex={-1}
          className={`rk-tarjeta rk-tarjeta-preguntas ${salida ? `rk-sale-${salida}` : ''}`}
        >
          <span className="rk-ranura" />
          <div className="rk-cred-cab"><div className="rk-empresa"><span>{cab}</span></div></div>
          <h1 className="rk-oferta-titulo rk-oferta-titulo-grande">{titulo}</h1>
          <DatosOferta destacado={datos.destacado} datos={datos.resto.filter(Boolean)} />
          {cuerpo}
          {error && <div className="error-message" role="alert">{error}</div>}
        </article>
      </div>

      <div className="rk-decidir">
        {decidir.map((b) => (
          <button
            key={b.texto} type="button" disabled={sinAcciones}
            className={b.primario ? 'btn-primario btn-grande' : `btn-secundario-outline btn-grande${b.peligro ? ' btn-peligro' : ''}${b.despues ? ' rk-despues' : ''}`}
            onClick={b.despues ? () => avanzar('abajo', false) : b.onClick}
          >
            {b.texto}
          </button>
        ))}
      </div>
      <p className="rk-ayuda-teclado">{t.ayuda}</p>
    </div>
  );
}
