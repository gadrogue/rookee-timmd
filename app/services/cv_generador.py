"""
Fase B1-B2 del CV automático — orquestación de la generación del CV (ver
claude/diseno-cv-automatico.md y claude/diseno-cv-reorden-vista-en-vivo.md en
el Project de Cowork). Junta tres cosas: decidir el texto vigente de cada
sección (redactado por IA o el texto crudo del perfil, según el toggle del
alumno), persistir el historial de versiones (SeccionCVGenerado/
VersionSeccionCV — ver app/models/cv_generado.py), y pedirle el PDF a
app/services/cv_render.py (a través de app/services/cv_biblioteca.py, que
resuelve la plantilla/fuente elegidas contra la base — ver Ronda 47).

No confundir con app/services/cv_parser.py (Fase A: LEE un PDF que subió
el alumno y sugiere campos de perfil) — este módulo hace lo inverso:
ESCRIBE un PDF nuevo a partir de los campos ya cargados en el perfil.

--- Ronda 47 (2026-08-23) — múltiples CVs por alumno + plantillas/fuentes
en la base ------------------------------------------------------------------
Dos cambios en la misma ronda, ver claude/diseno-cv-biblioteca-admin.md:

1. `CVGenerado` dejó de ser 1 a 1 con `Alumno` — un alumno puede tener
   varios CVs guardados en paralelo (ej. uno más formal para un rubro y
   otro más creativo para otro), cada uno con su propia plantilla/orden/
   colores/toggles y su propio historial de texto por sección (que ya
   colgaba de `cv_generado_id`, así que no hizo falta tocar ese modelo).
   Todos los puntos de entrada de este módulo ahora aceptan un `cv_id`
   opcional: si se pasa, se opera sobre ESE CV puntual (validando que le
   pertenezca al alumno); si no se pasa (`None`), se opera sobre el CV
   editado más recientemente (`CVGenerado.actualizado_en` más nuevo) —
   decisión confirmada con Gonzalo: no hay un botón de "marcar como
   principal", el último tocado es el que se abre solo. Si el alumno
   todavía no tiene ningún CV, se autoprovisiona uno (mismo criterio que
   ya existía desde la Ronda 42, ahora generalizado a "el primero de la
   lista"). Nuevas operaciones: `listar_cvs_alumno`, `crear_cv_generado`
   (el botón "+ Nuevo CV" del frontend), `renombrar_cv_generado`,
   `eliminar_cv_generado`.

2. Las plantillas y fuentes dejaron de vivir en `cv_render.PLANTILLAS_CV`/
   `FUENTES_CV` (diccionarios fijos en código) — ahora viven en la base
   (`PlantillaCV`/`FuenteCV`, ver app/models/cv_biblioteca.py), con CRUD
   propio en `app/services/cv_biblioteca.py`. Este módulo ya no importa
   esos diccionarios: cada vez que necesita renderizar (vista previa,
   PDF, o el render de prueba al guardar una plantilla nueva desde el
   panel de admin), busca la plantilla/fuente en la base y arma los
   dicts que espera `cv_render.generar_html` — ver `_plantilla_y_fuente_
   para_render`.

--- Ronda 42 (2026-08-20) — todo instantáneo salvo la descarga ------------
Antes, "Generar mi CV"/"Generar de nuevo" (generar_cv) y "Aplicar
personalización" (personalizar_cv) eran los dos únicos puntos de entrada, y
los dos hacían TRES cosas a la vez en cada llamada: (1) escribían el estado
en la base, (2) si correspondía, llamaban a la IA para redactar/pulir
secciones, y (3) siempre volvían a renderizar el PDF entero con Playwright
— aunque lo único que hubiera cambiado fuera, por ejemplo, el color de
acento. Gonzalo pidió que todo sea instantáneo (elegir plantilla, reordenar
secciones, cambiar color/fuente/fondo, tildar un toggle de redacción IA) y
que solo quede un botón explícito para descargar el PDF cuando esté
conforme — así que se separaron las tres responsabilidades:

- `actualizar_layout_cv`: escribe plantilla/orden de secciones/color/fuente/
  fondo. NUNCA llama a la IA ni a Playwright — pensada para llamarse en
  cada cambio visual, sin ningún costo más allá de un UPDATE.
- `actualizar_contenido_cv`: recalcula el texto vigente de las secciones
  cuyo toggle "que la redacte la IA" cambió (compara contra lo ya guardado,
  no vuelve a llamar a la IA para las que no cambiaron) — se llama cuando
  el alumno tilda/destilda un toggle. Tampoco renderiza el PDF.
- `descargar_pdf_cv`: la ÚNICA función que llama a Playwright. Antes de
  renderizar, recalcula TODAS las secciones narrativas desde el perfil
  vigente (forzando el recálculo, no solo las que cambiaron) para
  garantizar que el PDF descargado siempre refleje el estado más reciente
  del perfil — mismo criterio que tenía "Generar de nuevo" antes de esta
  ronda, ahora aplicado solo en el momento de la descarga.
"""
import json
import logging
import os
from app.almacenamiento import carpeta
import uuid
from datetime import datetime, timezone

from app.models.cv_generado import CVGenerado, SeccionCVGenerado, VersionSeccionCV, VersionCV
from app.models.enums import JerarquiaExperiencia, NivelEstudio, EstadoEstudio
from app.services import cv_biblioteca
from app.services.cv_render import (
    generar_html, renderizar_pdf, orden_secciones_normalizado, CLAVES_BLOQUES_CV, TITULOS_SECCION,
    _ETIQUETAS_NIVEL_IDIOMA,
)
from app.services.ia_provider import completar_json_ia, IAProveedorNoConfigurado, IARespuestaInvalida

logger = logging.getLogger(__name__)

# Re-exportados para no romper a quien ya importaba estas excepciones desde
# este módulo (routers/alumnos.py las usa con `type(e).__name__ == "..."`,
# así que en la práctica el módulo de origen no importa para ese chequeo,
# pero se re-exportan igual para poder hacer `except PlantillaCVInexistente`
# explícito acá adentro).
PlantillaCVInexistente = cv_biblioteca.PlantillaCVInexistente
FuenteCVInexistente = cv_biblioteca.FuenteCVInexistente

# Mismas 5 secciones narrativas identificadas en el diseño original — cada
# una tiene su propio toggle "que la redacte la IA o uso mi texto tal cual".
# Los campos no-narrativos (universidad/carrera/promedio, habilidades,
# idiomas) no pasan por acá — ver _bloque_educacion_estructurada/
# _habilidades_html/_lista_idiomas_html en cv_render.py, se arman directo
# desde Alumno.habilidades_lista/idiomas_lista. Estas 5 claves, más esas 3,
# son las 8 de CLAVES_BLOQUES_CV (cv_render.py) — los bloques reordenables.
#
# Ronda 69 (2026-11-04): ahora son TODAS las secciones del CV (las 9 de
# CLAVES_BLOQUES_CV). Educación, Habilidades, Idiomas e Intereses también se
# arman como texto desde el perfil (ver _texto_seccion_sin_ia), así el rookee
# puede pedirle una versión a la IA o editarlas directo en el CV.
SECCIONES_CV = CLAVES_BLOQUES_CV

DIRECTORIO_CV_GENERADOS = carpeta("uploads_cv_generados")

# --- Secciones estructuradas (ver claude/diseno-cv-automatico.md, sección de
# entradas estructuradas) — "experiencia_laboral"/"educacion"/
# "otras_experiencias" ya no son un único Text libre en el Alumno, sino una
# relación a una lista de entradas (ExperienciaLaboral/EducacionAlumno/
# OtraExperienciaAlumno, ver app/models/alumnos.py). El resto del pipeline
# de B1/B2/B3 (VersionSeccionCV.texto como un único string por sección, el
# toggle usa_redaccion_ia, el historial de versiones, el retoque de B3)
# sigue operando sobre un texto por sección sin ningún cambio de modelo: lo
# único que cambia es CÓMO se arma ese texto para estas 3 claves — ver
# _texto_crudo_seccion_entradas más abajo.
_SECCIONES_ENTRADAS = ("experiencia_laboral", "otras_experiencias", "educacion")

_ETIQUETAS_JERARQUIA = {
    JerarquiaExperiencia.PASANTE_TRAINEE: "Pasante/Trainee", JerarquiaExperiencia.JUNIOR: "Junior",
    JerarquiaExperiencia.SEMI_SENIOR: "Semi-Senior", JerarquiaExperiencia.SENIOR: "Senior",
    JerarquiaExperiencia.JEFE_SUPERVISOR: "Jefe/Supervisor", JerarquiaExperiencia.GERENTE_MANAGER: "Gerente/Manager",
    JerarquiaExperiencia.DIRECTOR: "Director", JerarquiaExperiencia.DUEÑO_EMPRENDEDOR: "Dueño/Emprendedor",
}
_ETIQUETAS_ESTADO_ESTUDIO = {
    EstadoEstudio.EN_CURSO: "en curso", EstadoEstudio.COMPLETO: "completo", EstadoEstudio.INCOMPLETO: "incompleto",
}
_MESES_ABREV = {1: "Ene", 2: "Feb", 3: "Mar", 4: "Abr", 5: "May", 6: "Jun",
                7: "Jul", 8: "Ago", 9: "Sep", 10: "Oct", 11: "Nov", 12: "Dic"}


def _fecha_corta(mes, anio):
    if not anio:
        return ""
    return f"{_MESES_ABREV.get(mes, '')} {anio}".strip()


def _rango_fechas_texto(mes_inicio, anio_inicio, mes_fin, anio_fin, actualmente, texto_actualmente="Actualidad"):
    inicio = _fecha_corta(mes_inicio, anio_inicio)
    fin = texto_actualmente if actualmente else _fecha_corta(mes_fin, anio_fin)
    if inicio and fin:
        return f"{inicio} – {fin}"
    return inicio or fin or ""


def _envolver_parentesis(*partes):
    partes = [p for p in partes if p]
    return f"({', '.join(partes)})" if partes else ""


def _encabezado_experiencia(e):
    detalle = [p for p in [e.empresa, _ETIQUETAS_JERARQUIA.get(e.jerarquia)] if p]
    encabezado = e.puesto + (" — " + " · ".join(detalle) if detalle else "")
    paren = _envolver_parentesis(_rango_fechas_texto(e.mes_inicio, e.anio_inicio, e.mes_fin, e.anio_fin, e.actualmente))
    return f"{encabezado} {paren}".strip()


def _encabezado_educacion(e):
    detalle = [p for p in [e.institucion] if p]
    encabezado = e.titulo + (" — " + " · ".join(detalle) if detalle else "")
    rango = _rango_fechas_texto(e.mes_inicio, e.anio_inicio, e.mes_fin, e.anio_fin, e.actualmente, texto_actualmente="en curso")
    estado = _ETIQUETAS_ESTADO_ESTUDIO.get(e.estado_estudio) if (e.estado_estudio and not e.actualmente) else None
    paren = _envolver_parentesis(rango, estado)
    return f"{encabezado} {paren}".strip()


def _encabezado_otra_experiencia(e):
    # "actualmente" (2026-09-18, agregado en el modelo/schema — antes esta
    # sección no tenía "actual", ver OtraExperienciaAlumno en
    # app/models/alumnos.py) — mismo tratamiento que _encabezado_experiencia.
    paren = _envolver_parentesis(_rango_fechas_texto(e.mes_inicio, e.anio_inicio, e.mes_fin, e.anio_fin, e.actualmente))
    return f"{e.titulo} {paren}".strip()


_ARMADORES_ENCABEZADO = {
    "experiencia_laboral": ("experiencias_laborales", _encabezado_experiencia),
    "otras_experiencias": ("otras_experiencias_lista", _encabezado_otra_experiencia),
    "educacion": ("educaciones", _encabezado_educacion),
}


def _texto_crudo_seccion_entradas(clave_seccion: str, alumno, usa_ia: bool) -> dict:
    """Arma el texto de una sección estructurada a partir de sus entradas
    (ver el comentario largo más arriba). Devuelve {"texto": str,
    "advertencias": list[str]} — mismo criterio de degradar con gracia que
    redactar_seccion_ia: si la IA falla al pulir la descripción de alguna
    entrada puntual, esa entrada queda con su descripción cruda (nunca se
    pierde lo que el alumno cargó) y se suma una advertencia.

    Ronda 42: cada entrada se vuelca a un BLOQUE propio — el encabezado
    (puesto/título + fechas, armado en Python, nunca tocado por la IA) en su
    propia línea, seguido de la descripción tal cual (puede tener varias
    líneas si el alumno las escribió así, o quedar en una sola). Los
    bloques de distintas entradas se separan con una línea en blanco
    ("\\n\\n") para que cv_render.py pueda distinguir dónde termina una
    entrada y empieza la siguiente."""
    atributo, armar_encabezado = _ARMADORES_ENCABEZADO[clave_seccion]
    entradas = getattr(alumno, atributo)
    advertencias = []
    bloques = []
    for entrada in entradas:
        encabezado = armar_encabezado(entrada)
        descripcion_cruda = (entrada.descripcion or "").strip()
        if usa_ia and descripcion_cruda:
            resultado = redactar_seccion_ia(clave_seccion, descripcion_cruda)
            descripcion_final = resultado["texto"]
            if resultado["error"]:
                advertencias.append(resultado["error"])
        else:
            descripcion_final = descripcion_cruda
        lineas_bloque = [encabezado] + ([descripcion_final] if descripcion_final else [])
        bloques.append("\n".join(lineas_bloque))
    return {"texto": "\n\n".join(bloques), "advertencias": advertencias}


_SYSTEM_PROMPT_REDACCION = """Sos un asistente que redacta secciones de un CV profesional para estudiantes universitarios y graduados recientes argentinos que buscan una pasantía o su primer empleo, en el marco de una plataforma llamada Rookee.

Te paso el texto que el alumno cargó tal cual en su perfil para una sección puntual, y tenés que devolver una versión pulida y profesional de ESE MISMO contenido: mismo idioma (español), mismo significado, sin inventar datos, logros ni experiencias que el alumno no mencionó. Mejorá redacción, claridad, tono profesional y prolijidad — no agregues información nueva.

Si el texto original tiene varias líneas (por ejemplo, varias tareas separadas por renglón), mantené esa misma estructura de líneas separadas en tu respuesta — no las fusiones en un solo párrafo.

Devolvé ÚNICAMENTE un objeto JSON con esta forma exacta:
{"texto": "<la versión redactada, en español, lista para mostrarse en el CV>"}

Reglas:
- No inventes empresas, cargos, fechas, logros ni habilidades que no estén en el texto original.
- Mantené un largo similar al original (no lo alargues artificialmente ni lo recortes demasiado).
- Si el texto original ya está bien y no hace falta cambiar nada, devolvélo prácticamente igual, solo con correcciones menores."""


# Indicaciones extra por sección (Ronda 69). Gonzalo pidió que en Educación
# la IA pueda "guitarrear": sumar algo que al rookee no se le ocurre poner,
# sin inventar datos concretos.
_GUIA_SECCION = {
    "educacion_estructurada": (
        "Esta es la carrera principal del rookee. Mantené tal cual la primera línea (la carrera) y los datos de "
        "universidad, promedio y egreso. Para esta sección SÍ podés sumar una o dos líneas nuevas que cuenten, "
        "de forma general, en qué te forma esa carrera y que sean valiosas para un empleador (por ejemplo: "
        "\"Formación en gestión de operaciones, análisis de datos y mejora de procesos\"). Tiene que ser algo "
        "verdadero para cualquier estudiante de esa carrera: no inventes materias aprobadas, premios, notas ni "
        "proyectos. Devolvé una idea por línea."
    ),
    "habilidades": (
        "Una habilidad por línea, sin viñetas. Podés nombrarlas de forma más profesional, ordenarlas de la más "
        "a la menos relevante y unir las repetidas, pero no agregues herramientas ni conocimientos nuevos."
    ),
    "idiomas": "Un idioma por línea con la forma \"Idioma — Nivel\". No cambies ningún nivel.",
    "intereses": (
        "Un interés por línea con la forma \"Título: descripción breve\". Podés redactar la descripción de "
        "forma más atractiva para un CV, sin inventar logros."
    ),
}


def redactar_seccion_ia(clave_seccion: str, texto_crudo: str) -> dict:
    """Devuelve {"texto": str, "error": str|None}. Si la IA no está
    configurada o falla, "texto" queda igual al texto crudo (nunca se
    pierde lo que el alumno ya tenía cargado) y "error" explica por qué no
    se pudo redactar — mismo criterio que cv_parser.parsear_cv: preferir
    degradar con gracia antes que romper el flujo completo de generación."""
    try:
        pedido = f"SECCIÓN: {clave_seccion}\nTEXTO ORIGINAL:\n{texto_crudo}"
        if _GUIA_SECCION.get(clave_seccion):
            pedido += f"\n\nINDICACIONES PARA ESTA SECCIÓN:\n{_GUIA_SECCION[clave_seccion]}"
        bruto = completar_json_ia(_SYSTEM_PROMPT_REDACCION, pedido)
        texto = bruto.get("texto")
        if not isinstance(texto, str) or not texto.strip():
            return {"texto": texto_crudo, "error": "La IA no devolvió una redacción válida, se usó el texto original."}
        return {"texto": texto.strip(), "error": None}
    except (IAProveedorNoConfigurado, IARespuestaInvalida) as e:
        return {"texto": texto_crudo, "error": str(e)}


def _texto_educacion_estructurada(alumno) -> str:
    """"Carrera" en la primera línea y "Universidad · Promedio 7,50 · Egreso
    estimado 2025" en la segunda (un graduado dice "Egreso 2024")."""
    carrera = (getattr(alumno, "carrera", None) or "").strip()
    if not carrera:
        return ""
    detalle = []
    if getattr(alumno, "universidad", None):
        detalle.append(alumno.universidad.strip())
    promedio = getattr(alumno, "promedio", None)
    if promedio is not None:
        detalle.append(f"Promedio {promedio:.2f}".replace(".", ","))
    fecha_egreso = getattr(alumno, "fecha_egreso_estimada", None)
    if fecha_egreso:
        graduado = getattr(alumno, "situacion", None) == "graduado"
        detalle.append(f"{'Egreso' if graduado else 'Egreso estimado'} {fecha_egreso.strftime('%Y')}")
    return carrera + ("\n" + " · ".join(detalle) if detalle else "")


def _texto_idiomas(alumno) -> str:
    lineas = []
    for e in getattr(alumno, "idiomas_lista", None) or []:
        nivel = _ETIQUETAS_NIVEL_IDIOMA.get(e.nivel)
        lineas.append(f"{e.idioma} — {nivel}" if nivel else e.idioma)
    return "\n".join(lineas)


def _texto_intereses(alumno) -> str:
    lineas = []
    for e in getattr(alumno, "hobbies_lista", None) or []:
        descripcion = " ".join((e.descripcion or "").split())
        lineas.append(f"{e.titulo}: {descripcion}" if descripcion else e.titulo)
    return "\n".join(lineas)


def _texto_seccion_sin_ia(clave: str, alumno) -> str:
    """Texto crudo de una sección, sin llamar nunca a la IA — usado para
    autoprovisionar/crear un CVGenerado nuevo (para que la vista previa
    aparezca al instante, sin ningún costo de IA de entrada)."""
    if clave in _SECCIONES_ENTRADAS:
        return _texto_crudo_seccion_entradas(clave, alumno, usa_ia=False)["texto"]
    if clave == "educacion_estructurada":
        return _texto_educacion_estructurada(alumno)
    if clave == "habilidades":
        return "\n".join(e.habilidad for e in (getattr(alumno, "habilidades_lista", None) or []))
    if clave == "idiomas":
        return _texto_idiomas(alumno)
    if clave == "intereses":
        return _texto_intereses(alumno)
    return (getattr(alumno, clave) or "").strip()


class CVGeneradoInexistente(Exception):
    pass


class SeccionCVInexistente(Exception):
    pass


class VersionCVInexistente(Exception):
    pass


def _plantilla_clave_default(db) -> str:
    """Clave de plantilla para un CV nuevo — la primera plantilla activa
    (por `orden`), o "minimalista" si por algún motivo no hay ninguna
    activa en la base todavía (no debería pasar tras correr
    migrar_ronda47.py, que siembra 3)."""
    activas = cv_biblioteca.listar_plantillas(db, solo_activas=True)
    return activas[0].clave if activas else "minimalista"


def _crear_cv_nuevo(db, alumno, nombre=None, plantilla_clave=None) -> CVGenerado:
    """Crea un CVGenerado nuevo (con sus 5 secciones narrativas, texto
    crudo del perfil, sin IA) — usado tanto para autoprovisionar el
    primero de un alumno como para el botón explícito "+ Nuevo CV"
    (crear_cv_generado más abajo)."""
    if plantilla_clave is None:
        plantilla_clave = _plantilla_clave_default(db)
    cv_generado = CVGenerado(alumno_id=alumno.id, plantilla=plantilla_clave, nombre=(nombre or "Mi CV").strip() or "Mi CV")
    db.add(cv_generado)
    db.flush()
    for clave in SECCIONES_CV:
        texto_inicial = _texto_seccion_sin_ia(clave, alumno)
        seccion = SeccionCVGenerado(cv_generado_id=cv_generado.id, clave_seccion=clave, usa_redaccion_ia=False)
        db.add(seccion)
        db.flush()
        version = VersionSeccionCV(seccion_id=seccion.id, texto=texto_inicial, instruccion=None)
        db.add(version)
        db.flush()
        seccion.version_vigente_id = version.id
    db.commit()
    db.refresh(cv_generado)
    return asegurar_version_inicial(db, cv_generado, resumen="Primera versión")


def _cv_mas_reciente_o_nuevo(db, alumno) -> CVGenerado:
    cv = (
        db.query(CVGenerado).filter(CVGenerado.alumno_id == alumno.id)
        .order_by(CVGenerado.actualizado_en.desc()).first()
    )
    if cv is not None:
        return cv
    return _crear_cv_nuevo(db, alumno)


def _resolver_cv(db, alumno, cv_id=None) -> CVGenerado:
    """Punto central de la Ronda 47: `cv_id=None` = "el CV editado más
    recientemente, autoprovisionando uno si el alumno no tiene ninguno
    todavía" (comportamiento de siempre, para no romper ningún caller que
    no sepa de multi-CV). `cv_id` puntual = ESE CV, con chequeo de
    ownership (404 vía CVGeneradoInexistente si no existe o no le
    pertenece al alumno — mismo criterio "404, no 403" que el resto del
    proyecto, no se revela si el id existe pero es de otro alumno)."""
    if cv_id is None:
        return _cv_mas_reciente_o_nuevo(db, alumno)
    cv = db.query(CVGenerado).filter(CVGenerado.id == cv_id, CVGenerado.alumno_id == alumno.id).first()
    if cv is None:
        raise CVGeneradoInexistente(f"El CV {cv_id} no existe o no te pertenece.")
    return cv


def obtener_o_crear_cv_generado(db, alumno, cv_id=None) -> CVGenerado:
    """Punto de entrada de GET /alumnos/cv-generado. Ronda 47: acepta un
    `cv_id` opcional (query param) — ver _resolver_cv. Ronda 68: un CV de
    antes del rediseño recibe acá su "Versión inicial" en el historial."""
    return asegurar_version_inicial(db, _resolver_cv(db, alumno, cv_id))


def listar_cvs_alumno(db, alumno) -> list:
    """Punto de entrada de GET /alumnos/cv-generado/lista — todos los CVs
    del alumno, más nuevo editado primero. Autoprovisiona el primero si el
    alumno todavía no tiene ninguno, para que la lista nunca esté vacía en
    la pestaña "Mi CV"."""
    cvs = (
        db.query(CVGenerado).filter(CVGenerado.alumno_id == alumno.id)
        .order_by(CVGenerado.actualizado_en.desc()).all()
    )
    if cvs:
        return cvs
    return [_crear_cv_nuevo(db, alumno)]


def crear_cv_generado(db, alumno, nombre=None) -> CVGenerado:
    """Punto de entrada de POST /alumnos/cv-generado — el botón "+ Nuevo
    CV" del frontend (Ronda 47). Sin límite de CVs por alumno (decisión
    confirmada con Gonzalo, mismo criterio que las carpetas de empresa de
    la Ronda 44). El CV nuevo arranca en blanco desde el perfil actual
    (plantilla default, sin IA, como cualquier autoprovisión) — no
    duplica ningún CV existente; si el alumno quiere partir de uno que ya
    tiene, hoy tiene que rearmarlo a mano (no se pidió una función de
    "duplicar", queda como mejora posible si hace falta)."""
    return _crear_cv_nuevo(db, alumno, nombre=nombre)


def renombrar_cv_generado(db, alumno, cv_id: int, nombre: str) -> CVGenerado:
    cv = _resolver_cv(db, alumno, cv_id)
    cv.nombre = (nombre or "").strip() or "Mi CV"
    db.commit()
    db.refresh(cv)
    return cv


def eliminar_cv_generado(db, alumno, cv_id: int):
    """Borra un CV puntual (con su historial de secciones/versiones, por
    cascade). No hay un mínimo de CVs a mantener — si el alumno borra el
    último, la próxima vez que entre a "Mi CV" se autoprovisiona uno
    nuevo, igual que si nunca hubiera tenido ninguno."""
    cv = _resolver_cv(db, alumno, cv_id)
    db.delete(cv)
    db.commit()


def _plantilla_y_fuente(db, plantilla_clave: str, fuente_id):
    """Resuelve una plantilla y una fuente contra la base (Ronda 47) y arma
    los dicts que espera cv_render.generar_html. Degrada con gracia si la
    fuente elegida ya no existe (se borró desde el panel de admin, algo que
    en principio está bloqueado si está en uso — ver
    cv_biblioteca.eliminar_fuente — pero se cubre igual por las dudas de
    datos viejos/editados a mano)."""
    plantilla_row = cv_biblioteca.obtener_plantilla(db, plantilla_clave, solo_activas=False)
    fuente_id = fuente_id or plantilla_row.fuente_default
    try:
        fuente_row = cv_biblioteca.obtener_fuente(db, fuente_id)
    except cv_biblioteca.FuenteCVInexistente:
        try:
            fuente_row = cv_biblioteca.obtener_fuente(db, plantilla_row.fuente_default)
        except cv_biblioteca.FuenteCVInexistente:
            activas = cv_biblioteca.listar_fuentes(db, solo_activas=True)
            if not activas:
                raise
            fuente_row = activas[0]
    return plantilla_row, fuente_row


# --- Ronda 68 (2026-11-04) — rediseño de "Mi CV": borrador + aplicar + versiones
#
# Antes (Ronda 42) cada cambio se guardaba al instante y no había forma clara
# de volver atrás. Ahora lo guardado en CVGenerado/SeccionCVGenerado es la
# versión APLICADA; el alumno arma un borrador en el frontend (que se
# previsualiza con armar_vista_previa_html, sin guardar nada) y recién al
# apretar "Aplicar cambios" se persiste (aplicar_borrador) y se guarda una
# VersionCV con el estado completo. Restaurar una versión vieja la carga como
# borrador en el frontend; aplicarla crea una versión nueva (nunca se borra
# ninguna).
#
# El "borrador" es un dict con la misma forma en todos lados (lo que manda el
# frontend, lo que devuelve estado_aplicado y lo que se guarda en
# VersionCV.snapshot):
#   {"plantilla", "color_acento", "fuente_id", "color_fondo",
#    "orden_secciones": [{clave, columna}], "secciones_ocultas": [clave],
#    "secciones": {clave: {"modo": "original"|"ia"|"retocado", "texto": str|None}}}
# En modo "original" el texto va en None: sale del perfil EN VIVO al
# renderizar (si el alumno edita su perfil, el CV lo refleja). "ia" y
# "retocado" llevan el texto guardado. La descarga renderiza exactamente lo
# aplicado: ya no vuelve a llamar a la IA en cada descarga (lo hacía desde la
# Ronda 42, y además pisaba los retoques).

MODOS_SECCION = ("original", "ia", "retocado")


def _modo_seccion(seccion: SeccionCVGenerado) -> str:
    """Modo de una sección guardada. Las filas de antes de la Ronda 68 no
    tienen `modo`: si la versión vigente vino de un retoque (tiene
    instrucción) se toma como 'retocado', si no se deduce del toggle viejo."""
    if seccion.modo in MODOS_SECCION:
        return seccion.modo
    if seccion.version_vigente is not None and seccion.version_vigente.instruccion:
        return "retocado"
    return "ia" if seccion.usa_redaccion_ia else "original"


def texto_original_seccion(clave: str, alumno) -> str:
    """El texto del perfil tal cual, para cualquier sección del CV."""
    return _texto_seccion_sin_ia(clave, alumno)


def _ocultas_de(cv_generado: CVGenerado) -> list:
    try:
        crudo = json.loads(cv_generado.secciones_ocultas) if cv_generado.secciones_ocultas else []
    except (TypeError, ValueError):
        crudo = []
    return [c for c in crudo if c in CLAVES_BLOQUES_CV]


def estado_aplicado(cv_generado: CVGenerado) -> dict:
    """El borrador (ver arriba) que corresponde a lo aplicado hoy en este CV."""
    secciones = {}
    por_clave = {s.clave_seccion: s for s in cv_generado.secciones}
    for clave in SECCIONES_CV:
        seccion = por_clave.get(clave)
        modo = _modo_seccion(seccion) if seccion is not None else "original"
        texto = seccion.version_vigente.texto if (seccion is not None and seccion.version_vigente) else None
        secciones[clave] = {"modo": modo, "texto": texto if modo != "original" else None}
    return {
        "plantilla": cv_generado.plantilla,
        "color_acento": cv_generado.color_acento,
        "fuente_id": cv_generado.fuente_id,
        "color_fondo": cv_generado.color_fondo,
        "orden_secciones": orden_secciones_normalizado(_orden_secciones_de(cv_generado)),
        "secciones_ocultas": _ocultas_de(cv_generado),
        "secciones": secciones,
    }


def _normalizar_borrador(borrador: dict) -> dict:
    """Completa y limpia un borrador que vino del frontend: orden completo,
    solo claves conocidas, y una sección en 'ia' sin texto pasa a 'original'.
    Ronda 69: una sección 'retocado' (editada a mano por el rookee) SÍ puede
    quedar vacía — borró el texto en el CV, y entonces no se muestra."""
    secciones_in = borrador.get("secciones") or {}
    secciones = {}
    for clave in SECCIONES_CV:
        s = secciones_in.get(clave) or {}
        modo = s.get("modo") if s.get("modo") in MODOS_SECCION else "original"
        texto = (s.get("texto") or "").strip()
        if modo == "ia" and not texto:
            modo = "original"
        secciones[clave] = {"modo": modo, "texto": texto if modo != "original" else None}
    vistas = set()
    ocultas = []
    for c in borrador.get("secciones_ocultas") or []:
        if c in CLAVES_BLOQUES_CV and c not in vistas:
            ocultas.append(c)
            vistas.add(c)
    return {
        "plantilla": borrador.get("plantilla"),
        "color_acento": borrador.get("color_acento"),
        "fuente_id": borrador.get("fuente_id"),
        "color_fondo": borrador.get("color_fondo"),
        "orden_secciones": orden_secciones_normalizado(borrador.get("orden_secciones")),
        "secciones_ocultas": ocultas,
        "secciones": secciones,
    }


def _textos_para_render(borrador: dict, alumno) -> dict:
    textos = {}
    for clave, s in borrador["secciones"].items():
        textos[clave] = (s["texto"] or "") if s["modo"] != "original" else texto_original_seccion(clave, alumno)
    return textos


def _html_de_borrador(db, alumno, borrador: dict, vista_previa: bool) -> str:
    plantilla_row, fuente_row = _plantilla_y_fuente(db, borrador["plantilla"], borrador["fuente_id"])
    return generar_html(
        alumno, cv_biblioteca.plantilla_a_dict(plantilla_row), borrador["color_acento"],
        cv_biblioteca.fuente_a_dict(fuente_row), _textos_para_render(borrador, alumno),
        color_fondo=borrador["color_fondo"], vista_previa=vista_previa,
        orden_secciones=borrador["orden_secciones"],
        fuentes_precarga=cv_biblioteca.fuentes_google_para_precarga(db) if vista_previa else None,
        secciones_ocultas=borrador["secciones_ocultas"],
    )


def armar_vista_previa_html(db, alumno, borrador: dict) -> str:
    """Punto de entrada de POST /alumnos/cv-generado/vista-previa: el HTML de
    un borrador (o de una versión vieja que el alumno está mirando), sin
    guardar nada y sin pasar por Playwright. Precarga todas las fuentes
    activas para que el frontend pueda cambiar --font-stack/--accent en vivo
    sobre este mismo HTML mientras el alumno mueve el color o la letra.
    Levanta PlantillaCVInexistente si la plantilla no existe."""
    return _html_de_borrador(db, alumno, _normalizar_borrador(borrador), vista_previa=True)


def _efectivos(db, borrador: dict) -> dict:
    """Color/fuente/fondo efectivos (None = default de la plantilla), para
    comparar dos estados sin que "None" vs. "el default" cuente como cambio."""
    try:
        plantilla_row = cv_biblioteca.obtener_plantilla(db, borrador["plantilla"], solo_activas=False)
        defaults = (plantilla_row.color_default, plantilla_row.fuente_default, plantilla_row.fondo_default)
    except cv_biblioteca.PlantillaCVInexistente:
        defaults = (None, None, None)
    return {
        "color_acento": (borrador["color_acento"] or defaults[0] or "").lower(),
        "fuente_id": borrador["fuente_id"] or defaults[1],
        "color_fondo": (borrador["color_fondo"] or defaults[2] or "").lower(),
    }


_ETIQUETA_MODO = {"original": "tu texto", "ia": "versión IA", "retocado": "editada"}


def _resumen_cambios(db, antes: dict, despues: dict) -> str:
    """Qué cambió entre dos estados, en texto para el historial. Vacío = nada."""
    partes = []
    if antes["plantilla"] != despues["plantilla"]:
        try:
            nombre = cv_biblioteca.obtener_plantilla(db, despues["plantilla"], solo_activas=False).nombre
        except cv_biblioteca.PlantillaCVInexistente:
            nombre = despues["plantilla"]
        partes.append(f"plantilla {nombre}")
    ef_antes, ef_despues = _efectivos(db, antes), _efectivos(db, despues)
    if ef_antes["color_acento"] != ef_despues["color_acento"]:
        partes.append("color")
    if ef_antes["color_fondo"] != ef_despues["color_fondo"]:
        partes.append("color de fondo")
    if ef_antes["fuente_id"] != ef_despues["fuente_id"]:
        try:
            nombre_fuente = cv_biblioteca.obtener_fuente(db, ef_despues["fuente_id"]).nombre
        except cv_biblioteca.FuenteCVInexistente:
            nombre_fuente = ef_despues["fuente_id"]
        partes.append(f"tipografía {nombre_fuente}")
    if antes["orden_secciones"] != despues["orden_secciones"]:
        partes.append("orden de las secciones")
    ocultas_antes, ocultas_despues = set(antes["secciones_ocultas"]), set(despues["secciones_ocultas"])
    for clave in CLAVES_BLOQUES_CV:
        if clave in ocultas_despues and clave not in ocultas_antes:
            partes.append(f"sacaste {TITULOS_SECCION[clave]}")
        elif clave in ocultas_antes and clave not in ocultas_despues:
            partes.append(f"volviste a incluir {TITULOS_SECCION[clave]}")
    for clave in SECCIONES_CV:
        sa, sd = antes["secciones"][clave], despues["secciones"][clave]
        if sa["modo"] != sd["modo"] or (sd["modo"] != "original" and sa["texto"] != sd["texto"]):
            partes.append(f"{TITULOS_SECCION[clave]} ({_ETIQUETA_MODO[sd['modo']]})")
    if not partes:
        return ""
    texto = " · ".join(partes)
    return texto[0].upper() + texto[1:]


def _guardar_version(db, cv_generado: CVGenerado, estado: dict, resumen: str) -> VersionCV:
    ultima = cv_generado.versiones_cv[0].numero if cv_generado.versiones_cv else 0
    version = VersionCV(cv_generado_id=cv_generado.id, numero=ultima + 1, resumen=resumen, snapshot=json.dumps(estado))
    db.add(version)
    db.flush()
    db.refresh(cv_generado)
    return version


def asegurar_version_inicial(db, cv_generado: CVGenerado, resumen: str = "Versión inicial") -> CVGenerado:
    """Todo CV tiene al menos una versión en el historial: la de cuando se
    creó (o, para los CVs de antes de la Ronda 68, lo que tenían aplicado al
    abrirse por primera vez con el rediseño)."""
    if not cv_generado.versiones_cv:
        _guardar_version(db, cv_generado, estado_aplicado(cv_generado), resumen)
        db.commit()
        db.refresh(cv_generado)
    return cv_generado


class SinCambios(Exception):
    pass


def aplicar_borrador(db, alumno, borrador: dict, cv_id=None) -> dict:
    """Punto de entrada de POST /alumnos/cv-generado/aplicar: guarda el
    borrador como lo aplicado de este CV y suma una versión al historial.
    Levanta PlantillaCVInexistente/FuenteCVInexistente si la elección no es
    válida (una plantilla nueva tiene que estar activa; la que el CV ya tenía
    sigue valiendo aunque la hayan desactivado) y SinCambios si el borrador
    es igual a lo aplicado. Nunca llama a la IA."""
    cv_generado = _resolver_cv(db, alumno, cv_id)
    asegurar_version_inicial(db, cv_generado)
    nuevo = _normalizar_borrador(borrador)
    cv_biblioteca.obtener_plantilla(db, nuevo["plantilla"], solo_activas=(nuevo["plantilla"] != cv_generado.plantilla))
    if nuevo["fuente_id"] is not None:
        cv_biblioteca.obtener_fuente(db, nuevo["fuente_id"])

    anterior = estado_aplicado(cv_generado)
    resumen = _resumen_cambios(db, anterior, nuevo)
    if not resumen:
        raise SinCambios("No hay cambios para aplicar.")

    cv_generado.plantilla = nuevo["plantilla"]
    cv_generado.color_acento = nuevo["color_acento"]
    cv_generado.fuente_id = nuevo["fuente_id"]
    cv_generado.color_fondo = nuevo["color_fondo"]
    cv_generado.orden_secciones = json.dumps(nuevo["orden_secciones"])
    cv_generado.secciones_ocultas = json.dumps(nuevo["secciones_ocultas"]) if nuevo["secciones_ocultas"] else None

    por_clave = {s.clave_seccion: s for s in cv_generado.secciones}
    for clave in SECCIONES_CV:
        s_nueva = nuevo["secciones"][clave]
        seccion = por_clave.get(clave)
        if seccion is None:
            seccion = SeccionCVGenerado(cv_generado_id=cv_generado.id, clave_seccion=clave)
            db.add(seccion)
            db.flush()
        seccion.modo = s_nueva["modo"]
        seccion.usa_redaccion_ia = s_nueva["modo"] == "ia"
        texto = s_nueva["texto"] if s_nueva["modo"] != "original" else texto_original_seccion(clave, alumno)
        vigente = seccion.version_vigente.texto if seccion.version_vigente else None
        if texto != vigente:
            version_seccion = VersionSeccionCV(seccion_id=seccion.id, texto=texto or "", instruccion=None)
            db.add(version_seccion)
            db.flush()
            seccion.version_vigente = version_seccion

    db.flush()
    db.refresh(cv_generado)
    version = _guardar_version(db, cv_generado, estado_aplicado(cv_generado), resumen)
    cv_generado.actualizado_en = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cv_generado)
    return {"cv_generado": cv_generado, "version": version}


def listar_versiones_cv(db, alumno, cv_id=None) -> list:
    """Punto de entrada de GET /alumnos/cv-generado/versiones — más nueva primero."""
    cv_generado = _resolver_cv(db, alumno, cv_id)
    asegurar_version_inicial(db, cv_generado)
    return list(cv_generado.versiones_cv)


def snapshot_de_version(version: VersionCV) -> dict:
    try:
        return _normalizar_borrador(json.loads(version.snapshot))
    except (TypeError, ValueError):
        return _normalizar_borrador({})


def descargar_pdf_cv(db, alumno, cv_id=None) -> dict:
    """Punto de entrada de GET /alumnos/cv-generado/descargar: la ÚNICA
    acción que dispara Playwright. Renderiza exactamente lo aplicado (las
    secciones en "tu texto" salen del perfil vigente). Devuelve
    {"pdf_bytes": bytes, "cv_generado": CVGenerado}; si Playwright falla la
    excepción se propaga tal cual."""
    cv_generado = _resolver_cv(db, alumno, cv_id)
    html_final = _html_de_borrador(db, alumno, estado_aplicado(cv_generado), vista_previa=False)
    pdf_bytes = renderizar_pdf(html_final)

    os.makedirs(DIRECTORIO_CV_GENERADOS, exist_ok=True)
    nombre_archivo = f"{uuid.uuid4().hex}.pdf"
    ruta_pdf = os.path.join(DIRECTORIO_CV_GENERADOS, nombre_archivo)
    with open(ruta_pdf, "wb") as f:
        f.write(pdf_bytes)
    cv_generado.ruta_pdf = ruta_pdf
    cv_generado.pdf_generado_en = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cv_generado)
    return {"pdf_bytes": pdf_bytes, "cv_generado": cv_generado}


def _orden_secciones_de(cv_generado: CVGenerado):
    try:
        return json.loads(cv_generado.orden_secciones) if cv_generado.orden_secciones else None
    except (TypeError, ValueError):
        return None


# --- Textos con IA (nunca guardan nada: el resultado va al borrador) ---------

def redactar_seccion_desde_perfil(alumno, clave_seccion: str) -> dict:
    """Punto de entrada de POST /alumnos/cv-generado/secciones/{clave}/redaccion-ia:
    la "Versión IA" de una sección, a partir del texto del perfil. Devuelve
    {"texto": str, "advertencia": str|None}; si el perfil no tiene nada en
    esa sección, texto vacío y advertencia."""
    if clave_seccion in _SECCIONES_ENTRADAS:
        resultado = _texto_crudo_seccion_entradas(clave_seccion, alumno, usa_ia=True)
        if not resultado["texto"]:
            return {"texto": "", "advertencia": "Todavía no cargaste nada en esta sección de tu perfil."}
        advertencia = " / ".join(dict.fromkeys(resultado["advertencias"])) or None
        return {"texto": resultado["texto"], "advertencia": advertencia}
    crudo = texto_original_seccion(clave_seccion, alumno)
    if not crudo:
        return {"texto": "", "advertencia": "Todavía no cargaste nada en esta sección de tu perfil."}
    resultado = redactar_seccion_ia(clave_seccion, crudo)
    return {"texto": resultado["texto"], "advertencia": resultado["error"]}


_SYSTEM_PROMPT_RETOQUE = """Sos un asistente que retoca una sección de un CV profesional para estudiantes universitarios y graduados recientes argentinos que buscan una pasantía o su primer empleo, en el marco de una plataforma llamada Rookee.

Te paso el texto ACTUAL de una sección del CV (ya redactado, tal como está hoy) y una indicación puntual del alumno sobre cómo quiere que cambie. Aplicá la indicación sobre ese texto y devolvé la versión ajustada: mismo idioma (español), sin inventar datos, logros ni experiencias que no estén ya en el texto actual, y sin ignorar lo que pide el alumno.

Devolvé ÚNICAMENTE un objeto JSON con esta forma exacta:
{"texto": "<la versión retocada, en español, lista para mostrarse en el CV>"}

Reglas:
- No inventes empresas, cargos, fechas, logros ni habilidades que no estén ya en el texto actual.
- Aplicá específicamente lo que pide la indicación (achicar, alargar, cambiar el tono, poner énfasis en algo puntual, etc.) — no hagas una reescritura genérica que ignore el pedido.
- Si la indicación no se puede aplicar con sentido al texto dado, devolvé el texto actual prácticamente sin cambios.
- Si el texto actual tiene varias entradas separadas por una línea en blanco, cada una con un encabezado en su primera línea (ej. "Analista Jr. — Empresa SA (Ene 2023 – Actualidad)") seguido de la descripción en las líneas siguientes, mantené exactamente esa misma cantidad de entradas, en el mismo orden, separadas de la misma forma, y no toques la primera línea de cada entrada (fechas, puesto, empresa, institución) — ajustá solo las líneas de descripción que siguen, según la indicación."""


def redactar_seccion_ia_con_instruccion(clave_seccion: str, texto_actual: str, instruccion: str) -> dict:
    """Parte del texto que el alumno ve hoy en esa sección (sea el suyo, el
    de la IA o uno ya retocado) y le aplica una indicación libre. Mismo
    criterio de degradar con gracia que el resto del módulo: si la IA no
    está configurada o falla, "texto" queda igual al actual y "error"
    explica por qué."""
    try:
        bruto = completar_json_ia(
            _SYSTEM_PROMPT_RETOQUE,
            f"SECCIÓN: {clave_seccion}\nTEXTO ACTUAL:\n{texto_actual}\n\nINDICACIÓN DEL ALUMNO:\n{instruccion}",
        )
        texto = bruto.get("texto")
        if not isinstance(texto, str) or not texto.strip():
            return {"texto": texto_actual, "error": "La IA no devolvió una redacción válida, no se aplicó ningún cambio."}
        return {"texto": texto.strip(), "error": None}
    except (IAProveedorNoConfigurado, IARespuestaInvalida) as e:
        return {"texto": texto_actual, "error": str(e)}


def proponer_retoque(clave_seccion: str, texto_actual: str, instruccion: str) -> dict:
    """Punto de entrada de POST /alumnos/cv-generado/secciones/{clave}/propuesta:
    una propuesta de la IA que el alumno acepta o rechaza en el frontend.
    No guarda nada. Devuelve {"texto", "advertencia"}."""
    resultado = redactar_seccion_ia_con_instruccion(clave_seccion, texto_actual, instruccion)
    return {"texto": resultado["texto"], "advertencia": resultado["error"]}
