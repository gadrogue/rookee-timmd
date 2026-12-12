import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import BloqueoPremium from './BloqueoPremium';
import Cargando from './Cargando';
import { API_URL } from './config';
import ResumenEntradas from './ResumenEntradas';
import { formatFechaDMA } from './formatoFecha';
import { formatRemuneracion, remuneracionMaximaPosible } from './remuneracion';
import { unirUbicacion } from './ubicacion';
import './NotasCandidato.css';
import './ComparadorRookees.css';
import { ERROR_CONEXION } from './textos';

// Comparador de rookees de una oferta (2026-11-05, solo premium). Se abre desde
// la preselección y desde la lista general de la búsqueda. Muestra datos y lo
// que anotó la empresa: la IA no opina a propósito (decisión de Gonzalo, por
// riesgo legal), así que el análisis de puntos a favor y en contra sale solo
// de las notas.

export const COMPARAR_MAXIMO = 4;

// Si con lo elegido se puede comparar y, si no, qué le falta. Con plan
// tradicional el botón queda habilitado y lleva al cartel de premium.
export function estadoComparar(elegidos, esPremium) {
  if (!esPremium) return { puede: true, aviso: '' };
  const cantidad = elegidos.length;
  if (elegidos.some((c) => c.plan_premium === false)) {
    return { puede: false, aviso: 'Elegiste un rookee cuya facultad limitó el acceso de tu empresa: no se puede comparar.' };
  }
  if (cantidad < 2 || cantidad > COMPARAR_MAXIMO) {
    return { puede: false, aviso: cantidad > 0 ? `Para comparar, elegí de 2 a ${COMPARAR_MAXIMO}.` : '' };
  }
  return { puede: true, aviso: '' };
}

// Pantalla de plan tradicional al tocar "Comparar".
export function ComparadorBloqueado({ textoVolver, onVolver, onVerPlan }) {
  return (
    <div className="carpeta-detalle-section">
      <button type="button" className="volver-btn" onClick={onVolver}>
        <svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>{textoVolver}
      </button>
      <div className="comparador-bloqueo">
        <BloqueoPremium
          titulo="Compará rookees en una búsqueda paga"
          texto="Poné a tus rookees uno al lado del otro, con su matcheabilidad, sus datos y tus notas."
          onVerPlan={onVerPlan}
          alto={480}
        >
          <ComparadorDemo />
        </BloqueoPremium>
      </div>
    </div>
  );
}

const MODALIDADES = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' };
const FRANJAS = { MANANA: 'Mañana', TARDE: 'Tarde', NOCHE: 'Noche', FLEXIBLE: 'Flexible' };
const pesos = (n) => `$${Number(n).toLocaleString('es-AR')}`;
const lista = (valores, nombres) => (valores?.length ? valores.map((v) => nombres[v] || v).join(', ') : '—');

function Barra({ valor }) {
  if (valor == null) return <span>—</span>;
  return (
    <>
      <strong>{valor}</strong>
      <div className="comparador-barra" aria-hidden="true"><div style={{ width: `${Math.max(0, Math.min(100, valor))}%` }} /></div>
    </>
  );
}

function Pretension({ rookee, oferta }) {
  if (!rookee.pretension_salarial) return <span>A convenir</span>;
  const pretension = Number(rookee.pretension_salarial);
  const maximo = remuneracionMaximaPosible(oferta);
  let comparacion = null;
  if (maximo != null) {
    comparacion = pretension <= maximo
      ? <span className="comparador-dato-favor">Dentro de lo que ofrecés</span>
      : <span className="comparador-dato-contra">{pesos(pretension - maximo)} más de lo que ofrecés</span>;
  }
  return <>{pesos(pretension)} / mes{comparacion && <><br />{comparacion}</>}</>;
}

function NotasCelda({ notas, tipo, vacio }) {
  const delTipo = notas.filter((n) => n.tipo === tipo);
  if (!delTipo.length) return <p className="comparador-vacio">{vacio}</p>;
  return delTipo.map((n) => (
    <div key={n.id} className={`comparador-nota comparador-nota-${tipo}`}>
      {n.cita && <p className="comparador-nota-cita">“{n.cita}”</p>}
      <p>{n.texto}</p>
    </div>
  ));
}

const condicion = (r) => (r.situacion === 'graduado'
  ? `Profesional${r.fecha_egreso_estimada ? ` · egreso ${formatFechaDMA(r.fecha_egreso_estimada)}` : ''}`
  : `Estudiante${r.porcentaje_materias_aprobadas != null ? ` · ${r.porcentaje_materias_aprobadas}% de materias` : ''}`);

const experiencia = (r) => {
  const entradas = r.experiencias_laborales || [];
  if (!entradas.length) return 'Sin experiencia laboral';
  return entradas.map((e) => `${e.puesto} (${e.empresa})`).join(', ');
};

// Filas de datos. `clave` es lo que se compara para "Solo diferencias".
function armarFilas(rookees, oferta) {
  const criterios = [];
  rookees.forEach((r) => (r.matcheabilidad_detalle || []).forEach((d) => {
    if (!criterios.some((c) => c.clave === d.clave)) criterios.push({ clave: d.clave, nombre: d.nombre });
  }));
  const puntaje = (r, clave) => (r.matcheabilidad_detalle || []).find((d) => d.clave === clave)?.score ?? null;
  return [
    {
      grupo: 'Matcheabilidad',
      filas: [
        { nombre: 'Total', clave: (r) => r.matcheabilidad, celda: (r) => <Barra valor={r.matcheabilidad} /> },
        ...criterios.map((c) => ({
          nombre: c.nombre, clave: (r) => puntaje(r, c.clave), celda: (r) => <Barra valor={puntaje(r, c.clave)} />,
        })),
      ],
    },
    {
      grupo: 'Datos del rookee',
      filas: [
        { nombre: 'Carrera', clave: (r) => `${r.carrera}|${r.universidad}`, celda: (r) => [r.carrera, r.universidad].filter(Boolean).join(' · ') || '—' },
        { nombre: 'Condición', clave: condicion, celda: condicion },
        { nombre: 'Promedio', clave: (r) => r.promedio, celda: (r) => r.promedio ?? '—' },
        { nombre: 'Experiencia', clave: experiencia, celda: experiencia },
        {
          nombre: 'Habilidades',
          clave: (r) => (r.habilidades_lista || []).map((h) => h.habilidad).sort().join('|'),
          celda: (r) => <ResumenEntradas entradas={r.habilidades_lista} tipo="habilidad" />,
        },
        {
          nombre: 'Idiomas',
          clave: (r) => (r.idiomas_lista || []).map((i) => `${i.idioma}:${i.nivel}`).sort().join('|'),
          celda: (r) => <ResumenEntradas entradas={r.idiomas_lista} tipo="idioma" />,
        },
        { nombre: 'Pretensión salarial', clave: (r) => r.pretension_salarial, celda: (r) => <Pretension rookee={r} oferta={oferta} /> },
        { nombre: 'Modalidad', clave: (r) => lista(r.modalidades_disponibles, MODALIDADES), celda: (r) => lista(r.modalidades_disponibles, MODALIDADES) },
        { nombre: 'Franja horaria', clave: (r) => lista(r.franjas_disponibles, FRANJAS), celda: (r) => lista(r.franjas_disponibles, FRANJAS) },
        { nombre: 'Ubicación', clave: (r) => unirUbicacion(r.localidad, r.provincia), celda: (r) => unirUbicacion(r.localidad, r.provincia) || '—' },
        { nombre: 'Disponible desde', clave: (r) => r.disponible_desde, celda: (r) => formatFechaDMA(r.disponible_desde) || '—' },
      ],
    },
  ];
}

const sonIguales = (fila, rookees) => new Set(rookees.map((r) => String(fila.clave(r) ?? ''))).size === 1;

// `ids`: rookees a comparar, en orden. `candidatos`: de dónde sale "Sumar
// otro". `onCambiarIds(ids)` y `onVolver` los maneja la pantalla que lo abre
// (viven en la URL).
export default function ComparadorRookees({ ofertaId, ids, candidatos, textoVolver, onCambiarIds, onVolver }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [soloDiferencias, setSoloDiferencias] = useState(false);
  const idsTexto = ids.join(',');

  // Se llega desde una lista que puede estar scrolleada: la tabla arranca arriba.
  const raizRef = useRef(null);
  useEffect(() => {
    raizRef.current?.closest('.panel-main-area')?.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    let cancelado = false;
    setError('');
    const token = localStorage.getItem('token');
    fetch(`${API_URL}/empresas/ofertas/${ofertaId}/comparar?alumnos=${idsTexto}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelado) return;
        if (res.ok) setDatos(data);
        else setError(typeof data?.detail === 'string' ? data.detail : 'No se pudo armar la comparación.');
      })
      .catch(() => { if (!cancelado) setError(ERROR_CONEXION); });
    return () => { cancelado = true; };
  }, [ofertaId, idsTexto]);

  const grupos = useMemo(() => (datos ? armarFilas(datos.rookees, datos.oferta) : []), [datos]);
  const volver = (
    <button type="button" className="volver-btn" onClick={onVolver}>
      <svg className="icon-inline" aria-hidden="true"><use href="#i-arrow-left" /></svg>{textoVolver}
    </button>
  );

  if (error) return <div className="carpeta-detalle-section" ref={raizRef}>{volver}<p className="error-message">{error}</p></div>;
  if (!datos) return <div className="carpeta-detalle-section" ref={raizRef}>{volver}<Cargando texto="Armando la comparación" /></div>;

  const { oferta, rookees } = datos;
  const disponibles = candidatos.filter((c) => !ids.includes(c.alumno_id) && c.plan_premium !== false);

  return (
    <div className="carpeta-detalle-section comparador" ref={raizRef}>
      {volver}
      <div className="comparador-encabezado">
        <div>
          <h3 className="detalle-seccion-titulo">Comparar rookees</h3>
          <p className="comparador-oferta">{oferta.titulo} · {formatRemuneracion(oferta)}</p>
        </div>
        <label className="comparador-diferencias">
          <input type="checkbox" checked={soloDiferencias} onChange={(e) => setSoloDiferencias(e.target.checked)} />
          Solo diferencias
        </label>
      </div>

      <div className="comparador-tabla-caja" tabIndex={0} role="region" aria-label="Tabla comparativa">
        <table className="comparador-tabla">
          <thead>
            <tr>
              <th scope="col" className="comparador-col-fila">
                <span className="comparador-cuenta">{rookees.length} de {COMPARAR_MAXIMO} rookees</span>
                {ids.length < COMPARAR_MAXIMO && disponibles.length > 0 && (
                  <select
                    className="comparador-sumar"
                    value=""
                    aria-label="Sumar otro rookee"
                    onChange={(e) => onCambiarIds([...ids, Number(e.target.value)])}
                  >
                    <option value="" disabled>+ Sumar otro</option>
                    {disponibles.map((c) => <option key={c.alumno_id} value={c.alumno_id}>{c.nombre} {c.apellido}</option>)}
                  </select>
                )}
              </th>
              {rookees.map((r) => (
                <th scope="col" key={r.alumno_id}>
                  <div className="comparador-rookee">
                    <div className="comparador-avatar">
                      {r.foto_url ? <img src={`${API_URL}${r.foto_url}`} alt="" /> : <span>{`${r.nombre?.[0] || ''}${r.apellido?.[0] || ''}`.toUpperCase()}</span>}
                    </div>
                    <div>
                      <div className="comparador-nombre">{r.nombre} {r.apellido}</div>
                      <Link className="link-btn" to={`/panel-empresa/ofertas/${ofertaId}/candidatos/${r.alumno_id}`}>Ver perfil</Link>
                      {ids.length > 2 && (
                        <button type="button" className="link-btn comparador-quitar" onClick={() => onCambiarIds(ids.filter((id) => id !== r.alumno_id))}>Quitar</button>
                      )}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="comparador-grupo"><th scope="colgroup" colSpan={rookees.length + 1}>Tus notas</th></tr>
            <tr>
              <th scope="row">A favor</th>
              {rookees.map((r) => <td key={r.alumno_id}><NotasCelda notas={r.notas} tipo="favor" vacio="Sin notas a favor" /></td>)}
            </tr>
            <tr>
              <th scope="row">En contra</th>
              {rookees.map((r) => <td key={r.alumno_id}><NotasCelda notas={r.notas} tipo="contra" vacio="Sin notas en contra" /></td>)}
            </tr>
            <tr>
              <th scope="row">Otras notas</th>
              {rookees.map((r) => <td key={r.alumno_id}><NotasCelda notas={r.notas} tipo="neutro" vacio="Sin otras notas" /></td>)}
            </tr>
            {grupos.map((g) => {
              const filas = soloDiferencias ? g.filas.filter((f) => !sonIguales(f, rookees)) : g.filas;
              if (!filas.length) return null;
              return (
                <React.Fragment key={g.grupo}>
                  <tr className="comparador-grupo"><th scope="colgroup" colSpan={rookees.length + 1}>{g.grupo}</th></tr>
                  {filas.map((f) => (
                    <tr key={f.nombre}>
                      <th scope="row">{f.nombre}</th>
                      {rookees.map((r) => <td key={r.alumno_id}>{f.celda(r)}</td>)}
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Tabla de muestra detrás del cartel de premium (nunca datos reales).
export function ComparadorDemo() {
  const filas = [
    ['A favor', 'Experiencia en el área', 'Muy claro al explicar', 'Proyectos publicados'],
    ['En contra', 'Inglés a mejorar', '—', 'Pretensión alta'],
    ['Matcheabilidad', '82', '76', '71'],
    ['Carrera', 'Ing. Industrial', 'Lic. en Economía', 'Ing. Informática'],
    ['Promedio', '8,4', '9,0', '7,1'],
    ['Experiencia', '10 meses', 'Sin experiencia', '1 año y 4 meses'],
    ['Idiomas', 'Inglés intermedio', 'Inglés avanzado', 'Inglés avanzado'],
    ['Pretensión salarial', '$550.000', 'A convenir', '$800.000'],
  ];
  return (
    <table className="comparador-tabla">
      <thead><tr><th scope="col" className="comparador-col-fila"> </th><th scope="col">Rookee A</th><th scope="col">Rookee B</th><th scope="col">Rookee C</th></tr></thead>
      <tbody>
        {filas.map(([nombre, ...celdas]) => (
          <tr key={nombre}><th scope="row">{nombre}</th>{celdas.map((c) => <td key={`${nombre}-${c}`}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}
