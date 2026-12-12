# Imagen de deploy del backend (FastAPI). Basada en la imagen oficial de
# Playwright (ya trae Chromium + todas las dependencias de sistema que
# necesita para renderizar el CV en PDF — ver app/services/cv_render.py),
# así no hay que instalar a mano las ~30 libs de sistema de Chromium
# headless en una imagen Python pelada.
FROM mcr.microsoft.com/playwright/python:v1.47.0-jammy

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Directorios de uploads (gitignored, se recrean vacíos en cada deploy;
# si se monta un volumen persistente de Railway, se monta en estas mismas
# rutas para que sobrevivan al redeploy).
RUN mkdir -p uploads_cvs uploads_certificados uploads_constancias uploads_fotos uploads_logos uploads_cv_generados uploads_mensajes_chat

# Railway inyecta $PORT en runtime — no hardcodear 8000 acá.
# preparar_base.py crea las tablas que falten y, en una base nueva, carga las
# plantillas del CV. Los archivos subidos van a $DIRECTORIO_ARCHIVOS (el
# volumen de Railway, ver app/almacenamiento.py).
CMD ["sh", "-c", "python preparar_base.py && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
