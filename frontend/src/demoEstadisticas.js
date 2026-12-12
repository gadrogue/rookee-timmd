// Datos de MUESTRA para las estadísticas bloqueadas del plan tradicional
// (2026-10-28, pedido de Gonzalo, ver app/services/planes.py): detrás del
// cartel de "función premium" se dibuja una parte del dashboard real para
// tentar a la empresa, pero con estos datos inventados — no con los suyos
// (las estadísticas son del plan premium; el backend ni siquiera las manda).
// Generación determinística (sin Math.random) para que no cambie entre
// renders.

const CARRERAS = [
  'Ingeniería en Informática', 'Ingeniería Industrial', 'Ingeniería Electrónica',
  'Ingeniería Civil', 'Ingeniería Química', 'Ingeniería Mecánica',
];
const UNIVERSIDADES = [
  'Universidad de Buenos Aires (UBA)', 'Instituto Tecnológico de Buenos Aires (ITBA)',
  'Universidad Tecnológica Nacional (UTN)', 'Universidad de San Andrés (UdeSA)',
  'Universidad Austral', 'Universidad Torcuato Di Tella (UTDT)',
];
const MOTIVOS = ['sueldo', 'area', 'empresa', 'ubicacion', 'presencialidad', 'horario'];
const COMO_CONOCIO = ['redes_sociales', 'universidad', 'recomendacion', 'sitio_busqueda_empleo', 'busqueda_propia'];

const DIA = 24 * 60 * 60 * 1000;

export function ofertasDemo() {
  const ahora = Date.now();
  return [
    { id: -1, titulo: 'Pasantía en Desarrollo de Software', estado: 'activa', dias: 12, pesos: [25, 20, 15, 25, 15] },
    { id: -2, titulo: 'Pasantía en Análisis de Datos', estado: 'activa', dias: 26, pesos: [20, 15, 15, 30, 20] },
    { id: -3, titulo: 'Pasantía en Ingeniería de Procesos', estado: 'pausada', dias: 40, pesos: [20, 25, 20, 15, 20] },
  ].map(({ dias, pesos: [p, e, b, h, a], ...o }) => ({
    ...o,
    fecha_publicacion: new Date(ahora - dias * DIA).toISOString(),
    peso_perfil_buscado: p, peso_experiencia: e, peso_habilidades_blandas: b, peso_habilidades: h, peso_academico: a,
  }));
}

export function candidatosDemoPorOferta(ofertas) {
  const porOferta = {};
  ofertas.forEach((o, io) => {
    const cantidad = 34 - io * 7;
    porOferta[o.id] = Array.from({ length: cantidad }, (_, i) => {
      const k = i * 7 + io * 13;
      const estado = k % 5 === 0 ? 'descartado' : k % 3 === 0 ? null : 'interesado';
      return {
        alumno_id: -(io * 100 + i + 1),
        carrera: CARRERAS[(i * 5 + io) % CARRERAS.length],
        universidad: UNIVERSIDADES[(i * 3 + io * 2) % UNIVERSIDADES.length],
        matcheabilidad: 35 + ((k * 37) % 61),
        estado_interaccion: estado,
        interes_label: estado === 'interesado' ? 'interesado' : estado === 'descartado' ? 'no le interesa' : 'no dijo nada',
        motivo_interes: estado === 'interesado' ? `${MOTIVOS[k % MOTIVOS.length]},${MOTIVOS[(k + 2) % MOTIVOS.length]}` : null,
        motivo_descarte: estado === 'descartado' ? MOTIVOS[(k + 1) % MOTIVOS.length] : null,
        como_conocio_empresa: estado === 'interesado' ? COMO_CONOCIO[k % COMO_CONOCIO.length] : null,
        en_shortlist: estado === 'interesado' && k % 4 === 0,
        en_entrevista: estado === 'interesado' && k % 8 === 0,
        descartado_por_empresa: estado !== 'interesado' && k % 7 === 0,
        // Estadísticas (2026-11-14): cuándo aplicó, cuándo lo abrió la
        // empresa y la relación por el chat.
        fecha_interaccion: estado ? new Date(new Date(o.fecha_publicacion).getTime() + ((k % 9) + 1) * DIA).toISOString() : null,
        fecha_vista_empresa: estado === 'interesado' && k % 2 === 0 ? new Date(new Date(o.fecha_publicacion).getTime() + ((k % 9) + 3) * DIA).toISOString() : null,
        contactado: estado === 'interesado' && k % 6 === 0,
        en_chat: estado === 'interesado' && k % 6 === 0,
        respondio_chat: estado === 'interesado' && k % 12 === 0,
        contratado: false,
      };
    });
  });
  return porOferta;
}

export function mercadoDemo(industria) {
  const intervalos = Array.from({ length: 8 }, (_, i) => ({ desde: 300000 + i * 50000, hasta: 350000 + i * 50000 }));
  // Mismo formato que GET /empresas/mercado/asignaciones (una comparación
  // por tipo de puesto desde la Ronda 65).
  return {
    por_tipo: [{
      tipo_puesto: 'pasantia',
      intervalos,
      mercado: { total: 148, promedio: 455000, conteos: [6, 14, 25, 33, 28, 21, 13, 8] },
      industria: { nombre: industria || 'Tecnología', total: 37, promedio: 482000, conteos: [1, 3, 5, 8, 9, 6, 3, 2] },
      empresa: { total: 2, promedio: 430000 },
    }],
  };
}
