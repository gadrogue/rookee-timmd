import React from 'react';
import { API_URL } from './config';
import logoFiubaAzul from './assets/facultades/fiuba-azul.png';
import logoFiubaNegativo from './assets/facultades/fiuba-negativo.png';

// Logos horizontales preparados a mano de algunas facultades, en el azul de
// la marca para la barra superior clara (2026-11-03) y en negativo para el
// modo oscuro (`srcOscuro`). Se reconocen por la sigla o, si la facultad no
// cargó sigla, por el nombre.
const LOGOS_PREPARADOS = [
  { clave: 'FIUBA', src: logoFiubaAzul, srcOscuro: logoFiubaNegativo },
];

function logoPreparado(facultad) {
  const texto = `${facultad.sigla || ''} ${facultad.nombre || ''}`.toUpperCase();
  const encontrado = LOGOS_PREPARADOS.find((l) => texto.includes(l.clave));
  return encontrado || null;
}

// Logo de la facultad del estudiante en la barra superior, al lado del de
// rookee. Si no hay uno preparado, usa el logo que la facultad subió a su
// perfil (en un círculo con borde); si tampoco hay, no muestra nada.
export default function LogoFacultad({ facultad }) {
  const preparado = logoPreparado(facultad);
  if (preparado) {
    // Las dos versiones; index.css muestra la del tema actual.
    return (
      <>
        <img src={preparado.src} alt={facultad.nombre} title={facultad.nombre} className="marca-logo marca-logo-facultad marca-logo-solo-claro" />
        <img src={preparado.srcOscuro} alt={facultad.nombre} title={facultad.nombre} className="marca-logo marca-logo-facultad marca-logo-solo-oscuro" />
      </>
    );
  }
  if (facultad.logo_url) {
    return (
      <img
        src={`${API_URL}${facultad.logo_url}`}
        alt={facultad.nombre}
        title={facultad.nombre}
        className="marca-logo-facultad-circulo"
      />
    );
  }
  return null;
}
