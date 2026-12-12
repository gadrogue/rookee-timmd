import React from 'react';
import logoColor from './assets/brand/rookee-logo-color.svg';
import logoColorReducido from './assets/brand/rookee-logo-color-reducido.svg';
import logoNegativo from './assets/brand/rookee-logo-negativo.svg';
import logoNegativoReducido from './assets/brand/rookee-logo-negativo-reducido.svg';

// Logo de rookee (credencial + palabras). "color" para fondos claros: en
// modo oscuro (data-tema="oscuro", ver tema.js) se cambia solo por el
// negativo — se dibujan las dos versiones y el CSS (index.css,
// .marca-logo-solo-claro/-oscuro) muestra la que corresponde. "negativo"
// para fondos azul oscuro en cualquier tema. El tamaño lo pone la clase que
// se le pasa (index.css).
//
// La credencial tiene dos dibujos: el detallado para 40 px de alto o más y el
// reducido para menos (brand/generar_logo.py). `chico` = siempre el reducido
// (barra superior, 28 px); si no, el detallado, salvo en el celular, donde el
// logo de acceso baja a 32 px.
const CELULAR = '(max-width: 600px)';

function Imagen({ src, srcReducido, chico, className }) {
  if (chico) return <img src={srcReducido} alt="rookee" className={className} />;
  return (
    <picture className="marca-logo-picture">
      <source media={CELULAR} srcSet={srcReducido} />
      <img src={src} alt="rookee" className={className} />
    </picture>
  );
}

export default function LogoRookee({ variante = 'color', className = '', chico = false }) {
  if (variante === 'negativo') {
    return <Imagen src={logoNegativo} srcReducido={logoNegativoReducido} chico={chico}
      className={`marca-logo ${className}`.trim()} />;
  }
  return (
    <>
      <Imagen src={logoColor} srcReducido={logoColorReducido} chico={chico}
        className={`marca-logo marca-logo-solo-claro ${className}`.trim()} />
      <Imagen src={logoNegativo} srcReducido={logoNegativoReducido} chico={chico}
        className={`marca-logo marca-logo-solo-oscuro ${className}`.trim()} />
    </>
  );
}
