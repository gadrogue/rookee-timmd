# rookee — informe técnico

## 1. Problema

En el primer empleo se cruzan dos problemas de información:

- **El candidato no sabe dónde encaja.** Los portales muestran todo y la persona aplica a ciegas, repitiendo la carga de datos en cada sitio.
- **La empresa no puede revisar todo.** Recibe muchas postulaciones que no cumplen lo básico, y entre las que cumplen no tiene un orden que refleje lo que de verdad le importa.

rookee modela el problema como un **emparejamiento entre dos conjuntos** (personas y búsquedas) en dos etapas: un **filtro de factibilidad** determinístico y un **puntaje de afinidad** que combina reglas con un modelo de lenguaje.

## 2. Arquitectura

```
React (Vercel) ──HTTP/JSON + JWT──► FastAPI (Railway) ──► PostgreSQL
                                        │
                                        ├─► OpenAI gpt-4o-mini (matcheabilidad, CV, documentos)
                                        ├─► Playwright/Chromium (PDF del CV y de la preselección)
                                        ├─► Georef (coordenadas de sedes)
                                        ├─► AfipSDK (padrón de AFIP)
                                        └─► Resend (mails)
```

- **Backend** en capas: `models/` (SQLAlchemy), `schemas/` (Pydantic, validación de entrada y salida), `routers/` (endpoints por rol) y `services/` (lógica de negocio compartida).
- **Cuatro roles** con tokens distintos: rookee, empresa, facultad y administración. Empresa, facultad y admin usan MFA (TOTP con secretos cifrados).
- **Autorización por pertenencia:** un recurso ajeno devuelve 404, no 403, para no revelar que existe.
- **Trabajo en segundo plano:** el precálculo de la matcheabilidad corre en `BackgroundTasks` con una sesión de base propia; una tarea diaria manda avisos, vence búsquedas y limpia datos.

## 3. Filtro de factibilidad (`app/services/matching.py`)

Una persona *p* es compatible con una búsqueda *b* si cumple todas las restricciones activas de *b*:

| Restricción | Tipo |
|---|---|
| Carrera dentro de las aceptadas | siempre excluyente |
| Destinatarios (estudiantes / jóvenes profesionales) y tipo de puesto que busca la persona | siempre excluyente (una pasantía es solo para estudiantes, Ley 26.427) |
| Modalidad y franja horaria | siempre excluyente: son la disponibilidad de la persona |
| Zona (CABA y provincia de Buenos Aires cuentan como una sola) | excluyente en búsquedas presenciales o híbridas |
| Promedio, % de materias, año de carrera, fecha de egreso | excluyente solo si la empresa lo marca; si no, solo "suma puntos" |

La misma función decide los dos lados (lo que ve el rookee y lo que ve la empresa), así no hay pares que un lado ve y el otro no. Durante el desarrollo se encontraron 141 pares inconsistentes en la base de prueba, que se resolvieron unificando esa regla (`filtro_activo`).

## 4. Puntaje de matcheabilidad (`app/services/matcheabilidad.py`)

### 4.1 Criterios

| Criterio | Cómo se calcula |
|---|---|
| Perfil buscado | LLM: compara el perfil general con el texto libre en el que la empresa describe a quién busca |
| Experiencia laboral | LLM: relevancia de la experiencia previa, teniendo en cuenta si la empresa la quiere, no la quiere o le da igual |
| Habilidades blandas | LLM: a partir de la presentación, intereses y experiencias no laborales |
| Habilidades duras | LLM: herramientas y conocimientos técnicos contra lo que pide el puesto |
| Desempeño académico | Regla determinística (abajo) |

Los cuatro criterios del LLM se piden en **una sola llamada** con una rúbrica fija (85–100 coincidencia fuerte, 60–84 parcial, 30–59 débil, 0–29 nula) y respuesta JSON estructurada, con una justificación por criterio. Al modelo se le aclara que los requisitos estructurados ya se verificaron, para que no los cuente dos veces.

### 4.2 Criterio académico

Si la búsqueda pide un promedio mínimo *m*, con promedio *x* de la persona:

$$s_{ac}(x) = \begin{cases} 50 + 50\,\dfrac{x-m}{10-m} & x \ge m \\[6pt] 50\,\dfrac{x}{m} & x < m \end{cases}$$

Si la persona no cargó su promedio, vale 0 (no se puede verificar). Si no pide promedio pero sí porcentaje de materias o año de carrera, vale 100 si cumple todo y 0 si no. Si no pide nada, el criterio **no tiene dato**.

### 4.3 Combinación

La empresa elige pesos *wᵢ* que suman 100 (con presets: equilibrado 20/20/15/25/20, foco académico, en experiencia o en habilidades). Con *D* el conjunto de criterios que tienen dato:

$$M(p,b) = \operatorname{round}\!\left(\frac{\sum_{i\in D} w_i\,s_i}{\sum_{i\in D} w_i}\right)$$

Un criterio sin dato no cuenta como cero: su peso se redistribuye proporcionalmente. A la empresa se le muestra el **peso efectivo** de cada criterio (*wᵢ / Σ w*) y su justificación, para que el número no sea una caja negra.

### 4.4 Costo, caché y robustez

- Cada resultado se guarda (`MatchScoreIA`) con un **hash de las entradas** del par. Se recalcula solo si cambian los datos del perfil o de la búsqueda.
- Si la llamada falla, ese par no se reintenta durante una hora.
- Las listas de candidatos traen en bloque los datos de todos los perfiles: una lista de 80–100 candidatos pasó de unas 500 consultas a la base a 28.
- Costo medido: unos **USD 0,0003 por par** a precio de lista de gpt-4o-mini (unos USD 0,005 para una búsqueda con 16 candidatos compatibles).
- Las justificaciones las leen los dos lados, así que se piden sin sujeto ("Tiene experiencia en…"). Cuando el modelo no cumple esa regla se le pide reescribir una vez y, si vuelve a fallar, se corrige con reemplazos fijos.

## 5. Otros usos de IA

| Uso | Entrada | Salida | Control humano |
|---|---|---|---|
| Parseo de CV | PDF | JSON con educación, experiencia, habilidades, idiomas… | La persona revisa todo antes de guardar |
| Redacción del CV | Texto del perfil + indicación | Texto de la sección | Se acepta, se edita o se deshace |
| Pre-revisión de documentos | PDF o imagen de una constancia o título | Tipo, nombre, universidad, carrera y fechas | Reglas fijas deciden; si algo no coincide, revisa una persona |

En la pre-revisión de documentos la IA **extrae** y unas **reglas** deciden (coincidencia de datos, confianza alta, sin señales de alteración, fechas vigentes). No garantiza autenticidad, y así se aclara.

## 6. Datos

- **Modelo relacional** en PostgreSQL con unas 70 tablas: personas, empresas, búsquedas, interacciones, puntajes, chat, avisos, verificaciones.
- **Migraciones manuales** idempotentes (`ADD COLUMN IF NOT EXISTS`), una por iteración del proyecto, que se aplican solas al arrancar.
- **Dataset de demostración sintético** (`cargar_demo.py`): empresas, búsquedas, unos 350 perfiles e interacciones generados con una semilla fija, para reproducir los resultados sin usar datos reales.
- **Privacidad por diseño:** encuestas agregadas con un umbral mínimo de 3 respuestas; el género no se usa para el matching ni se envía a la IA; las notas privadas de la empresa tampoco; el contacto se hace dentro del chat, sin exponer el email.

## 7. Limitaciones y trabajo futuro

- El puntaje del LLM no está calibrado contra resultados reales (contrataciones). Con datos de uso se podría medir si un puntaje más alto predice más contactos y ajustar los pesos por defecto.
- No hay suite de tests automática permanente: cada función se validó con pruebas puntuales.
- El chat funciona con consultas periódicas (polling), no con websockets.
- Falta OCR para CV escaneados.
