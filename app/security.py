import re
from passlib.context import CryptContext

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hashear_password(p): return pwd_context.hash(p)
def verificar_password(p, h): return pwd_context.verify(p, h)

def validar_fortaleza_password(password):
    if len(password) < 8: return False, "Debe tener al menos 8 caracteres."
    if not re.search(r"[A-Z]", password): return False, "Debe tener al menos una mayúscula."
    if not re.search(r"[a-z]", password): return False, "Debe tener al menos una minúscula."
    if not re.search(r"\d", password): return False, "Debe tener al menos un número."
    if not re.search(r'[!@#$%^&*(),.?":{}|<>_\-]', password): return False, "Debe tener al menos un símbolo (por ejemplo, ! . _ -)."
    return True, ""

PDF_MAGIC_BYTES = b"%PDF"
MAX_PDF_SIZE_BYTES = 5 * 1024 * 1024

def validar_archivo_pdf(contenido, nombre):
    if not nombre.lower().endswith(".pdf"): return False, "El archivo debe tener extensión .pdf"
    if len(contenido) > MAX_PDF_SIZE_BYTES: return False, "El archivo supera el límite de 5 MB."
    if not contenido.startswith(PDF_MAGIC_BYTES): return False, "El archivo no es un PDF válido."
    return True, ""
