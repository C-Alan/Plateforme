from sqlalchemy import Column, String, Text, Float, Boolean, DateTime, Enum, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
import enum
import uuid

from app.database import Base


class ServiceRequestStatus(str, enum.Enum):
    PENDING = "pending"
    NEGOTIATING = "negotiating"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CANCELLED = "cancelled"
    BLOCKED_ADMIN = "blocked_admin"


class ServiceRequest(Base):
    """Demande de service personnalisé (dédicace, show privé, etc.) d'un fan vers un créateur de contenu"""
    __tablename__ = "service_requests"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    reference = Column(String(64), unique=True, index=True)
    fan_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    artist_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    service_type = Column(String(80), nullable=False)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False)
    proposed_budget_cfa = Column(Float, nullable=True, default=0.0)
    event_date = Column(String(80), nullable=True)
    event_location = Column(String(160), nullable=True)
    terms_conditions = Column(Text, nullable=True)
    status = Column(Enum(ServiceRequestStatus), default=ServiceRequestStatus.PENDING, nullable=False)
    artist_response_note = Column(Text, nullable=True)
    admin_note = Column(Text, nullable=True)
    admin_reviewed = Column(Boolean, default=False)
    payment_status = Column(String(30), default="unpaid")  # unpaid | escrowed | disputed | released | refunded
    payment_method = Column(String(40), nullable=True)
    escrow_amount_cfa = Column(Float, default=0.0)
    delivery_note = Column(Text, nullable=True)
    delivery_media_url = Column(Text, nullable=True)
    dispute_reason = Column(Text, nullable=True)
    disputed_at = Column(DateTime, nullable=True)
    delivered_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    responded_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    fan = relationship("User", foreign_keys=[fan_id])
    artist = relationship("User", foreign_keys=[artist_id])
    messages = relationship(
        "ServiceRequestMessage",
        back_populates="service_request",
        cascade="all, delete-orphan",
        order_by="ServiceRequestMessage.created_at.asc()"
    )


class ServiceRequestMessage(Base):
    """Échanges et négociation des modalités/tarifs sur une demande de service"""
    __tablename__ = "service_request_messages"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    service_request_id = Column(String(36), ForeignKey("service_requests.id"), nullable=False, index=True)
    sender_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    sender_role = Column(String(20), nullable=False)  # fan | artist | admin
    content = Column(Text, nullable=False)
    proposed_budget_cfa = Column(Float, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    service_request = relationship("ServiceRequest", back_populates="messages")
    sender = relationship("User", foreign_keys=[sender_id])
