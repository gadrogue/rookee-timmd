"""Links firmados de la foto de perfil (2026-11-05).

La foto se muestra con un `<img>`, que no puede mandar el token de sesión. Por
eso el link lleva una clave firmada: solo la recibe quien ya tiene permiso para
ver ese perfil en la respuesta de la API (`Alumno.foto_url`).

La clave es la misma durante una ventana de 24 horas, para que el navegador
pueda guardar la imagen, y vale entre 24 y 48 horas. Está atada a la foto:
cambiarla invalida los links anteriores."""
import time

from jose import JWTError, jwt

VENTANA_SEGUNDOS = 24 * 60 * 60


def token_foto(alumno_id: int, foto_id: int) -> str:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    ventana = int(time.time()) // VENTANA_SEGUNDOS
    return jwt.encode(
        {"tipo": "foto", "a": alumno_id, "f": foto_id, "exp": (ventana + 2) * VENTANA_SEGUNDOS},
        SECRET_KEY, algorithm=ALGORITHM,
    )


def token_foto_valido(token: str, alumno_id: int, foto_id: int) -> bool:
    from app.auth_jwt import ALGORITHM, SECRET_KEY
    try:
        p = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return False
    return p.get("tipo") == "foto" and p.get("a") == alumno_id and p.get("f") == foto_id
