// Etiquetas de las tablas en el celular (2026-11-06). Bajo 768px, `.admin-tabla`
// se dibuja como una lista de tarjetas (ver movil.css): cada celda necesita el
// nombre de su columna al lado del valor, y ese nombre solo está en el <thead>.
// En vez de repetirlo a mano en cada <td> de los paneles de facultad y admin,
// se copia desde el encabezado a `data-label`. Un atributo no cambia nada en
// la computadora, y una tabla nueva queda cubierta sin tocar este archivo.

function etiquetar(tabla) {
  const titulos = [...tabla.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  tabla.querySelectorAll('tbody tr').forEach((fila) => {
    let columna = 0;
    [...fila.children].forEach((celda) => {
      const titulo = titulos[columna] || '';
      if (celda.getAttribute('data-label') !== titulo) celda.setAttribute('data-label', titulo);
      columna += celda.colSpan || 1;
    });
  });
}

export function instalarEtiquetasTablas() {
  let pendiente = false;
  const revisar = () => {
    pendiente = false;
    document.querySelectorAll('table.admin-tabla').forEach(etiquetar);
  };
  new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(revisar);
  }).observe(document.body, { childList: true, subtree: true });
}
