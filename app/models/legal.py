from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Index, Integer, String

from app.database import Base


class AceptacionLegal(Base):
    """Constancia de que un usuario aceptó un documento legal (2026-11-05).

    Sin FK porque apunta a tres tablas (mismo criterio que `mfa_usuarios`) y a
    propósito: la fila sobrevive a la baja de la cuenta, como prueba de lo que
    se aceptó. Por eso no guarda email, nombre ni IP: solo el id interno."""
    __tablename__ = "aceptaciones_legales"

    id = Column(Integer, primary_key=True, index=True)
    usuario_tipo = Column(String(10), nullable=False)  # alumno | empresa | facultad
    usuario_id = Column(Integer, nullable=False)
    documento = Column(String(20), nullable=False)  # terminos | datos | analisis_cv
    version = Column(String(30), nullable=False)
    fecha = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))

    __table_args__ = (Index("ix_aceptaciones_usuario", "usuario_tipo", "usuario_id"),)


class BajaCuenta(Base):
    """Constancia de una baja pedida por el propio usuario (2026-11-05): el
    código que se le muestra y se le manda por mail al pasar a la papelera. No
    guarda datos personales y queda aunque después recupere la cuenta."""
    __tablename__ = "bajas_cuenta"

    id = Column(Integer, primary_key=True, index=True)
    codigo = Column(String(20), nullable=False, unique=True)
    usuario_tipo = Column(String(10), nullable=False)
    usuario_id = Column(Integer, nullable=False)
    fecha = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))


class TramiteConsumidor(Base):
    """Pedido hecho con el botón de arrepentimiento o el de baja de servicio
    (Disp. 954/2025, revisión legal 2026-11-24). Sin sesión ni FK: lo puede
    pedir cualquiera, tenga o no la cuenta a mano. Se guarda como constancia
    del pedido y de cuándo se atendió."""
    __tablename__ = "tramites_consumidor"

    id = Column(Integer, primary_key=True, index=True)
    codigo = Column(String(20), nullable=False, unique=True)
    tipo = Column(String(20), nullable=False)  # arrepentimiento | baja
    nombre = Column(String(150), nullable=False)
    email = Column(String(255), nullable=False)
    empresa = Column(String(200), nullable=True)  # razón social o CUIT, si la dio
    detalle = Column(String(2000), nullable=True)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))
    atendido_en = Column(DateTime(timezone=True), nullable=True)
