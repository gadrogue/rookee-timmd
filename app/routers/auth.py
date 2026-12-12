import io
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile, status
from app.rate_limit import limitar
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.alumnos import (
    Alumno, AlumnoFranjaHoraria, AlumnoModalidad, ExperienciaLaboral, EducacionAlumno,
    IdiomaAlumno, HabilidadAlumno, OtraExperienciaAlumno, HobbyAlumno,
)
from app.models.empresas import Empresa, RedSocialEmpresa, UsuarioEmpresa
from datetime import datetime, timezone
from sqlalchemy import func
from app.models.facultades import Facultad, UsuarioFacultad, aplicar_datos_facultad
from app.models.enums import EstadoEmpresa, EstadoVerificacionEstudiante
from app.security import hashear_password, verificar_password, validar_fortaleza_password
from app.auth_jwt import (
    crear_token, crear_token_mfa, decodificar_token_mfa, crear_token_confianza, confianza_valida,
    crear_token_confirmar_email, decodificar_token_confirmar_email,
)
from app.services import mfa as mfa_service
from app.services import situacion
from app.services import equipo as equipo_service
from app.services import equipo_facultad as equipo_fac_service
from app.services.cuenta import registrar_aceptaciones, restaurar_si_en_papelera
from app.services.verificacion import generar_codigo, calcular_expiracion, enviar_codigo_email, verificacion_email_automatica, codigo_valido
from app.services.verificacion_empresa import recalcular_verificacion_empresa_bg, verificar_cuit_facultad_bg
from app.services.sedes import guardar_sedes, ubicar_sedes_bg
from app.services.google_auth import validar_id_token_google, TokenGoogleInvalido
from app.services.matching import precalcular_matcheabilidad_alumno_bg
from app.services.cv_parser import extraer_texto_pdf, parsear_cv, PDFSinTextoLegible
from app.schemas.alumnos import CamposSugeridosCV
from app.schemas.auth import (
    RegistroAlumnoInput, RegistroEmpresaInput, RegistroFacultadInput, LoginInput, TokenResponse, AnalisisCVOutput,
    GoogleLoginInput, GoogleAuthOutput,
    LoginUnicoInput, GoogleUnicoInput, AccesoOutput, CuentaOpcion, TIPOS_CUENTA,
    MfaPendienteOutput, MfaTokenInput, MfaCodigoInput, MfaEnrolarOutput, MfaExitoOutput,
    EmailEstadoInput, EmailEstadoOutput, ConfirmarEmailInput, ConfirmarTokenInput,
)

router = APIRouter(prefix="/auth", tags=["Autenticación"])

# Mismo límite que POST /alumnos/cv (app/routers/alumnos.py) — se duplica acá
# a propósito en vez de importarlo desde ese router, para no acoplar el
# router de auth (sin sesión) al de alumnos (autenticado).
TAMANO_MAXIMO_CV_BYTES = 5 * 1024 * 1024  # 5 MB

# Cuentas con equipo: el MFA, la contraseña y Google son de cada persona
# (UsuarioEmpresa, Ronda 97; UsuarioFacultad, Ronda 101) y la cuenta es la
# empresa o la facultad.
_PERSONAS = {"empresa": UsuarioEmpresa, "facultad": UsuarioFacultad}


def _cuenta_id(db, tipo, user_id):
    """Id de la cuenta a partir del titular del MFA."""
    if tipo in _PERSONAS:
        u = db.get(_PERSONAS[tipo], user_id)
        if not u:
            raise HTTPException(status_code=401, detail="Sesión de verificación inválida o vencida. Iniciá sesión de nuevo.")
        return u.cuenta_id
    return user_id


def _sesion(db, tipo, user_id, email):
    """Entrega la sesión: saca la cuenta de la papelera si estaba y arma el token.
    Devuelve (token, id de la cuenta)."""
    cuenta_id = _cuenta_id(db, tipo, user_id)
    restaurar_si_en_papelera(db, tipo, cuenta_id)
    if tipo in _PERSONAS:
        u = db.get(_PERSONAS[tipo], user_id)
        u.ultimo_ingreso = datetime.now(timezone.utc)
        db.commit()
        return crear_token(cuenta_id, tipo, email, uid=user_id), cuenta_id
    return crear_token(user_id, tipo, email), cuenta_id


def _mfa_pendiente(db, tipo, user_id, nombre, confianza=None, email=None):
    """Reemplaza a TokenResponse en login/registro/Google: la sesión completa
    solo se entrega tras el segundo factor (ver /auth/mfa/*) — salvo que el
    navegador traiga un token de dispositivo de confianza vigente de esta
    misma cuenta y con MFA ya activo (no se pide de nuevo el código).
    En una empresa `user_id` es la persona (UsuarioEmpresa), no la empresa."""
    modelo = {"alumno": Alumno, "empresa": Empresa, "facultad": Facultad}[tipo]
    if db.query(modelo.id).filter(modelo.id == _cuenta_id(db, tipo, user_id), modelo.suspendido == True).first():
        raise HTTPException(status_code=403, detail="Tu cuenta está suspendida. Contactá a soporte.")
    if tipo == "alumno":
        alumno = db.get(Alumno, user_id)
        if alumno and not alumno.email_verificado:
            return _pedir_confirmacion(db, alumno)
    if not mfa_service.mfa_exigido(tipo, email):
        # Sin segundo factor para esta cuenta (ver mfa_service.mfa_exigido): sesión directa.
        token, cuenta_id = _sesion(db, tipo, user_id, email)
        return MfaPendienteOutput(
            mfa_requerido=False, user_type=tipo, nombre=nombre, user_id=cuenta_id,
            access_token=token,
        )
    if email and confianza and mfa_service.tiene_mfa_activo(db, tipo, user_id) and confianza_valida(confianza, tipo, user_id):
        token, cuenta_id = _sesion(db, tipo, user_id, email)
        return MfaPendienteOutput(
            mfa_requerido=False, user_type=tipo, nombre=nombre, user_id=cuenta_id,
            access_token=token, token_confianza=crear_token_confianza(user_id, tipo),
        )
    modo = "verificar" if mfa_service.tiene_mfa_activo(db, tipo, user_id) else "enrolar"
    return MfaPendienteOutput(modo=modo, mfa_token=crear_token_mfa(user_id, tipo), user_type=tipo, nombre=nombre)


def _mandar_codigo(db, alumno):
    alumno.email_codigo_verificacion = generar_codigo()
    alumno.email_codigo_expira = calcular_expiracion()
    db.commit()
    enviar_codigo_email(alumno.email, alumno.email_codigo_verificacion)


def _pedir_confirmacion(db, alumno, reemplazar_password=False):
    """Rookee sin email confirmado (2026-12-02): no hay sesión. Se le manda
    un código nuevo y el frontend muestra la pantalla para escribirlo. Pasa
    al registrarse, al iniciar sesión y al "Continuar ese registro"."""
    _mandar_codigo(db, alumno)
    return MfaPendienteOutput(
        mfa_requerido=False, user_type="alumno", nombre=alumno.nombre,
        confirmar_email=True, email=alumno.email,
        confirmar_token=crear_token_confirmar_email(alumno.id, reemplazar_password),
    )


def _alumno_por_email(db, email):
    return db.query(Alumno).filter(func.lower(Alumno.email) == email.strip().lower()).first()


def _confirmar_con_google(db, alumno, email_google):
    """Google ya validó que el email es suyo: cuenta como confirmado."""
    if not alumno.email_verificado and (alumno.email or "").lower() == (email_google or "").lower():
        alumno.email_verificado = True
        alumno.email_codigo_verificacion = None
        alumno.email_codigo_expira = None
        db.commit()


def _usuario_mfa(db, tipo, user_id):
    """(etiqueta, nombre, email) del titular del MFA, o 401 si ya no existe."""
    if tipo == "alumno":
        u = db.query(Alumno).filter(Alumno.id == user_id).first()
        nombre = u.nombre if u else None
    elif tipo == "empresa":
        u = db.query(UsuarioEmpresa).filter(UsuarioEmpresa.id == user_id).first()
        nombre = (u.empresa.nombre_comercial or u.empresa.razon_social) if u else None
    elif tipo == "facultad":
        u = db.query(UsuarioFacultad).filter(UsuarioFacultad.id == user_id).first()
        nombre = u.facultad.nombre if u else None
    else:
        from app.models.mfa import Administrador
        u = db.query(Administrador).filter(Administrador.id == user_id, Administrador.activo == True).first()
        nombre = u.email if u else None
    if not u:
        raise HTTPException(status_code=401, detail="Sesión de verificación inválida o vencida. Iniciá sesión de nuevo.")
    return u.email, nombre


@router.post("/mfa/enrolar/iniciar", response_model=MfaEnrolarOutput)
def mfa_enrolar_iniciar(datos: MfaTokenInput, request: Request, db: Session = Depends(get_db)):
    tipo, user_id = decodificar_token_mfa(datos.mfa_token)
    limitar(request, "mfa-enrolar", maximo=10, ventana_seg=600, extra=f"{tipo}{user_id}")
    email, _ = _usuario_mfa(db, tipo, user_id)
    try:
        return mfa_service.iniciar_enrolamiento(db, tipo, user_id, email)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))


@router.post("/mfa/enrolar/confirmar", response_model=MfaExitoOutput)
def mfa_enrolar_confirmar(datos: MfaCodigoInput, request: Request, db: Session = Depends(get_db)):
    tipo, user_id = decodificar_token_mfa(datos.mfa_token)
    limitar(request, "mfa-codigo", maximo=5, ventana_seg=300, extra=f"{tipo}{user_id}")
    email, nombre = _usuario_mfa(db, tipo, user_id)
    codigos = mfa_service.confirmar_enrolamiento(db, tipo, user_id, datos.codigo)
    if codigos is None:
        raise HTTPException(status_code=400, detail="Código incorrecto. Revisá la hora de tu teléfono y probá con el código actual de la app.")
    token, cuenta_id = _sesion(db, tipo, user_id, email)
    return MfaExitoOutput(access_token=token, user_type=tipo, user_id=cuenta_id, nombre=nombre, recovery_codes=codigos, token_confianza=None if tipo == 'admin' else crear_token_confianza(user_id, tipo))


@router.post("/mfa/verificar", response_model=MfaExitoOutput)
def mfa_verificar(datos: MfaCodigoInput, request: Request, db: Session = Depends(get_db)):
    tipo, user_id = decodificar_token_mfa(datos.mfa_token)
    limitar(request, "mfa-codigo", maximo=5, ventana_seg=300, extra=f"{tipo}{user_id}")
    email, nombre = _usuario_mfa(db, tipo, user_id)
    if not mfa_service.verificar_codigo(db, tipo, user_id, datos.codigo):
        raise HTTPException(status_code=400, detail="Código incorrecto. Probá con el código actual de la app o con un código de recuperación.")
    token, cuenta_id = _sesion(db, tipo, user_id, email)
    return MfaExitoOutput(access_token=token, user_type=tipo, user_id=cuenta_id, nombre=nombre, token_confianza=None if tipo == 'admin' else crear_token_confianza(user_id, tipo))


@router.post("/registro/alumno", response_model=MfaPendienteOutput, status_code=201)
def registrar_alumno(datos: RegistroAlumnoInput, request: Request, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    limitar(request, 'registro', maximo=10, ventana_seg=3600)
    existente = _alumno_por_email(db, datos.email)
    if existente:
        # Un alta que no se confirmó: el frontend ofrece continuarla
        # (POST /auth/email/continuar-registro) en vez de decir que ya existe.
        if not existente.email_verificado:
            raise HTTPException(status_code=409, detail={
                "codigo": "registro_sin_confirmar",
                "mensaje": "Ya empezaste a registrarte con este email, pero no lo confirmaste.",
            })
        raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email.")
    # Entorno de prueba sin dominio de mail: el email queda verificado solo
    # (ver verificacion_email_automatica).
    auto_verificado = verificacion_email_automatica()
    alumno = Alumno(
        email=datos.email, password_hash=hashear_password(datos.password),
        nombre=datos.nombre, apellido=datos.apellido,
        universidad=datos.universidad, carrera=datos.carrera, situacion=datos.situacion,
        tipos_puesto_preferidos=situacion.limpiar_tipos_buscados(datos.situacion, datos.tipos_puesto_preferidos),
        porcentaje_materias_aprobadas=datos.porcentaje_materias_aprobadas,
        promedio=datos.promedio,
        provincia=datos.provincia, localidad=datos.localidad, nacionalidad=datos.nacionalidad,
        fecha_nacimiento=datos.fecha_nacimiento, genero=datos.genero,
        perfil_completo=True,
        anio_carrera=datos.anio_carrera, año_ingreso=datos.año_ingreso,
        fecha_egreso_estimada=datos.fecha_egreso_estimada,
        idiomas=datos.idiomas, habilidades=datos.habilidades,
        experiencia_laboral=datos.experiencia_laboral, otras_experiencias=datos.otras_experiencias,
        presentacion_personal=datos.presentacion_personal,
        linkedin_url=datos.linkedin_url, portfolio_url=datos.portfolio_url,
        email_verificado=auto_verificado,
        # Un graduado se verifica con su título, no con el email (Ronda 65).
        estado_verificacion_estudiante=situacion.estado_verificacion_inicial(datos.situacion, datos.email),
    )
    situacion.normalizar_academico(alumno)
    db.add(alumno); db.flush()
    registrar_aceptaciones(db, "alumno", alumno.id, analisis_cv=datos.acepta_analisis_cv)
    for franja in datos.franjas_disponibles:
        db.add(AlumnoFranjaHoraria(alumno_id=alumno.id, franja=franja))
    for modalidad in datos.modalidades_disponibles:
        db.add(AlumnoModalidad(alumno_id=alumno.id, modalidad=modalidad))
    # Entradas estructuradas de "Experiencia laboral"/"Educación"
    # (2026-08-19, extensión al registro — ver comentario en
    # RegistroAlumnoInput). Mismo patrón "orden = posición en la lista" que
    # PUT /alumnos/mi-perfil (app/routers/alumnos.py) — acá no hace falta
    # borrar nada primero porque el alumno recién se está creando.
    for i, entrada in enumerate(datos.experiencias_laborales):
        db.add(ExperienciaLaboral(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    for i, entrada in enumerate(datos.educaciones):
        db.add(EducacionAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    # "Otras experiencias"/"Hobbies" (2026-09-18, mismo patrón que arriba).
    for i, entrada in enumerate(datos.otras_experiencias_lista):
        db.add(OtraExperienciaAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    for i, entrada in enumerate(datos.hobbies_lista):
        db.add(HobbyAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    # Idiomas/Habilidades (2026-08-19, mismo patrón que arriba).
    for i, entrada in enumerate(datos.idiomas_lista):
        db.add(IdiomaAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    for i, entrada in enumerate(datos.habilidades_lista):
        db.add(HabilidadAlumno(alumno_id=alumno.id, orden=i, **entrada.model_dump()))
    db.commit(); db.refresh(alumno)
    # Sin el email confirmado, _mfa_pendiente manda el código y no entrega
    # sesión. El cálculo de matcheabilidad arranca recién al confirmar
    # (confirmar_email), para no gastar IA en cuentas sin validar.
    if auto_verificado:
        background_tasks.add_task(precalcular_matcheabilidad_alumno_bg, alumno.id, True)
    salida = _mfa_pendiente(db, "alumno", alumno.id, alumno.nombre, email=alumno.email)
    salida.email_verificado = alumno.email_verificado
    return salida

@router.post("/analizar-cv", response_model=AnalisisCVOutput)
def analizar_cv_para_registro(request: Request, archivo: UploadFile = File(...), acepta_analisis: bool = Form(False)):
    limitar(request, 'analizar-cv', maximo=10, ventana_seg=3600)  # endpoint sin auth que gasta IA
    # El CV va a OpenAI (EE.UU.) antes de que exista la cuenta y de que se
    # marque la casilla de datos del registro: hace falta su propio
    # consentimiento (revisión legal 2026-11-24, Ley 25.326 arts. 5 y 12).
    if not acepta_analisis:
        raise HTTPException(status_code=400, detail="Para completar con tu CV tenés que aceptar que lo lea la inteligencia artificial.")
    """Analiza un CV en PDF ANTES de crear la cuenta, para prellenar el
    formulario de registro de alumno — mismo pipeline que POST /alumnos/cv
    (extraer_texto_pdf + parsear_cv, ver app/services/cv_parser.py), pero
    sin sesión (no puede haberla: la cuenta todavía no existe) y sin
    persistir nada — no hay ningún Alumno al que asociarle un ArchivoCV
    todavía. El alumno revisa/corrige los campos sugeridos en el propio
    formulario de registro antes de crear la cuenta, mismo criterio de
    "nunca se guarda solo" que el resto del flujo de CV automático (ver
    claude/diseno-cv-automatico.md §1.5). Si el alumno termina registrándose,
    puede volver a subir el mismo PDF desde "Editar perfil" para que quede
    guardado como su CV activo — este endpoint es solo una vista previa."""
    if archivo.content_type != "application/pdf" and not (archivo.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF.")
    contenido = archivo.file.read()
    if len(contenido) > TAMANO_MAXIMO_CV_BYTES:
        raise HTTPException(status_code=400, detail="El archivo supera el tamaño máximo permitido (5 MB).")
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    try:
        texto = extraer_texto_pdf(io.BytesIO(contenido))
    except PDFSinTextoLegible as e:
        return AnalisisCVOutput(procesado=False, error=str(e), campos_sugeridos=CamposSugeridosCV())

    resultado = parsear_cv(texto)
    return AnalisisCVOutput(
        procesado=resultado["error"] is None, error=resultado["error"],
        campos_sugeridos=CamposSugeridosCV(**resultado["campos"]),
    )

@router.post("/registro/empresa", response_model=MfaPendienteOutput, status_code=201)
def registrar_empresa(datos: RegistroEmpresaInput, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    limitar(request, 'registro', maximo=10, ventana_seg=3600)
    if db.query(Empresa).filter(Empresa.email == datos.email).first() or _usuario_empresa_por_email(db, datos.email):
        raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email.")
    if db.query(Empresa).filter(Empresa.cuit == datos.cuit).first():
        raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese CUIT.")
    empresa = Empresa(
        email=datos.email, password_hash=hashear_password(datos.password),
        razon_social=datos.razon_social, nombre_comercial=datos.nombre_comercial,
        cuit=datos.cuit, industria=datos.industria,
        contacto_nombre=datos.contacto_nombre, contacto_apellido=datos.contacto_apellido,
        contacto_rol=datos.contacto_rol,
        telefono=datos.telefono, descripcion=datos.descripcion, sitio_web=datos.sitio_web,
        anio_fundacion=datos.anio_fundacion,
        cantidad_empleados=datos.cantidad_empleados, tipo_empresa=datos.tipo_empresa,
        estado=EstadoEmpresa.PENDIENTE_VERIFICACION, verificada=False,
    )
    db.add(empresa); db.flush()
    # Quien la crea es su primer administrador (Ronda 97).
    usuario = equipo_service.crear_admin_inicial(db, empresa)
    guardar_sedes(db, empresa, datos.sedes)
    registrar_aceptaciones(db, "empresa", empresa.id)
    db.commit(); db.refresh(empresa)
    for i, entrada in enumerate(datos.redes_sociales):
        db.add(RedSocialEmpresa(empresa_id=empresa.id, orden=i, **entrada.model_dump()))
    if datos.redes_sociales:
        db.commit()
    # Verificación automática de cuenta (2026-09-15, pedido de Gonzalo — ver
    # app/services/verificacion_empresa.py) en background, mismo criterio
    # que precalcular_matcheabilidad_oferta_bg. Ahora el registro puede traer
    # sitio_web ya cargado (2026-09-18), así que esto puede resolver tanto la
    # señal de CUIT/AFIP como la de dominio de email, no solo la primera.
    background_tasks.add_task(recalcular_verificacion_empresa_bg, empresa.id)
    background_tasks.add_task(ubicar_sedes_bg, empresa.id)
    return _mfa_pendiente(db, "empresa", usuario.id, empresa.nombre_comercial or empresa.razon_social, email=usuario.email)

@router.post("/login/alumno", response_model=MfaPendienteOutput)
def login_alumno(datos: LoginInput, request: Request, db: Session = Depends(get_db)):
    limitar(request, 'login', maximo=10, ventana_seg=300, extra=datos.email)
    alumno = db.query(Alumno).filter(Alumno.email == datos.email).first()
    ok = verificar_password(datos.password, alumno.password_hash) if alumno else False
    if not alumno or not ok: raise HTTPException(status_code=401, detail="Email o contraseña incorrectos.")
    return _mfa_pendiente(db, "alumno", alumno.id, alumno.nombre, datos.mfa_confianza, alumno.email)

@router.post("/registro/facultad", response_model=MfaPendienteOutput, status_code=201)
def registrar_facultad(datos: RegistroFacultadInput, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)):
    """Alta de facultad (2026-09-25). Queda `aprobada=False`: puede entrar a su
    panel pero no ve datos de estudiantes hasta que un administrador la apruebe."""
    limitar(request, 'registro', maximo=10, ventana_seg=3600)
    if db.query(Facultad).filter(func.lower(Facultad.email) == datos.email.lower()).first() or equipo_fac_service.por_email(db, datos.email):
        raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email.")
    facultad = Facultad(email=datos.email, password_hash=hashear_password(datos.password))
    aplicar_datos_facultad(facultad, datos)
    db.add(facultad); db.flush()
    usuario = equipo_fac_service.crear_admin_inicial(db, facultad)
    registrar_aceptaciones(db, "facultad", facultad.id)
    db.commit(); db.refresh(facultad)
    background_tasks.add_task(verificar_cuit_facultad_bg, facultad.id)
    from app.services import avisos
    avisos.avisar_admins(
        db, background_tasks, "facultades_por_aprobar", f"{facultad.nombre} se registró y espera aprobación",
        facultad.universidad, avisos.url_revision_admin("facultades"), boton="Revisar",
    )
    return _mfa_pendiente(db, "facultad", usuario.id, facultad.nombre, email=usuario.email)

@router.post("/login/facultad", response_model=MfaPendienteOutput)
def login_facultad(datos: LoginInput, request: Request, db: Session = Depends(get_db)):
    limitar(request, 'login', maximo=10, ventana_seg=300, extra=datos.email)
    u = _persona_por_email(db, "facultad", datos.email)
    ok = verificar_password(datos.password, u.password_hash) if u and u.password_hash else False
    if not u or not ok: raise HTTPException(status_code=401, detail="Email o contraseña incorrectos.")
    return _mfa_pendiente(db, "facultad", u.id, _nombre_cuenta("facultad", u), datos.mfa_confianza, u.email)

@router.post("/login/empresa", response_model=MfaPendienteOutput)
def login_empresa(datos: LoginInput, request: Request, db: Session = Depends(get_db)):
    limitar(request, 'login', maximo=10, ventana_seg=300, extra=datos.email)
    u = _usuario_empresa_por_email(db, datos.email)
    ok = verificar_password(datos.password, u.password_hash) if u and u.password_hash else False
    if not u or not ok: raise HTTPException(status_code=401, detail="Email o contraseña incorrectos.")
    return _mfa_pendiente(db, "empresa", u.id, _nombre_cuenta("empresa", u), datos.mfa_confianza, u.email)

@router.post("/google/alumno", response_model=GoogleAuthOutput)
def login_o_registro_google_alumno(datos: GoogleLoginInput, db: Session = Depends(get_db)):
    """Login (o vinculación) de alumno con Google Sign-In (2026-09-14,
    pedido de Gonzalo). El frontend manda el ID token que devuelve Google
    Identity Services; acá se valida contra GOOGLE_CLIENT_ID (ver
    app/services/google_auth.py, nunca se confía en el email que mande el
    frontend directamente).

    - Si ya existe un alumno con ese `google_sub`, es un login directo.
    - Si no, pero existe un alumno con ese email (se había registrado antes
      con contraseña), se vincula la cuenta de Google a esa cuenta existente
      en vez de crear una duplicada, y también loguea directo.
    - Si no existe ninguno de los dos, NO se crea ninguna cuenta acá (decisión
      2026-09-14: evitar cuentas "fantasma" con el perfil vacío que
      confundían el flujo). Se devuelve `requiere_registro=True` con los
      pocos campos que Google puede dar (nombre/apellido/email) para que el
      frontend redirija al registro normal con esos campos prellenados — el
      alumno completa universidad/carrera/contraseña ahí, y la cuenta se
      crea recién en ese momento vía POST /auth/registro/alumno de siempre.
      La próxima vez que use Google con ese email, cae en la rama de
      vinculación de arriba."""
    try:
        info = validar_id_token_google(datos.credential)
    except TokenGoogleInvalido as e:
        raise HTTPException(status_code=401, detail=str(e))

    alumno = db.query(Alumno).filter(Alumno.google_sub == info.sub).first()
    if not alumno:
        alumno = db.query(Alumno).filter(Alumno.email == info.email).first()
        if alumno:
            alumno.google_sub = info.sub
            db.commit(); db.refresh(alumno)
        else:
            return GoogleAuthOutput(
                requiere_registro=True,
                nombre=info.nombre, apellido=info.apellido, email=info.email,
            )
    _confirmar_con_google(db, alumno, info.email)

    return GoogleAuthOutput(requiere_registro=False, mfa=_mfa_pendiente(db, "alumno", alumno.id, alumno.nombre, datos.mfa_confianza, alumno.email))

@router.post("/google/empresa", response_model=GoogleAuthOutput)
def login_o_registro_google_empresa(datos: GoogleLoginInput, db: Session = Depends(get_db)):
    """Login (o vinculación) de empresa con Google Sign-In (2026-09-16,
    pedido de Gonzalo, paridad con login_o_registro_google_alumno de acá
    arriba) — misma lógica, sobre Empresa en vez de Alumno.

    A diferencia del alumno, acá `nombre`/`apellido` (lo único que Google da
    además del email) no tienen dónde caer en el registro de empresa (no hay
    campos de persona física, ver RegistroEmpresaInput) — el frontend solo
    puede prellenar el email cuando `requiere_registro=True`. razón
    social/CUIT/etc. los sigue completando la empresa a mano, la cuenta se
    crea recién en ese momento vía POST /auth/registro/empresa de siempre."""
    try:
        info = validar_id_token_google(datos.credential)
    except TokenGoogleInvalido as e:
        raise HTTPException(status_code=401, detail=str(e))

    u = _usuario_empresa_google(db, info)
    if not u:
        return GoogleAuthOutput(
            requiere_registro=True,
            nombre=info.nombre, apellido=info.apellido, email=info.email,
        )
    return GoogleAuthOutput(requiere_registro=False, mfa=_mfa_pendiente(db, "empresa", u.id, _nombre_cuenta("empresa", u), datos.mfa_confianza, u.email))

@router.post("/google/facultad", response_model=GoogleAuthOutput)
def login_o_registro_google_facultad(datos: GoogleLoginInput, db: Session = Depends(get_db)):
    """Login (o vinculación) de facultad con Google Sign-In (2026-09-28),
    misma lógica que login_o_registro_google_empresa. Si la cuenta no existe,
    el frontend prellena el email en RegistroFacultad.js; la cuenta se crea
    recién ahí."""
    try:
        info = validar_id_token_google(datos.credential)
    except TokenGoogleInvalido as e:
        raise HTTPException(status_code=401, detail=str(e))

    u = _persona_google(db, "facultad", info)
    if not u:
        return GoogleAuthOutput(
            requiere_registro=True,
            nombre=info.nombre, apellido=info.apellido, email=info.email,
        )
    return GoogleAuthOutput(requiere_registro=False, mfa=_mfa_pendiente(db, "facultad", u.id, _nombre_cuenta("facultad", u), datos.mfa_confianza, u.email))


# --- Acceso único (2026-11-11) ------------------------------------------
# Un solo login para los tres roles (el administrador sigue aparte, en
# /admin/login). Los endpoints por rol de arriba quedan para el registro.

_MODELO_CUENTA = {"alumno": Alumno, "empresa": UsuarioEmpresa, "facultad": UsuarioFacultad}


def _persona_por_email(db, tipo, email):
    modelo = _PERSONAS[tipo]
    return db.query(modelo).filter(func.lower(modelo.email) == (email or "").lower()).first()


def _usuario_empresa_por_email(db, email):
    return _persona_por_email(db, "empresa", email)


def _usuario_empresa_google(db, info):
    return _persona_google(db, "empresa", info)


def _persona_google(db, tipo, info):
    """La persona de una empresa o facultad que entra con Google: por
    `google_sub` o por el email que valida Google (y lo vincula). Si estaba
    invitada y todavía no había entrado, entrar con Google con ese email acepta
    la invitación."""
    modelo = _PERSONAS[tipo]
    u = db.query(modelo).filter(modelo.google_sub == info.sub).first()
    if u is None:
        u = _persona_por_email(db, tipo, info.email)
        if u is None:
            return None
        u.google_sub = info.sub
    if u.aceptado_en is None:
        u.aceptado_en = datetime.now(timezone.utc)
        if not u.nombre and info.nombre:
            u.nombre, u.apellido = info.nombre, info.apellido
    db.commit()
    return u


def _nombre_cuenta(tipo, u):
    if tipo == "empresa":
        return u.empresa.nombre_comercial or u.empresa.razon_social
    if tipo == "alumno":
        return f"{u.nombre} {u.apellido}".strip()
    return u.facultad.nombre


def _detalle_cuenta(tipo, u):
    if tipo == "alumno":
        return u.carrera
    if tipo == "facultad":
        return u.facultad.universidad
    e = u.empresa
    return e.razon_social if e.nombre_comercial and e.nombre_comercial != e.razon_social else None


def _entrar(db, tipo, u, confianzas):
    confianza = (confianzas or {}).get(tipo)
    nombre = u.nombre if tipo == "alumno" else _nombre_cuenta(tipo, u)
    return _mfa_pendiente(db, tipo, u.id, nombre, confianza, u.email)


def _resolver(db, encontradas, tipo, confianzas):
    """encontradas: [(tipo, usuario)]. Entra si hay una sola (o si `tipo` elige
    una); si hay varias, devuelve la lista para que la persona elija."""
    if tipo is not None:
        if tipo not in TIPOS_CUENTA:
            raise HTTPException(status_code=400, detail="Tipo de cuenta inválido.")
        encontradas = [(t, u) for t, u in encontradas if t == tipo]
        if not encontradas:
            raise HTTPException(status_code=401, detail="Email o contraseña incorrectos.")
    if len(encontradas) == 1:
        t, u = encontradas[0]
        return AccesoOutput(mfa=_entrar(db, t, u, confianzas))
    return AccesoOutput(cuentas=[
        CuentaOpcion(tipo=t, nombre=_nombre_cuenta(t, u), detalle=_detalle_cuenta(t, u)) for t, u in encontradas
    ])


@router.post("/login", response_model=AccesoOutput)
def login_unico(datos: LoginUnicoInput, request: Request, db: Session = Depends(get_db)):
    """Login sin elegir rol: busca el email en rookees, empresas y facultades
    y se queda con las cuentas cuya contraseña coincide. Solo después de una
    contraseña correcta se dice qué cuentas tiene ese email."""
    limitar(request, 'login', maximo=10, ventana_seg=300, extra=datos.email)
    encontradas = []
    for t, modelo in _MODELO_CUENTA.items():
        if t in _PERSONAS:
            u = _persona_por_email(db, t, datos.email)
        else:
            u = db.query(modelo).filter(modelo.email == datos.email).first()
        if u and u.password_hash and verificar_password(datos.password, u.password_hash):
            encontradas.append((t, u))
    if not encontradas:
        raise HTTPException(status_code=401, detail="Email o contraseña incorrectos.")
    return _resolver(db, encontradas, datos.tipo, datos.mfa_confianza)


@router.post("/google", response_model=AccesoOutput)
def google_unico(datos: GoogleUnicoInput, request: Request, db: Session = Depends(get_db)):
    """Google Sign-In sin elegir rol. Busca por `google_sub` y, si no, por el
    email que valida Google (y vincula la cuenta al entrar). Sin ninguna
    cuenta devuelve `requiere_registro` con lo que Google da, para prellenar
    el alta; no crea nada."""
    limitar(request, 'login-google', maximo=20, ventana_seg=300)
    try:
        info = validar_id_token_google(datos.credential)
    except TokenGoogleInvalido as e:
        raise HTTPException(status_code=401, detail=str(e))
    encontradas = []
    for t, modelo in _MODELO_CUENTA.items():
        if t in _PERSONAS:
            # No vincula ni acepta una invitación todavía: eso pasa recién si
            # entra con esta cuenta (abajo).
            u = db.query(modelo).filter(modelo.google_sub == info.sub).first() or _persona_por_email(db, t, info.email)
        else:
            u = db.query(modelo).filter(modelo.google_sub == info.sub).first()
            if u is None:
                u = db.query(modelo).filter(modelo.email == info.email).first()
            if t == "alumno" and u is not None:
                _confirmar_con_google(db, u, info.email)
        if u is not None:
            encontradas.append((t, u))
    if not encontradas:
        return AccesoOutput(requiere_registro=True, nombre=info.nombre, apellido=info.apellido, email=info.email)
    resultado = _resolver(db, encontradas, datos.tipo, datos.mfa_confianza)
    if resultado.mfa is not None:
        t = resultado.mfa.user_type
        u = next(u for tt, u in encontradas if tt == t)
        if t in _PERSONAS:
            _persona_google(db, t, info)
        elif u.google_sub != info.sub:
            u.google_sub = info.sub
            db.commit()
    return resultado


# --- Confirmación del email del rookee (2026-12-02) ---
# Sin el código confirmado no hay sesión: el registro y el login devuelven
# `confirmar_email` con un token que solo sirve para estos endpoints.

@router.post("/email/estado", response_model=EmailEstadoOutput)
def estado_email(datos: EmailEstadoInput, request: Request, db: Session = Depends(get_db)):
    """Para el paso 1 del registro del rookee: dice si el email está libre,
    ya tiene una cuenta o tiene un alta sin confirmar (que se puede continuar).
    Revela lo mismo que el 409 del registro, con su propio límite."""
    limitar(request, 'email-estado', maximo=20, ventana_seg=300)
    alumno = _alumno_por_email(db, datos.email)
    if alumno is None:
        return EmailEstadoOutput(estado="libre")
    return EmailEstadoOutput(estado="registrado" if alumno.email_verificado else "sin_confirmar")


@router.post("/email/continuar-registro", response_model=MfaPendienteOutput)
def continuar_registro(datos: EmailEstadoInput, request: Request, db: Session = Depends(get_db)):
    """"Continuar ese registro": manda un código al email de un alta sin
    confirmar. Al confirmarlo entra con esa cuenta y la contraseña que eligió
    ahora. No entrega nada sin el código, que llega solo a ese email."""
    limitar(request, 'continuar-registro', maximo=5, ventana_seg=900, extra=datos.email.lower())
    alumno = _alumno_por_email(db, datos.email)
    if alumno is None or alumno.email_verificado:
        raise HTTPException(status_code=409, detail="No hay un registro sin confirmar con ese email.")
    return _pedir_confirmacion(db, alumno, reemplazar_password=True)


@router.post("/email/reenviar")
def reenviar_codigo_email(datos: ConfirmarTokenInput, request: Request, db: Session = Depends(get_db)):
    alumno_id, _ = decodificar_token_confirmar_email(datos.confirmar_token)
    limitar(request, 'codigo-reenviar', maximo=5, ventana_seg=900, extra=str(alumno_id))
    alumno = db.get(Alumno, alumno_id)
    if alumno is None:
        raise HTTPException(status_code=401, detail="El tiempo para confirmar tu email venció. Iniciá sesión de nuevo.")
    if not alumno.email_verificado:
        _mandar_codigo(db, alumno)
    return {"mensaje": "Te mandamos un código nuevo. Si no lo ves, revisá la carpeta de spam."}


@router.post("/email/confirmar", response_model=MfaPendienteOutput)
def confirmar_email(datos: ConfirmarEmailInput, request: Request, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    alumno_id, reemplazar_password = decodificar_token_confirmar_email(datos.confirmar_token)
    limitar(request, 'codigo-email', maximo=5, ventana_seg=900, extra=str(alumno_id))
    alumno = db.get(Alumno, alumno_id)
    if alumno is None:
        raise HTTPException(status_code=401, detail="El tiempo para confirmar tu email venció. Iniciá sesión de nuevo.")
    if not alumno.email_verificado:
        if not codigo_valido(datos.codigo, alumno.email_codigo_verificacion, alumno.email_codigo_expira):
            raise HTTPException(status_code=400, detail="Código incorrecto o vencido. Pedí uno nuevo.")
        if reemplazar_password and datos.password:
            ok, error = validar_fortaleza_password(datos.password)
            if not ok:
                raise HTTPException(status_code=422, detail=error)
            alumno.password_hash = hashear_password(datos.password)
        alumno.email_verificado = True
        alumno.email_codigo_verificacion = None
        alumno.email_codigo_expira = None
        db.commit()
        # La pantalla pide sus búsquedas apenas entra y las calcula en orden. Esto
        # arranca de la otra punta: se encuentran en el medio, sin repetir llamadas a la IA.
        background_tasks.add_task(precalcular_matcheabilidad_alumno_bg, alumno.id, True)
    salida = _mfa_pendiente(db, "alumno", alumno.id, alumno.nombre, datos.mfa_confianza, alumno.email)
    salida.email_verificado = True
    return salida
