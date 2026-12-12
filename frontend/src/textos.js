// Textos que se repiten en toda la plataforma (2026-11-23, revisión de textos
// explicativos; ver "Textos explicativos" en CLAUDE.md). Usar estas
// constantes en vez de escribir la frase de nuevo, así no vuelven a aparecer
// variantes ("Verificá que el servidor esté corriendo", "Error de conexión").

// Cualquier pedido que no llegó al backend (fetch rechazado).
export const ERROR_CONEXION = 'No pudimos conectarnos. Probá de nuevo en un rato.';

// Ayuda debajo de todo campo de contraseña nueva. Tiene que coincidir con las
// reglas de validar_fortaleza_password en app/security.py.
export const AYUDA_CONTRASENA = 'Al menos 8 caracteres, con mayúscula, minúscula, número y un símbolo.';
