// Redes sociales del perfil de empresa (2026-09-18). `valor` es lo que se
// guarda en RedSocialEmpresa.plataforma para las conocidas; `baseUrl` arma la
// URL final como baseUrl + nombre de usuario. "Otra" no tiene baseUrl ni
// ícono: ahí la empresa carga nombre + URL completa a mano.
export const REDES_SOCIALES_OPCIONES = [
  { valor: 'linkedin', etiqueta: 'LinkedIn', baseUrl: 'https://www.linkedin.com/company/', icono: '#i-brand-linkedin' },
  { valor: 'instagram', etiqueta: 'Instagram', baseUrl: 'https://www.instagram.com/', icono: '#i-brand-instagram' },
  { valor: 'tiktok', etiqueta: 'TikTok', baseUrl: 'https://www.tiktok.com/@', icono: '#i-brand-tiktok' },
  { valor: 'youtube', etiqueta: 'YouTube', baseUrl: 'https://www.youtube.com/@', icono: '#i-brand-youtube' },
  { valor: 'facebook', etiqueta: 'Facebook', baseUrl: 'https://www.facebook.com/', icono: '#i-brand-facebook' },
  { valor: 'x', etiqueta: 'X', baseUrl: 'https://x.com/', icono: '#i-brand-x' },
];

// Si la empresa pegó "@usuario" o el link completo en vez de solo el nombre
// de usuario, se limpia antes de armar la URL final.
export const limpiarNombreUsuarioRed = (valor) => {
  let v = (valor || '').trim().replace(/^@/, '');
  if (v.includes('/')) {
    const partes = v.split('/').filter(Boolean);
    v = partes[partes.length - 1] || v;
  }
  return v;
};

// Redes guardadas → filas del formulario (las conocidas se editan por
// usuario; el resto cae en "otra" con la URL completa).
export const redesParaFormulario = (redes) => (redes || []).map((r) => {
  const conocida = REDES_SOCIALES_OPCIONES.find((o) => o.valor === (r.plataforma || '').toLowerCase());
  return conocida
    ? { plataforma: conocida.valor, usuario: r.usuario || '', url: r.url, nombrePersonalizado: '' }
    : { plataforma: 'otra', usuario: '', url: r.url, nombrePersonalizado: r.plataforma };
});

// Filas del formulario → lo que espera PUT /empresas/mi-perfil (descarta
// las incompletas).
export const redesParaEnviar = (filas) => filas
  .map((r) => {
    if (r.plataforma === 'otra') {
      const nombre = (r.nombrePersonalizado || '').trim();
      const url = (r.url || '').trim();
      return nombre && url ? { plataforma: nombre, usuario: null, url } : null;
    }
    const opcion = REDES_SOCIALES_OPCIONES.find((o) => o.valor === r.plataforma);
    const usuario = limpiarNombreUsuarioRed(r.usuario);
    return opcion && usuario ? { plataforma: opcion.valor, usuario, url: opcion.baseUrl + usuario } : null;
  })
  .filter(Boolean);
