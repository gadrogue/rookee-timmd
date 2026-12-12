import React, { useState } from 'react';
import BuscadorSelect from './BuscadorSelect';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import { AREAS_DISPONIBLES, AREA_ROTATIVA } from './data/areas';
import { useContadorCompatibles } from './contadorCompatibles';
import './CamposPrograma.css';

// Programa (Ronda 89; rehecho en la Ronda 91, 2026-11-19, boceto aprobado
// https://claude.ai/artifact/PhPG4WbPeizDEkAoAmHhQM): el último paso antes
// de revisar. Lo común ya se cargó en los pasos anteriores (en `datos`, el
// mismo formulario de una búsqueda) y acá se divide en perfiles: cada uno con
// su nombre, área, vacantes, carreras, qué va a hacer y qué buscás, y los
// requisitos que en ese perfil son distintos de los de todos (`propios`).
// `armarPerfiles` resuelve lo de cada perfil para la API.

const PORCENTAJES = Array.from({ length: 19 }, (_, i) => (i + 1) * 5);

// Los requisitos que un perfil puede cambiar. Lo excluyente (el tilde) sigue
// siendo de todos.
export const REQUISITOS_PERFIL = [
  { id: 'universidades', nombre: 'Universidades', campo: 'universidades_aceptadas' },
  { id: 'porcentaje', nombre: 'Materias aprobadas', campo: 'porcentaje_minimo_materias' },
  { id: 'promedio', nombre: 'Promedio mínimo', campo: 'promedio_minimo' },
  { id: 'anio', nombre: 'Año de carrera', campo: 'anio_carrera_minimo' },
];

const AREAS_PERFIL = [AREA_ROTATIVA, ...AREAS_DISPONIBLES];

let siguienteClave = 1;
export const perfilVacio = () => ({
  clave: siguienteClave++, nombre: '', area: '', cupo: 1, tareas: '', prompt_perfil_buscado: '',
  carreras_aceptadas: [], propios: [],
  universidades_aceptadas: [], porcentaje_minimo_materias: '', promedio_minimo: '', anio_carrera_minimo: '',
});
export const programaInicial = () => ({ perfiles: [perfilVacio()] });

const numero = (v) => (v === '' || v == null ? null : Number(v));
const propiosDe = (p) => p.propios || [];
const valorDe = (datos, p, req) => (propiosDe(p).includes(req.id) ? p[req.campo] : datos[req.campo]);

function describir(req, v) {
  if (req.id === 'universidades') return v && v.length ? `${v.length} universidad${v.length === 1 ? '' : 'es'}` : 'todas';
  if (v === '' || v == null) return 'sin mínimo';
  if (req.id === 'porcentaje') return `${v}%`;
  if (req.id === 'promedio') return String(v).replace('.', ',');
  return `${v}.º año`;
}

// Lo que un perfil pide distinto de todos, en texto ("Promedio mínimo 7,5").
export const diferenciasPerfil = (datos, p) => REQUISITOS_PERFIL
  .filter((req) => propiosDe(p).includes(req.id))
  .map((req) => `${req.nombre.toLowerCase()} ${describir(req, p[req.campo])}`);

const vacantesDe = (perfiles) => perfiles.reduce((n, p) => n + (Number(p.cupo) || 1), 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// La línea "Programa · …" de la tarjeta que ve el rookee.
export function etiquetaPrograma(programa) {
  const { perfiles } = programa;
  const vacantes = plural(vacantesDe(perfiles), 'vacante', 'vacantes');
  if (!perfiles.some((p) => p.nombre.trim())) return 'Programa · perfiles por definir';
  if (perfiles.length === 1 && perfiles[0].area === AREA_ROTATIVA) return `Programa · rota entre áreas · ${vacantes}`;
  return `Programa · ${plural(perfiles.length, 'perfil', 'perfiles')} · ${vacantes}`;
}
export const vacantesPrograma = (programa) => vacantesDe(programa.perfiles);

// Lo que se manda al contador de compatibles por un perfil.
export function payloadPerfil(base, datos, p) {
  const salida = { ...base, carreras_aceptadas: p.carreras_aceptadas };
  REQUISITOS_PERFIL.forEach((req) => {
    const v = valorDe(datos, p, req);
    salida[req.campo] = req.id === 'universidades' ? v : numero(v);
  });
  return salida;
}

// Lo que viaja a POST /empresas/programas en `perfiles`. Todo va explícito:
// lo que no se manda, el backend lo toma de lo común.
export function armarPerfiles(datos, programa) {
  const comun = (datos.prompt_perfil_buscado || '').trim();
  const experiencia = datos.experiencia_laboral_deseada_modo || 'indiferente';
  return programa.perfiles.map((p) => ({
    nombre: p.nombre.trim(),
    cupo: Number(p.cupo) || 1,
    area: p.area || null,
    tareas_perfil: (p.tareas || '').trim() || null,
    prompt_perfil_buscado: [comun, (p.prompt_perfil_buscado || '').trim()].filter(Boolean).join('\n\n') || null,
    carreras_aceptadas: p.carreras_aceptadas,
    universidades_aceptadas: valorDe(datos, p, REQUISITOS_PERFIL[0]) || [],
    porcentaje_minimo_materias: numero(valorDe(datos, p, REQUISITOS_PERFIL[1])),
    filtro_duro_porcentaje_minimo: !!datos.filtro_duro_porcentaje_minimo,
    promedio_minimo: numero(valorDe(datos, p, REQUISITOS_PERFIL[2])),
    filtro_duro_promedio_minimo: !!datos.filtro_duro_promedio_minimo,
    anio_carrera_minimo: numero(valorDe(datos, p, REQUISITOS_PERFIL[3])),
    filtro_duro_anio_carrera_minimo: !!datos.filtro_duro_anio_carrera_minimo,
    habilidades_deseadas: (datos.habilidades_deseadas || '').trim() || null,
    experiencia_laboral_deseada_modo: experiencia,
    experiencia_laboral_deseada_detalle: experiencia === 'si' && datos.experiencia_laboral_deseada_detalle
      ? datos.experiencia_laboral_deseada_detalle : null,
  }));
}

// Las carreras de todo el programa (lo común se valida con ellas).
export const carrerasDelPrograma = (datos, programa) => (
  [...new Set(programa.perfiles.flatMap((p) => p.carreras_aceptadas))]
);

export function validarPrograma(datos, programa) {
  const errores = {};
  const nombres = programa.perfiles.map((p) => p.nombre.trim().toLowerCase());
  if (programa.perfiles.length === 0) errores.perfiles = 'Un programa tiene al menos un perfil.';
  else if (nombres.some((n) => !n)) errores.perfiles = 'Poné un nombre a cada perfil.';
  else if (new Set(nombres).size !== nombres.length) errores.perfiles = 'Dos perfiles no pueden llamarse igual.';
  const sin = programa.perfiles.find((p) => p.carreras_aceptadas.length === 0);
  if (sin) errores.carreras_aceptadas = `Elegí las carreras de ${sin.nombre.trim() ? `"${sin.nombre.trim()}"` : 'cada perfil'}.`;
  return errores;
}

function Control({ req, valores, onCambiar, etiqueta }) {
  if (req.id === 'universidades') {
    return <BuscadorMultiSelect opciones={UNIVERSIDADES_DISPONIBLES} valores={valores.universidades_aceptadas || []} onChange={(v) => onCambiar(req.campo, v)} placeholder="Todas (o elegí algunas)" />;
  }
  if (req.id === 'porcentaje') {
    return (
      <select value={valores.porcentaje_minimo_materias ?? ''} onChange={(e) => onCambiar(req.campo, e.target.value)} aria-label={etiqueta}>
        <option value="">Sin mínimo</option>
        {PORCENTAJES.map((p) => <option key={p} value={p}>{p}% o más</option>)}
      </select>
    );
  }
  const anio = req.id === 'anio';
  return (
    <input
      type="number" min={anio ? 1 : 0} max="10" step={anio ? 1 : 0.1} placeholder="Sin mínimo" aria-label={etiqueta}
      value={valores[req.campo] ?? ''} onChange={(e) => onCambiar(req.campo, e.target.value)}
    />
  );
}

export function CompatiblesPerfil({ base, datos, perfil, corto = false }) {
  const estado = useContadorCompatibles(payloadPerfil(base, datos, perfil));
  if (perfil.carreras_aceptadas.length === 0) {
    return corto ? <span className="prg-compat-nota">—</span> : <span className="prg-compat-nota">Elegí las carreras y te decimos cuántos rookees son compatibles.</span>;
  }
  const d = estado.datos;
  if (!d) return <span className="prg-compat-nota">{estado.cargando ? 'Contando…' : 'No pudimos contarlos.'}</span>;
  const recorte = !corto && d.recortes && d.recortes[0];
  return (
    <span className="prg-compat" aria-live="polite">
      <strong>{d.total}</strong> {corto ? 'compatibles' : `rookee${d.total === 1 ? '' : 's'} compatible${d.total === 1 ? '' : 's'}`}
      {recorte && <span className="prg-compat-nota">Lo que más recorta: {recorte.criterio}</span>}
    </span>
  );
}

function TarjetaPerfil({ p, i, datos, base, total, onCambiar, onQuitar, errores }) {
  const [eligiendo, setEligiendo] = useState(false);
  const propios = propiosDe(p);
  const libres = REQUISITOS_PERFIL.filter((r) => !propios.includes(r.id));
  const nombre = p.nombre.trim() || `el perfil ${i + 1}`;
  const id = `prg-${p.clave}`;
  const pedirDistinto = (req) => {
    const v = datos[req.campo];
    onCambiar({ propios: [...propios, req.id], [req.campo]: Array.isArray(v) ? [...v] : (v ?? '') });
    setEligiendo(false);
  };
  const sinCarreras = errores.carreras_aceptadas && p.carreras_aceptadas.length === 0;
  return (
    <div className="prg-perfil">
      <div className="prg-perfil-cab">
        <div className="form-group prg-campo-nombre">
          <label htmlFor={`${id}-nombre`}>Perfil</label>
          <input
            id={`${id}-nombre`} type="text" value={p.nombre} maxLength={80}
            onChange={(e) => onCambiar({ nombre: e.target.value })}
            placeholder={i === 0 ? 'Ej: Finanzas' : 'Ej: Sistemas'}
          />
        </div>
        <div className="form-group prg-campo-area">
          <label>Área <span className="cb-opcional">(opcional)</span></label>
          <BuscadorSelect opciones={AREAS_PERFIL} valor={p.area} onChange={(v) => onCambiar({ area: v || '' })} placeholder="Buscá el área" permitirVacio />
        </div>
        <div className="form-group prg-campo-cupo">
          <label htmlFor={`${id}-cupo`}>Vacantes</label>
          <input id={`${id}-cupo`} type="number" min="1" max="50" value={p.cupo} onChange={(e) => onCambiar({ cupo: e.target.value })} />
        </div>
        {total > 1 && (
          <button type="button" className="cb-quitar prg-quitar" aria-label={`Quitar ${nombre}`} onClick={onQuitar}>×</button>
        )}
      </div>
      {p.area === AREA_ROTATIVA && (
        <p className="campo-ayuda prg-ayuda-area">Le aparece a quien busca cualquier área.</p>
      )}

      <div className={`form-group${sinCarreras ? ' form-group-con-error' : ''}`}>
        <label>Carreras</label>
        <BuscadorMultiSelect opciones={CARRERAS_DISPONIBLES} valores={p.carreras_aceptadas} onChange={(v) => onCambiar({ carreras_aceptadas: v })} placeholder="Buscá y agregá carreras" />
      </div>

      <div className="prg-dos">
        <div className="form-group">
          <label htmlFor={`${id}-tareas`}>Qué va a hacer <span className="cb-opcional">(opcional)</span></label>
          <textarea
            id={`${id}-tareas`} rows={3} value={p.tareas}
            onChange={(e) => onCambiar({ tareas: e.target.value })}
            placeholder="Ej: cierres mensuales, análisis de costos, reportes para la gerencia…"
          />
        </div>
        <div className="form-group">
          <label htmlFor={`${id}-buscas`}>Qué buscás en este perfil <span className="cb-opcional">(opcional)</span></label>
          <textarea
            id={`${id}-buscas`} rows={3} value={p.prompt_perfil_buscado}
            onChange={(e) => onCambiar({ prompt_perfil_buscado: e.target.value })}
            placeholder="Ej: que le guste el análisis de números y sea ordenado."
          />
        </div>
      </div>

      {propios.length > 0 && (
        <div className="prg-distintos">
          {REQUISITOS_PERFIL.filter((r) => propios.includes(r.id)).map((req) => (
            <div key={req.id} className="prg-distinto">
              <span className="prg-distinto-nombre">{req.nombre}</span>
              <div className="prg-distinto-control">
                <Control req={req} valores={p} onCambiar={(campo, v) => onCambiar({ [campo]: v })} etiqueta={`${req.nombre} de ${nombre}`} />
              </div>
              <span className="prg-distinto-vez">en vez de {describir(req, datos[req.campo])}</span>
              <button
                type="button" className="cb-quitar" aria-label={`Volver a ${req.nombre.toLowerCase()} de todos`}
                onClick={() => onCambiar({ propios: propios.filter((x) => x !== req.id) })}
              >×</button>
            </div>
          ))}
        </div>
      )}

      <div className="prg-perfil-pie">
        <div className="prg-pedir">
          {libres.length > 0 && (eligiendo ? (
            <>
              {libres.map((req) => (
                <button key={req.id} type="button" className="cb-mas" onClick={() => pedirDistinto(req)}>+ {req.nombre}</button>
              ))}
              <button type="button" className="link-btn" onClick={() => setEligiendo(false)}>Cancelar</button>
            </>
          ) : (
            <button type="button" className="cb-mas" onClick={() => setEligiendo(true)}>+ Pedir otro requisito en este perfil</button>
          ))}
        </div>
        <CompatiblesPerfil base={base} datos={datos} perfil={p} />
      </div>
    </div>
  );
}

export default function CamposPrograma({ datos, programa, onPrograma, armarPayload, errores = {} }) {
  const { perfiles } = programa;
  const base = armarPayload ? armarPayload(datos) : datos;
  const cambiar = (clave, cambios) => onPrograma({
    ...programa, perfiles: perfiles.map((p) => (p.clave === clave ? { ...p, ...cambios } : p)),
  });
  return (
    <div className="prg-programa">
      <p className="campo-ayuda prg-intro">
        Cada perfil es un puesto y usa una de tus búsquedas compradas. Si los rookees rotan entre áreas, dejá un solo perfil con «Rota entre áreas».
      </p>
      <div
        className={`prg-perfiles${errores.perfiles || errores.carreras_aceptadas ? ' form-group-con-error' : ''}`}
        data-campo="perfiles"
      >
        {perfiles.map((p, i) => (
          <TarjetaPerfil
            key={p.clave} p={p} i={i} datos={datos} base={base} total={perfiles.length} errores={errores}
            onCambiar={(cambios) => cambiar(p.clave, cambios)}
            onQuitar={() => onPrograma({ ...programa, perfiles: perfiles.filter((x) => x.clave !== p.clave) })}
          />
        ))}
        {errores.perfiles && <p className="campo-error-texto" role="alert">{errores.perfiles}</p>}
        {errores.carreras_aceptadas && <p className="campo-error-texto" role="alert" data-campo="carreras_aceptadas">{errores.carreras_aceptadas}</p>}
      </div>
      <button type="button" className="prg-agregar" onClick={() => onPrograma({ ...programa, perfiles: [...perfiles, perfilVacio()] })}>
        + Agregar perfil
      </button>
    </div>
  );
}
