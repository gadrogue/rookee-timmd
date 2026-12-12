"""Pre-revisión con IA de los documentos de verificación (Ronda 65,
2026-11-03, pedido de Gonzalo).

Cuando un estudiante sube su constancia de alumno regular, o un graduado su
título / analítico / constancia de título en trámite, la IA lee el
documento (texto del PDF, o la imagen si es JPG/PNG) y extrae qué es, a
nombre de quién, de qué universidad y carrera, y las fechas. La DECISIÓN no
la toma la IA sino `_evaluar` (reglas fijas sobre lo que extrajo):

  - Todo coincide con el perfil, confianza alta y sin señales de
    alteración → la cuenta queda VERIFICADO_AUTOMATICO.
  - Cualquier otra cosa → sigue PENDIENTE_REVISION para el admin o la
    facultad, con el motivo en `ArchivoConstancia.revision_ia_detalle`.

La IA no puede garantizar que un documento sea auténtico (un PDF editado
pasa igual) — es una pre-revisión, no un control antifraude. Sin
IA_API_KEY, o con un PDF escaneado sin texto, el documento queda para
revisión manual como antes.
"""
import logging
from datetime import date, datetime, timezone

from app.database import SessionLocal
from app.models.alumnos import ArchivoConstancia
from app.models.enums import EstadoVerificacionEstudiante as EV
from app.services import avisos
from app.services.ia_provider import completar_json_ia, IAProveedorNoConfigurado
from app.services.situacion import TIPOS_DOCUMENTO, ANIOS_GRADUADO_RECIENTE, limite_egreso_reciente, vencimiento_documento

log = logging.getLogger(__name__)

APROBADO, A_REVISAR, NO_PROCESADO = "aprobado", "a_revisar", "no_procesado"

# Cuánto vale una constancia de alumno regular o de título en trámite:
# VIGENCIA_DOCUMENTO_DIAS de app/services/situacion.py (12 meses desde que se
# emitió, 2026-12-02; antes la constancia valía 180 días).
# Tolerancia entre la fecha de egreso del documento y la del perfil.
TOLERANCIA_EGRESO_DIAS = 60
MIN_CARACTERES_TEXTO = 40

_SYSTEM_PROMPT = """Sos un asistente que lee documentos académicos argentinos (constancias de alumno regular, títulos universitarios, certificados analíticos y constancias de título en trámite) para pre-verificar la cuenta de un usuario en una plataforma de empleo para estudiantes y graduados recientes. Tenés que extraer datos del documento y compararlos con los del perfil. No decidas si se aprueba: solo informá lo que ves, con honestidad. Si algo no se puede leer o no está, poné null o false.

Respondé SOLO con un JSON con estas claves:
- "es_documento_esperado": true si el documento es del tipo esperado (o equivalente: por ejemplo un diploma de título cuando se espera un título).
- "tipo_detectado": qué documento es, en pocas palabras.
- "nombre_en_documento": nombre completo de la persona tal como figura, o null.
- "nombre_coincide": true si es la misma persona del perfil (tolerá tildes, mayúsculas, segundos nombres u orden distinto).
- "universidad_en_documento": universidad/facultad que emite el documento, o null.
- "universidad_coincide": true si es la misma universidad del perfil (tolerá siglas y nombres de facultad de esa universidad).
- "carrera_en_documento": carrera o título, o null.
- "carrera_coincide": true si es la misma carrera del perfil (tolerá "Ingeniería en X" vs "Ingeniero en X", "Lic." vs "Licenciatura", etc.).
- "fecha_emision": fecha de emisión del documento en formato AAAA-MM-DD, o null.
- "fecha_egreso": fecha de egreso / de finalización de la carrera / de aprobación de la última materia en formato AAAA-MM-DD, o null (solo para títulos, analíticos y títulos en trámite).
- "senales_de_alteracion": true si ves indicios de que el documento fue editado o no es real (textos superpuestos, tipografías mezcladas, datos incoherentes).
- "confianza": "alta", "media" o "baja", según qué tan legible y claro es el documento.
- "observaciones": 1 o 2 frases en español para la persona que revise a mano."""


def _armar_user_prompt(alumno, tipo_documento, texto):
    perfil = (
        f"Nombre: {alumno.nombre} {alumno.apellido}\n"
        f"Universidad: {alumno.universidad}\n"
        f"Carrera: {alumno.carrera}\n"
        f"Situación: {'graduado/a' if alumno.situacion == 'graduado' else 'estudiante'}\n"
    )
    if alumno.situacion == "graduado" and alumno.fecha_egreso_estimada:
        perfil += f"Fecha de egreso declarada: {alumno.fecha_egreso_estimada.isoformat()}\n"
    prompt = (
        f"Documento esperado: {TIPOS_DOCUMENTO.get(tipo_documento, tipo_documento)}\n"
        f"Fecha de hoy: {date.today().isoformat()}\n\n"
        f"Datos del perfil:\n{perfil}\n"
    )
    if texto:
        prompt += f"Texto extraído del documento:\n\"\"\"\n{texto[:8000]}\n\"\"\""
    else:
        prompt += "El documento va como imagen adjunta."
    return prompt


def _fecha(valor):
    try:
        return date.fromisoformat(str(valor)[:10]) if valor else None
    except ValueError:
        return None


def _evaluar(alumno, tipo_documento, r):
    """Reglas fijas sobre lo que extrajo la IA. Devuelve (estado, motivos)."""
    motivos = []
    if not r.get("es_documento_esperado"):
        motivos.append(f"No parece ser un/a {TIPOS_DOCUMENTO.get(tipo_documento, tipo_documento).lower()} (la IA leyó: {r.get('tipo_detectado') or 'no identificado'}).")
    if not r.get("nombre_coincide"):
        motivos.append(f"El nombre del documento ({r.get('nombre_en_documento') or 'no legible'}) no coincide con el del perfil.")
    if not r.get("universidad_coincide"):
        motivos.append(f"La universidad del documento ({r.get('universidad_en_documento') or 'no legible'}) no coincide con la del perfil.")
    if not r.get("carrera_coincide"):
        motivos.append(f"La carrera del documento ({r.get('carrera_en_documento') or 'no legible'}) no coincide con la del perfil.")
    if r.get("senales_de_alteracion"):
        motivos.append("La IA vio posibles señales de alteración del documento.")
    if r.get("confianza") != "alta":
        motivos.append(f"La IA no pudo leer el documento con seguridad (confianza {r.get('confianza') or 'desconocida'}).")

    hoy = date.today()
    emision = _fecha(r.get("fecha_emision"))
    egreso = _fecha(r.get("fecha_egreso"))
    if tipo_documento in ("constancia_alumno_regular", "titulo_en_tramite"):
        if emision is None:
            motivos.append("No se encontró la fecha de emisión del documento.")
        elif emision > hoy or vencimiento_documento(tipo_documento, emitido=emision) <= hoy:
            motivos.append(f"La fecha de emisión ({emision.strftime('%d/%m/%Y')}) no es reciente: el documento ya venció.")
    if tipo_documento in ("titulo", "analitico", "titulo_en_tramite"):
        if egreso is None:
            if tipo_documento != "titulo_en_tramite":
                motivos.append("No se encontró la fecha de egreso en el documento.")
        else:
            if egreso < limite_egreso_reciente() or egreso > hoy:
                motivos.append(f"La fecha de egreso del documento ({egreso.strftime('%d/%m/%Y')}) no es de los últimos {ANIOS_GRADUADO_RECIENTE} años.")
            if alumno.fecha_egreso_estimada and abs((egreso - alumno.fecha_egreso_estimada).days) > TOLERANCIA_EGRESO_DIAS:
                motivos.append(
                    f"La fecha de egreso del documento ({egreso.strftime('%d/%m/%Y')}) no coincide con la del perfil "
                    f"({alumno.fecha_egreso_estimada.strftime('%d/%m/%Y')})."
                )
    return (A_REVISAR if motivos else APROBADO), motivos


def _leer_documento(constancia):
    """(texto, imagenes) para mandarle a la IA, o (None, None) si no hay
    nada legible."""
    ruta = constancia.ruta_archivo.lower()
    if ruta.endswith(".pdf"):
        from app.services.cv_parser import extraer_texto_pdf, PDFSinTextoLegible
        try:
            with open(constancia.ruta_archivo, "rb") as f:
                texto = extraer_texto_pdf(f)
        except PDFSinTextoLegible:
            return None, None
        return (texto, []) if len(texto.strip()) >= MIN_CARACTERES_TEXTO else (None, None)
    mime = "image/png" if ruta.endswith(".png") else "image/jpeg"
    with open(constancia.ruta_archivo, "rb") as f:
        return "", [(mime, f.read())]


def revisar_documento(db, constancia):
    """Corre la pre-revisión y guarda el resultado en la constancia. Si
    aprueba, y la constancia sigue siendo la que está en revisión, verifica
    la cuenta. Devuelve la lista de mails a mandar."""
    alumno = constancia.alumno
    estado, detalle, r = NO_PROCESADO, None, {}
    try:
        texto, imagenes = _leer_documento(constancia)
        if texto is None:
            detalle = "El PDF no tiene texto legible (¿está escaneado?). Revisalo a mano."
        else:
            r = completar_json_ia(_SYSTEM_PROMPT, _armar_user_prompt(alumno, constancia.tipo_documento, texto), imagenes=imagenes)
            estado, motivos = _evaluar(alumno, constancia.tipo_documento, r)
            # Vale desde que se emitió, no desde que se subió.
            emision = _fecha(r.get("fecha_emision"))
            if emision and emision <= date.today():
                constancia.vence_el = vencimiento_documento(constancia.tipo_documento, emitido=emision)
            partes = motivos + ([f"Observaciones de la IA: {r['observaciones']}"] if r.get("observaciones") else [])
            detalle = "\n".join(partes) or None
    except IAProveedorNoConfigurado:
        detalle = "La revisión automática no está configurada. Revisalo a mano."
    except Exception as e:  # noqa: BLE001 — cualquier falla deja el documento para revisión manual
        log.exception("Falló la pre-revisión con IA de la constancia %s", constancia.id)
        detalle = f"No se pudo hacer la revisión automática ({type(e).__name__}). Revisalo a mano."

    constancia.revision_ia_estado = estado
    constancia.revision_ia_detalle = detalle
    constancia.revision_ia_fecha = datetime.now(timezone.utc)
    emails = []
    if (
        estado == APROBADO
        and alumno.estado_verificacion_estudiante == EV.PENDIENTE_REVISION
        and alumno.constancia_activa is not None and alumno.constancia_activa.id == constancia.id
    ):
        alumno.estado_verificacion_estudiante = EV.VERIFICADO_AUTOMATICO
        # Si se registró sin fecha de finalización (es opcional), la del
        # título aprobado la completa, con la misma precisión de mes y año.
        egreso = _fecha(r.get("fecha_egreso")) if alumno.situacion == "graduado" else None
        if egreso and alumno.fecha_egreso_estimada is None:
            alumno.fecha_egreso_estimada = egreso.replace(day=1)
        emails = avisos.verificacion_estudiante(db, alumno, aprobada=True, commit=False)
    elif (
        alumno.estado_verificacion_estudiante == EV.PENDIENTE_REVISION
        and alumno.constancia_activa is not None and alumno.constancia_activa.id == constancia.id
    ):
        # Quedó para revisión manual: avisa a la facultad y a los admins (Ronda 70).
        emails = avisos.documento_para_revisar(db, alumno, commit=False)
    db.commit()
    return emails


def revisar_documento_bg(constancia_id):
    """Wrapper para BackgroundTasks: abre su propia sesión (ver el fix de
    DetachedInstanceError en app/services/matching.py)."""
    db = SessionLocal()
    try:
        constancia = db.query(ArchivoConstancia).filter(ArchivoConstancia.id == constancia_id).first()
        if not constancia:
            return
        emails = revisar_documento(db, constancia)
        if emails:
            avisos.enviar_mails(emails)
    finally:
        db.close()
