"""
Capa de abstracción de proveedor de IA — usada por la matcheabilidad
oferta-alumno (ver claude/diseno-matcheabilidad-ia.md en el proyecto y
app/services/matcheabilidad.py, todavía sin implementar — es el próximo
paso del plan).

Hoy el sistema usa un único proveedor (OpenAI, GPT-4o mini — decisión de
Gonzalo), pero se separa acá para no atar el resto del código a un SDK
puntual. Agregar otro proveedor más adelante (por ejemplo Anthropic) es
sumar una función `_completar_json_<proveedor>` en este archivo y un caso
más en `completar_json_ia` — nada fuera de este módulo debería tener que
cambiar.

Variables de entorno esperadas en .env:
    IA_PROVIDER=openai
    IA_MODELO=gpt-4o-mini
    IA_API_KEY=...

Mientras IA_API_KEY no esté cargada (es el caso hoy, a propósito — ver
ronda 11 del roadmap: se decidió no cargarla hasta llegar a este paso),
completar_json_ia lanza IAProveedorNoConfigurado en vez de fallar con un
error críptico del SDK. Quien la llama (app/services/matcheabilidad.py)
puede capturar ese caso puntual y guardar "todavía no calculado" para ese
candidato, sin que se rompa nada del resto del flujo (publicar/editar
oferta, editar perfil, etc. tienen que seguir funcionando aunque la IA no
esté configurada o falle).
"""
import json
import os

class IAProveedorNoConfigurado(Exception):
    """La matcheabilidad IA todavía no tiene API key cargada en .env.
    No es un error de una llamada puntual — es un estado esperado
    mientras se termina de implementar/configurar la funcionalidad."""

class IARespuestaInvalida(Exception):
    """El proveedor respondió, pero no con el JSON que se le pidió (texto
    vacío, JSON mal formado, faltan las claves esperadas). Se separa de
    los errores de red/rate-limit del SDK para que quien llama pueda
    loguear un mensaje más claro si hace falta."""

def completar_json_ia(system_prompt: str, user_prompt: str, imagenes: list[tuple[str, bytes]] | None = None) -> dict:
    """Le pide al proveedor de IA configurado en .env una respuesta en
    JSON y la devuelve ya parseada (dict).

    `imagenes` (opcional, Ronda 65): lista de (tipo MIME, bytes) que se
    mandan junto al user_prompt — se usa para leer fotos de títulos y
    constancias (ver app/services/revision_documentos.py).

    Lanza:
      - IAProveedorNoConfigurado si falta IA_API_KEY.
      - ValueError si IA_PROVIDER no es un proveedor soportado.
      - IARespuestaInvalida si la respuesta no es JSON parseable.
      - Lo que tire el SDK del proveedor (rate limit, timeout, etc.) sin
        capturar — la decisión de qué hacer con eso es de quien llama.
    """
    api_key = os.getenv("IA_API_KEY")
    if not api_key:
        raise IAProveedorNoConfigurado(
            "Falta IA_API_KEY en .env. La matcheabilidad con IA está "
            "implementada pero no configurada todavía — ver "
            "claude/diseno-matcheabilidad-ia.md en el proyecto."
        )
    proveedor = os.getenv("IA_PROVIDER", "openai")
    modelo = os.getenv("IA_MODELO", "gpt-4o-mini")
    if proveedor == "openai":
        contenido = _completar_openai(system_prompt, user_prompt, api_key, modelo, imagenes or [])
    else:
        raise ValueError(f"IA_PROVIDER='{proveedor}' no soportado todavía. Proveedores disponibles: openai.")
    try:
        return json.loads(contenido)
    except (TypeError, json.JSONDecodeError) as e:
        raise IARespuestaInvalida(f"El proveedor no devolvió JSON válido: {e!r}. Contenido crudo: {contenido!r}") from e

def _completar_openai(system_prompt: str, user_prompt: str, api_key: str, modelo: str, imagenes=()) -> str:
    # Import perezoso a propósito: si el SDK de OpenAI no está instalado
    # y esta función nunca llega a llamarse (ej. correr el resto del
    # backend sin tocar nada de matcheabilidad), el resto del proyecto no
    # se rompe por un import que falta.
    from openai import OpenAI
    import base64
    cliente = OpenAI(api_key=api_key)
    contenido_usuario = user_prompt
    if imagenes:
        contenido_usuario = [{"type": "text", "text": user_prompt}] + [
            {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{base64.b64encode(datos).decode()}"}}
            for mime, datos in imagenes
        ]
    respuesta = cliente.chat.completions.create(
        model=modelo,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": contenido_usuario},
        ],
        response_format={"type": "json_object"},
        temperature=0.2,  # queremos scores consistentes entre corridas, no creatividad
    )
    return respuesta.choices[0].message.content
