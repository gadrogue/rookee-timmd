"""
Panel de administración — API de plantillas/fuentes del CV automático
(ronda 47) y de verificación manual de estudiantes/empresas. Toda la API
está protegida por app.admin_auth.verificar_admin (login de administrador
+ MFA, ver POST /admin/login). La interfaz es la página React
`/panel-admin` (frontend/src/PanelAdmin.js); el panel HTML viejo
(`GET /admin/panel`) se eliminó el 2026-09-25 para que exista un solo
panel. El resto de la API del panel (métricas, usuarios, ofertas,
reportes) está en app/routers/admin_panel.py.
"""
import os
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.mfa import Administrador
from app.rate_limit import limitar
from app.schemas.auth import GoogleLoginInput, LoginInput, MfaPendienteOutput
from app.services.google_auth import TokenGoogleInvalido, validar_id_token_google
from app.security import verificar_password
from app.auth_jwt import crear_token, crear_token_mfa
from app.services import mfa as mfa_service
from app.admin_auth import verificar_admin
from app.services import cv_biblioteca
from app.models.alumnos import Alumno, ArchivoConstancia
from app.models.empresas import Empresa, DocumentoVerificacionEmpresa
from app.models.enums import EstadoVerificacionEstudiante, EstadoVerificacionEmpresa
from app.services.verificacion_empresa import recalcular_verificacion_empresa
from app.services import avisos, planes
from app.services import situacion as situacion_service
from app.services.registro_admin import registrar
from app.schemas.admin import (
    PlantillaCVAdminOutput, CrearPlantillaCVInput, ActualizarPlantillaCVInput,
    FuenteCVAdminOutput, CrearFuenteCVInput, ActualizarFuenteCVInput,
    ConstanciaPendienteOutput, EmpresaPendienteVerificacionOutput,
)

router = APIRouter(prefix="/admin", tags=["Admin — CV automático"])


def _plantilla_a_output(p) -> PlantillaCVAdminOutput:
    return PlantillaCVAdminOutput(
        clave=p.clave, nombre=p.nombre, descripcion=p.descripcion, html=p.html,
        color_default=p.color_default, fuente_default=p.fuente_default, fondo_default=p.fondo_default,
        columnas=p.columnas, columna_oscura=p.columna_oscura, activa=p.activa, orden=p.orden,
    )


def _fuente_a_output(f) -> FuenteCVAdminOutput:
    return FuenteCVAdminOutput(
        clave=f.clave, nombre=f.nombre, css_stack=f.css_stack, google_fonts=f.google_fonts,
        activa=f.activa, orden=f.orden,
    )


def _manejar_error(e: Exception):
    nombre = type(e).__name__
    if nombre in ("PlantillaCVInexistente", "FuenteCVInexistente"):
        raise HTTPException(status_code=404, detail=str(e))
    if nombre in ("ClaveDuplicada", "PlantillaCVInvalida"):
        raise HTTPException(status_code=400, detail=str(e))
    if nombre == "RecursoEnUso":
        raise HTTPException(status_code=409, detail=str(e))
    raise e


@router.post("/login", response_model=MfaPendienteOutput)
def login_admin(datos: LoginInput, request: Request, db: Session = Depends(get_db)):
    """Paso 1 del login de admin (email + contraseña). Devuelve el token
    intermedio de MFA; la sesión completa sale de POST /auth/mfa/verificar
    (o /auth/mfa/enrolar/confirmar la primera vez)."""
    limitar(request, "login-admin", maximo=5, ventana_seg=300, extra=datos.email)
    admin = db.query(Administrador).filter(Administrador.email == datos.email, Administrador.activo == True).first()
    ok = verificar_password(datos.password, admin.password_hash) if admin else False
    if not admin or not ok:
        raise HTTPException(status_code=401, detail="Email o contraseña incorrectos.")
    if not mfa_service.mfa_exigido("admin", admin.email):
        return MfaPendienteOutput(
            mfa_requerido=False, user_type="admin", nombre=admin.email, user_id=admin.id,
            access_token=crear_token(admin.id, "admin", admin.email),
        )
    modo = "verificar" if mfa_service.tiene_mfa_activo(db, "admin", admin.id) else "enrolar"
    return MfaPendienteOutput(modo=modo, mfa_token=crear_token_mfa(admin.id, "admin"), user_type="admin", nombre=admin.email)


@router.post("/google", response_model=MfaPendienteOutput)
def login_admin_google(datos: GoogleLoginInput, request: Request, db: Session = Depends(get_db)):
    """Login de admin con Google (2026-11-05). Solo entra un administrador que
    ya existe (alta con `python crear_admin.py`): se lo busca por el email que
    Google da por verificado; nunca crea administradores. Después sigue igual
    que POST /admin/login: el MFA se pide siempre (salvo MFA_EMAILS_EXENTOS)."""
    limitar(request, "login-admin", maximo=5, ventana_seg=300)
    try:
        info = validar_id_token_google(datos.credential)
    except TokenGoogleInvalido as e:
        raise HTTPException(status_code=401, detail=str(e))
    admin = db.query(Administrador).filter(
        Administrador.email == info.email.strip().lower(), Administrador.activo == True
    ).first()
    if not admin:
        raise HTTPException(status_code=401, detail="Esa cuenta de Google no es de un administrador.")
    if not mfa_service.mfa_exigido("admin", admin.email):
        return MfaPendienteOutput(
            mfa_requerido=False, user_type="admin", nombre=admin.email, user_id=admin.id,
            access_token=crear_token(admin.id, "admin", admin.email),
        )
    modo = "verificar" if mfa_service.tiene_mfa_activo(db, "admin", admin.id) else "enrolar"
    return MfaPendienteOutput(modo=modo, mfa_token=crear_token_mfa(admin.id, "admin"), user_type="admin", nombre=admin.email)


# --- Plantillas ---------------------------------------------------------

@router.get("/plantillas", response_model=list[PlantillaCVAdminOutput], dependencies=[Depends(verificar_admin)])
def listar_plantillas_admin(db: Session = Depends(get_db)):
    """A diferencia de GET /alumnos/cv-generado/plantillas, esta lista
    incluye las plantillas DESACTIVADAS (para poder reactivarlas) y el
    HTML/CSS completo de cada una (para poder editarlo)."""
    return [_plantilla_a_output(p) for p in cv_biblioteca.listar_plantillas(db, solo_activas=False)]


@router.post("/plantillas", response_model=PlantillaCVAdminOutput, status_code=201, dependencies=[Depends(verificar_admin)])
def crear_plantilla_admin(datos: CrearPlantillaCVInput, db: Session = Depends(get_db)):
    """Sanitiza el HTML (saca <script>/on-eventos/URLs javascript:, ver
    cv_biblioteca.sanitizar_html_plantilla) y lo valida con un render de
    prueba en Playwright ANTES de guardar — si el render falla, se
    rechaza (400) en vez de dejar disponible una plantilla rota."""
    try:
        p = cv_biblioteca.crear_plantilla(
            db, datos.clave, datos.nombre, datos.descripcion, datos.html,
            datos.color_default, datos.fuente_default, datos.fondo_default,
            datos.columnas, datos.columna_oscura,
        )
    except Exception as e:
        _manejar_error(e)
    return _plantilla_a_output(p)


@router.put("/plantillas/{clave}", response_model=PlantillaCVAdminOutput, dependencies=[Depends(verificar_admin)])
def actualizar_plantilla_admin(clave: str, datos: ActualizarPlantillaCVInput, db: Session = Depends(get_db)):
    """Actualiza solo los campos provistos. Si se toca `html`/
    `color_default`/`fuente_default`/`fondo_default`/`columna_oscura`, se
    vuelve a sanitizar/validar con render de prueba antes de guardar."""
    try:
        p = cv_biblioteca.actualizar_plantilla(db, clave, datos.model_dump(exclude_unset=True))
    except Exception as e:
        _manejar_error(e)
    return _plantilla_a_output(p)


@router.delete("/plantillas/{clave}", status_code=204, dependencies=[Depends(verificar_admin)])
def eliminar_plantilla_admin(clave: str, db: Session = Depends(get_db)):
    """409 si algún CVGenerado todavía la usa — desactivala en cambio
    (PUT con activa=false) si querés sacarla del selector sin romper los
    CVs que ya la eligieron."""
    try:
        cv_biblioteca.eliminar_plantilla(db, clave)
    except Exception as e:
        _manejar_error(e)


# --- Fuentes --------------------------------------------------------------

@router.get("/fuentes", response_model=list[FuenteCVAdminOutput], dependencies=[Depends(verificar_admin)])
def listar_fuentes_admin(db: Session = Depends(get_db)):
    return [_fuente_a_output(f) for f in cv_biblioteca.listar_fuentes(db, solo_activas=False)]


@router.post("/fuentes", response_model=FuenteCVAdminOutput, status_code=201, dependencies=[Depends(verificar_admin)])
def crear_fuente_admin(datos: CrearFuenteCVInput, db: Session = Depends(get_db)):
    try:
        f = cv_biblioteca.crear_fuente(db, datos.clave, datos.nombre, datos.css_stack, datos.google_fonts)
    except Exception as e:
        _manejar_error(e)
    return _fuente_a_output(f)


@router.put("/fuentes/{clave}", response_model=FuenteCVAdminOutput, dependencies=[Depends(verificar_admin)])
def actualizar_fuente_admin(clave: str, datos: ActualizarFuenteCVInput, db: Session = Depends(get_db)):
    try:
        f = cv_biblioteca.actualizar_fuente(db, clave, datos.model_dump(exclude_unset=True))
    except Exception as e:
        _manejar_error(e)
    return _fuente_a_output(f)


@router.delete("/fuentes/{clave}", status_code=204, dependencies=[Depends(verificar_admin)])
def eliminar_fuente_admin(clave: str, db: Session = Depends(get_db)):
    try:
        cv_biblioteca.eliminar_fuente(db, clave)
    except Exception as e:
        _manejar_error(e)


# --- Verificación de estudiante (2026-09-14) -------------------------------
# Revisión manual de constancias de alumno regular — listado mínimo, sin CRUD
# completo (ver claude/roadmap-pendientes.md, sección "Verificación de
# cuentas de alumno"). "Pendiente" acá = el alumno con
# estado_verificacion_estudiante=PENDIENTE_REVISION que tenga al menos una
# constancia subida (constancia_activa, ver Alumno en app/models/alumnos.py).

@router.get("/constancias-pendientes", response_model=list[ConstanciaPendienteOutput], dependencies=[Depends(verificar_admin)])
def listar_constancias_pendientes_admin(db: Session = Depends(get_db)):
    alumnos = (
        db.query(Alumno)
        .filter(Alumno.estado_verificacion_estudiante == EstadoVerificacionEstudiante.PENDIENTE_REVISION)
        .all()
    )
    resultado = []
    for alumno in alumnos:
        constancia = alumno.constancia_activa
        if not constancia:
            continue
        resultado.append(ConstanciaPendienteOutput(
            constancia_id=constancia.id, alumno_id=alumno.id,
            alumno_nombre=f"{alumno.nombre} {alumno.apellido}", alumno_email=alumno.email,
            nombre_original=constancia.nombre_original,
            fecha_subida=constancia.fecha_subida.isoformat(),
            situacion=alumno.situacion, universidad=alumno.universidad, carrera=alumno.carrera,
            tipo_documento=constancia.tipo_documento,
            revision_ia_estado=constancia.revision_ia_estado, revision_ia_detalle=constancia.revision_ia_detalle,
        ))
    return resultado


@router.get("/constancias/{constancia_id}/ver")
def ver_constancia_admin(constancia_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    constancia = db.query(ArchivoConstancia).filter(ArchivoConstancia.id == constancia_id).first()
    if not constancia:
        raise HTTPException(status_code=404, detail="Constancia no encontrada.")
    if not os.path.exists(constancia.ruta_archivo):
        raise HTTPException(status_code=404, detail="El archivo ya no está disponible en el servidor.")
    registrar(db, admin, "alumno", constancia.alumno_id, "ver_archivo", detalle=(constancia.nombre_original or "")[:255])
    db.commit()
    return FileResponse(constancia.ruta_archivo, filename=constancia.nombre_original)


@router.post("/alumnos/{alumno_id}/verificar-estudiante")
def aprobar_verificacion_estudiante_admin(alumno_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    alumno = db.query(Alumno).filter(Alumno.id == alumno_id).first()
    if not alumno:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    ya_verificado = alumno.estado_verificacion_estudiante == EstadoVerificacionEstudiante.VERIFICADO_MANUAL
    alumno.estado_verificacion_estudiante = EstadoVerificacionEstudiante.VERIFICADO_MANUAL
    alumno.verificacion_manual_vence_el = situacion_service.vencimiento_verificacion_manual(alumno)
    if not ya_verificado:
        registrar(db, admin, "alumno", alumno.id, "verificar")
    db.commit()
    if not ya_verificado:
        avisos.programar(background_tasks, avisos.verificacion_estudiante(db, alumno, aprobada=True))
    return {"mensaje": "Estudiante verificado manualmente."}


class RechazarDocumentoInput(BaseModel):
    motivo: str


@router.post("/alumnos/{alumno_id}/rechazar-documento")
def rechazar_documento_estudiante_admin(alumno_id: int, datos: RechazarDocumentoInput, background_tasks: BackgroundTasks,
                                        db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Rechaza el documento pendiente (constancia, título...): el rookee vuelve
    a "Sin certificado" y puede subir otro. Antes el admin solo podía aprobar,
    así que un documento trucho quedaba pendiente para siempre. Mismo efecto
    que /facultades/estudiantes/{id}/quitar-verificacion, más el motivo."""
    motivo = (datos.motivo or "").strip()[:500]
    if len(motivo) < 5:
        raise HTTPException(status_code=422, detail="Escribí el motivo: se lo mandamos al rookee.")
    alumno = db.query(Alumno).filter(Alumno.id == alumno_id).first()
    if not alumno:
        raise HTTPException(status_code=404, detail="Rookee no encontrado.")
    if alumno.estado_verificacion_estudiante != EstadoVerificacionEstudiante.PENDIENTE_REVISION:
        raise HTTPException(status_code=409, detail="Este rookee ya no tiene un documento pendiente de revisión.")
    alumno.estado_verificacion_estudiante = EstadoVerificacionEstudiante.SIN_VERIFICAR
    alumno.verificacion_manual_vence_el = None
    registrar(db, admin, "alumno", alumno.id, "rechazar_doc", motivo=motivo)
    db.commit()
    avisos.programar(background_tasks, avisos.verificacion_estudiante(db, alumno, aprobada=False, motivo=motivo))
    return {"mensaje": "Documento rechazado."}


# --- Verificación de empresa (2026-09-15) -----------------------------------
# Revisión manual de cuentas de empresa con verificación automática
# PENDIENTE_REVISION o RECHAZADA (ver app/services/verificacion_empresa.py) —
# mismo criterio "listado mínimo, sin CRUD completo" que la sección de
# constancias de arriba: acá solo hay una acción (aprobar a mano), con el
# detalle de las 3 señales para que el admin decida con contexto.

def _pendiente_output(e: Empresa) -> EmpresaPendienteVerificacionOutput:
    doc = e.documento_verificacion
    return EmpresaPendienteVerificacionOutput(
        empresa_id=e.id, razon_social=e.razon_social, email=e.email, cuit=e.cuit, sitio_web=e.sitio_web,
        estado_verificacion_empresa=e.estado_verificacion_empresa.value,
        verificacion_cuit_valido=e.verificacion_cuit_valido,
        verificacion_cuit_razon_social_afip=e.verificacion_cuit_razon_social_afip,
        verificacion_cuit_razon_social_coincide=e.verificacion_cuit_razon_social_coincide,
        verificacion_dominio_email_coincide=e.verificacion_dominio_email_coincide,
        verificacion_motivo=e.verificacion_motivo,
        verificacion_fecha=e.verificacion_fecha.isoformat() if e.verificacion_fecha else None,
        email_dominio=e.verificacion_email_dominio,
        documento_id=doc.id if doc else None, documento_nombre=doc.nombre_original if doc else None,
        documento_fecha=doc.fecha_subida.isoformat() if doc else None,
        rechazo_admin=bool(e.verificacion_rechazo_admin),
    )


@router.get("/empresas-pendientes-verificacion", response_model=list[EmpresaPendienteVerificacionOutput], dependencies=[Depends(verificar_admin)])
def listar_empresas_pendientes_verificacion_admin(db: Session = Depends(get_db)):
    empresas = (
        db.query(Empresa)
        .filter(Empresa.estado_verificacion_empresa.in_([
            EstadoVerificacionEmpresa.PENDIENTE_REVISION, EstadoVerificacionEmpresa.RECHAZADO,
        ]))
        .all()
    )
    return [_pendiente_output(e) for e in empresas]


@router.post("/empresas/{empresa_id}/reverificar", response_model=EmpresaPendienteVerificacionOutput, dependencies=[Depends(verificar_admin)])
def reverificar_empresa_admin(empresa_id: int, db: Session = Depends(get_db)):
    """Recalcula las señales de una empresa puntual (ej. si el admin quiere
    reintentar la consulta a AFIP después de que Gonzalo terminó de
    configurar AFIPSDK_USERNAME/AFIPSDK_PASSWORD, sin esperar a que la
    empresa toque "Verificar" en su propio perfil)."""
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    recalcular_verificacion_empresa(empresa, forzar_afip=True)
    db.commit()
    return _pendiente_output(empresa)


@router.post("/empresas/{empresa_id}/verificar-manual")
def aprobar_verificacion_empresa_admin(empresa_id: int, background_tasks: BackgroundTasks, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    verificada_antes, estado_antes = bool(empresa.verificada), empresa.estado_verificacion_empresa
    empresa.estado_verificacion_empresa = EstadoVerificacionEmpresa.VERIFICADO_MANUAL
    empresa.verificacion_rechazo_admin = False
    empresa.verificacion_motivo = "Verificado manualmente por un admin."
    empresa.verificada = True
    if not verificada_antes:
        registrar(db, admin, "empresa", empresa.id, "verificar")
        planes.otorgar_regalo(db, empresa)
    mails = avisos.verificacion_empresa(db, empresa, verificada_antes, estado_antes)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {"mensaje": "Empresa verificada manualmente."}


@router.post("/empresas/{empresa_id}/rechazar-verificacion")
def rechazar_verificacion_empresa_admin(empresa_id: int, datos: RechazarDocumentoInput, background_tasks: BackgroundTasks,
                                        db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    """Rechazo a mano (Ronda 103): queda rechazada con el motivo, que le llega a
    la empresa, y un recálculo automático no lo pisa. Se levanta cuando la
    empresa confirma un email de su dominio o sube un documento nuevo. Una
    cuenta ya verificada no se rechaza: para eso está Suspender."""
    motivo = (datos.motivo or "").strip()[:500]
    if len(motivo) < 5:
        raise HTTPException(status_code=422, detail="Escribí el motivo: se lo mandamos a la empresa.")
    empresa = db.query(Empresa).filter(Empresa.id == empresa_id).first()
    if not empresa:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    if empresa.verificada:
        raise HTTPException(status_code=409, detail="La empresa ya está verificada. Si hace falta, suspendé la cuenta.")
    estado_antes = empresa.estado_verificacion_empresa
    empresa.estado_verificacion_empresa = EstadoVerificacionEmpresa.RECHAZADO
    empresa.verificacion_rechazo_admin = True
    empresa.verificacion_motivo = motivo
    registrar(db, admin, "empresa", empresa.id, "rechazar_verif", motivo=motivo)
    # Si ya estaba rechazada (por AFIP), avisa igual: el motivo es nuevo.
    mails = avisos.verificacion_empresa(db, empresa, False, None if estado_antes == EstadoVerificacionEmpresa.RECHAZADO else estado_antes)
    db.commit()
    avisos.programar(background_tasks, mails)
    return {"mensaje": "Verificación rechazada."}


@router.get("/empresas/{empresa_id}/documento-verificacion/{documento_id}")
def ver_documento_verificacion_empresa_admin(empresa_id: int, documento_id: int, db: Session = Depends(get_db), admin=Depends(verificar_admin)):
    doc = db.query(DocumentoVerificacionEmpresa).filter(
        DocumentoVerificacionEmpresa.id == documento_id, DocumentoVerificacionEmpresa.empresa_id == empresa_id,
    ).first()
    if not doc or not os.path.exists(doc.ruta_archivo):
        raise HTTPException(status_code=404, detail="Documento no encontrado.")
    registrar(db, admin, "empresa", empresa_id, "ver_archivo", detalle=(doc.nombre_original or "")[:255])
    db.commit()
    return FileResponse(doc.ruta_archivo, filename=doc.nombre_original)
