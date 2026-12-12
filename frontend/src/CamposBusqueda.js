import React, { useState } from 'react';
import BuscadorSelect from './BuscadorSelect';
import BuscadorMultiSelect from './BuscadorMultiSelect';
import { CARRERAS_DISPONIBLES } from './data/carreras';
import { UNIVERSIDADES_DISPONIBLES } from './data/universidades';
import { AREAS_DISPONIBLES, AREA_ROTATIVA } from './data/areas';
import { PROVINCIAS, OTRA_OPCION } from './data/ubicaciones';
import { CampoRemuneracion } from './remuneracion';
import {
  TIPOS_PUESTO, DIRIGIDA_A_OPCIONES, HORAS_PASANTIA, RANGO_HORAS_DIARIAS, ESQUEMAS_HIBRIDOS,
  esPasantia, opcionesDuracion,
} from './tipoPuesto';
import { unirUbicacion } from './ubicacion';
import './CamposBusqueda.css';
import CampoFecha from './CampoFecha';
import { EditorPreguntas } from './PreguntasAplicar';

// Campos de una búsqueda (2026-11-11, boceto aprobado
// https://claude.ai/artifact/2jhuBXrL2KH59n99wLXxri). Los usan "Crear Nueva
// Búsqueda" (de a un paso, `seccion`) y la edición en PanelEmpresa.js y
// DetalleOfertaEmpresa.js (todas las secciones juntas). Mismo patrón de
// siempre: onChange({ target: { name, value, type, checked } }).

export const PESO_CAMPOS = [
  { campo: 'peso_perfil_buscado', label: 'Perfil' },
  { campo: 'peso_experiencia', label: 'Experiencia laboral' },
  { campo: 'peso_habilidades_blandas', label: 'Habilidades blandas' },
  { campo: 'peso_habilidades', label: 'Habilidades duras' },
  { campo: 'peso_academico', label: 'Desempeño académico' },
];
export const PESO_TOTAL_OBJETIVO = 100;
export const sumaPesos = (datos) =>
  PESO_CAMPOS.reduce((acc, { campo }) => acc + (parseInt(datos[campo], 10) || 0), 0);

// Opciones armadas de pesos (aprobadas el 2026-11-11). El orden de los
// números es el de PESO_CAMPOS.
export const PRESETS_PESOS = [
  { id: 'equilibrado', nombre: 'Equilibrado', desc: 'Un poco de todo', pesos: [20, 20, 15, 25, 20] },
  { id: 'academico', nombre: 'Lo académico', desc: 'Promedio y avance primero', pesos: [15, 10, 10, 20, 45] },
  { id: 'experiencia', nombre: 'La experiencia', desc: 'Trabajos y proyectos previos', pesos: [15, 40, 15, 20, 10] },
  { id: 'habilidades', nombre: 'Las habilidades', desc: 'Lo que sabe hacer hoy', pesos: [15, 15, 20, 40, 10] },
];
const COLORES_PESOS = ['var(--marca-950)', 'var(--marca-900)', 'var(--marca-700)', 'var(--blue-500)', 'var(--blue-100)'];

export const CARTA_PRESENTACION_OPCIONES = [
  { value: 'no_incluida', label: 'No pedir' },
  { value: 'optativa', label: 'Opcional' },
  { value: 'obligatoria', label: 'Obligatoria' },
];

const MODALIDADES = [
  { value: 'presencial', label: 'Presencial' },
  { value: 'hibrido', label: 'Híbrido' },
  { value: 'remoto', label: 'Remoto' },
];
const FRANJAS = [
  { value: 'MANANA', label: 'Mañana' },
  { value: 'TARDE', label: 'Tarde' },
  { value: 'NOCHE', label: 'Noche' },
  { value: 'FLEXIBLE', label: 'Flexible' },
];
const EXPERIENCIA = [
  { value: 'indiferente', label: 'Da igual' },
  { value: 'si', label: 'Que tenga' },
  { value: 'no', label: 'Que no tenga' },
];
const PORCENTAJES = Array.from({ length: 19 }, (_, i) => (i + 1) * 5); // 5..95

// Los pasos de "Nueva Búsqueda" y qué campos valida cada uno (los
// nombres son los de validarOferta en PanelEmpresa.js).
export const PASOS_BUSQUEDA = [
  { id: 'puesto', titulo: 'El puesto', campos: ['tipo_puesto', 'titulo', 'descripcion'] },
  { id: 'condiciones', titulo: 'Condiciones', campos: ['provincia_trabajo', 'localidad_trabajo', 'remuneracion'] },
  { id: 'quien', titulo: 'A quién buscás', campos: ['carreras_aceptadas', 'perfiles'] },
  { id: 'orden', titulo: 'Cómo ordenamos', campos: ['pesos', 'preguntas_aplicar'] },
];

// Un programa (Ronda 91, boceto https://claude.ai/artifact/PhPG4WbPeizDEkAoAmHhQM):
// primero lo común y al final los perfiles (CamposPrograma.js).
export const PASOS_PROGRAMA = [
  { id: 'puesto', titulo: 'El programa', campos: ['tipo_puesto', 'titulo', 'descripcion'] },
  PASOS_BUSQUEDA[1],
  { id: 'quien', titulo: 'Qué piden todos', campos: [] },
  PASOS_BUSQUEDA[3],
  { id: 'perfiles', titulo: 'Perfiles', campos: ['perfiles', 'carreras_aceptadas'] },
];

export const presetDePesos = (datos) => {
  const actuales = PESO_CAMPOS.map(({ campo }) => parseInt(datos[campo], 10) || 0);
  return PRESETS_PESOS.find((p) => p.pesos.every((v, i) => v === actuales[i])) || null;
};

const autoAjustar = (el) => {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
};

export function Pastillas({ opciones, valor, onElegir, etiqueta, deshabilitada, className = '' }) {
  return (
    <div className={`selector-pastillas ${className}`} role="radiogroup" aria-label={etiqueta}>
      {opciones.map((op) => (
        <button
          key={op.value}
          type="button"
          role="radio"
          aria-checked={valor === op.value}
          className={valor === op.value ? 'activo' : ''}
          disabled={deshabilitada && deshabilitada(op.value)}
          onClick={() => onElegir(op.value)}
        >
          {op.label}
        </button>
      ))}
    </div>
  );
}

// "Excluyente / Suma puntos": reemplaza la casilla "Filtro duro".
export function Excluyente({ nombre, datos, onChange, deshabilitado }) {
  const activo = !!datos[nombre];
  const poner = (v) => onChange({ target: { name: nombre, type: 'checkbox', checked: v, value: v } });
  return (
    <div className="cb-excluyente selector-pastillas" role="radiogroup" aria-label="Si no lo cumple" data-guia="excluyente">
      <button type="button" role="radio" aria-checked={activo} className={activo ? 'activo' : ''} onClick={() => poner(true)} disabled={deshabilitado}>
        Excluyente
      </button>
      <button type="button" role="radio" aria-checked={!activo} className={!activo ? 'activo' : ''} onClick={() => poner(false)} disabled={deshabilitado}>
        Suma puntos
      </button>
    </div>
  );
}

const grupo = (errores, campo, base = 'form-group') => `${base}${errores[campo] ? ' form-group-con-error' : ''}`;
const errorDe = (errores, campo) => (errores[campo] ? <p className="campo-error-texto" role="alert">{errores[campo]}</p> : null);
const set = (onChange, name, value) => onChange({ target: { name, value } });

function SeccionPuesto({ datos, onChange, errores, esPrograma, esPerfil }) {
  const pasantia = esPasantia(datos.tipo_puesto);
  const [min, max] = pasantia ? [HORAS_PASANTIA, HORAS_PASANTIA] : RANGO_HORAS_DIARIAS[datos.tipo_puesto];
  return (
    <>
      <div className="cb-fila cb-fila-titulo">
        <div className={grupo(errores, 'titulo', 'form-group cb-crece')} data-campo="titulo">
          {/* En un programa, el título es el nombre que le pone la empresa y
              que ven los rookees (2026-11-19, decisión de Gonzalo: así sirve
              para pasantías o jóvenes profesionales sin un nombre fijo). */}
          <label htmlFor="cb-titulo">{esPrograma ? 'Nombre del programa' : 'Título'}</label>
          <input
            id="cb-titulo" type="text" name="titulo" value={datos.titulo} onChange={onChange}
            placeholder={esPrograma ? 'Ej: Programa Jóvenes Profesionales 2027' : 'Ej: Pasante de Análisis de Datos'}
          />
          {errorDe(errores, 'titulo')}
        </div>
        {/* Un programa no tiene área: es de cada perfil (Ronda 91). */}
        {!esPrograma && <div className="form-group cb-area">
          <label>Área <span className="cb-opcional">(opcional)</span></label>
          <BuscadorSelect
            opciones={esPerfil ? [AREA_ROTATIVA, ...AREAS_DISPONIBLES] : AREAS_DISPONIBLES}
            valor={datos.area === OTRA_OPCION ? 'Otra' : datos.area}
            onChange={(v) => set(onChange, 'area', v === 'Otra' ? OTRA_OPCION : v)}
            placeholder="Buscá el área"
            opcionExtra="Otra"
            permitirVacio
          />
          {datos.area === OTRA_OPCION && (
            <input type="text" name="area_otra" aria-label="¿Cuál es el área?" value={datos.area_otra} onChange={onChange} placeholder="¿Cuál?" />
          )}
        </div>}
      </div>

      <div className={`cb-fila${errores.tipo_puesto ? ' form-group-con-error' : ''}`} data-campo="tipo_puesto">
        <div className="form-group">
          <label>Tipo de puesto</label>
          <Pastillas opciones={TIPOS_PUESTO} valor={datos.tipo_puesto} onElegir={(v) => set(onChange, 'tipo_puesto', v)} etiqueta="Tipo de puesto" />
        </div>
        <div className="form-group">
          <label>Dirigida a</label>
          <Pastillas
            opciones={DIRIGIDA_A_OPCIONES}
            valor={pasantia ? 'estudiantes' : datos.dirigida_a}
            onElegir={(v) => set(onChange, 'dirigida_a', v)}
            etiqueta="Dirigida a"
            className="selector-pastillas-apilable"
            deshabilitada={(v) => pasantia && v !== 'estudiantes'}
          />
        </div>
        {!pasantia && (
          <div className="form-group cb-horas">
            <label htmlFor="cb-horas">Horas por día</label>
            <input id="cb-horas" type="number" name="horas_diarias" value={datos.horas_diarias} onChange={onChange} min={min} max={max} />
          </div>
        )}
        {errorDe(errores, 'tipo_puesto')}
      </div>
      <p className="cb-aviso">
        <svg className="icon-inline" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></svg>
        {pasantia
          ? 'Por la Ley de Pasantías (26.427): 20 horas semanales, de 2 a 12 meses, y solo estudiantes regulares. Lo completamos por vos.'
          : `Entre ${min} y ${max} horas por día. "Jóvenes profesionales" son quienes se recibieron hace 3 años o menos.`}
      </p>

      <div className={grupo(errores, 'descripcion')} data-campo="descripcion">
        <label htmlFor="cb-descripcion">{esPrograma ? 'Descripción del programa' : esPerfil ? 'Descripción del programa' : 'Descripción'}</label>
        <textarea
          id="cb-descripcion"
          name="descripcion"
          value={datos.descripcion}
          onChange={onChange}
          onInput={(e) => autoAjustar(e.target)}
          ref={autoAjustar}
          className="textarea-autoajustable"
          placeholder={esPrograma ? 'Cómo es el programa, qué van a aprender y qué pasa al terminar.' : 'Qué va a hacer, con quién va a trabajar y qué va a aprender.'}
          rows={4}
        />
        <p className="campo-ayuda">
          {esPrograma
            ? 'Lo que es igual para todos los perfiles. Lo que hace cada uno lo contás en "Perfiles".'
            : esPerfil ? 'Es la de todo el programa: si la cambiás, cambia en todos los perfiles.' : 'Los requisitos van en "A quién buscás".'}
        </p>
        {errorDe(errores, 'descripcion')}
      </div>
      {esPerfil && (
        <div className="form-group">
          <label htmlFor="cb-tareas">Qué va a hacer en este perfil <span className="cb-opcional">(opcional)</span></label>
          <textarea
            id="cb-tareas" name="tareas_perfil" value={datos.tareas_perfil || ''} onChange={onChange}
            onInput={(e) => autoAjustar(e.target)} ref={autoAjustar} className="textarea-autoajustable" rows={3}
          />
        </div>
      )}
    </>
  );
}

function SeccionCondiciones({ datos, onChange, errores, sedes }) {
  const lista = sedes || [];
  const sedeElegida = lista.find((s) => s.provincia === datos.provincia_trabajo && s.localidad === datos.localidad_trabajo);
  const [otraUbicacion, setOtraUbicacion] = useState(lista.length === 0 || (!!datos.provincia_trabajo && !sedeElegida));
  const elegirSede = (s) => {
    set(onChange, 'provincia_trabajo', s.provincia);
    set(onChange, 'localidad_trabajo', s.localidad);
    setOtraUbicacion(false);
  };
  const errorUbicacion = errores.provincia_trabajo || errores.localidad_trabajo;
  return (
    <>
      <fieldset className={`cb-fieldset${errorUbicacion ? ' form-group-con-error' : ''}`} data-campo="provincia_trabajo">
        <legend>¿Dónde es?</legend>
        {lista.length > 0 && (
          <div className="cb-sedes">
            {lista.map((s) => {
              const activa = !otraUbicacion && sedeElegida && sedeElegida.id === s.id;
              return (
                <button key={s.id} type="button" className={`cb-sede${activa ? ' activa' : ''}`} aria-pressed={!!activa} onClick={() => elegirSede(s)}>
                  <span className="cb-radio" aria-hidden="true" />
                  <span>
                    <strong>{s.principal ? 'Sede principal' : unirUbicacion(s.localidad)}</strong>
                    <span>{[s.direccion, unirUbicacion(s.localidad, s.provincia)].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {lista.length > 0 && !otraUbicacion && (
          <p className="campo-ayuda">
            Salen de las sedes de tu perfil.{' '}
            <button type="button" className="link-btn" onClick={() => setOtraUbicacion(true)}>Usar otra ubicación</button>
          </p>
        )}
        {otraUbicacion && (
          <div className="form-row">
            <div className={grupo(errores, 'provincia_trabajo')}>
              <label>Provincia</label>
              <BuscadorSelect
                opciones={PROVINCIAS}
                valor={datos.provincia_trabajo}
                onChange={(v) => set(onChange, 'provincia_trabajo', v)}
                placeholder="Buscá la provincia"
              />
            </div>
            <div className={grupo(errores, 'localidad_trabajo')} data-campo="localidad_trabajo">
              <label htmlFor="cb-localidad">Localidad</label>
              <input id="cb-localidad" type="text" name="localidad_trabajo" value={datos.localidad_trabajo} onChange={onChange} placeholder="Ej: CABA" />
            </div>
          </div>
        )}
        {errorDe(errores, errores.provincia_trabajo ? 'provincia_trabajo' : 'localidad_trabajo')}
      </fieldset>

      <div className="cb-separador" />

      <div className="form-group">
        <label>Modalidad</label>
        <div className="cb-linea">
          <Pastillas opciones={MODALIDADES} valor={datos.modalidad} onElegir={(v) => set(onChange, 'modalidad', v)} etiqueta="Modalidad" />
          {datos.modalidad === 'hibrido' && (
            <div className="cb-esquema">
              <span>Días presencial × remoto</span>
              <Pastillas
                opciones={[{ value: '', label: 'A definir' }, ...ESQUEMAS_HIBRIDOS.map((e) => ({ value: e.value, label: e.value.replace('x', '×') }))]}
                valor={datos.esquema_hibrido || ''}
                onElegir={(v) => set(onChange, 'esquema_hibrido', v)}
                etiqueta="Días presencial y remoto"
              />
            </div>
          )}
        </div>
      </div>

      <div className="form-group">
        <label>Horario</label>
        <Pastillas opciones={FRANJAS} valor={datos.franja_horaria_trabajo} onElegir={(v) => set(onChange, 'franja_horaria_trabajo', v)} etiqueta="Horario" />
        <p className="campo-ayuda">Solo ven la búsqueda los rookees que pueden en esta modalidad y este horario.</p>
      </div>

      <div className="cb-separador" />

      <div data-campo="remuneracion" className={errores.remuneracion ? 'form-group-con-error' : undefined}>
        <CampoRemuneracion datos={datos} onChange={onChange} />
        <p className="campo-ayuda">Es lo primero que lee el rookee en la tarjeta.</p>
        {errorDe(errores, 'remuneracion')}
      </div>

      <div className="form-row">
        <div className="form-group">
          <label htmlFor="cb-duracion">Duración</label>
          <select id="cb-duracion" name="duracion_meses" value={datos.duracion_meses} onChange={onChange}>
            <option value="">{esPasantia(datos.tipo_puesto) ? 'Sin especificar' : 'Por tiempo indeterminado'}</option>
            {opcionesDuracion(datos.tipo_puesto, datos.duracion_meses).map((m) => (
              <option key={m} value={m}>{m} meses</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="cb-inicio">Inicio estimado <span className="cb-opcional">(opcional)</span></label>
          <CampoFecha id="cb-inicio" name="fecha_inicio_estimada" value={datos.fecha_inicio_estimada} onChange={onChange} />
        </div>
      </div>

      <div className="form-group">
        <label htmlFor="cb-beneficios">Beneficios <span className="cb-opcional">(opcional)</span></label>
        <textarea
          id="cb-beneficios"
          name="beneficios"
          value={datos.beneficios}
          onChange={onChange}
          onInput={(e) => autoAjustar(e.target)}
          ref={autoAjustar}
          className="textarea-autoajustable"
          placeholder="Horario flexible, viáticos, obra social..."
          rows={2}
        />
      </div>
    </>
  );
}

// Requisitos académicos: se muestran los que tienen valor y los que se
// agregaron con "+"; sacar uno lo vacía y le apaga el "Excluyente".
const REQUISITOS = [
  { id: 'porcentaje', nombre: 'Materias aprobadas', campos: ['porcentaje_minimo_materias'], flag: 'filtro_duro_porcentaje_minimo' },
  { id: 'promedio', nombre: 'Promedio mínimo', campos: ['promedio_minimo'], flag: 'filtro_duro_promedio_minimo' },
  { id: 'anio', nombre: 'Año de carrera', campos: ['anio_carrera_minimo'], flag: 'filtro_duro_anio_carrera_minimo' },
  { id: 'egreso', nombre: 'Fecha de egreso', campos: ['fecha_egreso_tipo', 'fecha_egreso_referencia'], flag: 'filtro_duro_fecha_egreso' },
];

function ControlRequisito({ req, datos, onChange }) {
  if (req.id === 'porcentaje') {
    return (
      <select name="porcentaje_minimo_materias" value={datos.porcentaje_minimo_materias} onChange={onChange} aria-label="Porcentaje mínimo de materias aprobadas">
        <option value="">Elegí</option>
        {PORCENTAJES.map((p) => <option key={p} value={p}>{p}% o más</option>)}
      </select>
    );
  }
  if (req.id === 'promedio') {
    return <input type="number" name="promedio_minimo" value={datos.promedio_minimo} onChange={onChange} min="0" max="10" step="0.1" placeholder="Ej: 7" aria-label="Promedio mínimo" />;
  }
  if (req.id === 'anio') {
    return <input type="number" name="anio_carrera_minimo" value={datos.anio_carrera_minimo} onChange={onChange} min="1" max="10" placeholder="Ej: 3" aria-label="Año de carrera mínimo" />;
  }
  return (
    <div className="cb-egreso">
      <select name="fecha_egreso_tipo" value={datos.fecha_egreso_tipo} onChange={onChange} aria-label="Antes o después de">
        <option value="">Elegí</option>
        <option value="anterior">Antes del</option>
        <option value="posterior">Después del</option>
      </select>
      <CampoFecha name="fecha_egreso_referencia" value={datos.fecha_egreso_referencia} onChange={onChange} aria-label="Fecha de referencia" />
    </div>
  );
}

function SeccionQuien({ datos, onChange, onCarrerasChange, onUniversidadesChange, errores, esPrograma }) {
  const tieneValor = (req) => req.campos.some((c) => datos[c] !== '' && datos[c] != null);
  const [agregados, setAgregados] = useState([]);
  const [elegirUniversidades, setElegirUniversidades] = useState((datos.universidades_aceptadas || []).length > 0);
  const visibles = REQUISITOS.filter((r) => tieneValor(r) || agregados.includes(r.id));
  const ocultos = REQUISITOS.filter((r) => !visibles.includes(r));
  const quitar = (req) => {
    req.campos.forEach((c) => set(onChange, c, ''));
    onChange({ target: { name: req.flag, type: 'checkbox', checked: false, value: false } });
    setAgregados((a) => a.filter((x) => x !== req.id));
  };
  return (
    <>
      {esPrograma && (
        <p className="prg-nota-todos">
          <strong>Vale para todos los perfiles.</strong> Si un perfil pide otra cosa, lo cambiás en ese perfil.
          Las carreras van en cada perfil.
        </p>
      )}
      {!esPrograma && <div className={grupo(errores, 'carreras_aceptadas')} data-campo="carreras_aceptadas">
        <label>Carreras</label>
        <BuscadorMultiSelect opciones={CARRERAS_DISPONIBLES} valores={datos.carreras_aceptadas} onChange={onCarrerasChange} placeholder="Buscá y agregá carreras" />
        <p className="campo-ayuda">Siempre excluyente: solo ves rookees de estas carreras.</p>
        {errorDe(errores, 'carreras_aceptadas')}
      </div>}

      <div className="form-group">
        <label>Universidades</label>
        <Pastillas
          opciones={[{ value: 'todas', label: 'Todas' }, { value: 'elegir', label: 'Elegir algunas' }]}
          valor={elegirUniversidades ? 'elegir' : 'todas'}
          onElegir={(v) => {
            setElegirUniversidades(v === 'elegir');
            if (v === 'todas') onUniversidadesChange([]);
          }}
          etiqueta="Universidades"
        />
        {elegirUniversidades && (
          <BuscadorMultiSelect opciones={UNIVERSIDADES_DISPONIBLES} valores={datos.universidades_aceptadas} onChange={onUniversidadesChange} placeholder="Buscá y agregá universidades" />
        )}
      </div>

      <div className="cb-separador" />

      <div className="form-group">
        <label>Requisitos académicos <span className="cb-opcional">(opcionales)</span></label>
        {visibles.length > 0 && (
          <div className="cb-requisitos">
            {visibles.map((req) => (
              <div key={req.id} className="cb-requisito">
                <span className="cb-requisito-nombre">{req.nombre}</span>
                <div className="cb-requisito-valor"><ControlRequisito req={req} datos={datos} onChange={onChange} /></div>
                <Excluyente
                  nombre={req.flag}
                  datos={datos}
                  onChange={onChange}
                  deshabilitado={req.id === 'egreso' && !(datos.fecha_egreso_tipo && datos.fecha_egreso_referencia)}
                />
                <button type="button" className="cb-quitar" aria-label={`Quitar ${req.nombre.toLowerCase()}`} onClick={() => quitar(req)}>×</button>
              </div>
            ))}
          </div>
        )}
        {visibles.length > 0 && (
          <p className="campo-ayuda"><strong>Excluyente:</strong> quien no lo cumple no ve la búsqueda. <strong>Suma puntos:</strong> la ve y puede aplicar, con menos puntaje.</p>
        )}
        {ocultos.length > 0 && (
          <div className="cb-agregar">
            {ocultos.map((req) => (
              <button key={req.id} type="button" className="cb-mas" onClick={() => setAgregados((a) => [...a, req.id])}>+ {req.nombre}</button>
            ))}
          </div>
        )}
      </div>

      <div className="cb-separador" />

      <div className="form-group">
        <label htmlFor="cb-perfil">{esPrograma ? 'Qué tienen en común los rookees que buscás' : 'Cómo es el rookee que buscás'} <span className="cb-opcional">(opcional)</span></label>
        <textarea
          id="cb-perfil"
          name="prompt_perfil_buscado"
          value={datos.prompt_perfil_buscado}
          onChange={onChange}
          onInput={(e) => autoAjustar(e.target)}
          ref={autoAjustar}
          className="textarea-autoajustable"
          placeholder="Curioso, con ganas de aprender herramientas nuevas, que haya hecho algún proyecto propio..."
          rows={3}
        />
        <p className="campo-ayuda">
          {esPrograma
            ? 'Se suma a lo que pongas en cada perfil para calcular la matcheabilidad. El rookee también lo lee.'
            : 'Se usa para calcular la matcheabilidad. El rookee también lo lee.'}
        </p>
      </div>

      <div className="form-group">
        <label>Experiencia laboral previa</label>
        <Pastillas opciones={EXPERIENCIA} valor={datos.experiencia_laboral_deseada_modo} onElegir={(v) => set(onChange, 'experiencia_laboral_deseada_modo', v)} etiqueta="Experiencia laboral previa" />
        {datos.experiencia_laboral_deseada_modo === 'si' && (
          <textarea
            name="experiencia_laboral_deseada_detalle"
            aria-label="¿Qué tipo de experiencia buscás?"
            value={datos.experiencia_laboral_deseada_detalle}
            onChange={onChange}
            onInput={(e) => autoAjustar(e.target)}
            ref={autoAjustar}
            className="textarea-autoajustable"
            placeholder="¿Qué tipo de experiencia? Ej: alguna pasantía o trabajo relacionado con datos."
            rows={2}
          />
        )}
      </div>

      <div className="form-group">
        <label htmlFor="cb-habilidades">Habilidades que suman <span className="cb-opcional">(opcional)</span></label>
        <input id="cb-habilidades" type="text" name="habilidades_deseadas" value={datos.habilidades_deseadas} onChange={onChange} placeholder="Ej: SQL, Excel, Python" />
      </div>
    </>
  );
}

function SeccionOrden({ datos, onChange, errores, esPremium, onVerPlan, esPrograma }) {
  const preset = presetDePesos(datos);
  const [personalizar, setPersonalizar] = useState(!preset);
  const suma = sumaPesos(datos);
  const aplicarPreset = (p) => {
    PESO_CAMPOS.forEach(({ campo }, i) => set(onChange, campo, p.pesos[i]));
    setPersonalizar(false);
  };
  return (
    <>
      {esPrograma && <p className="prg-nota-todos"><strong>Vale para todos los perfiles.</strong></p>}
      {!esPremium && (
        <p className="bloque-premium-etiqueta">
          <svg className="icon-inline" aria-hidden="true"><use href="#i-lock" /></svg>
          <span>
            En una búsqueda gratis los rookees se ordenan por cuándo aplicaron.{' '}
            {onVerPlan && <button type="button" className="link-btn" onClick={onVerPlan}>Ver la búsqueda paga</button>}
          </span>
        </p>
      )}
      <div className={esPremium ? 'cb-orden' : 'cb-orden bloque-premium-bloqueado'} aria-disabled={!esPremium || undefined} data-campo="pesos">
        <div className="cb-presets" data-guia="pesos-presets">
          {PRESETS_PESOS.map((p) => {
            const activo = !personalizar && preset && preset.id === p.id;
            return (
              <button key={p.id} type="button" className={`cb-preset${activo ? ' activo' : ''}`} aria-pressed={!!activo} onClick={() => aplicarPreset(p)} disabled={!esPremium}>
                <strong>{p.nombre}</strong>
                <span>{p.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="cb-barra" role="img" aria-label={PESO_CAMPOS.map(({ campo, label }) => `${label} ${datos[campo]}`).join(', ')}>
          {PESO_CAMPOS.map(({ campo }, i) => (
            <span key={campo} style={{ flexGrow: parseInt(datos[campo], 10) || 0, background: COLORES_PESOS[i] }} />
          ))}
        </div>
        <div className="cb-leyenda">
          {PESO_CAMPOS.map(({ campo, label }, i) => (
            <span key={campo}><i style={{ background: COLORES_PESOS[i] }} />{label} <strong>{datos[campo]}</strong></span>
          ))}
        </div>

        {!personalizar ? (
          <button type="button" className="link-btn cb-personalizar" onClick={() => setPersonalizar(true)} disabled={!esPremium}>Personalizar los pesos</button>
        ) : (
          <div className="cb-sliders">
            {PESO_CAMPOS.map(({ campo, label }) => (
              <label key={campo} className="cb-slider">
                <span>{label}</span>
                <input type="range" name={campo} min="0" max="100" step="5" value={datos[campo]} onChange={onChange} disabled={!esPremium} />
                <strong>{datos[campo]}</strong>
              </label>
            ))}
            <p className={`cb-suma${suma === PESO_TOTAL_OBJETIVO ? ' ok' : ''}`}>
              {suma === PESO_TOTAL_OBJETIVO ? 'Suman 100. Listo.' : `Suman ${suma}: tienen que sumar 100.`}
            </p>
          </div>
        )}
        {errorDe(errores, 'pesos')}
      </div>

      <div className="cb-separador" />

      <div className="form-group">
        <label>Carta de presentación</label>
        <Pastillas opciones={CARTA_PRESENTACION_OPCIONES} valor={datos.carta_presentacion_modo} onElegir={(v) => set(onChange, 'carta_presentacion_modo', v)} etiqueta="Carta de presentación" />
        <p className="campo-ayuda">Si es obligatoria, el rookee no puede aplicar sin escribirla.</p>
      </div>

      <div className={grupo(errores, 'preguntas_aplicar')} data-campo="preguntas_aplicar">
        <label>Preguntas al aplicar</label>
        <p className="campo-ayuda">
          Hasta 3 preguntas. Si no responde lo que esperás, aplica igual y lo ves marcado; nunca ve qué esperabas.
        </p>
        <EditorPreguntas preguntas={datos.preguntas_aplicar} onChange={(v) => set(onChange, 'preguntas_aplicar', v)} />
        {errorDe(errores, 'preguntas_aplicar')}
      </div>
    </>
  );
}

const SECCIONES = { puesto: SeccionPuesto, condiciones: SeccionCondiciones, quien: SeccionQuien, orden: SeccionOrden };

// `seccion`: una de PASOS_BUSQUEDA, o "todas" (edición: las cuatro con su título).
export default function CamposBusqueda({ seccion = 'todas', ...props }) {
  const errores = props.errores || {};
  if (seccion !== 'todas') {
    const Seccion = SECCIONES[seccion];
    return <div className="campos-busqueda"><Seccion {...props} errores={errores} /></div>;
  }
  return (
    <div className="campos-busqueda">
      {PASOS_BUSQUEDA.map((paso, i) => {
        const Seccion = SECCIONES[paso.id];
        return (
          <section key={paso.id} className="cb-seccion" data-paso={paso.id}>
            <h3 className="cb-seccion-titulo">{i + 1}. {paso.titulo}</h3>
            <Seccion {...props} errores={errores} />
          </section>
        );
      })}
    </div>
  );
}
