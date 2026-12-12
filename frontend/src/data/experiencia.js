// Listas de opciones para las entradas estructuradas de "Experiencia
// laboral"/"Educación" del perfil del alumno (2026-08-18, pedido de
// Gonzalo — ver claude/diseno-cv-automatico.md, sección de entradas
// estructuradas). Los `value` de JERARQUIAS_DISPONIBLES/
// NIVELES_ESTUDIO_DISPONIBLES/ESTADOS_ESTUDIO_DISPONIBLES tienen que
// coincidir EXACTO con los enums de Python (app/models/enums.py:
// JerarquiaExperiencia/NivelEstudio/EstadoEstudio) — si se agrega o
// renombra un valor acá, hay que tocar el enum también.
export const JERARQUIAS_DISPONIBLES = [
  { value: 'pasante_trainee', label: 'Pasante / Trainee' },
  { value: 'junior', label: 'Junior' },
  { value: 'semi_senior', label: 'Semi-Senior' },
  { value: 'senior', label: 'Senior' },
  { value: 'jefe_supervisor', label: 'Jefe / Supervisor' },
  { value: 'gerente_manager', label: 'Gerente / Manager' },
  { value: 'director', label: 'Director' },
  { value: 'dueño_emprendedor', label: 'Dueño / Emprendedor' },
];

export const NIVELES_ESTUDIO_DISPONIBLES = [
  { value: 'secundario', label: 'Secundario' },
  { value: 'terciario', label: 'Terciario' },
  { value: 'universitario', label: 'Universitario' },
  { value: 'posgrado_maestria', label: 'Posgrado / Maestría' },
  { value: 'doctorado', label: 'Doctorado' },
  { value: 'curso_certificacion', label: 'Curso / Certificación' },
];

export const ESTADOS_ESTUDIO_DISPONIBLES = [
  { value: 'en_curso', label: 'En curso' },
  { value: 'completo', label: 'Completo' },
  { value: 'incompleto', label: 'Incompleto' },
];

// Niveles de fluidez de "Idiomas" (2026-08-19, pedido de Gonzalo — un solo
// nivel general por idioma, cubriendo oral y escrito juntos, confirmado con
// Gonzalo en vez de dos desplegables separados). El `value` de cada opción
// tiene que coincidir EXACTO con NivelIdioma (app/models/enums.py).
export const NIVELES_IDIOMA_DISPONIBLES = [
  { value: 'basico', label: 'Básico' },
  { value: 'intermedio', label: 'Intermedio' },
  { value: 'avanzado', label: 'Avanzado' },
  { value: 'fluido', label: 'Fluido' },
  { value: 'muy_fluido', label: 'Muy fluido' },
  { value: 'nativo', label: 'Nativo' },
];

export const MESES_DISPONIBLES = [
  { value: 1, label: 'Enero' }, { value: 2, label: 'Febrero' }, { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' }, { value: 5, label: 'Mayo' }, { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' }, { value: 8, label: 'Agosto' }, { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' }, { value: 11, label: 'Noviembre' }, { value: 12, label: 'Diciembre' },
];

// Rango de años para los <select> de fecha: desde 60 años atrás (cubre
// estudios secundarios de un alumno adulto o de algún familiar cargado por
// error, sin ser un límite arbitrario muy corto) hasta 10 años a futuro
// (educación "prevista" que todavía no arrancó). Se recalcula en cada
// carga del módulo, no queda cacheado con el año en que se escribió esto.
const ANIO_ACTUAL = new Date().getFullYear();
export const ANIOS_DISPONIBLES = Array.from(
  { length: 60 + 10 + 1 },
  (_, i) => ANIO_ACTUAL + 10 - i,
);

// Plantillas de una entrada vacía, usadas al apretar "+ Añadir..." — ver
// ExperienciaLaboralForm.js/EducacionForm.js/OtraExperienciaForm.js.
export const ENTRADA_EXPERIENCIA_VACIA = {
  puesto: '', jerarquia: '', empresa: '', pais: '', industria: '', area: '',
  mes_inicio: '', anio_inicio: '', actualmente: false, mes_fin: '', anio_fin: '', descripcion: '',
};

export const ENTRADA_EDUCACION_VACIA = {
  titulo: '', pais: '', institucion: '', area_estudio: '', nivel_estudio: '', estado_estudio: '',
  mes_inicio: '', anio_inicio: '', actualmente: false, mes_fin: '', anio_fin: '', descripcion: '',
};

export const ENTRADA_OTRA_EXPERIENCIA_VACIA = {
  titulo: '', mes_inicio: '', anio_inicio: '', actualmente: false, mes_fin: '', anio_fin: '', descripcion: '',
};

// "Hobbies" (2026-09-18, pedido de Gonzalo) — ver HobbyForm.js. La entrada
// más simple de todas: solo título y descripción, sin fechas.
export const ENTRADA_HOBBY_VACIA = { titulo: '', descripcion: '' };

// Idem para "Idiomas"/"Habilidades" (2026-08-19) — ver IdiomaForm.js/
// HabilidadesForm.js. Son las dos entradas más simples del perfil: sin
// fechas ni descripción.
export const ENTRADA_IDIOMA_VACIA = { idioma: '', nivel: '' };
export const ENTRADA_HABILIDAD_VACIA = { habilidad: '' };
