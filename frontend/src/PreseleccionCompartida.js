// Preselección compartida (Ronda 96, app/routers/compartir.py): la página que
// abre alguien de la empresa sin cuenta (el jefe de área) con el link que le
// pasaron. Rehecha el 2026-11-22 (boceto aprobado, propuesta A:
// https://claude.ai/artifact/Dq1KAwMJrxMAwJAwkbykk1): arriba el contexto (qué
// búsqueda es y qué se espera de quien abre el link) y cuántas opiniones dio;
// abajo, la lista de preseleccionados al costado del perfil del elegido, con la
// opinión fija al pie, o la tabla "Compararlos". La opinión se guarda al elegir
// Me gusta / No me convence (el comentario, con su botón) y la empresa la ve
// como una nota. El nombre se pide una sola vez, en la primera opinión. El PDF
// se arma en el backend y se descarga directo.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { API_URL } from './config';
import { abreviarCarrera, abreviarUniversidad } from './data/abreviaturas';
import LogoRookee from './LogoRookee';
import Cargando from './Cargando';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import { RespuestasRookee } from './PreguntasAplicar';
import { DesgloseMatcheabilidad } from './explicacionMatcheabilidad';
import { MatchGauge } from './CandidatoPreview';
import { descargarArchivo, nombrePdf } from './CompartirPreseleccion';
import { etiquetaTipoPuesto, formatHorasCorto, formatModalidadDetalle } from './tipoPuesto';
import { formatRemuneracion } from './remuneracion';
import { formatFechaDMA } from './formatoFecha';
import { unirUbicacion } from './ubicacion';
import './PanelEmpresa.css';
import './MiPerfil.css';
import './PreseleccionCompartida.css';
import { Plegable } from './Animado';
import { ERROR_CONEXION } from './textos';

const CLAVE_NOMBRE = 'rookee-compartido-nombre';
const leerNombre = () => { try { return localStorage.getItem(CLAVE_NOMBRE) || ''; } catch (e) { return ''; } };
const guardarNombre = (n) => { try { localStorage.setItem(CLAVE_NOMBRE, n); } catch (e) { /* sin almacenamiento */ } };

const TEXTO_OPINION = { favor: 'Me gusta', contra: 'No me convence' };
const TU_OPINION = { favor: 'Te gusta', contra: 'No te convence' };
const TEXTO_NOTA = { favor: 'A favor', contra: 'En contra', neutro: 'Nota' };
const NIVEL_IDIOMA = { basico: 'básico', intermedio: 'intermedio', avanzado: 'avanzado', fluido: 'fluido', nativo: 'nativo' };

const nombreCompleto = (r) => `${r.nombre || ''} ${r.apellido || ''}`.trim();
const iniciales = (r) => `${r.nombre?.[0] || ''}${r.apellido?.[0] || ''}`.toUpperCase();

function avance(r) {
  if (r.situacion === 'graduado') {
    const anio = (r.fecha_egreso_estimada || '').slice(0, 4);
    return anio ? `Profesional (se recibió en ${anio})` : 'Profesional';
  }
  const partes = [];
  if (r.anio_carrera) partes.push(`${r.anio_carrera}.º año`);
  if (r.porcentaje_materias_aprobadas != null) partes.push(`${Math.round(r.porcentaje_materias_aprobadas)}% de la carrera`);
  return partes.join(' · ') || null;
}

const promedio = (r) => (r.promedio != null ? String(Math.round(r.promedio * 100) / 100).replace('.', ',') : null);

function experiencia(r) {
  const exps = r.experiencias_laborales || [];
  if (exps.length === 0) return 'Todavía sin experiencia laboral';
  const e = exps[0];
  const primera = [e.puesto, e.empresa].filter(Boolean).join(' · ');
  return exps.length > 1 ? `${primera} y ${exps.length - 1} más` : primera;
}

const idiomas = (r) => (r.idiomas_lista || [])
  .filter((i) => i.idioma)
  .map((i) => (i.nivel ? `${i.idioma} (${NIVEL_IDIOMA[i.nivel] || i.nivel})` : i.idioma))
  .join(', ') || null;

const carreraYUniversidad = (r) => [abreviarCarrera(r.carrera), abreviarUniversidad(r.universidad)].filter(Boolean).join(' · ');

const subtitulo = (r) => [abreviarCarrera(r.carrera), abreviarUniversidad(r.universidad), r.anio_carrera && r.situacion !== 'graduado' ? `${r.anio_carrera}.º año` : r.situacion === 'graduado' ? 'Profesional' : null]
  .filter(Boolean).join(' · ');

function condiciones(o) {
  if (!o) return [];
  const vacantes = o.vacantes_disponibles ? (o.vacantes_disponibles === 1 ? '1 vacante' : `${o.vacantes_disponibles} vacantes`) : null;
  return [
    etiquetaTipoPuesto(o.tipo_puesto), formatHorasCorto(o), formatModalidadDetalle(o), formatRemuneracion(o),
    o.duracion_meses ? `${o.duracion_meses} meses` : null, vacantes,
  ].filter(Boolean);
}

// "Lo que más suma" / "lo que menos", con los criterios que cuentan.
function resumenMatch(detalle) {
  const cuentan = (detalle || []).filter((d) => d.score != null && d.peso_efectivo);
  if (cuentan.length < 2) return null;
  const orden = [...cuentan].sort((a, b) => b.score - a.score);
  return { mas: orden[0], menos: orden[orden.length - 1], cuentan };
}

function BarraOpinion({ token, rookee, nombre, nombreConfirmado, onNombre, onConfirmarNombre, onGuardada, siguiente, onSiguiente }) {
  const mia = (rookee.opiniones || []).find((o) => nombreConfirmado && o.nombre === nombre.trim());
  const [tipo, setTipo] = useState(mia?.tipo || '');
  const [comentario, setComentario] = useState(mia?.comentario || '');
  const [estado, setEstado] = useState({ enviando: false, error: '', guardado: !!mia });
  const [verComentario, setVerComentario] = useState(!!mia?.comentario);
  // El nombre se pide recién al opinar la primera vez (o después de
  // "Cambiar"): se elige Me gusta / No me convence y ahí aparece el campo.
  const [pendiente, setPendiente] = useState(null);
  const campoNombre = useRef(null);
  const comentarioCambio = (comentario.trim() || null) !== (mia?.comentario || null);

  const guardar = async (nuevoTipo, { conNombre = false } = {}) => {
    const t = nuevoTipo || tipo;
    if (!nombreConfirmado && !conNombre) {
      setPendiente(t);
      setTipo(t);
      setEstado({ enviando: false, error: '', guardado: false });
      setTimeout(() => campoNombre.current?.focus(), 0);
      return;
    }
    if (!nombre.trim()) {
      setEstado({ enviando: false, error: 'Escribí tu nombre para que se sepa quién opina.', guardado: false });
      campoNombre.current?.focus();
      return;
    }
    if (!t) { setEstado({ enviando: false, error: 'Elegí Me gusta o No me convence.', guardado: false }); return; }
    setTipo(t);
    setEstado({ enviando: true, error: '', guardado: false });
    try {
      const res = await fetch(`${API_URL}/compartido/${token}/rookees/${rookee.alumno_id}/opinion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: nombre.trim(), tipo: t, comentario: comentario.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setEstado({ enviando: false, error: typeof data.detail === 'string' ? data.detail : 'No pudimos guardar tu opinión.', guardado: false }); return; }
      guardarNombre(nombre.trim());
      setPendiente(null);
      onConfirmarNombre();
      setEstado({ enviando: false, error: '', guardado: true });
      onGuardada();
    } catch (e) {
      setEstado({ enviando: false, error: ERROR_CONEXION, guardado: false });
    }
  };

  return (
    <div className="pc-opinion" aria-label={`Tu opinión sobre ${rookee.nombre}`} role="group">
      <div className="pc-opinion-fila">
        <span className="pc-opinion-pregunta">¿Qué te parece {rookee.nombre}?</span>
        <div className="pc-opinion-botones">
          {Object.entries(TEXTO_OPINION).map(([valor, texto]) => (
            <button key={valor} type="button" aria-pressed={tipo === valor} disabled={estado.enviando}
              className={`btn-secundario-outline${tipo === valor ? ' btn-activo' : ''}`} onClick={() => guardar(valor)}>
              {texto}
            </button>
          ))}
        </div>
      </div>
      {!nombreConfirmado && pendiente && (
        <form className="pc-opinion-nombre" onSubmit={(e) => { e.preventDefault(); guardar(pendiente, { conNombre: true }); }}>
          <div className="form-group">
            <label htmlFor="pc-nombre">¿Cómo te llamás? La empresa lo ve junto a tu opinión.</label>
            <input id="pc-nombre" ref={campoNombre} type="text" maxLength={80} value={nombre} placeholder="Tu nombre" onChange={(e) => onNombre(e.target.value)} />
          </div>
          <button type="submit" className="btn-primario" disabled={estado.enviando}>{estado.enviando ? 'Guardando...' : 'Guardar'}</button>
        </form>
      )}
      {verComentario && (
        <div className="form-group pc-opinion-comentario">
          <label htmlFor={`pc-com-${rookee.alumno_id}`}>Un comentario (opcional)</label>
          <textarea id={`pc-com-${rookee.alumno_id}`} rows={2} maxLength={1000} value={comentario} autoFocus={!mia?.comentario}
            onChange={(e) => { setComentario(e.target.value); setEstado((s) => ({ ...s, guardado: false, error: '' })); }} />
        </div>
      )}
      {estado.error && <p className="error-message">{estado.error}</p>}
      <div className="pc-opinion-pie">
        {!verComentario && <button type="button" className="link-btn pc-pie-link" onClick={() => setVerComentario(true)}>+ Sumar un comentario</button>}
        {tipo && comentarioCambio && (
          <button type="button" className="btn-primario btn-chico" onClick={() => guardar()} disabled={estado.enviando}>Guardar comentario</button>
        )}
        <span className="pc-opinion-estado" role="status" aria-live="polite">
          {estado.enviando ? 'Guardando...' : estado.guardado && !comentarioCambio ? 'Guardado. La empresa ya lo ve.' : ''}
        </span>
        {siguiente && <button type="button" className="link-btn pc-pie-link pc-siguiente" onClick={onSiguiente}>Siguiente: {siguiente.nombre} →</button>}
      </div>
    </div>
  );
}

function PerfilRookee({ token, r, empresa, nombre }) {
  const [porque, setPorque] = useState(false);
  const [completo, setCompleto] = useState(false);
  const verCV = r.cv && !r.cv_bloqueado ? () => window.open(`${API_URL}/compartido/${token}/rookees/${r.alumno_id}/cv`, '_blank', 'noopener') : null;
  const resumen = resumenMatch(r.matcheabilidad_detalle);
  const otras = (r.opiniones || []).filter((o) => o.nombre !== nombre.trim());
  const datos = [
    ['Avance', avance(r)], ['Promedio', promedio(r)], ['Idiomas', idiomas(r)],
    ['Experiencia', experiencia(r), true],
  ].filter(([, v]) => v);

  return (
    <>
      <div className="pc-perfil-cab">
        <div className="pc-avatar pc-avatar-grande">{r.foto_url ? <img src={`${API_URL}${r.foto_url}`} alt="" /> : <span>{iniciales(r)}</span>}</div>
        <div className="pc-perfil-titulos">
          <h2>{nombreCompleto(r)}{r.en_entrevista && <span className="pc-chip">En entrevista</span>}</h2>
          <p>{[subtitulo(r), unirUbicacion(r.localidad, r.provincia)].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="pc-perfil-acciones">
          {verCV && <button type="button" className="btn-secundario-outline" onClick={verCV}>Ver CV</button>}
          {r.matcheabilidad != null && <MatchGauge value={r.matcheabilidad} />}
        </div>
      </div>

      <div className="pc-perfil-cuerpo">
        {r.notas?.length > 0 && (
          <section className="pc-notas">
            <h3>Lo que anotó {empresa}</h3>
            {r.notas.map((n, i) => (
              <p key={i}><strong>{TEXTO_NOTA[n.tipo] || 'Nota'}.</strong> {n.cita && <em>“{n.cita}” </em>}{n.texto}</p>
            ))}
          </section>
        )}
        {otras.length > 0 && (
          <section className="pc-seccion">
            <h3>Lo que opinaron otros</h3>
            <ul className="pc-otras">
              {otras.map((o, i) => (
                <li key={i}><strong>{o.nombre}</strong>: {TEXTO_OPINION[o.tipo]}{o.comentario ? `. ${o.comentario}` : ''}</li>
              ))}
            </ul>
          </section>
        )}

        {r.matcheabilidad != null && r.matcheabilidad_detalle?.length > 0 && (
          <section className="pc-seccion">
            <h3>Por qué matchea un {r.matcheabilidad}%</h3>
            {resumen && (
              <p className="pc-resumen-match">
                Lo que más suma: <strong>{resumen.mas.nombre.toLowerCase()}</strong>. Lo que menos: <strong>{resumen.menos.nombre.toLowerCase()}</strong>.
              </p>
            )}
            {porque ? (
              <DesgloseMatcheabilidad detalle={r.matcheabilidad_detalle} score={r.matcheabilidad} />
            ) : resumen && (
              <div className="pc-criterios">
                {resumen.cuentan.map((d) => (
                  <div key={d.clave} className="pc-criterio">
                    <span className="pc-criterio-fila"><span>{d.nombre}</span><strong>{d.score}</strong></span>
                    <span className="pc-criterio-barra"><span style={{ width: `${d.score}%` }} /></span>
                  </div>
                ))}
              </div>
            )}
            <button type="button" className="link-btn pc-link" onClick={() => setPorque((v) => !v)} aria-expanded={porque}>
              {porque ? 'Ver el resumen' : 'Ver por qué en cada criterio'}
              <span className={`pc-flecha${porque ? ' abierta' : ''}`} aria-hidden="true" />
            </button>
          </section>
        )}

        {r.respuestas_preguntas?.length > 0 && (
          <section className="pc-seccion">
            <h3>Respuestas a las preguntas de la búsqueda</h3>
            <RespuestasRookee respuestas={r.respuestas_preguntas} />
          </section>
        )}
        {r.carta_presentacion && (
          <section className="pc-seccion">
            <h3>Carta de presentación</h3>
            <p className="pc-texto candidato-texto-libre">{r.carta_presentacion}</p>
          </section>
        )}
        {r.presentacion_personal && !completo && (
          <section className="pc-seccion">
            <h3>Cómo se presenta</h3>
            <p className="pc-texto">{r.presentacion_personal}</p>
          </section>
        )}
        {datos.length > 0 && !completo && (
          <dl className="pc-datos">
            {datos.map(([rotulo, valor, ancho]) => (
              <div key={rotulo} className={ancho ? 'pc-dato-ancho' : undefined}><dt>{rotulo}</dt><dd>{valor}</dd></div>
            ))}
          </dl>
        )}
        {completo && <div className="pc-perfil-completo"><PerfilEstudianteSecciones c={r} desde={1} onVerCV={verCV || undefined} ocultarSensibles /></div>}
        <button type="button" className="btn-secundario-outline btn-chico pc-ver-completo" onClick={() => setCompleto((v) => !v)} aria-expanded={completo}>
          {completo ? 'Volver al resumen' : 'Ver el perfil completo'}
          <span className={`pc-flecha${completo ? ' abierta' : ''}`} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

function Comparar({ rookees, incluirNotas, miOpinion, onVer }) {
  const conteo = (lista, tipo) => (lista || []).filter((x) => x.tipo === tipo).length;
  const filas = [
    ['Matchea', (r) => (r.matcheabilidad != null ? <strong className="pc-tabla-match">{r.matcheabilidad}%</strong> : '—')],
    ['Avance', (r) => avance(r) || '—'],
    ['Promedio', (r) => promedio(r) || '—'],
    ['Experiencia', experiencia],
    ['Idiomas', (r) => idiomas(r) || '—'],
    ['Zona', (r) => unirUbicacion(r.localidad, r.provincia) || '—'],
    ...(incluirNotas ? [['Notas de la empresa', (r) => (r.notas?.length ? [conteo(r.notas, 'favor') && `${conteo(r.notas, 'favor')} a favor`, conteo(r.notas, 'contra') && `${conteo(r.notas, 'contra')} en contra`, conteo(r.notas, 'neutro') && `${conteo(r.notas, 'neutro')} sueltas`].filter(Boolean).join(', ') : '—')]] : []),
    ['Opiniones', (r) => (r.opiniones?.length ? [conteo(r.opiniones, 'favor') && `${conteo(r.opiniones, 'favor')} Me gusta`, conteo(r.opiniones, 'contra') && `${conteo(r.opiniones, 'contra')} No me convence`].filter(Boolean).join(', ') : '—')],
    ['Tu opinión', (r) => { const m = miOpinion(r); return m ? <strong className="pc-tabla-tuya">{TU_OPINION[m.tipo]}</strong> : <span className="pc-gris">Sin tu opinión</span>; }],
  ];
  return (
    <div className="pc-tabla-caja">
      <table className="pc-tabla">
        <thead>
          <tr>
            <td />
            {rookees.map((r) => (
              <th key={r.alumno_id} scope="col">
                <button type="button" className="pc-tabla-nombre" onClick={() => onVer(r.alumno_id)}>
                  <span>{nombreCompleto(r)}</span>
                  <small>{subtitulo(r)}</small>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map(([rotulo, valor]) => (
            <tr key={rotulo}>
              <th scope="row">{rotulo}</th>
              {rookees.map((r) => <td key={r.alumno_id}>{valor(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PreseleccionCompartida() {
  const { token } = useParams();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [sel, setSel] = useState(null);
  const [vista, setVista] = useState('lista');
  const [nombre, setNombre] = useState(leerNombre);
  const [nombreConfirmado, setNombreConfirmado] = useState(() => !!leerNombre());
  const [verDescripcion, setVerDescripcion] = useState(false);
  const [cierreCerrado, setCierreCerrado] = useState(false);
  const [pdf, setPdf] = useState({ cargando: false, error: '' });
  const detalleRef = useRef(null);

  const cargar = async () => {
    try {
      const res = await fetch(`${API_URL}/compartido/${token}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError({
          titulo: res.status === 410 ? 'Este enlace venció' : res.status === 404 ? 'Este enlace no existe' : 'No pudimos abrir la preselección',
          texto: typeof data.detail === 'string' ? data.detail : 'Probá de nuevo en un rato.',
        });
        return;
      }
      setDatos(data);
      setSel((s) => (s != null && data.rookees.some((r) => r.alumno_id === s) ? s : data.rookees[0]?.alumno_id ?? null));
    } catch (e) {
      setError({ titulo: 'No pudimos abrir la preselección', texto: ERROR_CONEXION });
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { cargar(); }, [token]);
  useEffect(() => { if (datos) document.title = `Preselección · ${datos.busqueda} · rookee`; }, [datos]);

  const miOpinion = useMemo(
    () => (r) => (nombreConfirmado && nombre.trim() ? (r.opiniones || []).find((o) => o.nombre === nombre.trim()) : null),
    [nombre, nombreConfirmado],
  );

  const descargarPdf = async () => {
    setPdf({ cargando: true, error: '' });
    try {
      const res = await fetch(`${API_URL}/compartido/${token}/pdf`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data.detail === 'string' ? data.detail : 'No pudimos armar el PDF.');
      }
      descargarArchivo(await res.blob(), nombrePdf(datos?.busqueda));
      setPdf({ cargando: false, error: '' });
    } catch (e) {
      setPdf({ cargando: false, error: e.message === 'Failed to fetch' ? ERROR_CONEXION : e.message });
    }
  };

  const elegir = (id, { scroll = false } = {}) => {
    setSel(id);
    setVista('lista');
    if (scroll) setTimeout(() => detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  if (error) {
    return (
      <div className="pc-pagina">
        <header className="pc-barra"><LogoRookee variante="color" className="marca-logo-topbar" chico /></header>
        <main className="pc-contenido pc-vacio"><h1>{error.titulo}</h1><p>{error.texto}</p></main>
      </div>
    );
  }
  if (!datos) return <div className="pc-pagina"><main className="pc-contenido"><Cargando texto="Abriendo la preselección" /></main></div>;

  const { rookees, empresa, oferta } = datos;
  const total = rookees.length;
  const hechas = rookees.filter((r) => miOpinion(r)).length;
  const indice = rookees.findIndex((r) => r.alumno_id === sel);
  const actual = rookees[indice];
  const siguiente = total > 1 ? rookees[(indice + 1) % total] : null;
  const terminado = total > 0 && hechas === total;

  return (
    <div className="pc-pagina">
      <header className="pc-barra">
        <LogoRookee variante="color" className="marca-logo-topbar" chico />
        <div className="pc-barra-der">
          {nombreConfirmado && nombre.trim() && (
            <span className="pc-quien">Opinás como <strong>{nombre.trim()}</strong> · <button type="button" className="link-btn" onClick={() => setNombreConfirmado(false)}>Cambiar</button></span>
          )}
          <button type="button" className="btn-secundario-outline" onClick={descargarPdf} disabled={pdf.cargando || total === 0}>
            {pdf.cargando ? 'Armando el PDF...' : 'Descargar PDF'}
          </button>
        </div>
      </header>
      {pdf.error && <p className="error-message pc-error-pdf">{pdf.error}</p>}

      <section className="pc-portada">
        <div className="pc-portada-interior">
          <div className="pc-busqueda">
            {datos.logo_url
              ? <img className="pc-logo-empresa" src={`${API_URL}${datos.logo_url}`} alt="" />
              : <span className="pc-logo-empresa pc-logo-ini">{(empresa || '?').slice(0, 3).toUpperCase()}</span>}
            <div className="pc-busqueda-textos">
              <p className="pc-eyebrow">{empresa} te pide tu opinión</p>
              <h1>{datos.busqueda}</h1>
              <p className="pc-bajada">
                {total === 1 ? 'Preseleccionaron a 1 rookee. Miralo y decí si te convence' : `Preseleccionaron a ${total} rookees. Miralos y decí quién te convence`}: cada opinión le llega a {empresa} como una nota sobre esa persona.
              </p>
              <p className="pc-condiciones">
                {condiciones(oferta).join(' · ')}
                {oferta?.descripcion && <> · <button type="button" className="link-btn" onClick={() => setVerDescripcion((v) => !v)} aria-expanded={verDescripcion}>{verDescripcion ? 'Ocultar qué van a hacer' : 'Ver qué van a hacer'}</button></>}
              </p>
              {oferta?.descripcion && <Plegable abierto={verDescripcion}><p className="pc-descripcion">{oferta.descripcion}</p></Plegable>}
            </div>
          </div>
          {total > 0 && (
            <div className="pc-avance">
              <span className="pc-avance-titulo">Opinaste sobre {hechas} de {total}</span>
              <div className="pc-avance-barras" aria-hidden="true">
                {rookees.map((r) => <span key={r.alumno_id} className={miOpinion(r) ? 'hecha' : ''} />)}
              </div>
              <span className="pc-avance-nota">
                {datos.vence_el ? `El enlace vale hasta el ${formatFechaDMA(datos.vence_el)}. ` : ''}Es solo para tu empresa: no lo reenvíes por fuera.
              </span>
            </div>
          )}
        </div>
      </section>

      <main className="pc-contenido">
        {total === 0 ? (
          <p className="pc-vacio">Esta preselección quedó vacía.</p>
        ) : (
          <>
            {terminado && !cierreCerrado && (
              <section className="pc-cierre" role="status">
                <div>
                  <h2>Listo{nombre.trim() ? `, ${nombre.trim().split(' ')[0]}` : ''}. {empresa} ya ve {total === 1 ? 'tu opinión' : `tus ${total} opiniones`}.</h2>
                  <p>No hace falta que avises: le aparecen como notas en el perfil de cada rookee. Si cambiás de idea, podés volver a este enlace{datos.vence_el ? ` hasta el ${formatFechaDMA(datos.vence_el)}` : ''}.</p>
                </div>
                <button type="button" className="btn-secundario-outline" onClick={() => setCierreCerrado(true)}>Cerrar</button>
              </section>
            )}

            <div className="pc-controles">
              {total > 1 && (
                <div className="pc-vistas" role="tablist" aria-label="Cómo verlos">
                  <button type="button" role="tab" aria-selected={vista === 'lista'} className={vista === 'lista' ? 'activa' : ''} onClick={() => setVista('lista')}>Uno por uno</button>
                  <button type="button" role="tab" aria-selected={vista === 'comparar'} className={vista === 'comparar' ? 'activa' : ''} onClick={() => setVista('comparar')}>Compararlos</button>
                </div>
              )}
              {total > 1 && <span className="pc-gris">Ordenados por cuánto matchean con la búsqueda</span>}
            </div>

            {vista === 'comparar' ? (
              <Comparar rookees={rookees} incluirNotas={datos.incluir_notas} miOpinion={miOpinion} onVer={(id) => elegir(id, { scroll: true })} />
            ) : (
              <div className={`pc-dos-columnas${total === 1 ? ' pc-uno-solo' : ''}`}>
                {total > 1 && (
                  <nav className="pc-lista" aria-label="Preseleccionados">
                    {rookees.map((r) => {
                      const m = miOpinion(r);
                      return (
                        <button key={r.alumno_id} type="button" className={`pc-item${r.alumno_id === sel ? ' actual' : ''}`} aria-current={r.alumno_id === sel ? 'true' : undefined} onClick={() => elegir(r.alumno_id, { scroll: window.innerWidth <= 768 })}>
                          <span className="pc-avatar">{r.foto_url ? <img src={`${API_URL}${r.foto_url}`} alt="" /> : iniciales(r)}</span>
                          <span className="pc-item-textos">
                            <span className="pc-item-nombre">{nombreCompleto(r)}</span>
                            <span className="pc-item-sub">{carreraYUniversidad(r)}</span>
                            <span className={`pc-item-op${m ? ' hecha' : ''}`}>{m ? TU_OPINION[m.tipo] : 'Sin tu opinión'}</span>
                          </span>
                          {r.matcheabilidad != null && <span className="pc-item-match">{r.matcheabilidad}%</span>}
                        </button>
                      );
                    })}
                  </nav>
                )}
                {actual && (
                  <article className="pc-perfil" ref={detalleRef}>
                    <PerfilRookee key={`perfil-${actual.alumno_id}`} token={token} r={actual} empresa={empresa} nombre={nombreConfirmado ? nombre : ''} />
                    <BarraOpinion
                      key={`opinion-${actual.alumno_id}`}
                      token={token} rookee={actual} nombre={nombre} nombreConfirmado={nombreConfirmado}
                      onNombre={setNombre} onConfirmarNombre={() => setNombreConfirmado(true)} onGuardada={cargar}
                      siguiente={siguiente} onSiguiente={() => elegir(siguiente.alumno_id, { scroll: true })}
                    />
                  </article>
                )}
              </div>
            )}
          </>
        )}
        <p className="pc-aviso-datos">
          Estos son datos personales que {empresa} te comparte para evaluar esta búsqueda. No los reenvíes ni los guardes
          fuera de este proceso. <a href="/privacidad" target="_blank" rel="noopener noreferrer">Política de Privacidad</a>
        </p>
      </main>
    </div>
  );
}
