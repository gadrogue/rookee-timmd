// Parte `matcheabilidad_explicacion` en secciones. El backend la arma
// concatenando "Perfil: ...", "Experiencia laboral: ...", "Habilidades
// blandas: ..." y "Habilidades duras: ..." con un simple espacio
// (_armar_explicacion en app/services/matcheabilidad.py). Separar por oración
// ("." o ";") partía una sección en dos bullets cuando la IA usaba un ";" o
// una abreviatura en el medio ("...seguridad e higiene; sin embargo..."), así
// que se corta SOLO donde empieza uno de esos rótulos fijos. Se incluyen los
// rótulos viejos ("Habilidades:", "Experiencia:", "Perfil buscado:") por las
// explicaciones ya guardadas con el formato anterior.
const ROTULOS = [
  'Perfil buscado',
  'Perfil',
  'Experiencia laboral',
  'Experiencia',
  'Habilidades blandas',
  'Habilidades duras',
  'Habilidades',
];

const CORTE = new RegExp(`(?:^|\\s)(?=(?:${ROTULOS.join('|')}):\\s)`);
const PARTE = new RegExp(`^(${ROTULOS.join('|')}):\\s*([\\s\\S]*)$`);

export function parsearExplicacionMatcheabilidad(texto) {
  if (!texto) return [];
  return texto
    .split(CORTE)
    .map((frag) => frag.trim())
    .filter(Boolean)
    .map((frag) => {
      const m = frag.match(PARTE);
      return m ? { label: m[1], texto: m[2] } : { label: '', texto: frag };
    });
}

// Desglose por criterio (2026-09-28; desde 2026-11-06 también lo ve el rookee):
// puntaje 0-100 con barra, peso y justificación de cada uno. `detalle` viene
// de _armar_detalle en app/services/matcheabilidad.py.
// Sin la cuenta matemática (2026-11-07, pedido de Gonzalo): el peso que se
// muestra es el que de verdad cuenta en el puntaje (peso_efectivo, redondeado),
// así coincide con el promedio aunque la búsqueda tenga pesos viejos que no
// suman 100 o algún criterio no tenga puntaje.
// `publicacion` se conserva por compatibilidad con quien lo llama.
// eslint-disable-next-line no-unused-vars
export function DesgloseMatcheabilidad({ detalle, score, publicacion = 'búsqueda' }) {
  return (
    <div className="match-desglose">
      {detalle.map((d) => {
        const peso = d.peso_efectivo != null ? Math.round(d.peso_efectivo) : null;
        return (
          <div key={d.clave} className={`match-criterio${d.score == null || d.peso_efectivo == null ? ' match-criterio-sin-puntaje' : ''}`}>
            <div className="match-criterio-resumen">
              <div className="match-criterio-nombre">{d.nombre}</div>
              <div className="match-criterio-score">
                {d.score != null ? <><strong>{d.score}</strong>/100</> : 'Sin puntaje'}
              </div>
              <div className="match-criterio-barra" aria-hidden="true">
                <span style={{ width: `${d.score ?? 0}%` }} />
              </div>
              <div className="match-criterio-peso">
                {peso != null ? `Pesa ${peso}% del total` : 'No cuenta en el total'}
              </div>
            </div>
            <p className="match-criterio-texto">{d.explicacion || d.motivo_sin_puntaje || 'Sin justificación disponible.'}</p>
          </div>
        );
      })}
    </div>
  );
}

// Lista con el rótulo de cada sección en negrita.
export function ExplicacionMatcheabilidad({ texto, className = 'matcheabilidad-explicacion-lista' }) {
  return (
    <ul className={className}>
      {parsearExplicacionMatcheabilidad(texto).map((parte, i) => (
        <li key={i}>
          {parte.label && <strong>{parte.label}:</strong>} {parte.texto}
        </li>
      ))}
    </ul>
  );
}
