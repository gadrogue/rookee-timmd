// Lista de carreras conocidas por la plataforma. Compartida entre el
// formulario de registro de alumno (Registro.js), "Editar perfil"
// (PanelAlumno.js, campo `carrera`) y el multi-select de "Carreras
// aceptadas" al publicar/editar una oferta en PanelEmpresa.js — importante
// que los tres lados usen exactamente los mismos nombres, porque el
// matching compara el texto de forma exacta (ver `app/services/matching.py`,
// `Alumno.carrera == OfertaCarrera.carrera`).
// Si se agrega o renombra una carrera acá, alcanza con tocar este único
// archivo — no hay que actualizar los paneles por separado.
//
// Lista curada con Gonzalo (2026-08-11): las carreras que venían separadas
// con "/" en el pedido original se cargaron como dos entradas distintas
// (ej. "Marketing" y "Comercialización" en vez de "Marketing /
// Comercialización"), porque el matching necesita comparar contra un único
// nombre por carrera. Excepción: "Diseño UX/UI y Experiencia de Usuario" se
// dejó como una sola entrada — ahí el "/" es parte de la sigla UX/UI (User
// Experience / User Interface), no un separador entre dos carreras
// distintas.
export const CARRERAS_DISPONIBLES = [
  'Medicina',
  'Licenciatura en Enfermería',
  'Psicología',
  'Odontología',
  'Kinesiología y Fisioterapia',
  'Nutrición',
  'Farmacia',
  'Bioquímica',
  'Veterinaria',
  'Obstetricia',
  'Fonoaudiología',
  'Administración de Empresas',
  'Contador Público',
  'Licenciatura en Economía',
  'Marketing',
  'Comercialización',
  'Recursos Humanos',
  'Relaciones del Trabajo',
  'Comercio Internacional',
  'Logística',
  'Finanzas',
  'Actuario',
  'Abogacía',
  'Relaciones Internacionales',
  'Ciencia Política',
  'Sociología',
  'Trabajo Social',
  'Criminología',
  'Ciencias Forenses',
  'Ingeniería en Sistemas',
  'Ingeniería en Informática',
  'Licenciatura en Ciencias de la Computación',
  'Licenciatura en Ciencia de Datos',
  'Tecnicatura en Ciberseguridad',
  'Licenciatura en Ciberseguridad',
  'Analista de Sistemas',
  'Desarrollo de Software',
  'Programación',
  'Ingeniería Industrial',
  'Ingeniería Civil',
  'Ingeniería Electrónica',
  'Ingeniería Mecánica',
  'Ingeniería Agronómica',
  'Agronomía',
  'Ingeniería Química',
  'Ingeniería en Petróleo',
  'Ingeniería en Energía',
  'Biotecnología',
  'Arquitectura',
  'Ciencias de la Comunicación',
  'Periodismo',
  'Ciencias de la Educación',
  'Pedagogía',
  'Traductorado Público',
  'Traductorado de Inglés',
  'Letras',
  'Literatura',
  'Historia',
  'Filosofía',
  'Diseño',
  'Diseño Gráfico',
  'Diseño de Imagen y Sonido',
  'Cine',
  'Diseño UX/UI y Experiencia de Usuario',
  'Diseño Industrial',
  'Diseño de Indumentaria y Textil',
];
