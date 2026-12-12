"""Créditos y pedidos de la búsqueda paga (Ronda 87, 2026-11-15, ver
app/services/planes.py).

- LoteCreditos: búsquedas pagas compradas juntas. Cada crédito es una búsqueda
  paga de 60 días; el lote vence a los 12 meses de comprado. Se usan primero
  los créditos del lote que vence antes.
- PedidoPlan: mientras no haya pago online, la empresa pide y un administrador
  aprueba después de cobrar por fuera. Tipos: "busqueda" (publicar una
  búsqueda paga suelta, queda esperando activación), "renovacion" (sumar
  `dias` a una búsqueda) y "creditos" (comprar `cantidad` búsquedas).
- RegaloPrimeraBusqueda (Ronda 100, 2026-11-24): a qué CUIT ya se le regaló la
  primera búsqueda paga. Va por CUIT y sin FK a la empresa para que borrar la
  cuenta y crear otra no dé otro regalo.
"""
from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


def _ahora():
    return datetime.now(timezone.utc)


class LoteCreditos(Base):
    __tablename__ = "lotes_creditos"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    cantidad = Column(Integer, nullable=False)
    usados = Column(Integer, nullable=False, default=0, server_default="0")
    vence_el = Column(DateTime(timezone=True), nullable=False)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=_ahora)
    nota = Column(Text, nullable=True)
    # La primera búsqueda paga de regalo (Ronda 100): un lote de 1 que se usa
    # antes que los comprados. Al usarlo empieza a contar la gratis.
    es_regalo = Column(Boolean, nullable=False, default=False, server_default="false")

    empresa = relationship("Empresa", back_populates="lotes_creditos")


class RegaloPrimeraBusqueda(Base):
    __tablename__ = "regalos_primera_busqueda"
    cuit = Column(String(11), primary_key=True)        # solo dígitos
    empresa_id = Column(Integer, nullable=True)       # sin FK: sobrevive a la baja
    otorgado_en = Column(DateTime(timezone=True), nullable=False, default=_ahora)


class PedidoPlan(Base):
    __tablename__ = "pedidos_plan"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True)
    tipo = Column(String(20), nullable=False)          # busqueda | renovacion | creditos
    cantidad = Column(Integer, nullable=False, default=1, server_default="1")
    dias = Column(Integer, nullable=True)              # renovacion: 30 o 60
    oferta_id = Column(Integer, ForeignKey("ofertas_pasantia.id", ondelete="SET NULL"), nullable=True, index=True)
    estado = Column(String(20), nullable=False, default="pendiente", server_default="pendiente", index=True)
    creado_en = Column(DateTime(timezone=True), nullable=False, default=_ahora)
    resuelto_en = Column(DateTime(timezone=True), nullable=True)

    empresa = relationship("Empresa", back_populates="pedidos_plan")
    oferta = relationship("OfertaPasantia", passive_deletes=True)
