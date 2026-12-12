import React, { useEffect, useState } from 'react';
import BuscadorSelect from './BuscadorSelect';
import { PROVINCIAS } from './data/ubicaciones';
import { API_URL } from './config';
import './SedesForm.css';

// Sedes de la empresa (Ronda 82, 2026-11-10): una o más direcciones, con una
// principal. Las usa el mapa de "Explorar empresas" del rookee. La localidad
// se elige de la lista oficial de Georef (GET /geo/localidades); si Georef no
// responde, se escribe a mano. Lo usan RegistroEmpresa.js y PanelEmpresa.js.

export const SEDE_VACIA = { direccion: '', localidad: '', provincia: '', principal: false };

// Del perfil (GET /empresas/mi-perfil) al formulario.
export const sedesParaFormulario = (sedes) => {
  const lista = (sedes || []).map((s) => ({
    direccion: s.direccion || '', localidad: s.localidad || '', provincia: s.provincia || '', principal: !!s.principal,
  }));
  return lista.length ? lista : [{ ...SEDE_VACIA, principal: true }];
};

// Del formulario a la API.
export const sedesParaEnviar = (sedes) => sedes.map((s) => ({
  direccion: s.direccion.trim(), localidad: s.localidad.trim(), provincia: s.provincia, principal: !!s.principal,
}));

// Mensaje de error, o '' si están completas. La dirección es opcional desde
// la Ronda 84 (sin ella la sede va al centro de la localidad).
export const errorSedes = (sedes) => {
  if (!sedes.length) return 'Cargá al menos una sede.';
  const incompleta = sedes.findIndex((s) => !s.provincia || !s.localidad.trim());
  if (incompleta >= 0) {
    return sedes.length === 1
      ? 'Completá la provincia y la localidad de la sede.'
      : `Completá la provincia y la localidad de la sede ${incompleta + 1}.`;
  }
  return '';
};

const cacheLocalidades = {};

function useLocalidades(provincia) {
  const [estado, setEstado] = useState({ cargando: false, lista: provincia ? cacheLocalidades[provincia] || null : null });
  useEffect(() => {
    if (!provincia) { setEstado({ cargando: false, lista: null }); return undefined; }
    if (cacheLocalidades[provincia]) { setEstado({ cargando: false, lista: cacheLocalidades[provincia] }); return undefined; }
    let vigente = true;
    setEstado({ cargando: true, lista: null });
    fetch(`${API_URL}/geo/localidades?provincia=${encodeURIComponent(provincia)}`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])
      .then((lista) => {
        if (lista.length) cacheLocalidades[provincia] = lista;
        if (vigente) setEstado({ cargando: false, lista });
      });
    return () => { vigente = false; };
  }, [provincia]);
  return estado;
}

function CampoLocalidad({ id, provincia, valor, onChange }) {
  const { cargando, lista } = useLocalidades(provincia);
  if (!provincia) return <input key="sin-provincia" id={id} type="text" disabled placeholder="Primero elegí la provincia" />;
  if (cargando) return <input key="cargando" id={id} type="text" disabled placeholder="Cargando localidades…" />;
  if (!lista || !lista.length) {
    return <input key="a-mano" id={id} type="text" value={valor} onChange={(e) => onChange(e.target.value)} placeholder="Escribí la localidad" />;
  }
  // Una localidad cargada antes de la lista oficial se sigue mostrando.
  const opciones = valor && !lista.includes(valor) ? [...lista, valor] : lista;
  return <BuscadorSelect id={id} opciones={opciones} valor={valor} onChange={onChange} placeholder="Buscar localidad..." />;
}

// `soloUna` (registro de empresa): una sola sede, sin recuadro ni "Agregar
// otra sede"; las demás se cargan desde el perfil.
export default function SedesForm({ sedes, onChange, soloUna = false }) {
  const actualizar = (idx, cambios) => onChange(sedes.map((s, i) => (i === idx ? { ...s, ...cambios } : s)));
  const elegirPrincipal = (idx) => onChange(sedes.map((s, i) => ({ ...s, principal: i === idx })));
  const agregar = () => onChange([...sedes, { ...SEDE_VACIA }]);
  const eliminar = (idx) => {
    const quedan = sedes.filter((_, i) => i !== idx);
    if (sedes[idx].principal && quedan.length) quedan[0] = { ...quedan[0], principal: true };
    onChange(quedan);
  };

  const campos = (s, idx) => (
    <div className="sede-campos">
      <div className="form-group">
        <label htmlFor={`sede-provincia-${idx}`}>Provincia</label>
        <BuscadorSelect
          id={`sede-provincia-${idx}`}
          opciones={PROVINCIAS}
          valor={s.provincia}
          onChange={(v) => actualizar(idx, { provincia: v, localidad: v === s.provincia ? s.localidad : '' })}
          placeholder="Buscar provincia..."
        />
      </div>
      <div className="form-group">
        <label htmlFor={`sede-localidad-${idx}`}>Localidad</label>
        <CampoLocalidad id={`sede-localidad-${idx}`} provincia={s.provincia} valor={s.localidad} onChange={(v) => actualizar(idx, { localidad: v })} />
      </div>
      <div className="form-group sede-direccion">
        <label htmlFor={`sede-direccion-${idx}`}>Dirección <span className="registro-opcional">(opcional)</span></label>
        <input
          id={`sede-direccion-${idx}`}
          type="text"
          value={s.direccion}
          maxLength={200}
          onChange={(e) => actualizar(idx, { direccion: e.target.value })}
          placeholder="Ej: Av. Corrientes 1234"
        />
        {soloUna && <p className="campo-ayuda">Sumala para aparecer en el punto exacto del mapa. Si tienen más sedes, las cargás desde el perfil.</p>}
      </div>
    </div>
  );

  if (soloUna) {
    return <div className="sedes-form sedes-form-una">{campos(sedes[0] || SEDE_VACIA, 0)}</div>;
  }

  return (
    <div className="sedes-form">
      {sedes.map((s, idx) => (
        <fieldset key={idx} className={`sede-card${s.principal ? ' principal' : ''}`}>
          <legend className="sede-card-cab">
            <strong>{sedes.length > 1 ? `Sede ${idx + 1}` : 'Sede'}</strong>
            {sedes.length > 1 && (
              <label className="sede-principal">
                <input type="radio" name="sede-principal" checked={!!s.principal} onChange={() => elegirPrincipal(idx)} />
                Principal
              </label>
            )}
            {sedes.length > 1 && (
              <button type="button" className="link-btn sede-quitar" onClick={() => eliminar(idx)}>Quitar</button>
            )}
          </legend>
          {campos(s, idx)}
        </fieldset>
      ))}
      <button type="button" className="btn-secundario-outline btn-chico sedes-agregar" onClick={agregar}>+ Agregar otra sede</button>
      <p className="sedes-nota">Las sedes se muestran en el mapa de empresas que ven los rookees.</p>
    </div>
  );
}
