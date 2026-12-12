"""
Preguntas propias al aplicar (Ronda 94, 2026-11-21, decisiones de Gonzalo).

La empresa suma hasta 3 preguntas a una búsqueda (gratis o paga): Sí/No, con
una respuesta esperada opcional, o texto corto. El rookee las contesta todas
al aplicar. Contestar lo que la empresa no esperaba NO impide aplicar: la
empresa lo ve marcado ("No cumple: …") y decide. La facultad ve las
respuestas igual que la carta de presentación.

Las respuestas guardan el texto de la pregunta tal como la vio el rookee, así
una edición posterior de la empresa no cambia lo que se le preguntó. Una
pregunta conserva su `id` mientras la empresa no la borre; el front lo manda
de vuelta al editar. La validación de lo que manda la empresa corre en los
schemas (`normalizar`), así vale igual para publicar, editar y programas.
"""
import re
import secrets

from fastapi import HTTPException

MAX_PREGUNTAS = 3
LARGO_PREGUNTA = 200
LARGO_RESPUESTA = 500
TIPOS = ("si_no", "texto")
VALORES_SI_NO = ("si", "no")


_ID = re.compile(r"^[0-9a-f]{8}$")


def normalizar(preguntas):
    """Valida lo que manda la empresa y devuelve la lista para guardar (o None
    si no hay preguntas). Tira ValueError (el schema lo vuelve un 422)."""
    if not preguntas:
        return None
    if not isinstance(preguntas, list):
        raise ValueError("Las preguntas tienen que ser una lista.")
    if len(preguntas) > MAX_PREGUNTAS:
        raise ValueError(f"Podés hacer hasta {MAX_PREGUNTAS} preguntas.")
    salida, usados = [], set()
    for p in preguntas:
        if not isinstance(p, dict):
            raise ValueError("Pregunta inválida.")
        texto = (p.get("texto") or "").strip()
        tipo = p.get("tipo") or "si_no"
        esperada = p.get("esperada") or None
        if not texto:
            raise ValueError("Completá el texto de cada pregunta o sacala.")
        if len(texto) > LARGO_PREGUNTA:
            raise ValueError(f"Cada pregunta puede tener hasta {LARGO_PREGUNTA} caracteres.")
        if tipo not in TIPOS:
            raise ValueError("Tipo de pregunta inválido.")
        if tipo != "si_no" or esperada not in VALORES_SI_NO:
            esperada = None
        pid = p.get("id")
        if not isinstance(pid, str) or not _ID.match(pid) or pid in usados:
            pid = secrets.token_hex(4)
        usados.add(pid)
        salida.append({"id": pid, "texto": texto, "tipo": tipo, "esperada": esperada})
    return salida


def respuestas_validadas(preguntas, respuestas):
    """Lo que contestó el rookee, listo para guardar. Exige todas las
    preguntas. `respuestas` = {pregunta_id: valor}."""
    if not preguntas:
        return None
    respuestas = respuestas or {}
    salida = {}
    for p in preguntas:
        valor = respuestas.get(p["id"])
        valor = valor.strip() if isinstance(valor, str) else None
        if p["tipo"] == "si_no":
            if valor not in VALORES_SI_NO:
                raise HTTPException(status_code=400, detail="Contestá todas las preguntas de la empresa.")
        else:
            if not valor:
                raise HTTPException(status_code=400, detail="Contestá todas las preguntas de la empresa.")
            if len(valor) > LARGO_RESPUESTA:
                raise HTTPException(status_code=400, detail=f"Cada respuesta puede tener hasta {LARGO_RESPUESTA} caracteres.")
        salida[p["id"]] = {"texto": p["texto"], "tipo": p["tipo"], "valor": valor}
    return salida


def para_mostrar(preguntas, respuestas):
    """Una fila por pregunta actual de la búsqueda, con lo que contestó el
    rookee. Si aplicó antes de que existiera, `valor` = None. `cumple` = None
    si la pregunta no tiene respuesta esperada (o no la contestó)."""
    respuestas = respuestas or {}
    filas = []
    for p in preguntas or []:
        r = respuestas.get(p["id"])
        valor = r.get("valor") if r else None
        cumple = None
        if p["tipo"] == "si_no" and p.get("esperada") and valor in VALORES_SI_NO:
            cumple = valor == p["esperada"]
        filas.append({
            "texto": (r or {}).get("texto") or p["texto"], "tipo": p["tipo"],
            "valor": valor, "esperada": p.get("esperada"), "cumple": cumple,
        })
    return filas


def no_cumple(preguntas, respuestas):
    """Textos de las preguntas donde contestó lo que la empresa no esperaba."""
    return [f["texto"] for f in para_mostrar(preguntas, respuestas) if f["cumple"] is False]


def para_facultad(interaccion):
    """Lo que contestó el rookee, sin la respuesta esperada: la facultad ve
    solo lo que sabe el rookee (regla del seguimiento, ver seguimiento.py)."""
    oferta = interaccion.oferta
    return [
        {"texto": f["texto"], "tipo": f["tipo"], "valor": f["valor"]}
        for f in para_mostrar(oferta.preguntas_aplicar if oferta else None, interaccion.respuestas_preguntas)
    ]


def para_rookee(oferta):
    """Las preguntas como las ve el rookee: sin la respuesta esperada (no
    tiene que saber qué quiere escuchar la empresa)."""
    return [{"id": p["id"], "texto": p["texto"], "tipo": p["tipo"]} for p in (oferta.preguntas_aplicar or [])]
