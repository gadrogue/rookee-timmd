// Opciones del perfil de empresa: las usan el registro, "Perfil Empresa" y las
// condiciones del interés automático del rookee. Son los valores que se guardan.
export const CANTIDAD_EMPLEADOS_OPCIONES = ['1-10', '11-50', '51-200', '201-500', '501-1000', 'Más de 1000'];
export const TIPO_EMPRESA_OPCIONES = ['Startup', 'PyME', 'Multinacional', 'Organización sin fines de lucro', 'Organismo público', 'Otro'];

// Rol de quien crea la cuenta de empresa (Ronda 84). Espejo de ROLES_CONTACTO
// de app/schemas/auth.py.
export const ROLES_CONTACTO = [
  { value: 'rrhh', label: 'Recursos humanos' },
  { value: 'dueno', label: 'Dueño o socio' },
  { value: 'lider', label: 'Líder de equipo' },
  { value: 'otro', label: 'Otro' },
];
