"""
Dónde se guardan los archivos que suben los usuarios (CVs, fotos, logos,
certificados, constancias, CVs generados, adjuntos del chat).

`DIRECTORIO_ARCHIVOS` (variable de entorno) es la carpeta base. En Railway
apunta al volumen persistente (ej. `/data`): sin volumen, el disco del
contenedor arranca vacío en cada deploy y se pierden todos los archivos.
Sin la variable se usa la raíz del repo, como siempre en desarrollo local.

En la base se guarda la ruta absoluta de cada archivo, así que cambiar esta
variable en un entorno que ya tiene archivos deja esas rutas viejas
apuntando a la carpeta anterior (habría que moverlos y actualizar las filas).
"""
import os
from dotenv import load_dotenv

load_dotenv()

RAIZ_PROYECTO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIRECTORIO_BASE = os.getenv("DIRECTORIO_ARCHIVOS", "").strip() or RAIZ_PROYECTO


def carpeta(nombre: str) -> str:
    """Ruta absoluta de una carpeta de archivos subidos (ej. "uploads_cvs")."""
    return os.path.join(DIRECTORIO_BASE, nombre)
