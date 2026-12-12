import React from 'react';

// Las dos casillas de todo registro (2026-11-05). Van separadas porque el
// consentimiento de datos tiene que ser expreso y destacado (Ley 25.326, art.
// 5). Los links abren en otra pestaña para no perder lo que se cargó en el
// formulario. El backend vuelve a exigirlas (AceptacionLegalInput).
// Con `rol="empresa"` (Ronda 84) cambia el texto de los datos y suma la
// declaración de representación (`acepta_representacion`, la exige también
// RegistroEmpresaInput). Los textos de empresa son un borrador: los revisa el
// abogado junto con los Términos y la Política de Privacidad.
export function errorAceptacionLegal(form, rol) {
  if (!form.acepta_terminos) return 'Tenés que aceptar los Términos y Condiciones.';
  if (!form.acepta_datos) return 'Tenés que prestar tu consentimiento sobre tus datos personales.';
  if (rol === 'empresa' && !form.acepta_representacion) return 'Tenés que declarar que representás a la empresa.';
  return '';
}

export default function AceptacionLegal({ form, onCambio, rol, error }) {
  const casilla = (campo, contenido) => (
    <label className={`checkbox-option${form[campo] ? ' checkbox-option-marcado' : ''}${error && !form[campo] ? ' checkbox-option-falta' : ''}`}>
      <input type="checkbox" checked={!!form[campo]} onChange={(e) => onCambio(campo, e.target.checked)} />
      <span>{contenido}</span>
    </label>
  );

  return (
    // `error` (opcional): el mensaje de errorAceptacionLegal, que se muestra
    // debajo; `data-campo="legales"` es para llevarAlPrimero.
    <div data-campo="legales">
    <div className="checkbox-group aceptacion-legal">
      {casilla('acepta_terminos', (
        <>Leí y acepto los <a href="/terminos" target="_blank" rel="noopener noreferrer">Términos y Condiciones</a>.</>
      ))}
      {rol === 'empresa' ? casilla('acepta_datos', (
        <>
          Doy mi consentimiento para que se traten los datos personales que cargue, como explica
          la <a href="/privacidad" target="_blank" rel="noopener noreferrer">Política de Privacidad</a>, incluido
          que los rookees y las facultades vean el perfil de la empresa y su envío a proveedores en otros países.
        </>
      )) : casilla('acepta_datos', (
        <>
          Doy mi consentimiento para que se traten los datos personales que cargue, como explica
          la <a href="/privacidad" target="_blank" rel="noopener noreferrer">Política de Privacidad</a>, incluido
          su análisis con inteligencia artificial, que las empresas y facultades vean mi información según
          corresponda y su envío a proveedores en otros países.
        </>
      ))}
      {rol === 'empresa' && casilla('acepta_representacion', 'Represento a esta empresa y puedo crear la cuenta en su nombre.')}
    </div>
    {error && <p className="campo-error-texto aceptacion-legal-error" role="alert">{error}</p>}
    </div>
  );
}
