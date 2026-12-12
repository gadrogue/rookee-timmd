# Guion del video demo (máximo 5 minutos)

Grabar con las cuentas de la demo (`cargar_demo.py`) o en https://rookee.ar. Tiempos aproximados.

## 0:00 – 0:30 · El problema

> "Buscar el primer trabajo es un trabajo en sí mismo: cargás el mismo CV en veinte portales, aplicás a ciegas y nadie te responde. Y las empresas reciben cientos de postulaciones que no pueden revisar. rookee conecta a estudiantes y jóvenes profesionales con empresas, y usa IA para estimar qué tan bien encaja cada persona en cada búsqueda."

Pantalla: la landing de rookee.ar.

## 0:30 – 1:45 · Del lado del rookee

1. Registro: "Completar con mi CV". La IA lee el PDF y completa el formulario (mostrar 5 segundos).
2. Inicio: la mejor búsqueda colgada como credencial, con su puntaje.
3. Búsquedas: solo aparecen las compatibles. Abrir una y mostrar el detalle y "Por qué matcheás un N%".
4. Aplicar: encuesta anónima y preguntas de la empresa.
5. Mi CV (rápido): plantillas, color, "Cambio con IA" y descarga en PDF.

## 1:45 – 3:15 · Del lado de la empresa

1. Nueva búsqueda: pasos, requisitos **excluyentes o que suman puntos**, y el contador de "rookees compatibles" que cambia en vivo.
2. Pesos de la matcheabilidad: los presets y los sliders.
3. Detalle de la búsqueda: candidatos ordenados por puntaje, en bloques.
4. Detalle de un candidato: el **desglose por criterio** con su peso y su justificación.
5. Modo revisión (descartar / preseleccionar de a uno), comparador y compartir la preselección.
6. Chat con el rookee.

## 3:15 – 3:35 · Facultad

El Inicio de la facultad, el seguimiento de lo que pasó con las aplicaciones de sus estudiantes y la verificación de documentos.

## 3:35 – 4:40 · Cómo funciona por dentro (sección técnica)

Mostrar un diagrama simple (el de `docs/informe-tecnico.md`) o una slide.

> "El backend es FastAPI con PostgreSQL y el frontend, React. El emparejamiento tiene dos etapas. Primero, un filtro de factibilidad determinístico: carrera, modalidad, horario, zona, tipo de puesto. La misma regla decide lo que ve cada lado. Segundo, un puntaje de 0 a 100 con cinco criterios: cuatro los evalúa gpt-4o-mini en una sola llamada con una rúbrica fija y una justificación por criterio, y el académico es una regla matemática. Se combinan con un promedio ponderado con los pesos de la empresa, y si un criterio no tiene dato, su peso se reparte entre los demás en vez de contar como cero. Los resultados se cachean con un hash de los datos, así solo se recalcula lo que cambió: cuesta unos 0,0003 dólares por par. La IA también se usa para leer CVs y pre-revisar documentos, siempre con una persona o una regla que tiene la última palabra."

Mostrar 5 segundos de `_combinar_subscores` en `app/services/matcheabilidad.py`.

## 4:40 – 5:00 · Cierre

> "rookee ya está en producción en rookee.ar. El modelo de negocio es que la empresa publique gratis o pague por búsqueda para tener el ranking, el chat y las estadísticas. El próximo paso es medir con datos reales si un puntaje más alto predice más contrataciones, y calibrar el modelo con eso."

---

**Para subir:** YouTube (no listado o público) o Google Drive con "Cualquier persona con el enlace". Pegar el link en el README, en la línea "Video demo".
