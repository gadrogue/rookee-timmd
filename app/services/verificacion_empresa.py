"""Verificación automática de cuenta de empresa (2026-09-15, pedido de
Gonzalo). Combina dos señales independientes, cada una guardada por separado
en Empresa (ver app/models/empresas.py) para que un futuro panel de revisión
manual pueda ver el detalle de qué pasó cada chequeo, no solo el veredicto
final:

1. CUIT contra el padrón público de AFIP (constancia de inscripción,
   ws_sr_constancia_inscripcion) — vía AfipSDK (https://afipsdk.com), que
   media el certificado digital/SOAP oficial detrás de una API REST simple.
   Plan elegido con Gonzalo el 2026-09-15: el free tier de AfipSDK (gratis,
   1.000 consultas/mes). Si además la razón social que devuelve AFIP
   coincide (comparación tolerante) con la que declaró la empresa al
   registrarse, esa es la segunda parte de esta señal.
2. Dominio del email de registro contra el dominio del sitio web declarado
   en el perfil (Empresa.sitio_web) — señal negativa si el email es de un
   proveedor genérico (Gmail/Hotmail/etc.) o no coincide.

`recalcular_verificacion_empresa` es el orquestador que combina ambas
señales en `estado_verificacion_empresa` (ver EstadoVerificacionEmpresa en
app/models/enums.py para la regla de combinación completa). No hace commit
— el llamador decide cuándo, mismo criterio que el resto de los servicios
del proyecto (ver app/services/matching.py).

Si AFIPSDK_ACCESS_TOKEN no está configurada en el .env, la consulta de CUIT
se salta (no autoverifica por default) y la cuenta queda en PENDIENTE_
REVISION con motivo explícito — mismo criterio que IA_API_KEY vacía en
app/services/ia_provider.py: la feature se degrada, no rompe nada."""
import os
import re
import unicodedata
import difflib
from dataclasses import dataclass
from urllib.parse import urlparse
from datetime import datetime, timezone
import httpx

from app.services import sistema
from sqlalchemy.orm import object_session
from app.database import SessionLocal
from app.models.empresas import Empresa
from app.models.enums import EstadoVerificacionEmpresa

AFIPSDK_BASE_URL = "https://app.afipsdk.com/api/v1"
# CUIT "representada" de desarrollo que ofrece AfipSDK para probar sin
# certificado propio (ver docs.afipsdk.com) — en producción hay que
# reemplazarlo por el CUIT real de Gonzalo con el servicio "Constancia de
# Inscripción" habilitado en AFIP (Clave Fiscal nivel 2 o superior), vía
# AFIPSDK_CUIT_REPRESENTADA en el .env.
AFIPSDK_CUIT_REPRESENTADA_DEV = "20409378472"

# Dominios de proveedores de email genéricos/personales (2026-09-15, pedido
# de Gonzalo) — nunca cuentan como señal positiva de "el email pertenece a
# la empresa", aunque coincidan por accidente con el sitio web.
DOMINIOS_EMAIL_GENERICOS = {
    "gmail.com", "hotmail.com", "hotmail.com.ar", "outlook.com", "outlook.com.ar",
    "yahoo.com", "yahoo.com.ar", "live.com", "icloud.com", "protonmail.com",
}

_SUFIJOS_RAZON_SOCIAL = (
    " sociedad anonima", " sociedad de responsabilidad limitada",
    " s.a.s.", " sas", " s.r.l.", " srl", " s.a.", " sa", " s.c.", " sc",
)


@dataclass
class ResultadoPadronAfip:
    consultado: bool          # False si no se pudo ni intentar (falta config / error de red)
    valido: bool | None       # None si no se pudo determinar; True/False si se pudo consultar
    razon_social: str | None
    motivo: str | None        # detalle legible para Empresa.verificacion_motivo


def _normalizar_razon_social(s: str) -> str:
    """Mayúsculas/tildes/"S.A." vs "SA" no deberían hacer fallar la
    comparación (pedido explícito de Gonzalo) — se sacan tildes, se pasa a
    minúsculas, se recorta el sufijo de tipo societario más común al final,
    y se sacan signos de puntuación."""
    s = (s or "").strip().lower()
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    for sufijo in _SUFIJOS_RAZON_SOCIAL:
        if s.endswith(sufijo):
            s = s[: -len(sufijo)]
            break
    s = re.sub(r"[^\w\s]", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def razon_social_coincide(declarada: str, razon_afip: str, umbral: float = 0.80) -> bool:
    """Comparación tolerante (no exact match) entre la razón social que
    cargó la empresa y la que devuelve AFIP."""
    a, b = _normalizar_razon_social(declarada), _normalizar_razon_social(razon_afip)
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= umbral


def _dominio_de_email(email: str) -> str | None:
    if not email or "@" not in email:
        return None
    return email.strip().lower().rsplit("@", 1)[-1]


def _dominio_de_url(url: str) -> str | None:
    if not url or not url.strip():
        return None
    url = url.strip()
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.\-]*://", url):
        url = "https://" + url
    dominio = (urlparse(url).netloc or "").lower().split(":")[0]
    if dominio.startswith("www."):
        dominio = dominio[4:]
    return dominio or None


def es_dominio_email_generico(email: str) -> bool:
    dominio = _dominio_de_email(email)
    return dominio in DOMINIOS_EMAIL_GENERICOS if dominio else False


def dominio_email_coincide_con_sitio(email: str, sitio_web: str | None) -> bool | None:
    """None = no determinable todavía (la empresa no cargó `sitio_web`) —
    distinto de False, que significa "se pudo comparar y no coincide" (o el
    email es de un dominio genérico, que nunca cuenta como señal positiva
    aunque por accidente coincidiera)."""
    if not sitio_web or not sitio_web.strip():
        return None
    if es_dominio_email_generico(email):
        return False
    dominio_email, dominio_sitio = _dominio_de_email(email), _dominio_de_url(sitio_web)
    if not dominio_email or not dominio_sitio:
        return None
    return (
        dominio_email == dominio_sitio
        or dominio_email.endswith("." + dominio_sitio)
        or dominio_sitio.endswith("." + dominio_email)
    )


MOTIVO_DOCUMENTO = "Recibimos tu constancia de inscripción de AFIP: la estamos revisando."


def dominio_confirmado(empresa: Empresa) -> bool | None:
    """Señal del dominio (Ronda 103): un email confirmado con un código que es
    del dominio del sitio web. None = no cargó sitio web."""
    if not empresa.sitio_web or not empresa.sitio_web.strip():
        return None
    if not empresa.verificacion_email_dominio:
        return False
    return bool(dominio_email_coincide_con_sitio(empresa.verificacion_email_dominio, empresa.sitio_web))


def _afipsdk_credenciales():
    # Corregido 2026-09-15 (Gonzalo probó el onboarding real de AfipSDK): la
    # cuenta se crea con login de Google, no hay usuario/contraseña propios
    # de AfipSDK. La API se autentica con un "access token" único (Bearer),
    # que se genera en el dashboard de app.afipsdk.com — no con esas
    # credenciales de login. Ver AFIPSDK_ACCESS_TOKEN más abajo.
    access_token = os.getenv("AFIPSDK_ACCESS_TOKEN", "").strip()
    cuit_representada = os.getenv("AFIPSDK_CUIT_REPRESENTADA", "").strip() or AFIPSDK_CUIT_REPRESENTADA_DEV
    entorno = os.getenv("AFIPSDK_ENVIRONMENT", "prod").strip() or "prod"
    return access_token, cuit_representada, entorno


def _pem_de_entorno(nombre: str) -> str | None:
    """Certificado o clave privada de ARCA en texto PEM (2026-12-03). Acepta
    el valor con saltos de línea reales o con "\\n" escritos (algunos paneles
    de variables no dejan pegar varias líneas)."""
    valor = os.getenv(nombre, "").strip()
    if not valor:
        return None
    return valor.replace("\\r\\n", "\n").replace("\\n", "\n")


def _certificado_arca() -> dict:
    """En producción AFIP exige el certificado propio (alias `rookee` del CUIT
    representado, con la relación a ws_sr_constancia_inscripcion). En dev
    AfipSDK usa el suyo y no hacen falta."""
    cert, key = _pem_de_entorno("AFIPSDK_CERT"), _pem_de_entorno("AFIPSDK_KEY")
    return {"cert": cert, "key": key} if cert and key else {}


def consultar_padron_afip(cuit: str) -> ResultadoPadronAfip:
    """Consulta la constancia de inscripción del CUIT contra AFIP vía
    AfipSDK. AfipSDK maneja el certificado/SOAP oficial
    (ws_sr_constancia_inscripcion) detrás de una API REST: primero pide un
    token de sesión (POST /afip/auth, autenticado con el access token de la
    cuenta de AfipSDK como Bearer — no son credenciales de AFIP), y con el
    token/sign que devuelve esa llamada se hace la consulta real (POST
    /afip/requests, método `getPersona_v2`).

    Probado contra producción el 2026-12-03 con el certificado propio
    (AFIPSDK_CERT/AFIPSDK_KEY, CUIT representado de Gonzalo): una persona
    jurídica trae `personaReturn.datosGenerales.razonSocial` y `estadoClave`;
    una física, `nombre` y `apellido` en vez de `razonSocial`.

    Si AFIPSDK_ACCESS_TOKEN no está en el .env, no se intenta nada — se
    devuelve consultado=False (mismo criterio que IA_API_KEY vacía en
    app/services/ia_provider.py)."""
    access_token, cuit_representada, entorno = _afipsdk_credenciales()
    if not access_token:
        return ResultadoPadronAfip(
            consultado=False, valido=None, razon_social=None,
            motivo="Verificación de CUIT no configurada (falta AFIPSDK_ACCESS_TOKEN en el .env).",
        )
    certificado = _certificado_arca()
    if entorno == "prod" and not certificado:
        return ResultadoPadronAfip(
            consultado=False, valido=None, razon_social=None,
            motivo="Verificación de CUIT no configurada (faltan AFIPSDK_CERT y AFIPSDK_KEY para producción).",
        )
    headers = {"Authorization": f"Bearer {access_token}"}
    try:
        with httpx.Client(timeout=20.0) as client:
            auth = client.post(f"{AFIPSDK_BASE_URL}/afip/auth", headers=headers, json={
                "environment": entorno, "tax_id": cuit_representada, "wsid": "ws_sr_constancia_inscripcion",
                **certificado,
            })
            auth.raise_for_status()
            auth_data = auth.json()
            token, sign = auth_data.get("token"), auth_data.get("sign")
            if not token or not sign:
                return ResultadoPadronAfip(
                    consultado=False, valido=None, razon_social=None,
                    motivo="AfipSDK no devolvió credenciales de sesión válidas.",
                )

            resp = client.post(f"{AFIPSDK_BASE_URL}/afip/requests", headers=headers, json={
                "environment": entorno, "method": "getPersona_v2", "wsid": "ws_sr_constancia_inscripcion",
                "params": {
                    "token": token, "sign": sign, "cuitRepresentada": cuit_representada,
                    "idPersona": int(cuit),
                },
            })
        # Cuenta contra el tope mensual del plan de AfipSDK ("Estado del sistema").
        sistema.sumar("afip_consulta")
    except Exception as e:
        sistema.registrar_error("afip", f"CUIT {cuit}: {e}")
        return ResultadoPadronAfip(
            consultado=False, valido=None, razon_social=None,
            motivo=f"No se pudo consultar el padrón de AFIP (servicio no disponible: {e}).",
        )

    # AFIP devuelve 422 con "No existe persona con ese Id" cuando el CUIT no
    # existe (confirmado 2026-09-15 probando contra la API real) — es un
    # resultado válido de la consulta (CUIT inválido), no una falla del
    # servicio, así que se distingue de cualquier otro error HTTP.
    if resp.status_code == 422:
        mensaje = (resp.json().get("message") or "") if resp.headers.get("content-type", "").startswith("application/json") else ""
        if "no existe persona" in mensaje.lower():
            return ResultadoPadronAfip(consultado=True, valido=False, razon_social=None,
                                        motivo="El CUIT no existe en el padrón de AFIP.")
    if resp.status_code >= 400:
        sistema.registrar_error("afip", f"CUIT {cuit}: HTTP {resp.status_code} — {resp.text[:200]}")
        return ResultadoPadronAfip(
            consultado=False, valido=None, razon_social=None,
            motivo=f"No se pudo consultar el padrón de AFIP (servicio no disponible: HTTP {resp.status_code} — {resp.text[:200]}).",
        )
    data = resp.json()

    if not data:
        return ResultadoPadronAfip(consultado=True, valido=False, razon_social=None,
                                    motivo="El CUIT no existe en el padrón de AFIP.")

    persona_return = data.get("personaReturn") or data
    # AFIP puede devolver 200 con `errorConstancia` en vez de `datosGenerales`
    # para un CUIT que existe pero tiene algún problema (clave inactiva,
    # verificaciones pendientes, etc. — confirmado 2026-09-15 probando contra
    # la API real) — se trata como CUIT inválido, con el motivo real de AFIP.
    error_constancia = persona_return.get("errorConstancia")
    if error_constancia:
        detalle = "; ".join(error_constancia.get("error") or []) or "motivo no informado por AFIP"
        return ResultadoPadronAfip(consultado=True, valido=False, razon_social=None,
                                    motivo=f"El CUIT no está activo en AFIP ({detalle}).")

    datos_generales = persona_return.get("datosGenerales") or {}
    estado = (datos_generales.get("estadoClave") or "").strip().upper()
    razon_social = datos_generales.get("razonSocial") or " ".join(
        filter(None, [datos_generales.get("nombre"), datos_generales.get("apellido")])
    ).strip() or None

    if estado and estado != "ACTIVO":
        return ResultadoPadronAfip(consultado=True, valido=False, razon_social=razon_social,
                                    motivo=f"El CUIT está dado de baja en AFIP (estado: {estado}).")
    return ResultadoPadronAfip(consultado=True, valido=True, razon_social=razon_social, motivo=None)


def _combinar_estado(empresa: Empresa, motivo_cuit_no_disponible: str | None):
    """Regla de combinación (elegida y confirmada con Gonzalo, 2026-09-15):
    CUIT inválido/inexistente/de baja -> RECHAZADO sin más chequeos. CUIT
    válido + razón social coincide + dominio de email coincide -> VERIFICADO_
    AUTOMATICO. CUIT válido pero falla alguna otra señal (o el sitio web
    todavía no está cargado) -> PENDIENTE_REVISION con el detalle de qué
    falló. Si un admin ya verificó manualmente, esa decisión no se pisa con
    un recálculo automático posterior (ej. la empresa vuelve a tocar
    "Verificar")."""
    if empresa.estado_verificacion_empresa == EstadoVerificacionEmpresa.VERIFICADO_MANUAL:
        return EstadoVerificacionEmpresa.VERIFICADO_MANUAL, empresa.verificacion_motivo
    # Rechazada a mano por el admin (Ronda 103): tampoco se pisa.
    if empresa.verificacion_rechazo_admin:
        return EstadoVerificacionEmpresa.RECHAZADO, empresa.verificacion_motivo

    if empresa.verificacion_cuit_valido is None:
        # El detalle técnico (falta el token, AFIP caído) queda en "Estado del
        # sistema" del admin; la empresa lee esto.
        motivo = "Todavía no pudimos consultar tu CUIT en AFIP. Lo volvemos a intentar."
        if empresa.documento_verificacion is not None:
            motivo = MOTIVO_DOCUMENTO
        return EstadoVerificacionEmpresa.PENDIENTE_REVISION, motivo

    if empresa.verificacion_cuit_valido is False:
        return EstadoVerificacionEmpresa.RECHAZADO, "El CUIT no existe o está dado de baja en el padrón de AFIP."

    fallas = []
    if not empresa.verificacion_cuit_razon_social_coincide:
        fallas.append("la razón social de tu cuenta no coincide con la que informa AFIP")
    if not empresa.verificacion_dominio_email_coincide:
        fallas.append("falta confirmar un email del dominio de tu sitio web")

    if not fallas:
        return EstadoVerificacionEmpresa.VERIFICADO_AUTOMATICO, None
    if empresa.documento_verificacion is not None:
        return EstadoVerificacionEmpresa.PENDIENTE_REVISION, MOTIVO_DOCUMENTO
    return EstadoVerificacionEmpresa.PENDIENTE_REVISION, "Para verificar tu empresa: " + "; ".join(fallas) + "."


def recalcular_verificacion_empresa(empresa: Empresa, forzar_afip: bool = True) -> None:
    """Recalcula las señales de verificación de `empresa` y el estado
    combinado. No hace commit — el llamador decide cuándo.

    `forzar_afip=False` recalcula solo la señal de dominio (usa el resultado
    de CUIT que ya estaba guardado, si había uno) — se usa cuando lo único
    que cambió fue `sitio_web`, para no gastar una consulta de AFIP sin
    necesidad. Si el CUIT nunca se llegó a consultar (`verificacion_cuit_valido`
    sigue en None), se consulta igual sin importar este flag.

    Si el resultado pasa a verificada o a rechazada, manda el aviso por mail
    (preferencia `email_verificacion_cuenta`, 2026-09-28)."""
    verificada_antes, estado_antes = bool(empresa.verificada), empresa.estado_verificacion_empresa
    _recalcular_senales(empresa, forzar_afip)
    db = object_session(empresa)
    if db is not None:
        from app.services import avisos, planes
        if empresa.verificada and not verificada_antes:
            planes.otorgar_regalo(db, empresa)
        avisos.enviar_mails(
            avisos.verificacion_empresa(db, empresa, verificada_antes, estado_antes)
        )


def _recalcular_senales(empresa: Empresa, forzar_afip: bool) -> None:
    motivo_cuit_no_disponible = None
    if forzar_afip or empresa.verificacion_cuit_valido is None:
        resultado_cuit = consultar_padron_afip(empresa.cuit)
        if resultado_cuit.consultado:
            empresa.verificacion_cuit_valido = resultado_cuit.valido
            empresa.verificacion_cuit_razon_social_afip = resultado_cuit.razon_social
            empresa.verificacion_cuit_razon_social_coincide = (
                razon_social_coincide(empresa.razon_social, resultado_cuit.razon_social)
                if resultado_cuit.valido and resultado_cuit.razon_social else False
            )
        else:
            motivo_cuit_no_disponible = resultado_cuit.motivo

    empresa.verificacion_dominio_email_coincide = dominio_confirmado(empresa)
    empresa.verificacion_fecha = datetime.now(timezone.utc)
    empresa.estado_verificacion_empresa, empresa.verificacion_motivo = _combinar_estado(empresa, motivo_cuit_no_disponible)
    empresa.verificada = empresa.estado_verificacion_empresa in (
        EstadoVerificacionEmpresa.VERIFICADO_AUTOMATICO, EstadoVerificacionEmpresa.VERIFICADO_MANUAL,
    )


# Wrapper para BackgroundTask (mismo patrón que precalcular_matcheabilidad_
# oferta_bg en app/services/matching.py): abre su propia sesión de DB en vez
# de reusar la del request, porque para cuando el background task corre, la
# sesión original ya está cerrada.
def recalcular_verificacion_empresa_bg(empresa_id: int) -> None:
    db = SessionLocal()
    try:
        empresa = db.get(Empresa, empresa_id)
        if empresa is None:
            return
        recalcular_verificacion_empresa(empresa)
        db.commit()
    except Exception as e:
        print(f"[ERROR] recalcular_verificacion_empresa_bg falló para empresa {empresa_id}: {e}")
    finally:
        db.close()


# --- Facultades (2026-09-28) ---------------------------------------------
# Mismo padrón de AFIP, sobre el CUIT de la universidad que declara la
# facultad. Solo guarda el resultado (lo ve el admin al aprobar); no aprueba
# nada solo. Abre su propia sesión, igual que recalcular_verificacion_empresa_bg.
def verificar_cuit_facultad_bg(facultad_id: int) -> None:
    from app.models.facultades import Facultad
    db = SessionLocal()
    try:
        f = db.get(Facultad, facultad_id)
        if f is None or not f.cuit:
            return
        r = consultar_padron_afip(f.cuit)
        f.cuit_afip_valido = r.valido if r.consultado else None
        f.cuit_razon_social_afip = r.razon_social
        f.cuit_motivo = r.motivo
        db.commit()
    except Exception as e:
        print(f"[ERROR] verificar_cuit_facultad_bg falló para facultad {facultad_id}: {e}")
    finally:
        db.close()


def razon_social_coincide_universidad(universidad: str, razon_afip: str | None) -> bool | None:
    """¿La razón social de AFIP corresponde a la universidad elegida? Se saca
    la sigla entre paréntesis ("Universidad de Buenos Aires (UBA)")."""
    if not razon_afip or not universidad:
        return None
    return razon_social_coincide(re.sub(r"\s*\([^)]*\)\s*$", "", universidad), razon_afip)
