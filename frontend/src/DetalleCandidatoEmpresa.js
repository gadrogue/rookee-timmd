import React, { useState, useEffect, useRef } from 'react';
import { etiquetaVerificacion, claseVerificacion } from './verificacion';
import Guia from './Guia';
import Cargando from './Cargando';
import { limpiarSesion } from './sessionGuard';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import './PanelEmpresa.css';
import SidebarEmpresa from './SidebarEmpresa';
import AppTopbarEmpresa from './AppTopbarEmpresa';
import { API_URL } from './config';
import { formatFechaDMA } from './formatoFecha';
import PerfilEstudianteSecciones from './PerfilEstudianteSecciones';
import { ExplicacionMatcheabilidad, DesgloseMatcheabilidad } from './explicacionMatcheabilidad';
import PanelNotas, { useNotasCandidato } from './NotasCandidato';
import VisorArchivo from './VisorArchivo';
import ModalConfirmacion from './ModalConfirmacion';
import { ETIQUETA_DISPONIBILIDAD } from './CandidatoPreview';
import { RespuestasRookee } from './PreguntasAplicar';
import { ERROR_CONEXION } from './textos';
import { avisarError } from './avisosFlotantes';

// Página standalone del detalle COMPLETO de un candidato para una oferta
// puntual, del lado empresa (2026-08-26, rediseño "Mis Ofertas" — ver
// claude/diseno-rediseno-visual-paneles.md). Antes este contenido vivía
// expandido inline dentro de TarjetaCandidato, adentro de "Ver candidatos"
// de PanelEmpresa.js. Se abre en pestaña nueva desde el botón "Ver detalle
// de candidato" del preview en DetalleOfertaEmpresa.js — mismo patrón que
// DetalleOfertaAlumno.js / DetalleOfertaEmpresa.js.
//
// GET /empresas/ofertas/{ofertaId}/candidatos/{alumnoId} (nuevo, ver
// app/routers/empresas.py) trae el mismo payload que ya arma
// _detalle_candidato para la lista, para UN solo alumno — evita pedir la
// lista entera solo para mostrar a uno.

const FILTRO_DURO_LABELS = {
  filtro_duro_porcentaje_minimo: '% mínimo de materias aprobadas',
  filtro_duro_promedio_minimo: 'promedio mínimo',
  filtro_duro_anio_carrera_minimo: 'año de carrera mínimo',
  filtro_duro_franja_horaria: 'franja horaria',
  filtro_duro_modalidad: 'modalidad de trabajo',
  filtro_duro_fecha_egreso: 'fecha de egreso',
};
const extraerMensajeError = (data) => {
  if (!data) return 'Ocurrió un error.';
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) return data.detail.map((d) => d.msg).join(' ');
  return 'Ocurrió un error.';
};

function MatchGauge({ value }) {
  const size = 64;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value != null ? Math.max(0, Math.min(100, value)) : 0;
  const color = value == null ? 'var(--neutral-300)' : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-500)' : 'var(--neutral-500)';
  // El número, un tono más oscuro que el arco (2026-11-24, igual que el del
  // rookee): en celeste o gris daba menos de 3:1 de contraste con match bajo.
  const colorNumero = value == null ? 'var(--neutral-500)' : pct >= 70 ? 'var(--blue-900)' : pct >= 40 ? 'var(--blue-700)' : 'var(--neutral-700)';
  const dashoffset = circumference * (1 - pct / 100);
  return (
    <div className="match-gauge" title={value != null ? `Matcheabilidad: ${value}%` : 'Matcheabilidad pendiente (IA)'}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--neutral-200)" strokeWidth={stroke} />
        {value != null && (
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            className="gauge-arco" style={{ '--gauge-c': circumference }} strokeDasharray={circumference} strokeDashoffset={dashoffset} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
      </svg>
      <span className="match-gauge-value" style={{ color: colorNumero }}>{value != null ? `${value}%` : '—'}</span>
    </div>
  );
}

// "Lo preseleccionó Ana el 21/11/2026 · Lo pasaste a entrevista vos el …" (Ronda 98).
// Se filtra por el estado actual, por si se deshizo algo sin recargar.
const VERBO_DECISION = { preseleccion: 'preseleccionó', entrevista: 'pasó a entrevista', descarte: 'descartó' };
const VERBO_DECISION_VOS = { preseleccion: 'preseleccionaste', entrevista: 'pasaste a entrevista', descarte: 'descartaste' };
function textoDecisiones(c) {
  const vigentes = (c.decisiones || []).filter((d) => (
    d.accion === 'preseleccion' ? c.en_shortlist : d.accion === 'entrevista' ? c.en_entrevista : c.descartado_por_empresa
  ));
  if (!vigentes.length) return '';
  return vigentes.map((d) => (d.autor.soy_yo
    ? `Lo ${VERBO_DECISION_VOS[d.accion]} vos el ${formatFechaDMA(d.fecha)}`
    : `Lo ${VERBO_DECISION[d.accion]} ${d.autor.nombre} el ${formatFechaDMA(d.fecha)}`)).join(' · ')
}

function DetalleCandidatoEmpresa() {
  const { ofertaId, alumnoId } = useParams();
  const navigate = useNavigate();
  // ?desdeChat=1 (2026-09-21, ver abrirPerfilAlumnoChat en PanelEmpresa.js):
  // esta misma página se usa ahora también como "perfil del alumno" al
  // apretar su nombre dentro de un hilo de chat — no tiene sentido ofrecer
  // "Contactar" con alguien con quien ya se está chateando, así que ese
  // botón se oculta en ese caso puntual (todo lo demás queda exactamente
  // igual, pedido explícito de Gonzalo).
  const [searchParams] = useSearchParams();
  const desdeChat = searchParams.get('desdeChat') === '1';
  // Desde el modo revisión ("Abrir su página"), volver retoma la revisión.
  const desdeRevision = searchParams.get('desde') === 'revision';
  const [c, setC] = useState(null);
  // Nombre de empresa para la cabecera compartida (ver punto 3 del pedido
  // de Gonzalo 2026-08-26, mismo criterio que DetalleOfertaEmpresa.js).
  const [empresa, setEmpresa] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const [actualizandoShortlist, setActualizandoShortlist] = useState(false);
  const [contactando, setContactando] = useState(false);
  const [revocandoCriterio, setRevocandoCriterio] = useState(null);
  const [actualizandoDescarte, setActualizandoDescarte] = useState(false);
  // Preseleccionar/descartar por oferta en las tarjetas de "Ofertas a las
  // que aplica" (2026-09-21, ver más abajo) — id de la oferta cuya tarjeta
  // está actualizando un botón en este momento, o null.
  const [actualizandoOfertaAplicaId, setActualizandoOfertaAplicaId] = useState(null);
  // Visor del CV sobre la pantalla (modal): { url } con un blob: URL del PDF.
  const [visorCV, setVisorCV] = useState(null);
  const [cargandoCV, setCargandoCV] = useState(false);
  // Notas privadas de la empresa (2026-11-05, NotasCandidato.js).
  // ?nota=<id> (link del aviso de una mención, Ronda 99): abre las notas con esa resaltada.
  const notaDelLink = searchParams.get('nota');
  const [panelNotas, setPanelNotas] = useState(Boolean(notaDelLink));
  const [borradorNota, setBorradorNota] = useState(null);
  const tarjetaRef = useRef(null);
  const { notas, crear: crearNota, editar: editarNota, borrar: borrarNota } = useNotasCandidato(ofertaId, alumnoId, c?.notas);

  const cargar = async () => {
    setCargando(true);
    setError('');
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${alumnoId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (res.ok) setC(data);
      else setError(extraerMensajeError(data));
    } catch (err) {
      console.error(err);
      setError(ERROR_CONEXION);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    setBorradorNota(null);
    cargar();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [ofertaId, alumnoId]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    fetch(`${API_URL}/empresas/mi-perfil`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setEmpresa(data))
      .catch((err) => console.error(err));
  }, []);

  const handleLogout = () => {
    limpiarSesion();
    window.location.href = '/ingresar';
  };

  // Sidebar completo (2026-08-26, pedido de Gonzalo, punto 4) — ver el
  // comentario equivalente en DetalleOfertaEmpresa.js.
  const navegarATabPanel = (tabDestino) => navigate(`/panel-empresa?tab=${tabDestino}`);

  const toggleShortlist = async () => {
    setActualizandoShortlist(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/shortlist/${alumnoId}`, {
        method: c.en_shortlist ? 'DELETE' : 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      // Preseleccionar saca del descarte del lado del backend (son
      // mutuamente excluyentes, ver agregar_a_shortlist en
      // app/routers/carpetas.py) — se refleja acá también; antes solo se
      // invertía en_shortlist y la pantalla mostraba los dos estados a la vez.
      if (res.ok) {
        setC((prev) => ({
          ...prev,
          en_shortlist: !prev.en_shortlist,
          en_entrevista: prev.en_shortlist ? false : prev.en_entrevista,
          descartado_por_empresa: prev.en_shortlist ? prev.descartado_por_empresa : false,
        }));
      } else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoShortlist(false);
    }
  };

  // Etapa "Entrevista" (Ronda 95): marca sobre un preseleccionado. Pasarlo le
  // avisa al rookee; sacarlo no.
  const [actualizandoEntrevista, setActualizandoEntrevista] = useState(false);
  const toggleEntrevista = async () => {
    setActualizandoEntrevista(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/entrevista/${alumnoId}`, {
        method: c.en_entrevista ? 'DELETE' : 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) setC((prev) => ({ ...prev, en_entrevista: !prev.en_entrevista }));
      else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoEntrevista(false);
    }
  };
  const puedeEntrevista = c && c.en_shortlist && !c.descartado_por_empresa && c.estado_interaccion !== 'descartado';

  // Mismo patrón que toggleShortlist, endpoint espejo
  // (POST/DELETE /empresas/ofertas/{id}/descarte/{alumno_id}). Descartar NO
  // saca de la preselección: un rookee puede tener los dos estados.
  const toggleDescarte = async () => {
    setActualizandoDescarte(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/descarte/${alumnoId}`, {
        method: c.descartado_por_empresa ? 'DELETE' : 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setC((prev) => ({
          ...prev,
          descartado_por_empresa: !prev.descartado_por_empresa,
          descarte_comunicado_en: null,
          puede_comunicar_descarte: !prev.descartado_por_empresa && prev.estado_interaccion === 'interesado',
        }));
      } else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoDescarte(false);
    }
  };

  // Preseleccionar/descartar desde una tarjeta de "Ofertas a las que
  // aplica" (2026-09-21, pedido de Gonzalo: al ver el perfil de un alumno
  // desde el chat, en vez del botón de preselección/descarte de ESTA
  // oferta puntual, mostrar abajo una tarjeta por cada oferta activa a la
  // que aplica con sus propios botones — mismos endpoints que
  // toggleShortlist/toggleDescarte, pero parametrizados por oferta y
  // actualizando esa entrada puntual de `c.ofertas_aplica`).
  const toggleShortlistOfertaAplica = async (oferta) => {
    setActualizandoOfertaAplicaId(oferta.id);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${oferta.id}/shortlist/${alumnoId}`, {
        method: oferta.en_shortlist ? 'DELETE' : 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setC((prev) => ({
          ...prev,
          ofertas_aplica: prev.ofertas_aplica.map((o) => (o.id !== oferta.id ? o : {
            ...o, en_shortlist: !o.en_shortlist, descartado_por_empresa: o.en_shortlist ? o.descartado_por_empresa : false,
          })),
        }));
      } else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoOfertaAplicaId(null);
    }
  };

  const toggleDescarteOfertaAplica = async (oferta) => {
    setActualizandoOfertaAplicaId(oferta.id);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${oferta.id}/descarte/${alumnoId}`, {
        method: oferta.descartado_por_empresa ? 'DELETE' : 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setC((prev) => ({
          ...prev,
          ofertas_aplica: prev.ofertas_aplica.map((o) => (o.id !== oferta.id ? o : {
            ...o, descartado_por_empresa: !o.descartado_por_empresa,
          })),
        }));
      } else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setActualizandoOfertaAplicaId(null);
    }
  };

  // Mismo POST que contactarCandidato en PanelEmpresa.js (~línea 704): crea
  // (o reabre) la conversación con este alumno. Ronda 2026-09-21 (pedido de
  // Gonzalo, "no quiero que salte un cartelito que diga 'ir a mensajes'"):
  // en vez de solo avisar que el chat se abrió y dejar un link, navega
  // directo a la pestaña "Mensajes" del panel con ese hilo ya abierto y el
  // mensaje sugerido cargado en el campo de texto — mismo resultado que
  // "Contactar" desde el panel principal, vía `location.state` (ver el
  // useEffect que lo lee en PanelEmpresa.js).
  const contactar = async () => {
    setContactando(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/chat/empresa/con-alumno/${alumnoId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ oferta_id: ofertaId || null }),
      });
      if (res.ok) {
        const conv = await res.json();
        navigate('/panel-empresa?tab=mensajes', { state: { abrirConversacionChat: conv } });
      } else {
        const data = await res.json().catch(() => ({}));
        avisarError(extraerMensajeError(data));
      }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setContactando(false);
    }
  };

  const revocarExcepcion = async (criterio) => {
    setRevocandoCriterio(criterio);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${alumnoId}/excepcion?criterio=${criterio}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) cargar();
      else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setRevocandoCriterio(null);
    }
  };

  // Pedir contacto y comunicar el descarte (Ronda 74, ver
  // app/services/postulaciones.py).
  const [confirmarContacto, setConfirmarContacto] = useState(false);
  const [confirmarAvisoDescarte, setConfirmarAvisoDescarte] = useState(false);
  const [procesandoPostulacion, setProcesandoPostulacion] = useState(false);
  const accionPostulacion = async (accion, alTerminar) => {
    setProcesandoPostulacion(true);
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${alumnoId}/${accion}`, {
        method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.ok) await cargar();
      else { const data = await res.json().catch(() => ({})); avisarError(extraerMensajeError(data)); }
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setProcesandoPostulacion(false);
      alTerminar(false);
    }
  };

  const pedirCV = async () => {
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${alumnoId}/cv/descargar`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    // Se fuerza el tipo para que el iframe del visor lo muestre como PDF.
    return new Blob([await res.blob()], { type: 'application/pdf' });
  };

  const descargarCV = async (nombreOriginal) => {
    try {
      const blob = await pedirCV();
      if (!blob) { avisarError('No se pudo descargar el CV.'); return; }
      const url = window.URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreOriginal || 'cv.pdf';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    }
  };

  const verCV = async () => {
    setCargandoCV(true);
    try {
      const blob = await pedirCV();
      if (!blob) { avisarError('No se pudo abrir el CV.'); return; }
      setVisorCV({ url: window.URL.createObjectURL(blob) });
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    } finally {
      setCargandoCV(false);
    }
  };

  const cerrarVisorCV = () => {
    setVisorCV((actual) => {
      if (actual) window.URL.revokeObjectURL(actual.url);
      return null;
    });
  };

  const descargarCertificado = async (certificadoId, nombreOriginal) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/empresas/ofertas/${ofertaId}/candidatos/${alumnoId}/certificados/${certificadoId}/descargar`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { avisarError('No se pudo descargar el certificado.'); return; }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombreOriginal || 'certificado.pdf';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      avisarError(ERROR_CONEXION);
    }
  };

  const iniciales = c ? `${c.nombre?.[0] || ''}${c.apellido?.[0] || ''}`.toUpperCase() : '';
  const alternarNotas = () => {
    setPanelNotas((abierto) => !abierto);
    setBorradorNota(null);
  };
  // Tarjetas de abajo: desde el chat, todas las búsquedas (reemplazan a las
  // acciones de arriba); si no, las otras a las que aplica, solo con un par
  // premium.
  const ofertasAplica = !c?.ofertas_aplica ? [] : desdeChat
    ? c.ofertas_aplica
    : c.plan_premium === false ? [] : c.ofertas_aplica.filter((o) => String(o.id) !== String(ofertaId));

  return (
    <div className="panel-container panel-container-empresa panel-marca">
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <symbol id="i-arrow-left" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></symbol>
        <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6L12 3Z" /></symbol>
        <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></symbol>
        <symbol id="i-zap" viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" /></symbol>
        <symbol id="i-chat" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-4 4V5Z" /><path d="M8 9h8M8 12.5h5" /></symbol>
        <symbol id="i-paperclip" viewBox="0 0 24 24"><path d="M21.44 11.05 12.25 20.24a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></symbol>
        <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 4 2 20h20L12 4Z" /><path d="M12 10v4M12 17h.01" /></symbol>
        <symbol id="i-check" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6" /></symbol>
        <symbol id="i-x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></symbol>
        <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /></symbol>
        <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></symbol>
        <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M4 19h16" /></symbol>
      </svg>
      {confirmarContacto && (
        <ModalConfirmacion
          titulo={`¿Pedir el contacto de ${c?.nombre}?`}
          textoConfirmar="Pedir contacto"
          textoProcesando="Pidiendo..."
          procesando={procesandoPostulacion}
          onConfirmar={() => accionPostulacion('contacto', setConfirmarContacto)}
          onCancelar={() => setConfirmarContacto(false)}
        >
          <p>Vas a ver su email, su CV y su LinkedIn, y le avisamos que lo querés contactar. Usaste {c?.contactos_usados} de los {c?.contactos_tope} contactos de esta búsqueda.</p>
        </ModalConfirmacion>
      )}
      {confirmarAvisoDescarte && (
        <ModalConfirmacion
          titulo={`¿Avisarle a ${c?.nombre} que no avanza?`}
          textoConfirmar="Avisarle"
          textoProcesando="Avisando..."
          procesando={procesandoPostulacion}
          onConfirmar={() => accionPostulacion('comunicar-descarte', setConfirmarAvisoDescarte)}
          onCancelar={() => setConfirmarAvisoDescarte(false)}
        >
          <p>Le llega un aviso de que no vas a avanzar con su postulación. Si no se lo avisás ahora, se entera cuando termine la búsqueda.</p>
        </ModalConfirmacion>
      )}
      {visorCV && (
        <VisorArchivo
          titulo={`CV de ${[c?.nombre, c?.apellido].filter(Boolean).join(' ')}`}
          archivo={c?.cv?.nombre_original}
          fecha={c?.cv?.fecha_subida}
          url={visorCV.url}
          onDescargar={() => descargarCV(c?.cv?.nombre_original)}
          onCerrar={cerrarVisorCV}
        />
      )}
      <div className="app-shell">
      <AppTopbarEmpresa empresa={empresa} onNavegarPerfil={() => navegarATabPanel('perfil')} />
      <div className="panel-body">
        <SidebarEmpresa tab={null} onNavegarTab={navegarATabPanel} onLogout={handleLogout} />
        <div className="panel-main-area">
      <div className="panel-content">
        <main className="main-content">
          <div className="detalle-empresa-pagina-completa">
            {desdeChat ? (
              <Link to="/panel-empresa?tab=mensajes" className="volver-btn"><svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>Volver a Mensajes</Link>
            ) : desdeRevision ? (
              <Link to={`/panel-empresa?tab=revisar&busqueda=${ofertaId}`} className="volver-btn"><svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>Volver a revisar aplicaciones</Link>
            ) : (
              <Link to={`/panel-empresa/ofertas/${ofertaId}`} className="volver-btn"><svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>{c?.oferta_titulo ? `Volver a ${c.oferta_titulo}` : 'Volver al detalle de la búsqueda'}</Link>
            )}

            {cargando ? (
              <Cargando texto="Cargando rookee" />
            ) : error ? (
              <p className="error-message">{error}</p>
            ) : c && (
              <div className={`candidato-notas-layout${panelNotas ? ' con-panel' : ''}`}>
              <div className="oferta-card oferta-detalle-pagina candidato-detalle-pagina" ref={tarjetaRef}>
                {/* Mismo esqueleto que el detalle de oferta
                    (DetalleOfertaEmpresa.js): bloque fijo arriba con
                    identidad + acciones, y debajo secciones numeradas con
                    título y línea divisoria (.detalle-seccion). El contenido
                    de las secciones 2 a 4 replica "Mi Perfil" del alumno
                    (PanelAlumno.js). No se muestran DNI, email, teléfono ni
                    género: la empresa contacta por el chat. */}
                <div className="oferta-detalle-header-sticky">
                  <div className="candidato-perfil-header">
                    <div className="candidato-avatar candidato-avatar-grande">
                      {c.foto_url ? <img src={`${API_URL}${c.foto_url}`} alt={`Foto de ${c.nombre}`} /> : <span>{iniciales || '?'}</span>}
                    </div>
                    <div className="candidato-info-basica">
                      <h4 className="candidato-perfil-nombre">
                        {panelNotas ? (
                          <button
                            type="button"
                            className={`notas-nombre-btn${notas.some((n) => n.seccion === 'general') ? ' con-nota' : ''}`}
                            title="Agregar una nota general"
                            onClick={() => setBorradorNota({ seccion: 'general' })}
                          >
                            {c.nombre} {c.apellido}
                          </button>
                        ) : <>{c.nombre} {c.apellido}</>}
                      </h4>
                      <p>{[c.carrera, c.universidad, c.situacion === 'graduado' ? 'Profesional' : null, c.edad != null ? `${c.edad} años` : null].filter(Boolean).join(' · ')}</p>
                      {/* Cuándo aplicó a esta búsqueda (2026-11-19: salió de la
                          tarjeta de la lista y quedó solo acá). */}
                      {!desdeChat && c.interes_label === 'interesado' && c.fecha_interaccion && (
                        <p className="candidato-aplico-fecha">Aplicó el {formatFechaDMA(c.fecha_interaccion)}</p>
                      )}
                      {/* Quién del equipo tomó cada decisión (Ronda 98): el backend
                          solo las manda si el equipo tiene más de una persona. */}
                      {!desdeChat && textoDecisiones(c) && (
                        <p className="candidato-aplico-fecha">{textoDecisiones(c)}</p>
                      )}
                    </div>
                    <div className="candidato-perfil-badges">
                      {ETIQUETA_DISPONIBILIDAD(c) && <span className="stat-chip">{ETIQUETA_DISPONIBILIDAD(c)}</span>}
                      <span className={`badge badge-verificacion-${claseVerificacion(c.estado_verificacion_estudiante)}`}>
                        {etiquetaVerificacion(c.estado_verificacion_estudiante, c.situacion, c.certificado_vencido)}
                      </span>
                      {/* Gauge de matcheabilidad de ESTA oferta puntual — oculto
                          cuando se llega acá desde el chat (2026-09-21, pedido de
                          Gonzalo), reemplazado por la matcheabilidad de cada
                          oferta en las tarjetas de "Ofertas a las que aplica"
                          más abajo. */}
                      {/* Plan tradicional con este estudiante (2026-10-28, ver
                          app/services/planes.py): gauge bloqueado, con candado. */}
                      {!desdeChat && (c.plan_premium === false ? (
                        <div className="match-gauge-bloqueado" title="La matcheabilidad está en las búsquedas pagas">
                          <MatchGauge value={null} />
                          <svg className="match-gauge-candado" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                        </div>
                      ) : <MatchGauge value={c.matcheabilidad} />)}
                    </div>
                  </div>

                  <div className="oferta-card-acciones">
                    {!desdeChat && (c.plan_premium === false ? (
                      c.contacto_pedido ? (
                        <a className="btn-secundario-outline btn-chico" href={`mailto:${c.email_contacto}`}>
                          <svg className="icon-inline" aria-hidden="true"><use href="#i-chat" /></svg>{c.email_contacto}
                        </a>
                      ) : !['cerrada', 'cubierta'].includes(c.oferta_estado) && (
                        <button
                          type="button"
                          className="btn-primario btn-chico"
                          onClick={() => setConfirmarContacto(true)}
                          disabled={c.contactos_usados >= c.contactos_tope}
                          data-guia="rookee-pedir-contacto"
                          title={c.contactos_usados >= c.contactos_tope ? 'Ya usaste todos los contactos de esta búsqueda. En una búsqueda paga les escribís por chat.' : undefined}
                        >
                          <svg className="icon-inline" aria-hidden="true"><use href="#i-chat" /></svg>Pedir contacto
                          <span className="btn-contador">{c.contactos_usados}/{c.contactos_tope}</span>
                        </button>
                      )
                    ) : (
                      <span title={c.motivo_no_contactar || undefined}>
                        <button
                          type="button"
                          className="btn-primario btn-chico"
                          onClick={contactar}
                          disabled={contactando || !!c.motivo_no_contactar}
                          data-guia="rookee-contactar"
                        >
                          {contactando ? 'Abriendo chat...' : <><svg className="icon-inline" aria-hidden="true"><use href="#i-chat" /></svg>Contactar</>}
                        </button>
                      </span>
                    ))}
                    {/* Preseleccionar/descartar de ESTA oferta puntual — igual
                        que el gauge de arriba, se ocultan cuando se llega desde
                        el chat: esas mismas acciones (para todas las ofertas a
                        las que aplica, incluida esta) pasan a las tarjetas de
                        más abajo. Si está preseleccionado o descartado, solo
                        queda el botón que deshace esa acción (igual que en la
                        lista de candidatos, 2026-09-20). */}
                    {!desdeChat && (!c.en_shortlist || c.descartado_por_empresa) && (
                      <button
                        type="button"
                        className={`btn-secundario-outline btn-chico${c.descartado_por_empresa ? ' btn-activo' : ''}`}
                        onClick={toggleDescarte}
                        disabled={actualizandoDescarte}
                      >
                        {actualizandoDescarte ? 'Actualizando...' : <><svg className="icon-inline" aria-hidden="true"><use href="#i-trash" /></svg>{c.descartado_por_empresa ? 'Quitar descarte' : 'Descartar'}</>}
                      </button>
                    )}
                    {!desdeChat && c.descartado_por_empresa && c.puede_comunicar_descarte && (
                      <button type="button" className="btn-secundario-outline btn-chico" onClick={() => setConfirmarAvisoDescarte(true)}>
                        Avisarle que no avanza
                      </button>
                    )}
                    {!desdeChat && c.descartado_por_empresa && c.descarte_comunicado_en && (
                      <span className="stat-chip">Ya le avisaste que no avanza</span>
                    )}
                    {!desdeChat && (!c.descartado_por_empresa || c.en_shortlist) && !(puedeEntrevista && c.en_entrevista) && (
                      <button
                        type="button"
                        // Sin relleno aunque esté preseleccionado (2026-11-24):
                        // deshacer no pesa como "Contactar"; la estrella llena
                        // ya dice que está en la preselección.
                        className="btn-secundario-outline btn-chico"
                        onClick={toggleShortlist}
                        disabled={actualizandoShortlist}
                      >
                        {actualizandoShortlist ? 'Actualizando...' : c.en_shortlist
                          ? <><svg className="icon-inline" style={{ fill: 'currentColor' }} aria-hidden="true"><use href="#i-star" /></svg>Quitar de la preselección</>
                          : <><svg className="icon-inline" aria-hidden="true"><use href="#i-star" /></svg>Agregar a la preselección</>}
                      </button>
                    )}
                    {/* Entrevista (Ronda 95): en entrevista solo queda el botón que la deshace. */}
                    {!desdeChat && puedeEntrevista && (
                      <button
                        type="button"
                        className={`btn-secundario-outline btn-chico${c.en_entrevista ? ' btn-activo' : ''}`}
                        onClick={toggleEntrevista}
                        disabled={actualizandoEntrevista}
                      >
                        {actualizandoEntrevista ? 'Actualizando...' : c.en_entrevista ? 'Quitar de entrevista' : 'Pasar a entrevista'}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn-secundario-outline btn-chico${panelNotas ? ' btn-activo' : ''}`}
                      onClick={alternarNotas}
                      aria-pressed={panelNotas}
                      data-guia="rookee-notas"
                    >
                      <svg className="icon-inline" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16Z" /></svg>Mis notas
                      {notas.length > 0 && <span className="btn-contador">{notas.length}</span>}
                    </button>
                  </div>
                </div>

                {((!c.aplica && c.filtros_incumplidos?.length > 0) || c.criterios_exceptuados?.length > 0) && (
                  <div className="candidato-avisos">

                    {!c.aplica && c.filtros_incumplidos?.length > 0 && (
                      <p className="candidato-filtros-incumplidos">
                        <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>No cumple (filtro duro): {c.filtros_incumplidos.join(', ')}
                      </p>
                    )}

                    {c.criterios_exceptuados?.length > 0 && (
                      <p className="candidato-excepcion-chip">
                        <svg className="icon-inline" aria-hidden="true"><use href="#i-zap" /></svg>Excepción manual: {c.criterios_exceptuados.map((crit, i) => (
                          <span key={crit}>
                            {i > 0 ? ', ' : ''}
                            {FILTRO_DURO_LABELS[crit] || crit}
                            <button type="button" className="link-btn link-btn-revocar-excepcion" onClick={() => revocarExcepcion(crit)} disabled={revocandoCriterio === crit}>
                              {revocandoCriterio === crit ? ' (revocando...)' : ' (revocar)'}
                            </button>
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                )}

                <Guia clave="detalle-rookee" listo={!cargando} />
                <div className="detalle-seccion" data-nota-seccion="postulacion" data-guia="rookee-postulacion">
                  <h3 className="detalle-seccion-titulo">1. Postulación y matcheabilidad</h3>
                  <div className="perfil-grid">
                    {c.carta_presentacion_modo && c.carta_presentacion_modo !== 'no_incluida' && (
                      <div className="perfil-item perfil-item-full">
                        <span className="perfil-label">Carta de presentación</span>
                        <p className="perfil-value candidato-texto-libre">{c.carta_presentacion || 'No adjuntó carta de presentación.'}</p>
                      </div>
                    )}
                    {c.respuestas_preguntas?.length > 0 && (
                      <div className="perfil-item perfil-item-full">
                        <span className="perfil-label">Respuestas a tus preguntas</span>
                        <RespuestasRookee respuestas={c.respuestas_preguntas} />
                      </div>
                    )}
                    {/* Por qué le interesa y cómo conoció la empresa ya no se
                        muestran por rookee: la encuesta es anónima (2026-11-07). */}
                    <div className="perfil-item perfil-item-full">
                      <span className="perfil-label">Por qué este score de matcheabilidad</span>
                      {c.plan_premium === false ? (
                        <p className="perfil-value bloque-premium-etiqueta">
                          <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>La matcheabilidad está en las búsquedas pagas.
                        </p>
                      ) : c.matcheabilidad_detalle?.length ? (
                        <DesgloseMatcheabilidad detalle={c.matcheabilidad_detalle} score={c.matcheabilidad} />
                      ) : c.matcheabilidad_explicacion ? (
                        <ExplicacionMatcheabilidad texto={c.matcheabilidad_explicacion} />
                      ) : (
                        <p className="perfil-value">Todavía no tenemos la explicación de este puntaje.</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Secciones 2 a 4: mismo orden, grillas y formato que "Mi
                    Perfil" del estudiante, compartidas con el panel de
                    facultad (PerfilEstudianteSecciones.js). */}
                <PerfilEstudianteSecciones
                  ocultarSensibles
                  c={c} desde={2} onVerCV={verCV} cargandoCV={cargandoCV} onDescargarCertificado={descargarCertificado}
                />
              </div>
              {panelNotas && (
                <PanelNotas
                  raizRef={tarjetaRef}
                  ofertaId={ofertaId}
                  notas={notas}
                  crear={crearNota}
                  editar={editarNota}
                  borrar={borrarNota}
                  borrador={borradorNota}
                  onBorrador={setBorradorNota}
                  versionPerfil={c}
                  notaInicial={notaDelLink}
                />
              )}
              </div>
            )}

            {/* "Ofertas a las que aplica" (2026-09-21, pedido de Gonzalo —
                segunda vuelta: "no quiero una sexta sección... quiero que
                aparezcan abajo de la tarjeta, una abajo de la otra, en
                tarjetas separadas que cada una ocupa el ancho de la
                pantalla"): fuera de la tarjeta del candidato (que termina en
                la sección 5), una tarjeta propia de ancho completo por cada
                oferta ACTIVA de la empresa a la que el alumno aplica hoy
                (incluida la de la URL), con su propia matcheabilidad y sus
                propios botones de preseleccionar/descartar — reemplaza, solo
                cuando se llega acá desde el chat, al gauge y a los botones
                de preseleccionar/descartar de ESA oferta puntual de arriba.
                `ofertas_aplica` lo arma ver_candidato en
                app/routers/empresas.py (mismo cálculo que ya usaba
                AlumnoPerfilPublicoOutput.ofertas_empresa, con
                en_shortlist/descartado_por_empresa sumados). */}
            {ofertasAplica.length > 0 && !desdeChat && (
              <div className="ofertas-aplica-encabezado">
                <h3 className="detalle-seccion-titulo">Otras búsquedas compatibles</h3>
                <p>Tus búsquedas activas para las que {c.nombre} {c.apellido} cumple los requisitos.</p>
              </div>
            )}
            {ofertasAplica.length > 0 && (
              <div className="ofertas-aplica-lista">
                {ofertasAplica.map((o) => (
                  <div key={o.id} className="oferta-card oferta-aplica-card">
                    <div className="oferta-aplica-card-identidad">
                      <div className="oferta-aplica-card-logo">
                        {empresa?.logo_url ? (
                          <img src={`${API_URL}${empresa.logo_url}`} alt="" />
                        ) : (
                          <span>{(empresa?.nombre_comercial || empresa?.razon_social || '?').charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="oferta-aplica-card-info">
                        <h4 className="oferta-aplica-card-titulo">{o.titulo}</h4>
                        {/* Todas las ofertas de esta lista son ACTIVAS (ver
                            ofertas_activas_que_aplica_en_empresa, que ya las
                            filtra así), así que el chip queda fijo. El
                            "xx/yy preseleccionados" va DENTRO del chip
                            (mismo patrón que .badge-estado-fecha en "Mis
                            Ofertas": "Activa | 27/08/2026") y es sobre el
                            TOTAL de candidatos de la oferta
                            (shortlist_count/candidatos_totales, sumados en
                            ver_candidato — no confundir con en_shortlist,
                            que es de ESTE alumno puntual). */}
                        <span className="badge-estado-oferta estado-activa">
                          <span className="status-dot status-dot-green"></span>Activa
                          <span className="badge-estado-fecha"> | {o.shortlist_count ?? 0}/{o.candidatos_totales ?? 0} preseleccionados</span>
                        </span>
                      </div>
                    </div>
                    {/* Gauge + botones a la derecha, mismo layout que
                        CandidatoPreview.js (.candidato-preview-acciones/-par,
                        reusadas acá tal cual): "Ver detalle" arriba, ocupando
                        todo el ancho, Descartar/Preseleccionar uno al lado
                        del otro debajo. */}
                    {c.plan_premium === false ? (
                      <div className="match-gauge-bloqueado" title="La matcheabilidad está en las búsquedas pagas">
                        <MatchGauge value={null} />
                        <svg className="match-gauge-candado" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                      </div>
                    ) : <MatchGauge value={o.matcheabilidad} />}
                    <div className="candidato-preview-acciones">
                      <Link to={`/panel-empresa/ofertas/${o.id}/candidatos/${alumnoId}${desdeChat ? '?desdeChat=1' : ''}`} className="btn-secundario-outline btn-chico">
                        Ver detalle
                      </Link>
                      <div className="candidato-preview-acciones-par">
                        {(!o.en_shortlist || o.descartado_por_empresa) && (
                          <button
                            type="button"
                            className={`btn-secundario-outline btn-chico${o.descartado_por_empresa ? ' btn-activo' : ''}`}
                            onClick={() => toggleDescarteOfertaAplica(o)}
                            disabled={actualizandoOfertaAplicaId === o.id}
                          >
                            {actualizandoOfertaAplicaId === o.id ? '...' : o.descartado_por_empresa ? 'Quitar descarte' : 'Descartar'}
                          </button>
                        )}
                        {(!o.descartado_por_empresa || o.en_shortlist) && (
                          <button
                            type="button"
                            className={`btn-secundario-outline btn-chico${o.en_shortlist ? ' btn-activo' : ''}`}
                            onClick={() => toggleShortlistOfertaAplica(o)}
                            disabled={actualizandoOfertaAplicaId === o.id}
                          >
                            {actualizandoOfertaAplicaId === o.id ? '...' : o.en_shortlist ? 'Quitar de la preselección' : 'Preseleccionar'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
        </div>
      </div>
      </div>
    </div>
  );
}

export default DetalleCandidatoEmpresa;
