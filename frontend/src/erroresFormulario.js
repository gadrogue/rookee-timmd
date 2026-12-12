import React from 'react';

// Errores de un formulario marcados en cada campo (2026-11-24, revisión de los
// registros en el celular). La validación devuelve un objeto { campo: mensaje }
// en el orden en que aparecen los campos; cada grupo lleva `data-campo` y
// `claseGrupo(...)`, y debajo `<ErrorCampo>`. Al enviar, `llevarAlPrimero`
// baja hasta el primer campo con problema y le pone el foco. Mismo criterio
// que validarOferta de PanelEmpresa.js: todos los errores a la vez, no de a uno.

export const claseGrupo = (errores, campo, base = 'form-group') =>
  `${base}${errores && errores[campo] ? ' form-group-con-error' : ''}`;

export function ErrorCampo({ errores, campo }) {
  if (!errores || !errores[campo]) return null;
  return <p className="campo-error-texto" role="alert">{errores[campo]}</p>;
}

// Frase para el pie del formulario, junto al botón: con un solo error no hace
// falta (ya está debajo del campo y la pantalla baja hasta él).
export const resumenErrores = (errores) => {
  const n = Object.keys(errores || {}).length;
  return n > 1 ? `Hay ${n} campos para corregir: están marcados en rojo.` : '';
};

export function llevarAlPrimero(errores, raiz = document) {
  const campos = Object.keys(errores || {});
  if (!campos.length) return;
  requestAnimationFrame(() => {
    const grupo = raiz.querySelector(`[data-campo="${campos[0]}"]`);
    if (!grupo) return;
    grupo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const control = grupo.querySelector('input:not([type=hidden]):not([type=file]), textarea, select, button');
    if (control) control.focus({ preventScroll: true });
  });
}

// Espejo de validar_fortaleza_password (app/security.py): así un problema de
// la contraseña se ve en el paso donde se escribe y no al crear la cuenta.
export const errorContrasena = (p) => {
  if (!p) return 'Elegí una contraseña.';
  if (p.length < 8) return 'Tiene que tener al menos 8 caracteres.';
  if (!/[A-Z]/.test(p)) return 'Le falta una mayúscula.';
  if (!/[a-z]/.test(p)) return 'Le falta una minúscula.';
  if (!/\d/.test(p)) return 'Le falta un número.';
  if (!/[!@#$%^&*(),.?":{}|<>_-]/.test(p)) return 'Le falta un símbolo (por ejemplo, ! . _ -).';
  return '';
};

export const errorEmail = (email, vacio = 'Ingresá tu email.') => {
  const e = (email || '').trim();
  if (!e) return vacio;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Revisá el email: falta algo (ej: nombre@dominio.com).';
  return '';
};
