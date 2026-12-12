# rookee

**Plataforma que conecta a estudiantes y jóvenes profesionales con empresas que buscan pasantes, part-time y full-time, usando IA para estimar qué tan bien encaja cada persona en cada búsqueda.**

- 🌐 **Sitio en producción:** https://rookee.ar
- 🎥 **Video demo (5 min):** _[completar con el link de YouTube/Drive]_
- 📄 **Informe técnico:** [docs/informe-tecnico.md](docs/informe-tecnico.md)
- 🎬 **Guion del video:** [docs/guion-demo.md](docs/guion-demo.md)

Proyecto presentado en **TIMMD** (Taller de Investigación con Modelización Matemática y Datos, FIUBA), 2026 2C.

---

## Objetivo

Buscar el primer trabajo suele ser un trabajo en sí mismo: cargar el mismo CV en veinte portales, aplicar a ciegas y no recibir respuesta. Del otro lado, las empresas reciben cientos de postulaciones que no cumplen lo básico y no tienen tiempo de revisarlas.

rookee ataca los dos lados:

- **El rookee** (estudiante o joven profesional) arma su perfil una sola vez, a partir de su CV, y solo ve las búsquedas que de verdad encajan con lo que busca (tipo de puesto, modalidad, horario, zona, carrera). Aplica con un botón y ve en qué estado está cada aplicación.
- **La empresa** publica una búsqueda, define qué requisitos son excluyentes y cuánto pesa cada criterio, y recibe a los candidatos ordenados por un **puntaje de matcheabilidad de 0 a 100**, con la justificación de cada criterio.
- **La facultad** (bolsa de trabajo) ve qué pasa con sus estudiantes, verifica sus documentos y puede revisar las postulaciones.

## Qué hace (resumen de funciones)

| Rol | Funciones principales |
|---|---|
| Rookee | Registro con autocompletado desde el CV (IA) · búsquedas compatibles con filtros duros · "modo match" para responder de a una · aplicar con encuesta anónima · chat con empresas · generador de CV en PDF con 8 plantillas y redacción asistida por IA · verificación de alumno regular o título con pre-revisión por IA |
| Empresa | Publicación de búsquedas en pasos con contador de compatibles en vivo · pesos de matcheabilidad configurables · lista de candidatos ordenada y con desglose por criterio · modo revisión · preselección, entrevista, notas privadas y comparador · chat · estadísticas · equipo con varios usuarios · verificación de CUIT contra AFIP |
| Facultad | Seguimiento de las aplicaciones de sus estudiantes · verificación de documentos · revisión de postulaciones · estadísticas por carrera |
| Administración | Moderación, verificaciones, métricas del producto, estado del sistema |

## Tecnologías y métodos

**Backend:** Python 3.12 · FastAPI · SQLAlchemy 2 · Pydantic 2 · PostgreSQL · JWT + bcrypt + MFA (TOTP) · Playwright (render de PDF)
**Frontend:** React 19 (Create React App) · CSS propio, sin frameworks
**IA:** OpenAI `gpt-4o-mini` detrás de una capa de abstracción (`app/services/ia_provider.py`), usada para:
1. **Matcheabilidad** rookee ↔ búsqueda (modelo híbrido reglas + LLM, ver abajo).
2. **Parseo de CV** en PDF a datos estructurados del perfil (siempre revisados por la persona antes de guardarse).
3. **Redacción y retoque** de secciones del CV generado.
4. **Pre-revisión de documentos** (constancias y títulos, con visión) para verificar estudiantes.

**Servicios externos:** Georef (geolocalización de sedes, datos abiertos del Estado), AfipSDK (padrón de AFIP), Resend (mails), Google Identity Services (login).
**Infraestructura:** Railway (API + Postgres), Vercel (frontend).

### El modelo de matcheabilidad (resumen)

1. **Filtros duros:** antes de puntuar, se descarta a quien no cumple los requisitos excluyentes de la búsqueda (carrera, destinatarios, tipo de puesto, modalidad, franja horaria, zona y los mínimos académicos que la empresa marcó como excluyentes). Los dos lados usan la misma regla: una persona ve una búsqueda si y solo si la empresa la ve como compatible.
2. **Cinco criterios de 0 a 100:**
   - *Perfil buscado, experiencia laboral, habilidades blandas y habilidades duras*: los puntúa el LLM en una sola llamada, con una rúbrica fija y una justificación por criterio.
   - *Desempeño académico*: regla determinística. Con promedio mínimo, el puntaje vale 50 en el mínimo y crece linealmente hasta 100 en 10; con requisitos de avance (% de materias, año) vale 100 o 0.
3. **Combinación:** promedio ponderado con los pesos que elige la empresa (suman 100). Un criterio **sin dato no cuenta como cero**: su peso se reparte entre los demás:

   $$M = \frac{\sum_{i \in D} w_i \, s_i}{\sum_{i \in D} w_i}, \quad D = \{\, i : s_i \text{ tiene dato} \,\}$$

4. **Caché e invalidación:** cada resultado se guarda con un hash de los datos de entrada; se recalcula solo si cambia el perfil o la búsqueda. Si la IA falla, no se reintenta ese par por una hora.

El detalle está en el [informe técnico](docs/informe-tecnico.md) y en `app/services/matcheabilidad.py` y `app/services/matching.py`.

## Cómo se accede

La forma más simple es entrar a **https://rookee.ar** y crear una cuenta de rookee o de empresa.

## Cómo se ejecuta localmente

### Requisitos

- Python 3.12
- Node.js 18 o superior
- PostgreSQL 14 o superior
- Una API key de OpenAI (opcional: sin ella la plataforma funciona, pero sin matcheabilidad ni funciones de IA)

### 1. Base de datos

```bash
createdb rookee
```

### 2. Backend

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate   ·   Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium        # para generar los PDF del CV

cp .env.example .env               # completar DATABASE_URL, SECRET_KEY e IA_API_KEY
python preparar_base.py            # crea las tablas y carga las plantillas del CV
uvicorn app.main:app --reload      # API en http://localhost:8000 (docs en /docs)
```

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env               # REACT_APP_API_URL=http://localhost:8000
npm start                          # http://localhost:3000
```

### 4. Datos de demostración (dataset simulado)

El repo no incluye datos reales. `cargar_demo.py` genera un **dataset sintético**: 18 empresas inventadas con unas 40 búsquedas, unos 350 rookees de distintas carreras y provincias, una facultad, aplicaciones con sus encuestas y preselecciones.

```bash
python cargar_demo.py            # pide una contraseña común para todas las cuentas demo
python cargar_demo.py --sin-ia   # lo mismo, sin calcular la matcheabilidad (no gasta IA)
python cargar_demo.py --borrar   # borra todo lo cargado
```

Cuentas para entrar (con la contraseña elegida):

| Rol | Email |
|---|---|
| Rookee | `rookee@demo.rookee.ar` |
| Empresa | `empresa@demo.rookee.ar` |
| Facultad | `facultad@demo.rookee.ar` |

Empresa y facultad exigen MFA. Para probar sin configurarlo, sumar esos dos emails a `MFA_EMAILS_EXENTOS` en el `.env`.

Para el panel de administración: `python crear_admin.py` y entrar en http://localhost:3000/admin.

## Estructura del repositorio

```
app/
  models/       modelos SQLAlchemy (un archivo por dominio)
  schemas/      validación con Pydantic
  routers/      endpoints REST por rol (alumnos, empresas, facultades, admin, chat…)
  services/     lógica de negocio: matching, matcheabilidad, IA, CV, avisos, planes…
frontend/
  src/          aplicación React (paneles de rookee, empresa, facultad y admin)
  public/       index, íconos, sitemap
brand/          logo y script que genera todas sus versiones
docs/           informe técnico y guion del video
preparar_base.py, init_db.py   creación de tablas
migrar_rondaNN.py              migraciones manuales de esquema (las corre preparar_base.py)
cargar_demo.py                 dataset sintético de demostración
requirements.txt, frontend/package.json   dependencias
Dockerfile                     imagen del backend para el deploy
```

## Datos y privacidad

- El repositorio no contiene datos personales reales ni archivos subidos por usuarios.
- Los datos de la demo son inventados (emails `@demo.rookee.ar`).
- Las respuestas de las encuestas al aplicar son anónimas para la empresa: solo ve totales, y con menos de 3 respuestas no ve nada.
- Las notas privadas de la empresa y el género del rookee nunca se envían a la IA.

## Autor

Gonzalo Adrogué ([@gadrogue](https://github.com/gadrogue)) · FIUBA

## Licencia

© 2026 Gonzalo Adrogué. **Todos los derechos reservados.** El código se publica solo para su evaluación académica; ver [LICENSE](LICENSE).
