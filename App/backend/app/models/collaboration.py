from sqlalchemy import Column, String, Text, DateTime, Enum, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
import enum
import uuid

from app.database import Base


class CollaborationStatus(str, enum.Enum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    CANCELLED = "cancelled"


class CollaborationProposal(Base):
    """Proposition de collaboration artistique entre deux créateurs certifiés CDAR"""
    __tablename__ = "collaboration_proposals"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    reference = Column(String(64), unique=True, index=True)
    sender_artist_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    recipient_artist_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    reference_post_id = Column(String(36), ForeignKey("posts.id"), nullable=True)
    collab_type = Column(String(60), default="Featuring / Duo", nullable=False)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    proposed_split = Column(String(100), nullable=True)
    status = Column(Enum(CollaborationStatus), default=CollaborationStatus.PENDING, nullable=False)
    response_note = Column(Text, nullable=True)
    responded_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    sender = relationship("User", foreign_keys=[sender_artist_id])
    recipient = relationship("User", foreign_keys=[recipient_artist_id])
    messages = relationship(
        "CollaborationMessage",
        back_populates="collaboration",
        cascade="all, delete-orphan",
        order_by="CollaborationMessage.created_at.asc()"
    )


class CollaborationMessage(Base):
    """Messages de discussion liés à une proposition de collaboration"""
    __tablename__ = "collaboration_messages"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    collaboration_id = Column(String(36), ForeignKey("collaboration_proposals.id"), nullable=False, index=True)
    sender_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    collaboration = relationship("CollaborationProposal", back_populates="messages")
    sender = relationship("User", foreign_keys=[sender_id])
