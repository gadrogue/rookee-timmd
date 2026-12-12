import React, { useState } from 'react';
import { formatRemuneracion, modoRemuneracion } from './remuneracion';
import { formatHoras, esPasantia, ESQUEMAS_HIBRIDOS } from './tipoPuesto';
import { partesUbicacion } from './ubicacion';
import { formatFechaDMA } from './formatoFecha';
import { abreviarCarrera } from './data/abreviaturas';
import './DetalleOfertaCuerpo.css';

// Cuerpo del detalle de una búsqueda tal como lo lee el rookee (rediseño
// 2026-11-23, boceto aprobado https://claude.ai/artifact/FxqmGoqVFwFzfJz2FebH3i).
// Lo usan el panel lateral, Inicio, el modo match y el perfil de una empresa
// (renderDetalleOferta de PanelAlumno.js) y la vista previa de la empresa
// (VistaPreviaBusqueda.js), así las dos no se vuelven a separar.
// Orden: ficha de condiciones, qué vas a hacer, qué buscan, requisitos, qué
// ofrecen además; lo propio de cada pantalla (perfiles de un programa, por qué
// matchea, carta) llega por props. Clases `dof-*` en DetalleOfertaCuerpo.css.
// A propósito no se muestra el dato del rookee al lado de cada requisito
// (decisión de Gonzalo): solo si lo cumple.

// La franja horaria de la búsqueda es el turno: en qué parte del día se
// trabaja ("Flexible" = el turno se acuerda).
const FRANJAS = { MANANA: 'Turno mañana', TARDE: 'Turno tarde', NOCHE: 'Turno noche', FLEXIBLE: 'Turno flexible' };
const MODALIDADES = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };

const mayuscula = (t) => t.replace(/^\s*./, (l) => l.toUpperCase());

// Texto libre separado por comas (como lo carga la empresa) → lista, solo si
// todas las partes son cortas; si no, se muestra como párrafo.
export function partirLista(texto, largoMaximo) {
  if (!texto) return null;
  const partes = texto.split(/[,;\n]+/).map((p) => p.trim().replace(/\.$/, '')).filter(Boolean);
  if (partes.length < 2 || partes.some((p) => p.length > largoMaximo)) return null;
  return partes.map(mayuscula);
}

function Dato({ rotulo, valor, sub, ancho }) {
  return (
    <div className={`dof-dato${ancho ? ' dof-dato-ancho' : ''}`}>
      <dt>{rotulo}</dt>
      <dd>{valor}{sub && <small>{sub}</small>}</dd>
    </div>
  );
}

// Las seis condiciones que deciden si una búsqueda sirve, cada una en su
// casillero fijo (se compara una búsqueda con otra mirando el mismo lugar).
export function FichaOferta({ o }) {
  const modo = modoRemuneracion(o);
  const sueldo = modo === 'no_informar' ? 'A convenir' : formatRemuneracion(o).replace(/ \/ mes$/, '');
  const esquema = o.modalidad === 'hibrido' && o.esquema_hibrido
    ? ESQUEMAS_HIBRIDOS.find((e) => e.value === o.esquema_hibrido)?.label || null
    : null;
  // Corto, para que entre en el casillero (formatDuracion dice "Por tiempo
  // indeterminado").
  const duracion = o.duracion_meses ? `${o.duracion_meses} meses` : (esPasantia(o.tipo_puesto) ? 'A definir' : 'Indefinido');
  const lugar = partesUbicacion(o.localidad_trabajo, o.provincia_trabajo).join(', ');
  // El área va visible (2026-11-23, decisión de Gonzalo): el rookee la usa en
  // Filtros y en los motivos de Aplicar / No me interesa. En un programa vienen
  // las de sus perfiles (`areas`); "Rota entre áreas" se dice tal cual.
  const areas = [...new Set(Array.isArray(o.areas) ? o.areas : (o.area ? [o.area] : []))];
  const area = areas.join(' · ');
  return (
    <dl className="dof-ficha">
      <Dato rotulo="Sueldo" valor={sueldo} sub={modo === 'no_informar' ? null : 'por mes'} />
      <Dato rotulo="Horario" valor={formatHoras(o) || 'A definir'} sub={FRANJAS[o.franja_horaria_trabajo] || null} />
      <Dato
        rotulo="Modalidad"
        valor={MODALIDADES[o.modalidad] || o.modalidad || 'A definir'}
        sub={esquema}
      />
      <Dato rotulo="Dónde" valor={lugar || (o.modalidad === 'remoto' ? 'Remoto' : 'A definir')} />
      <Dato rotulo="Duración" valor={duracion} />
      <Dato rotulo="Empieza" valor={formatFechaDMA(o.fecha_inicio_estimada) || 'A definir'} />
      {area && <Dato rotulo={areas.length > 1 ? 'Áreas' : 'Área'} valor={area} ancho />}
    </dl>
  );
}

// Requisitos de una búsqueda (o de un perfil de un programa). `alumno` es
// opcional: sin él (vista previa de la empresa) no hay tildes. `cumple` es
// solo una ayuda para leer: el filtro de verdad lo hace el backend
// (app/services/matching.py).
export function armarRequisitos(o, alumno) {
  const graduado = alumno?.situacion === 'graduado';
  const lista = [];
  if (o.carreras_aceptadas?.length > 0) {
    lista.push({
      clave: 'carreras',
      carreras: o.carreras_aceptadas,
      cumple: alumno?.carrera ? o.carreras_aceptadas.includes(alumno.carrera) : null,
    });
  }
  if (o.porcentaje_minimo_materias != null) {
    lista.push({
      clave: 'materias',
      texto: `${o.porcentaje_minimo_materias}% de materias aprobadas o más`,
      cumple: !alumno ? null : graduado || (alumno.porcentaje_materias_aprobadas != null ? alumno.porcentaje_materias_aprobadas >= o.porcentaje_minimo_materias : null),
    });
  }
  if (o.promedio_minimo != null) {
    lista.push({
      clave: 'promedio',
      texto: `Promedio ${String(o.promedio_minimo).replace('.', ',')} o más`,
      cumple: alumno?.promedio != null ? alumno.promedio >= o.promedio_minimo : null,
    });
  }
  if (o.anio_carrera_minimo != null) {
    lista.push({
      clave: 'anio',
      texto: `${o.anio_carrera_minimo}.º año de la carrera o más`,
      cumple: !alumno ? null : graduado || (alumno.anio_carrera != null ? alumno.anio_carrera >= o.anio_carrera_minimo : null),
    });
  }
  if (o.fecha_egreso_tipo && o.fecha_egreso_referencia) {
    const prefijo = o.fecha_egreso_tipo === 'anterior' ? 'anterior al' : 'posterior al';
    lista.push({ clave: 'egreso', texto: `Fecha de egreso ${prefijo} ${formatFechaDMA(o.fecha_egreso_referencia)}`, cumple: null });
  }
  return lista;
}

// Carreras en chips, abreviadas (con el nombre completo al pasar el mouse).
// También las usan la pestaña Búsqueda de la empresa y el detalle de oferta
// de la facultad.
export function ChipsCarreras({ carreras, id, resaltar }) {
  return (
    <ul className="dof-chips" id={id}>
      {carreras.map((c) => (
        <li key={c} title={c} className={c === resaltar ? 'dof-chip-tuya' : undefined}>{abreviarCarrera(c)}</li>
      ))}
    </ul>
  );
}

// Carreras: lo que le importa al rookee es si la suya entra, no la lista.
function RequisitoCarreras({ r, id, alumnoCarrera }) {
  const [abierta, setAbierta] = useState(false);
  const n = r.carreras.length;
  if (n === 1) return <span title={r.carreras[0]}>{abreviarCarrera(r.carreras[0])}</span>;
  if (r.cumple) {
    return (
      <span className="dof-req-texto">
        Tu carrera está entre las {n} que aceptan
        <button type="button" className="dof-ver" aria-expanded={abierta} aria-controls={id} onClick={() => setAbierta((v) => !v)}>
          {abierta ? 'Ocultar las carreras' : `Ver las ${n} carreras`}
          <span className={`dof-ver-flecha${abierta ? ' abierta' : ''}`} aria-hidden="true">▾</span>
        </button>
        {abierta && <ChipsCarreras carreras={r.carreras} id={id} resaltar={alumnoCarrera} />}
      </span>
    );
  }
  return (
    <span className="dof-req-texto">
      Aceptan estas {n} carreras
      <ChipsCarreras carreras={r.carreras} id={id} />
    </span>
  );
}

export function ListaRequisitos({ requisitos, idBase, alumnoCarrera }) {
  return (
    <ul className="dof-req">
      {requisitos.map((r) => (
        <li key={r.clave}>
          <span className={`dof-req-marca${r.cumple ? ' cumple' : ''}${r.cumple === false ? ' falta' : ''}`} aria-hidden="true">
            {r.cumple ? '✓' : r.cumple === false ? '!' : '·'}
          </span>
          <span className="dof-req-cuerpo">
            {r.clave === 'carreras'
              ? <RequisitoCarreras r={r} id={`${idBase}-carreras`} alumnoCarrera={alumnoCarrera} />
              : r.texto}
            {r.cumple && <span className="dof-sr"> (lo cumplís)</span>}
            {r.cumple === false && <span className="dof-req-falta">Según tu perfil, todavía no lo cumplís.</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

const textoExperiencia = (o) => {
  if (o.experiencia_laboral_deseada_modo === 'si') {
    return o.experiencia_laboral_deseada_detalle?.trim() || 'Buscan rookees con experiencia laboral previa';
  }
  if (o.experiencia_laboral_deseada_modo === 'no') return 'Prefieren rookees sin experiencia previa';
  return 'No hace falta';
};

function Seccion({ titulo, extra, children, className = '' }) {
  return (
    <section className={`dof-sec ${className}`}>
      {titulo && <h3 className="dof-titulo">{titulo}{extra && <span className="dof-titulo-extra">{extra}</span>}</h3>}
      {children}
    </section>
  );
}

export default function DetalleOfertaCuerpo({
  o, alumno = null, conDescripcion = false, conFicha = true, programa = null, match = null, carta = null, notaRequisitos = null,
}) {
  const idBase = `dof-${o.id ?? o.oferta_id ?? 'previa'}`;
  const requisitos = armarRequisitos(o, alumno);
  const habilidades = partirLista(o.habilidades_deseadas, 32);
  const beneficios = partirLista(o.beneficios, 60);
  const cumpleTodos = requisitos.length > 1 && requisitos.every((r) => r.cumple === true);
  const publicada = formatFechaDMA(o.fecha_publicacion);
  return (
    <div className="dof">
      {conFicha && <FichaOferta o={o} />}

      {conDescripcion && o.descripcion && (
        <Seccion titulo="Qué vas a hacer">
          <p className="dof-texto">{o.descripcion}</p>
        </Seccion>
      )}

      {programa}

      {!programa && (
        <Seccion titulo="Qué buscan">
          {habilidades
            ? <ul className="dof-chips">{habilidades.map((h) => <li key={h}>{h}</li>)}</ul>
            : o.habilidades_deseadas && <p className="dof-texto">{o.habilidades_deseadas}</p>}
          {o.prompt_perfil_buscado && <p className="dof-texto">{o.prompt_perfil_buscado}</p>}
          <p className="dof-nota">Experiencia laboral previa: <strong>{textoExperiencia(o)}</strong></p>
        </Seccion>
      )}

      {!programa && requisitos.length > 0 && (
        <Seccion titulo="Requisitos" extra={cumpleTodos ? 'Cumplís todos' : null}>
          <ListaRequisitos requisitos={requisitos} idBase={idBase} alumnoCarrera={alumno?.carrera} />
          {notaRequisitos && <p className="dof-nota">{notaRequisitos}</p>}
        </Seccion>
      )}

      {o.beneficios && (
        <Seccion titulo="Qué ofrecen además">
          {beneficios
            ? <ul className="dof-beneficios">{beneficios.map((b) => <li key={b}>{b}</li>)}</ul>
            : <p className="dof-texto">{o.beneficios}</p>}
        </Seccion>
      )}

      {match && <Seccion>{match}</Seccion>}

      {carta && <Seccion titulo="Carta de presentación">{carta}</Seccion>}

      {publicada && <p className="dof-publicada">Publicada el {publicada}</p>}
    </div>
  );
}
