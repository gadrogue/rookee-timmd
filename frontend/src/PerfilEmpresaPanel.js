import React, { useEffect, useState } from 'react';
import { API_URL } from './config';
import BuscadorSelect from './BuscadorSelect';
import SedesForm, { errorSedes, sedesParaEnviar, sedesParaFormulario } from './SedesForm';
import BajaCuenta from './BajaCuenta';
import VistaPrevia from './VistaPrevia';
import PerfilEmpresaRookee from './PerfilEmpresaRookee';
import { INDUSTRIAS_DISPONIBLES } from './data/industrias';
import { CANTIDAD_EMPLEADOS_OPCIONES, TIPO_EMPRESA_OPCIONES, ROLES_CONTACTO } from './data/empresas';
import { COLORES_PERFIL, LARGOS_PERFIL, MOMENTOS_APRENDE, MAXIMO_FOTOS } from './perfilPublicoEmpresa';
import { REDES_SOCIALES_OPCIONES, redesParaFormulario, redesParaEnviar } from './redesSociales';
import { formatFechaDMA } from './formatoFecha';
import { unirUbicacion } from './ubicacion';
import EquipoEmpresa from './EquipoEmpresa';
import VerificacionEmpresa from './VerificacionEmpresa';
import ModalConfirmacion from './ModalConfirmacion';
import { useGuardiaSalida, useHuella } from './salidaSinGuardar';
import './PerfilEmpresaPanel.css';
import { ERROR_CONEXION } from './textos';

// "Perfil de la empresa" del panel de empresa (reorganizado 2026-11-15,
// boceto aprobado https://claude.ai/artifact/PDiy1ECVB2jwCKPUYZZ5CA,
// artboard D). Dos bloques: "Lo que ven los rookees" (1 a 4, en el mismo
// orden que su perfil público, PerfilEmpresaRookee.js) y "Solo lo ves vos"
// (5). Una sola edición para todo ("Editar perfil"), que guarda con
// PUT /empresas/mi-perfil y PUT /empresas/perfil-publico. Logo, portada y
// fotos se guardan apenas se suben. Lo vacío se ofrece como "+ Agregar…".

const CAMPOS_PUBLICOS = Object.keys(LARGOS_PERFIL);

const extraerError = (data) => {
  const d = data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return d.map((e) => (e.msg || '').replace(/^Value error, /, '')).join(' | ');
  return 'Ocurrió un error. Revisá los datos e intentá de nuevo.';
};

const formDesde = (e) => {
  const f = {
    email: e.email || '',
    telefono: e.telefono || '',
    contacto_nombre: e.contacto_nombre || '',
    contacto_apellido: e.contacto_apellido || '',
    contacto_rol: e.contacto_rol || '',
    nombre_comercial: e.nombre_comercial || '',
    industria: e.industria || '',
    descripcion: e.descripcion || '',
    sitio_web: e.sitio_web || '',
    sedes: sedesParaFormulario(e.sedes),
    tipo_empresa: e.tipo_empresa || '',
    cantidad_empleados: e.cantidad_empleados || '',
    anio_fundacion: e.anio_fundacion != null ? String(e.anio_fundacion) : '',
    redes_sociales: redesParaFormulario(e.redes_sociales),
    color_perfil: e.color_perfil || '',
  };
  CAMPOS_PUBLICOS.forEach((c) => { f[c] = e[c] || ''; });
  return f;
};

// Lo que más pesa para un rookee y falta cargar (franja de arriba).
const faltantes = (e, esPremium) => [
  !e.frase && { campo: 'frase', texto: 'la frase' },
  !e.descripcion && { campo: 'descripcion', texto: 'la descripción' },
  !e.como_es_trabajar && { campo: 'como_es_trabajar', texto: 'cómo es trabajar acá' },
  !e.sitio_web && !(e.redes_sociales || []).length && { campo: 'sitio_web', texto: 'tu sitio web o redes' },
  esPremium && !(e.imagenes_perfil || []).some((i) => i.tipo === 'foto') && { campo: 'fotos', texto: 'fotos' },
].filter(Boolean);

function Fila({ numero, titulo, nota, children }) {
  return (
    <div className="pf-fila">
      <div className="pf-fila-titulo">
        <h3>{numero}. {titulo}</h3>
        {nota && <span className="pf-fila-nota">{nota}</span>}
      </div>
      <div className="pf-fila-contenido">{children}</div>
    </div>
  );
}

function Dato({ etiqueta, children, ancho }) {
  return (
    <div className={`pf-dato${ancho ? ' pf-dato-ancho' : ''}`}>
      <span className="pf-dato-etiqueta">{etiqueta}</span>
      <div className="pf-dato-valor">{children}</div>
    </div>
  );
}

function Contador({ valor, campo }) {
  const max = LARGOS_PERFIL[campo];
  return <span className={`pf-contador${valor.length > max ? ' pf-contador-pasado' : ''}`}>{valor.length} / {max}</span>;
}

export default function PerfilEmpresaPanel({ empresa, esPremium, onActualizado, onVerPlan, onVerificada, abrirEquipo }) {
  const [form, setForm] = useState(null);
  const [foco, setFoco] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [subiendo, setSubiendo] = useState('');
  const [vistaPrevia, setVistaPrevia] = useState(false);
  const editando = !!form;
  // Varios usuarios por empresa (Ronda 97): el perfil lo edita un administrador.
  const puedeEditar = (empresa.usuario_actual?.rol || 'administrador') === 'administrador';

  const imagenes = empresa.imagenes_perfil || [];
  const portada = imagenes.find((i) => i.tipo === 'portada');
  const fotos = imagenes.filter((i) => i.tipo === 'foto');
  const nombre = empresa.nombre_comercial || empresa.razon_social || '';
  const sedePrincipal = (empresa.sedes || []).find((s) => s.principal) || (empresa.sedes || [])[0];
  const pendientes = faltantes(empresa, esPremium);

  // Al abrir la edición desde un "+ Agregar…", va a ese campo.
  // ?tab=equipo (links viejos, "Equipo" de otras pantallas) trae acá: bajar a la sección.
  useEffect(() => {
    if (!abrirEquipo) return;
    const t = setTimeout(() => document.getElementById('equipo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    return () => clearTimeout(t);
  }, [abrirEquipo]);

  useEffect(() => {
    if (!editando || !foco) return;
    const grupo = document.querySelector(`.pf [data-campo="${foco}"]`);
    if (grupo) {
      grupo.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const campo = grupo.querySelector('input, textarea, select, button');
      if (campo) setTimeout(() => campo.focus({ preventScroll: true }), 300);
    }
    setFoco(null);
  }, [editando, foco]);

  const abrirEdicion = (campo = null) => {
    setForm(formDesde(empresa));
    setError('');
    setFoco(campo);
  };

  const cancelar = () => { setForm(null); setError(''); };

  const cambiar = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const pedir = async (url, opciones = {}) => {
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_URL}${url}`, {
      ...opciones,
      headers: { Authorization: `Bearer ${token}`, ...(opciones.headers || {}) },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(extraerError(data));
    return data;
  };

  // Devuelve si pudo guardar (lo usa también "Guardar y salir").
  const guardar = async (e) => {
    e?.preventDefault?.();
    const errSedes = errorSedes(form.sedes);
    if (errSedes) { setError(errSedes); return false; }
    if (CAMPOS_PUBLICOS.some((c) => form[c].length > LARGOS_PERFIL[c])) {
      setError('Hay un texto más largo de lo permitido.');
      return false;
    }
    setGuardando(true);
    setError('');
    const json = (cuerpo) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    try {
      await pedir('/empresas/mi-perfil', json({
        email: form.email.trim() || null,
        telefono: form.telefono.trim() || null,
        contacto_nombre: form.contacto_nombre.trim() || null,
        contacto_apellido: form.contacto_apellido.trim() || null,
        contacto_rol: form.contacto_rol || null,
        nombre_comercial: form.nombre_comercial || null,
        industria: form.industria || null,
        descripcion: form.descripcion || null,
        sitio_web: form.sitio_web || null,
        sedes: sedesParaEnviar(form.sedes),
        tipo_empresa: form.tipo_empresa || null,
        cantidad_empleados: form.cantidad_empleados || null,
        anio_fundacion: form.anio_fundacion ? parseInt(form.anio_fundacion, 10) : null,
        redes_sociales: redesParaEnviar(form.redes_sociales),
      }));
      const publico = { color_perfil: esPremium ? (form.color_perfil || null) : (empresa.color_perfil || null) };
      CAMPOS_PUBLICOS.forEach((c) => { publico[c] = form[c].trim() || null; });
      onActualizado(await pedir('/empresas/perfil-publico', json(publico)));
      setForm(null);
      return true;
    } catch (err) {
      setError(err.message || ERROR_CONEXION);
      return false;
    } finally {
      setGuardando(false);
    }
  };

  // Cambios sin guardar: salir de "Perfil Empresa" pregunta (salidaSinGuardar.js).
  useGuardiaSalida(useHuella(form), {
    titulo: '¿Guardás los cambios del perfil?',
    texto: 'Estás editando el perfil de la empresa y todavía no guardaste. Si salís sin guardar, se pierde lo que cambiaste.',
    guardar: () => guardar(),
    descartar: cancelar,
  });

  const subir = async (tipo, e) => {
    const archivo = e.target.files[0];
    e.target.value = '';
    if (!archivo) return;
    setSubiendo(tipo);
    setError('');
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo);
    try {
      if (tipo === 'logo') {
        await pedir('/empresas/logo', { method: 'POST', body: cuerpo });
        onActualizado(await pedir('/empresas/mi-perfil'));
      } else {
        onActualizado(await pedir(`/empresas/imagenes?tipo=${tipo}`, { method: 'POST', body: cuerpo }));
      }
    } catch (err) {
      setError(err.message || 'No se pudo subir la imagen.');
    } finally {
      setSubiendo('');
    }
  };

  // Quitar la portada o una foto se borra en el momento (no espera a
  // "Guardar"): se pregunta antes (2026-11-23).
  const [imagenAQuitar, setImagenAQuitar] = useState(null);
  const [quitandoImagen, setQuitandoImagen] = useState(false);
  const borrarImagen = async (id) => {
    setError('');
    setQuitandoImagen(true);
    try {
      onActualizado(await pedir(`/empresas/imagenes/${id}`, { method: 'DELETE' }));
    } catch (err) {
      setError(err.message || 'No se pudo borrar la imagen.');
    } finally {
      setQuitandoImagen(false);
      setImagenAQuitar(null);
    }
  };

  const agregar = (texto, campo) => (puedeEditar
    ? <button type="button" className="link-btn pf-agregar" onClick={() => abrirEdicion(campo)}>+ {texto}</button>
    : <span className="pf-ayuda">Sin completar</span>
  );

  const valor = (v, texto, campo) => (v ? <span>{v}</span> : agregar(texto, campo));

  const actualizarRed = (i, campo, v) => setForm((prev) => ({
    ...prev, redes_sociales: prev.redes_sociales.map((r, j) => (j === i ? { ...r, [campo]: v } : r)),
  }));

  // Lo que ve un rookee (con los cambios sin guardar si está editando).
  const datosVista = () => {
    const base = editando ? { ...empresa, ...form, sedes: empresa.sedes, redes_sociales: empresa.redes_sociales } : empresa;
    return {
      ...base,
      anio_fundacion: base.anio_fundacion || null,
      color_publico: esPremium ? (base.color_perfil || null) : null,
      portada_url: esPremium ? portada?.url || null : null,
      fotos_urls: esPremium ? fotos.map((f) => f.url) : [],
      plan_premium: esPremium,
      ofertas_activas_total: 0,
    };
  };

  const botonSubir = (tipo, texto) => (
    <label className={`btn-secundario-outline btn-chico pf-subir${subiendo ? ' disabled' : ''}`}>
      {subiendo === tipo ? 'Subiendo…' : texto}
      <input type="file" accept="image/jpeg,image/png" hidden disabled={!!subiendo} onChange={(e) => subir(tipo, e)} />
    </label>
  );

  const colorElegido = COLORES_PERFIL.find((c) => c.hex === (editando ? form.color_perfil : empresa.color_perfil));

  // ---------------------------------------------------------------- render

  const encabezado = (
    <div className="pf-tarjeta pf-encabezado">
      <div className="pf-logo-caja">
        {empresa.logo_url ? (
          <img src={`${API_URL}${empresa.logo_url}`} alt="Logo de la empresa" className="pf-logo" />
        ) : (
          <div className="pf-logo pf-logo-vacio" aria-hidden="true">{nombre.charAt(0).toUpperCase()}</div>
        )}
        {editando && botonSubir('logo', empresa.logo_url ? 'Cambiar logo' : 'Subir logo')}
      </div>
      <div className="pf-identidad">
        <p className="pf-nombre" role="heading" aria-level={3}>{nombre}</p>
        <p className="pf-meta">
          {[empresa.industria, sedePrincipal && unirUbicacion(sedePrincipal.localidad, sedePrincipal.provincia)].filter(Boolean).join(' · ')}
          {(empresa.industria || sedePrincipal) && ' · '}
          <span className={esPremium ? 'pf-meta-plan' : ''}>{esPremium ? 'Búsqueda paga activa' : 'Sin búsquedas pagas activas'}</span>
          {' · '}
          {empresa.verificada ? 'Verificada' : <span className="pf-meta-alerta">Sin verificar</span>}
        </p>
      </div>
      {!editando && (
        <div className="pf-acciones">
          {!puedeEditar && <span className="pf-ayuda">Solo un administrador de la cuenta edita el perfil.</span>}
          <button type="button" className="btn-secundario-outline" onClick={() => setVistaPrevia(true)}>
            <svg className="icon-inline" aria-hidden="true"><use href="#i-eye" /></svg>Ver como rookee
          </button>
          {puedeEditar && (
            <button type="button" className="btn-primario" onClick={() => abrirEdicion()}>
              <svg className="icon-inline" aria-hidden="true"><use href="#i-pencil" /></svg>Editar perfil
            </button>
          )}
        </div>
      )}
    </div>
  );

  const imagenesBloque = (
    <>
      {imagenAQuitar && (
        <ModalConfirmacion
          titulo={imagenAQuitar.tipo === 'portada' ? '¿Quitar la portada?' : '¿Quitar esta foto?'}
          textoConfirmar={imagenAQuitar.tipo === 'portada' ? 'Quitar portada' : 'Quitar foto'}
          textoProcesando="Quitando..."
          peligro
          procesando={quitandoImagen}
          onConfirmar={() => borrarImagen(imagenAQuitar.id)}
          onCancelar={() => setImagenAQuitar(null)}
        >
          <div className="pf-quitar-imagen">
            <img src={`${API_URL}${imagenAQuitar.url}`} alt="" />
            <p>Se borra del perfil que ven los rookees en el momento, aunque no guardes los otros cambios. Si la querés de vuelta, tenés que subirla otra vez.</p>
          </div>
        </ModalConfirmacion>
      )}
      <Dato etiqueta="Portada" ancho>
        {portada ? (
          <div className="pf-portada">
            <img src={`${API_URL}${portada.url}`} alt="Portada" />
            {editando && (
              <div className="pf-fila-botones">
                {botonSubir('portada', 'Cambiar')}
                <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setImagenAQuitar(portada)}>Quitar</button>
              </div>
            )}
          </div>
        ) : editando ? (
          <div className="pf-portada-vacia" data-campo="portada">
            <span>Una foto ancha de la oficina o del equipo (JPG o PNG, ideal 1600 × 400). Sin portada, va tu color.</span>
            {botonSubir('portada', 'Subir portada')}
          </div>
        ) : agregar('Agregar una portada', 'portada')}
      </Dato>
      <Dato etiqueta={`Fotos${fotos.length ? ` (${fotos.length} de ${MAXIMO_FOTOS})` : ''}`} ancho>
        {fotos.length || editando ? (
          <div className="pf-fotos" data-campo="fotos">
            {fotos.map((f) => (
              <div key={f.id} className="pf-foto">
                <img src={`${API_URL}${f.url}`} alt="" />
                {editando && (
                  <button type="button" className="pf-foto-quitar" onClick={() => setImagenAQuitar(f)} aria-label="Quitar foto">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                  </button>
                )}
              </div>
            ))}
            {editando && fotos.length < MAXIMO_FOTOS && (
              <label className={`pf-foto pf-foto-agregar${subiendo ? ' disabled' : ''}`} aria-label="Agregar foto">
                {subiendo === 'foto' ? '…' : '+'}
                <input type="file" accept="image/jpeg,image/png" hidden disabled={!!subiendo} onChange={(e) => subir('foto', e)} />
              </label>
            )}
          </div>
        ) : agregar('Agregar fotos', 'fotos')}
      </Dato>
    </>
  );

  return (
    <div className="pf">
      {encabezado}
      {!empresa.verificada && !editando && (puedeEditar ? (
        <VerificacionEmpresa empresa={empresa} onActualizado={onActualizado} onVerificada={onVerificada} onEditarCampo={abrirEdicion} />
      ) : empresa.verificacion_motivo && (
        <p className="pf-aviso">{empresa.verificacion_motivo}</p>
      ))}
      {error && <div className="error-message">{error}</div>}

      {!editando && puedeEditar && pendientes.length > 0 && (
        <div className="pf-faltan">
          <b>A tu perfil le {pendientes.length === 1 ? 'falta algo' : `faltan ${pendientes.length} cosas`} que los rookees miran:</b>
          {pendientes.map((p, i) => (
            <React.Fragment key={p.campo}>
              {i > 0 && <span className="pf-faltan-punto" aria-hidden="true">·</span>}
              <button type="button" className="link-btn" onClick={() => abrirEdicion(p.campo)}>{p.texto}</button>
            </React.Fragment>
          ))}
        </div>
      )}

      <form className={editando ? 'perfil-form pf-form' : 'pf-form'} onSubmit={guardar}>
        <div className="pf-grupo">
          <span className="pf-grupo-titulo">Lo que ven los rookees</span>
          <span className="pf-grupo-bajada">En el mismo orden en que aparece en tu perfil.</span>
        </div>

        <div className="pf-tarjeta pf-secciones">
          <Fila numero={1} titulo="Presentación">
            {!editando ? (
              <div className="pf-datos">
                <Dato etiqueta="Frase" ancho>{valor(empresa.frase, 'Agregar una frase sobre la empresa', 'frase')}</Dato>
                <Dato etiqueta="Descripción" ancho>{valor(empresa.descripcion, 'Agregar una descripción', 'descripcion')}</Dato>
                <Dato etiqueta="Nombre comercial">{valor(empresa.nombre_comercial, 'Agregar', 'nombre_comercial')}</Dato>
                <Dato etiqueta="Rubro">{valor(empresa.industria, 'Agregar', 'industria')}</Dato>
                <Dato etiqueta="Tipo">{valor(empresa.tipo_empresa, 'Agregar', 'tipo_empresa')}</Dato>
                <Dato etiqueta="Personas">{valor(empresa.cantidad_empleados, 'Agregar', 'cantidad_empleados')}</Dato>
                <Dato etiqueta="Fundada en">{valor(empresa.anio_fundacion, 'Agregar', 'anio_fundacion')}</Dato>
              </div>
            ) : (
              <>
                <div className="form-group" data-campo="frase">
                  <label htmlFor="pf-frase">Una frase sobre la empresa</label>
                  <input id="pf-frase" name="frase" value={form.frase} onChange={cambiar} placeholder="Ej: Hacemos software para el agro y formamos a quienes lo van a hacer." />
                  <div className="pf-pie-campo"><span className="pf-ayuda">Va debajo del nombre.</span><Contador valor={form.frase} campo="frase" /></div>
                </div>
                <div className="form-group" data-campo="descripcion">
                  <label htmlFor="pf-descripcion">Descripción</label>
                  <textarea id="pf-descripcion" name="descripcion" rows={4} value={form.descripcion} onChange={cambiar} placeholder="Qué hace la empresa." />
                </div>
                <div className="form-row">
                  <div className="form-group" data-campo="nombre_comercial">
                    <label htmlFor="pf-nombre">Nombre comercial</label>
                    <input id="pf-nombre" name="nombre_comercial" value={form.nombre_comercial} onChange={cambiar} />
                  </div>
                  <div className="form-group" data-campo="industria">
                    <label>Rubro</label>
                    <BuscadorSelect
                      opciones={INDUSTRIAS_DISPONIBLES}
                      valor={form.industria}
                      onChange={(v) => setForm((prev) => ({ ...prev, industria: v }))}
                      placeholder="Buscar rubro..."
                      permitirVacio
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group" data-campo="tipo_empresa">
                    <label htmlFor="pf-tipo">Tipo de empresa</label>
                    <select id="pf-tipo" name="tipo_empresa" value={form.tipo_empresa} onChange={cambiar}>
                      <option value="">Seleccionar...</option>
                      {TIPO_EMPRESA_OPCIONES.map((op) => <option key={op} value={op}>{op}</option>)}
                    </select>
                  </div>
                  <div className="form-group" data-campo="cantidad_empleados">
                    <label htmlFor="pf-personas">Cantidad de personas</label>
                    <select id="pf-personas" name="cantidad_empleados" value={form.cantidad_empleados} onChange={cambiar}>
                      <option value="">Seleccionar...</option>
                      {CANTIDAD_EMPLEADOS_OPCIONES.map((op) => <option key={op} value={op}>{op}</option>)}
                    </select>
                  </div>
                  <div className="form-group" data-campo="anio_fundacion">
                    <label htmlFor="pf-anio">Año de fundación</label>
                    <input id="pf-anio" type="number" name="anio_fundacion" value={form.anio_fundacion} onChange={cambiar} min={1800} max={new Date().getFullYear()} placeholder="Ej: 2015" />
                  </div>
                </div>
              </>
            )}
          </Fila>

          <Fila numero={2} titulo="Cómo es trabajar acá">
            {!editando ? (
              <div className="pf-datos">
                <Dato etiqueta="Cómo es trabajar acá" ancho>{valor(empresa.como_es_trabajar, 'Contar cómo es trabajar en tu empresa', 'como_es_trabajar')}</Dato>
                <Dato etiqueta="Qué aprende un rookee" ancho>
                  {MOMENTOS_APRENDE.some((m) => empresa[m.campo]) ? (
                    <div className="pf-momentos">
                      {MOMENTOS_APRENDE.filter((m) => empresa[m.campo]).map((m) => (
                        <div key={m.campo}><b>{m.titulo}:</b> {empresa[m.campo]}</div>
                      ))}
                    </div>
                  ) : agregar('Contar qué aprende un rookee con ustedes', 'aprende_primer_mes')}
                </Dato>
                <Dato etiqueta="Lo que dice un ex rookee" ancho>
                  {empresa.testimonio_texto
                    ? <span>“{empresa.testimonio_texto}”{empresa.testimonio_autor ? ` — ${empresa.testimonio_autor}` : ''}</span>
                    : agregar('Agregar lo que dice un ex rookee', 'testimonio_texto')}
                </Dato>
              </div>
            ) : (
              <>
                <div className="form-group" data-campo="como_es_trabajar">
                  <label htmlFor="pf-trabajar">Cómo es trabajar acá</label>
                  <textarea id="pf-trabajar" name="como_es_trabajar" rows={4} value={form.como_es_trabajar} onChange={cambiar} placeholder="El equipo, cómo se organizan, qué días van a la oficina…" />
                  <div className="pf-pie-campo"><span /><Contador valor={form.como_es_trabajar} campo="como_es_trabajar" /></div>
                </div>
                <div className="form-group" data-campo="aprende_primer_mes">
                  <label>Qué aprende un rookee con ustedes</label>
                  <span className="pf-ayuda">Si publicás búsquedas muy distintas entre sí (por ejemplo, pasantías y full-time), quizás convenga dejarlo vacío.</span>
                  <div className="pf-momentos-form">
                    {MOMENTOS_APRENDE.map((m) => (
                      <div key={m.campo} className="pf-momento-form">
                        <label htmlFor={`pf-${m.campo}`} className="pf-sublabel">{m.titulo}</label>
                        <textarea id={`pf-${m.campo}`} name={m.campo} rows={3} value={form[m.campo]} onChange={cambiar} />
                        <Contador valor={form[m.campo]} campo={m.campo} />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="form-group" data-campo="testimonio_texto">
                  <label htmlFor="pf-testimonio">Lo que dice un ex rookee</label>
                  <textarea id="pf-testimonio" name="testimonio_texto" rows={2} value={form.testimonio_texto} onChange={cambiar} placeholder="Una frase de alguien que hizo una pasantía o trabajó con ustedes." />
                  <div className="pf-pie-campo"><span /><Contador valor={form.testimonio_texto} campo="testimonio_texto" /></div>
                  <input aria-label="Quién lo dice" name="testimonio_autor" value={form.testimonio_autor} onChange={cambiar} placeholder="Quién lo dice (ej: Pasante 2025 · Ciencia Política, UBA)" />
                </div>
              </>
            )}
          </Fila>

          <Fila numero={3} titulo="Imagen" nota="Con una búsqueda paga">
            {!esPremium ? (
              <div className="pf-premium">
                <svg className="pf-premium-candado" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                <p>Con una búsqueda paga activa, tu perfil lleva tu color, una portada y hasta {MAXIMO_FOTOS} fotos.</p>
                <button type="button" className="btn-secundario-outline btn-chico" onClick={onVerPlan}>Ver la búsqueda paga</button>
              </div>
            ) : (
              <div className="pf-datos">
                <Dato etiqueta="Color" ancho>
                  {editando ? (
                    <>
                      <div className="pf-colores" role="radiogroup" aria-label="Color del perfil" data-campo="color">
                        {COLORES_PERFIL.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            role="radio"
                            aria-checked={form.color_perfil === c.hex}
                            aria-label={c.nombre}
                            title={c.nombre}
                            className={`pf-color${form.color_perfil === c.hex ? ' pf-color-elegido' : ''}`}
                            style={{ '--pf-color': c.hex }}
                            onClick={() => setForm((prev) => ({ ...prev, color_perfil: prev.color_perfil === c.hex ? '' : c.hex }))}
                          />
                        ))}
                      </div>
                      <span className="pf-ayuda">Tiñe la portada, los títulos y los detalles de tu perfil. Los botones siguen siendo de rookee.</span>
                    </>
                  ) : colorElegido ? (
                    <span className="pf-color-lectura"><span style={{ background: colorElegido.hex }} aria-hidden="true" />{colorElegido.nombre}</span>
                  ) : agregar('Elegir tu color', 'color')}
                </Dato>
                {imagenesBloque}
                {editando && <span className="pf-ayuda">Las imágenes se guardan apenas las subís.</span>}
              </div>
            )}
          </Fila>

          <Fila numero={4} titulo="Dónde encontrarnos">
            {!editando ? (
              <div className="pf-datos">
                <Dato etiqueta={(empresa.sedes || []).length > 1 ? 'Sedes' : 'Sede'} ancho>
                  {(empresa.sedes || []).length ? (
                    <ul className="pf-sedes">
                      {[...empresa.sedes].sort((a, b) => b.principal - a.principal).map((s) => (
                        <li key={s.id}>
                          {s.direccion ? `${s.direccion}, ` : ''}{unirUbicacion(s.localidad, s.provincia)}
                          {empresa.sedes.length > 1 && s.principal && <span className="pf-gris"> · Principal</span>}
                          {!s.direccion && <span className="pf-meta-alerta"> · Falta la dirección</span>}
                        </li>
                      ))}
                    </ul>
                  ) : agregar('Agregar dónde está tu empresa', 'sedes')}
                </Dato>
                <Dato etiqueta="Sitio web">
                  {empresa.sitio_web
                    ? <a href={empresa.sitio_web} target="_blank" rel="noreferrer">{empresa.sitio_web.replace(/^https?:\/\//, '')}</a>
                    : agregar('Agregar', 'sitio_web')}
                </Dato>
                <Dato etiqueta="Redes">
                  {(empresa.redes_sociales || []).length ? (
                    <div className="pf-redes">
                      {empresa.redes_sociales.map((r) => {
                        const conocida = REDES_SOCIALES_OPCIONES.find((o) => o.valor === (r.plataforma || '').toLowerCase());
                        return (
                          <a key={r.id} href={r.url} target="_blank" rel="noreferrer" className="pf-red">
                            {conocida && <svg className="icon-inline" aria-hidden="true"><use href={conocida.icono} /></svg>}
                            {r.usuario || conocida?.etiqueta || r.plataforma}
                          </a>
                        );
                      })}
                    </div>
                  ) : agregar('Agregar', 'redes')}
                </Dato>
              </div>
            ) : (
              <>
                <div data-campo="sedes">
                  <SedesForm sedes={form.sedes} onChange={(sedes) => setForm((f) => ({ ...f, sedes }))} />
                </div>
                <div className="form-row">
                  <div className="form-group" data-campo="sitio_web">
                    <label htmlFor="pf-web">Sitio web</label>
                    <input id="pf-web" name="sitio_web" value={form.sitio_web} onChange={cambiar} placeholder="https://..." />
                  </div>
                  <div className="form-group" data-campo="redes">
                    <label>Redes</label>
                    {form.redes_sociales.map((red, i) => (
                      <div key={i} className="perfil-empresa-red-entrada">
                        <select aria-label="Red" value={red.plataforma} onChange={(e) => actualizarRed(i, 'plataforma', e.target.value)}>
                          <option value="">Elegí una red...</option>
                          {REDES_SOCIALES_OPCIONES.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                          <option value="otra">Otra</option>
                        </select>
                        <div className="perfil-empresa-red-fila">
                          {red.plataforma === 'otra' ? (
                            <>
                              <input aria-label="Nombre de la red" value={red.nombrePersonalizado} onChange={(e) => actualizarRed(i, 'nombrePersonalizado', e.target.value)} placeholder="Nombre de la red" maxLength={50} />
                              <input aria-label="URL" value={red.url} onChange={(e) => actualizarRed(i, 'url', e.target.value)} placeholder="URL completa" maxLength={300} />
                            </>
                          ) : (
                            <input aria-label="Nombre de usuario" value={red.usuario} onChange={(e) => actualizarRed(i, 'usuario', e.target.value)} placeholder="Nombre de usuario" disabled={!red.plataforma} maxLength={100} />
                          )}
                          <button
                            type="button"
                            className="btn-secundario-outline btn-chico perfil-empresa-red-borrar"
                            onClick={() => setForm((prev) => ({ ...prev, redes_sociales: prev.redes_sociales.filter((_, j) => j !== i) }))}
                            aria-label="Quitar esta red"
                          >
                            <svg className="icon-inline icon-inline-standalone" aria-hidden="true"><use href="#i-trash" /></svg>
                          </button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn-secundario-outline btn-chico pf-agregar-red"
                      onClick={() => setForm((prev) => ({ ...prev, redes_sociales: [...prev.redes_sociales, { plataforma: '', usuario: '', url: '', nombrePersonalizado: '' }] }))}
                    >
                      + Agregar red
                    </button>
                  </div>
                </div>
              </>
            )}
          </Fila>
        </div>

        <div className="pf-grupo">
          <span className="pf-grupo-titulo">Solo lo ves vos</span>
          <span className="pf-grupo-bajada">Los rookees nunca ven estos datos.</span>
        </div>

        <div className="pf-tarjeta pf-secciones">
          <Fila numero={5} titulo="Tu cuenta">
            <div className="pf-datos pf-datos-3">
              <Dato etiqueta="Razón social">{empresa.razon_social}</Dato>
              <Dato etiqueta="CUIT">{empresa.cuit}</Dato>
              <Dato etiqueta="Miembro desde">{formatFechaDMA(empresa.fecha_registro)}</Dato>
              <Dato etiqueta="Email">
                {editando ? <input type="email" name="email" aria-label="Email" value={form.email} onChange={cambiar} required /> : empresa.email}
              </Dato>
              <Dato etiqueta="Teléfono">
                {editando
                  ? <input name="telefono" aria-label="Teléfono" value={form.telefono} onChange={cambiar} placeholder="Ej: +54 11 1234-5678" />
                  : valor(empresa.telefono, 'Agregar', 'telefono')}
              </Dato>
              <Dato etiqueta="Contacto principal">
                {editando ? (
                  <div className="perfil-contacto-campos">
                    <input aria-label="Nombre" placeholder="Nombre" name="contacto_nombre" value={form.contacto_nombre} onChange={cambiar} />
                    <input aria-label="Apellido" placeholder="Apellido" name="contacto_apellido" value={form.contacto_apellido} onChange={cambiar} />
                    <select aria-label="Rol en la empresa" name="contacto_rol" value={form.contacto_rol} onChange={cambiar}>
                      <option value="">Rol en la empresa</option>
                      {ROLES_CONTACTO.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </div>
                ) : (
                  [empresa.contacto_nombre, empresa.contacto_apellido].filter(Boolean).join(' ')
                    ? (
                      <span>
                        {[empresa.contacto_nombre, empresa.contacto_apellido].filter(Boolean).join(' ')}
                        {empresa.contacto_rol && ` · ${ROLES_CONTACTO.find((r) => r.value === empresa.contacto_rol)?.label || ''}`}
                      </span>
                    )
                    : agregar('Agregar', 'contacto_nombre')
                )}
              </Dato>
            </div>
          </Fila>
        </div>

        {editando && (
          <div className="pf-barra-guardar">
            <span className="pf-ayuda">Estás editando tu perfil.</span>
            <button type="button" className="btn-secundario-outline" onClick={() => setVistaPrevia(true)}>Ver como rookee</button>
            <button type="button" className="btn-secundario-outline" onClick={cancelar} disabled={guardando}>Cancelar</button>
            <button type="submit" className="btn-primario" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
          </div>
        )}
      </form>

      {/* Equipo (Ronda 97): fuera del <form> del perfil porque tiene sus
          propios formularios (invitar, mis datos). */}
      {!editando && (
        <div className="pf-tarjeta pf-secciones pf-equipo" id="equipo">
          <Fila numero={6} titulo="Equipo" nota="Quiénes entran a la cuenta">
            <EquipoEmpresa />
          </Fila>
        </div>
      )}

      {!editando && puedeEditar && <BajaCuenta rol="empresa" />}

      {vistaPrevia && (
        <VistaPrevia
          titulo="Así te ve un rookee"
          aclaracion={editando ? 'Incluye los cambios que todavía no guardaste.' : 'Cada rookee ve solo las búsquedas compatibles con su perfil.'}
          onCerrar={() => setVistaPrevia(false)}
        >
          <PerfilEmpresaRookee
            datos={datosVista()}
            vistaPrevia
            ofertas={<p className="pe-texto pf-ofertas-ejemplo">Acá aparecen tus búsquedas activas que son compatibles con el rookee que mira tu perfil.</p>}
          />
        </VistaPrevia>
      )}
    </div>
  );
}
