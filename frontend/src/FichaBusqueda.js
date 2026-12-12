import React from 'react';
import { formatRemuneracion } from './remuneracion';
import {
  formatTipoYHoras, formatModalidadDetalle, formatDuracion, etiquetaDirigidaA, etiquetaRemuneracion,
} from './tipoPuesto';
import { unirUbicacion } from './ubicacion';
import { formatFechaDMA } from './formatoFecha';
import { PESO_CAMPOS, presetDePesos } from './CamposBusqueda';
import { ChipsCarreras } from './DetalleOfertaCuerpo';
import './FichaBusqueda.css';

// Pestaña "Búsqueda" del detalle (2026-11-23, boceto
// https://claude.ai/artifact/Q9mW1reapfqCs8ggqcze9y): lo que publicó la
// empresa, en el mismo orden que los pasos de "Nueva búsqueda"
// (PASOS_BUSQUEDA), con un "Editar" por sección. Reemplazó a la ficha de
// cuatro secciones a la que le faltaban sueldo, modalidad, horas, ubicación,
// área y preguntas. Lo que no se cargó no se lista como "Sin mínimo": se
// resume en una línea. Si se suma un campo a la búsqueda, sumarlo acá.

const FRANJAS = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche', FLEXIBLE: 'Flexible' };
const CARTA = { no_incluida: 'No se pide', optativa: 'Optativa', obligatoria: 'Obligatoria' };
const ESPERADA = { si: 'Sí', no: 'No' };

const peso = (excluyente) => (excluyente ? 'Excluyente' : 'Suma puntos');

function Fila({ rotulo, children }) {
  if (children == null || children === '' || children === false) return null;
  return (
    <>
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Seccion({ titulo, onEditar, children }) {
  return (
    <section className="fb-seccion">
      <h3 className="fb-seccion-titulo">{titulo}</h3>
      <dl className="fb-datos">{children}</dl>
      {onEditar && <button type="button" className="link-btn fb-editar" onClick={onEditar}>Editar</button>}
    </section>
  );
}

export default function FichaBusqueda({
  oferta: o, esPremium, onEditar, onVerComoRookee, onCambiarAvance,
}) {
  const ubicacion = o.modalidad === 'remoto' && !o.localidad_trabajo
    ? 'Remoto'
    : unirUbicacion(o.localidad_trabajo, o.provincia_trabajo);

  // A quién buscás: lo cargado, y lo que no en una sola línea.
  const sinCargar = [];
  if (!o.universidades_aceptadas?.length) sinCargar.push('cualquier universidad');
  if (o.porcentaje_minimo_materias == null) sinCargar.push('sin mínimo de materias');
  if (o.promedio_minimo == null) sinCargar.push('sin promedio mínimo');
  if (!o.anio_carrera_minimo) sinCargar.push('sin año mínimo');
  const conEgreso = o.fecha_egreso_tipo && o.fecha_egreso_referencia;
  const egreso = conEgreso
    ? `${o.fecha_egreso_tipo === 'anterior' ? 'Antes del' : 'Después del'} ${formatFechaDMA(o.fecha_egreso_referencia)}`
    : null;
  const experiencia = o.experiencia_laboral_deseada_modo === 'si'
    ? `Deseada${o.experiencia_laboral_deseada_detalle ? `: ${o.experiencia_laboral_deseada_detalle}` : ''}`
    : o.experiencia_laboral_deseada_modo === 'no' ? 'Sin experiencia previa' : null;

  const preset = presetDePesos(o);
  const pesos = PESO_CAMPOS.map(({ campo, label }) => `${label} ${o[campo] ?? 0}`).join(' · ');
  const preguntas = o.preguntas_aplicar || [];
  const editable = !!onEditar;

  return (
    <div className="fb">
      <div className="fb-cabecera">
        <span className="fb-cabecera-texto">Así quedó publicada</span>
        <button type="button" className="btn-secundario-outline btn-chico" onClick={onVerComoRookee}>Ver como la ve un rookee</button>
      </div>

      <Seccion titulo={o.programa ? 'El perfil' : 'El puesto'} onEditar={editable ? () => onEditar('puesto') : null}>
        <Fila rotulo="Tipo">{formatTipoYHoras(o)}</Fila>
        <Fila rotulo="Área">{o.area}</Fila>
        <Fila rotulo="Dirigida a">{etiquetaDirigidaA(o.dirigida_a)}</Fila>
        <Fila rotulo={o.programa ? 'El programa' : 'Qué va a hacer'}>{o.descripcion && <span className="fb-texto">{o.descripcion}</span>}</Fila>
        <Fila rotulo="En este perfil">{o.tareas_perfil && <span className="fb-texto">{o.tareas_perfil}</span>}</Fila>
      </Seccion>

      <Seccion titulo="Condiciones" onEditar={editable ? () => onEditar('condiciones') : null}>
        <Fila rotulo={etiquetaRemuneracion(o.tipo_puesto)}>{formatRemuneracion(o)}</Fila>
        <Fila rotulo="Modalidad">{[formatModalidadDetalle(o), ubicacion].filter(Boolean).join(' · ')}</Fila>
        <Fila rotulo="Horario">{FRANJAS[o.franja_horaria_trabajo] || o.franja_horaria_trabajo}</Fila>
        <Fila rotulo="Duración">{formatDuracion(o)}</Fila>
        <Fila rotulo="Inicio estimado">{formatFechaDMA(o.fecha_inicio_estimada)}</Fila>
        <Fila rotulo="Beneficios">{o.beneficios}</Fila>
      </Seccion>

      <Seccion titulo="A quién buscás" onEditar={editable ? () => onEditar('quien') : null}>
        <Fila rotulo="Carreras">{o.carreras_aceptadas?.length ? <ChipsCarreras carreras={o.carreras_aceptadas} /> : null}</Fila>
        <Fila rotulo="Universidades">{o.universidades_aceptadas?.length ? o.universidades_aceptadas.join(', ') : null}</Fila>
        <Fila rotulo="Materias aprobadas">{o.porcentaje_minimo_materias != null ? `Desde ${o.porcentaje_minimo_materias}% · ${peso(o.filtro_duro_porcentaje_minimo)}` : null}</Fila>
        <Fila rotulo="Promedio">{o.promedio_minimo != null ? `Desde ${String(o.promedio_minimo).replace('.', ',')} · ${peso(o.filtro_duro_promedio_minimo)}` : null}</Fila>
        <Fila rotulo="Año de carrera">{o.anio_carrera_minimo ? `Desde ${o.anio_carrera_minimo}.º año · ${peso(o.filtro_duro_anio_carrera_minimo)}` : null}</Fila>
        <Fila rotulo="Egreso">{egreso && `${egreso} · ${peso(o.filtro_duro_fecha_egreso)}`}</Fila>
        <Fila rotulo="Experiencia">{experiencia}</Fila>
        <Fila rotulo="Habilidades">{o.habilidades_deseadas}</Fila>
        {sinCargar.length > 0 && (
          <Fila rotulo="Lo demás"><span className="fb-gris">{sinCargar.join(', ').replace(/^./, (l) => l.toUpperCase())}</span></Fila>
        )}
      </Seccion>

      <Seccion titulo="Cómo ordenamos" onEditar={editable ? () => onEditar('orden') : null}>
        <Fila rotulo="Pesos">{esPremium ? (preset ? `${preset.nombre} (${pesos})` : pesos) : <span className="fb-gris">Fijos en una búsqueda gratis</span>}</Fila>
        <Fila rotulo="Perfil buscado">{o.prompt_perfil_buscado && <span className="fb-texto">{o.prompt_perfil_buscado}</span>}</Fila>
        <Fila rotulo="Carta">{CARTA[o.carta_presentacion_modo] || 'No se pide'}</Fila>
        <Fila rotulo="Preguntas">
          {preguntas.length === 0 ? <span className="fb-gris">Ninguna</span> : (
            <ul className="fb-preguntas">
              {preguntas.map((p, i) => (
                <li key={p.id || i}>
                  {p.texto}
                  <span className="fb-gris">
                    {p.tipo === 'si_no' ? ` · Sí/No${p.esperada ? `, esperás "${ESPERADA[p.esperada] || p.esperada}"` : ''}` : ' · Respuesta corta'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Fila>
        <Fila rotulo="Avance">
          <span>
            {o.mostrar_avance ? 'Visible: ven "La empresa vio tu perfil" y "En evaluación"' : 'Oculto: ven solo "Enviada"'}
            {onCambiarAvance && <> · <button type="button" className="link-btn" onClick={onCambiarAvance}>Cambiar</button></>}
          </span>
        </Fila>
      </Seccion>
    </div>
  );
}
