import React, { useRef, useState } from 'react';
import { useContadorCompatibles } from './contadorCompatibles';
import Guia from './Guia';
import ModalConfirmacion from './ModalConfirmacion';
import CamposPrograma, { etiquetaPrograma, vacantesPrograma, diferenciasPerfil, CompatiblesPerfil } from './CamposPrograma';
import CamposBusqueda, { PASOS_BUSQUEDA, PASOS_PROGRAMA, presetDePesos, CARTA_PRESENTACION_OPCIONES } from './CamposBusqueda';
import TarjetaOferta from './TarjetaOferta';
import VistaPreviaBusqueda from './VistaPreviaBusqueda';
import { API_URL } from './config';
import { formatRemuneracion } from './remuneracion';
import { formatTipoYHoras, formatModalidadOferta, formatHorasCorto, formatModalidadCorta } from './tipoPuesto';
import { unirUbicacion } from './ubicacion';
import { formatFechaDMA } from './formatoFecha';
import './CamposBusqueda.css';
import { unirQuitados } from './busquedaParecida';

// "Nueva Búsqueda" en pasos (2026-11-11, boceto aprobado
// https://claude.ai/artifact/2jhuBXrL2KH59n99wLXxri): El puesto /
// Condiciones / A quién buscás / Cómo ordenamos / Revisar y publicar, con la
// tarjeta que ve el rookee armándose al costado y el contador de rookees
// compatibles (POST /empresas/ofertas/compatibles). El estado del formulario,
// el borrador y la publicación siguen en PanelEmpresa.js.

// Requisitos que excluyen siempre (la disponibilidad del rookee): no se pueden
// pasar a "Suma puntos". Mismas etiquetas que CRITERIOS_FILTRO_DURO de matching.py.
const DISPONIBILIDAD = ['franja horaria', 'modalidad de trabajo'];

function Contador({ estado, hayCarreras }) {
  if (!hayCarreras) {
    return <div className="cnb-contador" data-guia="nueva-contador">Elegí las carreras en "A quién buscás" y te decimos cuántos rookees la verían.</div>;
  }
  const d = estado.datos;
  if (!d) return <div className="cnb-contador" data-guia="nueva-contador">{estado.cargando ? 'Contando rookees compatibles…' : 'No pudimos contar los rookees compatibles.'}</div>;
  const recorte = d.recortes && d.recortes[0];
  return (
    <div className="cnb-contador" aria-live="polite" data-guia="nueva-contador">
      <strong className="cnb-contador-numero">Rookees compatibles: {d.total}</strong>
      {recorte ? (
        <>
          <span>Lo que más recorta: <strong>{recorte.criterio}</strong> (excluyente).</span>
          {DISPONIBILIDAD.includes(recorte.criterio)
            ? <span>Son rookees que no pueden en esa modalidad o ese horario.</span>
            : <span>Si lo pasás a "Suma puntos", lo van a ver y van a poder aplicar.</span>}
        </>
      ) : (
        <span>Son los que hoy ven la búsqueda con lo que cargaste.</span>
      )}
    </div>
  );
}

export default function CrearBusqueda({
  datos, onChange, onCarrerasChange, onUniversidadesChange, validar, armarPayload,
  empresa, esPremium, onVerPlan, onPublicar, onCancelar, loading, error, encabezadoPlan,
  borradorRecuperado, parecidaDe, onDescartarBorrador, hayBorrador,
  programa, onPrograma,
}) {
  // Programa de pasantías (Ronda 89): el paso "A quién buscás" son los
  // perfiles y sus requisitos (CamposPrograma.js); el resto es igual.
  const esPrograma = !!programa;
  // Un programa tiene un paso más: los perfiles, al final (Ronda 91).
  const PASOS = esPrograma ? PASOS_PROGRAMA : PASOS_BUSQUEDA;
  const PASO_REVISAR = PASOS.length;
  const [paso, setPaso] = useState(0);
  // "Empezar de cero" borra el borrador: se pregunta antes (2026-11-23).
  const [confirmarCero, setConfirmarCero] = useState(false);
  const [intentados, setIntentados] = useState({});
  const [verDetalle, setVerDetalle] = useState(false);
  const arriba = useRef(null);

  const errores = validar(datos);
  const erroresDePaso = (i) => Object.keys(errores).filter((c) => PASOS[i].campos.includes(c));
  const erroresVisibles = {};
  Object.keys(errores).forEach((c) => {
    const i = PASOS.findIndex((p) => p.campos.includes(c));
    if (intentados[i]) erroresVisibles[c] = errores[c];
  });

  const payload = armarPayload(datos);
  const contador = useContadorCompatibles(payload);

  const irA = (i) => {
    setPaso(i);
    requestAnimationFrame(() => arriba.current && arriba.current.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const siguiente = () => {
    if (erroresDePaso(paso).length > 0) {
      setIntentados((t) => ({ ...t, [paso]: true }));
      requestAnimationFrame(() => {
        const g = document.querySelector(`.cnb-formulario [data-campo="${erroresDePaso(paso)[0]}"]`);
        if (g) g.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }
    irA(paso + 1);
  };

  const publicar = () => {
    const conError = PASOS.findIndex((_, i) => erroresDePaso(i).length > 0);
    if (conError !== -1) {
      setIntentados(Object.fromEntries(PASOS.map((_, i) => [i, true])));
      irA(conError);
      return;
    }
    onPublicar();
  };

  const nombre = empresa?.nombre_comercial || empresa?.razon_social || 'Tu empresa';
  const logo = empresa?.logo_url
    ? <img src={`${API_URL}${empresa.logo_url}`} alt="" className="oferta-empresa-logo" />
    : <span className="oferta-empresa-logo-placeholder" aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>;
  const ubicacion = unirUbicacion(datos.localidad_trabajo, datos.provincia_trabajo);

  const tarjeta = (
    <TarjetaOferta
      titulo={datos.titulo || (esPrograma ? 'Nombre del programa' : 'Título de la búsqueda')}
      nombreEmpresa={nombre}
      logo={logo}
      destacado={formatRemuneracion(payload)}
      datos={[esPrograma && etiquetaPrograma(programa), formatHorasCorto(payload), formatModalidadCorta(payload), ubicacion].filter(Boolean)}
      descripcion={datos.descripcion || 'Acá va la descripción del puesto.'}
      acciones={(
        <>
          <button type="button" className="btn-secundario-outline btn-chico" disabled>No me interesa</button>
          <button type="button" className="btn-primario btn-chico" disabled>Aplicar</button>
        </>
      )}
    />
  );

  const preset = presetDePesos(datos);
  const excluyentes = [
    'modalidad',
    'horario',
    datos.filtro_duro_porcentaje_minimo && datos.porcentaje_minimo_materias !== '' && `${datos.porcentaje_minimo_materias}% de materias`,
    datos.filtro_duro_promedio_minimo && datos.promedio_minimo !== '' && `promedio ${datos.promedio_minimo}`,
    datos.filtro_duro_anio_carrera_minimo && datos.anio_carrera_minimo !== '' && `${datos.anio_carrera_minimo}° año`,
    datos.filtro_duro_fecha_egreso && 'fecha de egreso',
  ].filter(Boolean);
  const universidadesTexto = datos.universidades_aceptadas.length ? `${datos.universidades_aceptadas.length} universidades` : 'todas las universidades';
  const excluyentesTexto = excluyentes.length ? `excluyente: ${excluyentes.join(', ')}` : 'sin requisitos excluyentes';
  const ordenTexto = [
    esPremium ? (preset ? preset.nombre : 'Pesos personalizados') : 'Por cuándo aplicaron',
    `carta: ${(CARTA_PRESENTACION_OPCIONES.find((o) => o.value === datos.carta_presentacion_modo) || {}).label?.toLowerCase() || 'no pedir'}`,
  ];
  const filasRevision = [
    { paso: 0, etiqueta: esPrograma ? 'El programa' : 'El puesto', valor: [datos.titulo, formatTipoYHoras(payload)].filter(Boolean).join(' · ') },
    { paso: 1, etiqueta: 'Condiciones', valor: [formatRemuneracion(payload), formatModalidadOferta(payload), ubicacion].filter(Boolean).join(' · ') },
    esPrograma
      ? { paso: 2, etiqueta: 'Qué piden todos', valor: [universidadesTexto, excluyentesTexto].join(' · ') }
      : {
        paso: 2,
        etiqueta: 'A quién buscás',
        valor: [
          `${datos.carreras_aceptadas.length} carrera${datos.carreras_aceptadas.length === 1 ? '' : 's'}`,
          universidadesTexto, excluyentesTexto,
        ].join(' · '),
      },
    {
      paso: 3,
      etiqueta: 'Cómo ordenamos',
      valor: (esPrograma ? [`${ordenTexto[0]}, para todos los perfiles`, ordenTexto[1]] : ordenTexto).join(' · '),
    },
  ];
  // Cuántas búsquedas compradas usa el programa (una por perfil).
  const estadoPlan = empresa?.estado_plan || {};
  const usoBusquedas = esPrograma && !estadoPlan.premium_manual ? (() => {
    const n = programa.perfiles.length;
    const hay = estadoPlan.creditos || 0;
    const usa = `Usa ${n === 1 ? '1 de tus búsquedas compradas' : `${n} de tus búsquedas compradas, una por perfil`}.`;
    if (hay >= n) return `${usa} Te ${hay - n === 1 ? 'queda 1' : `quedan ${hay - n}`}.`;
    const faltan = n - hay;
    return `${usa} Te ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}: ${faltan === 1 ? 'se pide' : 'se piden'} como búsqueda${faltan === 1 ? '' : 's'} suelta${faltan === 1 ? '' : 's'} y el programa se publica cuando se activa${faltan === 1 ? '' : 'n'}.`;
  })() : null;

  const pasosLista = [...PASOS.map((p) => p.titulo), 'Revisar y publicar'];

  return (
    <div className="form-section crear-busqueda" ref={arriba}>
      <div className="section-header">
        <h2>{esPrograma ? 'Nuevo programa' : 'Nueva Búsqueda'}</h2>
      </div>
      {encabezadoPlan}

      {parecidaDe && (
        <div className="aviso-borrador" role="status">
          <span>
            Copiamos los datos de «{parecidaDe.titulo}». Revisalos antes de publicar
            {parecidaDe.quitados.length > 0 ? `: dejamos sin completar ${unirQuitados(parecidaDe.quitados)}, porque ${parecidaDe.quitados.length === 1 ? 'ya pasó' : 'ya pasaron'}.` : '.'}
          </span>
          <button type="button" className="link-btn" onClick={() => setConfirmarCero(true)}>Empezar de cero</button>
        </div>
      )}

      {confirmarCero && (
        <ModalConfirmacion
          titulo={parecidaDe ? '¿Borrar los datos copiados?' : '¿Borrar el borrador?'}
          textoConfirmar="Empezar de cero"
          peligro
          onConfirmar={() => { setConfirmarCero(false); onDescartarBorrador(); }}
          onCancelar={() => setConfirmarCero(false)}
        >
          <p>Se borra todo lo que hay cargado y el formulario queda vacío. No se puede recuperar.</p>
        </ModalConfirmacion>
      )}

      {borradorRecuperado && !parecidaDe && (
        <div className="aviso-borrador" role="status">
          <span>Seguís con el borrador que dejaste el {formatFechaDMA(borradorRecuperado)}.</span>
          <button type="button" className="link-btn" onClick={() => setConfirmarCero(true)}>Empezar de cero</button>
        </div>
      )}

      <Guia clave="nueva-busqueda" listo={paso === 0} />
      <Guia clave="nueva-busqueda-requisitos" listo={PASOS[paso]?.id === 'condiciones'} />
      <Guia clave="nueva-busqueda-compatibles" listo={!esPrograma && PASOS[paso]?.id === 'quien'} />
      <Guia clave="nueva-busqueda-orden" listo={PASOS[paso]?.id === 'orden' && esPremium} />
      <ol className="cnb-pasos" aria-label="Pasos" data-guia="nueva-pasos">
        {pasosLista.map((titulo, i) => {
          const conError = i < PASO_REVISAR && intentados[i] && erroresDePaso(i).length > 0;
          const clase = i === paso ? 'activo' : conError ? 'con-error' : i < paso ? 'hecho' : '';
          return (
            <React.Fragment key={titulo}>
              {i > 0 && <li className="cnb-raya" aria-hidden="true" />}
              <li className={`cnb-paso ${clase}`} aria-current={i === paso ? 'step' : undefined}>
                <button type="button" onClick={() => irA(i)} disabled={i === paso}>
                  <span className="cnb-num">{i < paso && !conError ? '✓' : i === PASO_REVISAR ? '✓' : i + 1}</span>
                  <span className="cnb-paso-texto">{titulo}</span>
                </button>
              </li>
            </React.Fragment>
          );
        })}
      </ol>

      <div className="cnb-cuerpo">
        <form className="cnb-formulario oferta-form" noValidate onSubmit={(e) => { e.preventDefault(); if (paso < PASO_REVISAR) siguiente(); else publicar(); }}>
          {paso < PASO_REVISAR ? (
            <>
              {PASOS[paso].id === 'perfiles' ? (
                <CamposPrograma datos={datos} programa={programa} onPrograma={onPrograma} armarPayload={armarPayload} errores={erroresVisibles} />
              ) : (
              <CamposBusqueda
                key={PASOS[paso].id}
                seccion={PASOS[paso].id}
                datos={datos}
                onChange={onChange}
                onCarrerasChange={onCarrerasChange}
                onUniversidadesChange={onUniversidadesChange}
                errores={erroresVisibles}
                esPremium={esPremium}
                onVerPlan={onVerPlan}
                sedes={empresa?.sedes}
                esPrograma={esPrograma}
              />
              )}
            </>
          ) : (
            <>
              <div className="cnb-revision">
                {filasRevision.map((f) => (
                  <div key={f.etiqueta} className="cnb-revision-fila">
                    <span className="cnb-revision-etiqueta">{f.etiqueta}</span>
                    <span className="cnb-revision-valor">{f.valor || '—'}</span>
                    <button type="button" className="link-btn cnb-revision-editar" onClick={() => irA(f.paso)}>Editar</button>
                  </div>
                ))}
                {esPrograma && (
                  <>
                    <p className="cnb-revision-perfiles-titulo">
                      {programa.perfiles.length === 1 ? 'Perfil' : 'Perfiles'} · {vacantesPrograma(programa)} vacante{vacantesPrograma(programa) === 1 ? '' : 's'}
                    </p>
                    {programa.perfiles.map((p) => {
                      const distinto = diferenciasPerfil(datos, p);
                      const n = p.carreras_aceptadas.length;
                      return (
                        <div key={p.clave} className="cnb-revision-fila cnb-revision-perfil">
                          <span className="cnb-revision-etiqueta">{p.nombre || 'Sin nombre'}</span>
                          <span className="cnb-revision-valor">
                            {[p.area, `${Number(p.cupo) || 1} vacante${(Number(p.cupo) || 1) === 1 ? '' : 's'}`, `${n} carrera${n === 1 ? '' : 's'}`,
                              distinto.length ? distinto.join(', ') : 'el resto, igual que todos'].filter(Boolean).join(' · ')}
                            {' · '}<CompatiblesPerfil base={payload} datos={datos} perfil={p} corto />
                          </span>
                          <button type="button" className="link-btn cnb-revision-editar" onClick={() => irA(PASO_REVISAR - 1)}>Editar</button>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
              {usoBusquedas && <p className="cnb-revision-uso">{usoBusquedas}</p>}
              <button type="button" className="link-btn" style={{ marginTop: 14 }} onClick={() => setVerDetalle(true)}>
                Ver el detalle completo como lo ve un rookee
              </button>
            </>
          )}
          {error && <div className="error-message" role="alert" style={{ marginTop: 18 }}>{error}</div>}
        </form>

        <aside className="cnb-lateral" aria-label="Vista previa" data-guia="nueva-vista-previa">
          <span className="cnb-lateral-rotulo">Así la ve un rookee</span>
          {tarjeta}
          {!esPrograma && <Contador estado={contador} hayCarreras={datos.carreras_aceptadas.length > 0} />}
        </aside>
      </div>

      <div className="cnb-acciones">
        <button type="button" className="btn-secundario-outline" onClick={onCancelar} disabled={loading}>Cancelar</button>
        {hayBorrador && <span className="cnb-borrador">Borrador guardado en este navegador</span>}
        <span className="cnb-espacio" />
        {paso > 0 && (
          <button type="button" className="btn-secundario-outline" onClick={() => irA(paso - 1)} disabled={loading}>← Atrás</button>
        )}
        {paso < PASO_REVISAR ? (
          <button type="button" className="btn-primario" onClick={siguiente}>
            Siguiente →
          </button>
        ) : (
          <button type="button" className="btn-primario" onClick={publicar} disabled={loading}>
            {loading ? 'Publicando...' : esPrograma ? 'Publicar programa' : 'Publicar búsqueda'}
          </button>
        )}
      </div>

      {verDetalle && <VistaPreviaBusqueda oferta={payload} empresa={empresa} onCerrar={() => setVerDetalle(false)} />}
    </div>
  );
}
