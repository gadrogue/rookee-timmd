// Chip de verificación del rookee (2026-12-02): solo se verifica con un
// documento (constancia de alumno regular o título), que en algunos casos vence.
// Lo usan Mi Perfil y el detalle del rookee de la empresa.

export const esVerificado = (estado) => estado === 'verificado_automatico' || estado === 'verificado_manual';

export function etiquetaVerificacion(estado, situacion, vencido = false) {
  const graduado = situacion === 'graduado';
  if (esVerificado(estado)) return graduado ? 'Profesional verificado' : 'Estudiante verificado';
  if (estado === 'pendiente_revision') return graduado ? 'Título en revisión' : 'Constancia en revisión';
  if (vencido) return graduado ? 'Certificado de título vencido' : 'Constancia de alumno regular vencida';
  return graduado ? 'Sin certificado de título' : 'Sin certificado de alumno regular';
}

// Clase del chip (.badge-verificacion-*).
export function claseVerificacion(estado) {
  return {
    verificado_automatico: 'automatico', verificado_manual: 'manual', pendiente_revision: 'revision',
  }[estado] || 'sin-verificar';
}

// Paneles de facultad y admin: conservan sus textos para los verificados
// ("Verificado (automático)", "Documento pendiente"…) y usan el de arriba
// para el que no tiene certificado o se le venció.
export function etiquetaVerificacionPanel(estado, situacion, vencido, etiquetas) {
  if (!estado || estado === 'sin_verificar') return etiquetaVerificacion('sin_verificar', situacion, vencido);
  return etiquetas[estado] || '—';
}
