from sqlalchemy import Column, String, Text, Boolean, DateTime, ForeignKey
from datetime import datetime
import uuid

from app.database import Base


class ArtistNotification(Base):
    """Notifications d'engagement pour les créateurs de contenu (likes et commentaires)"""
    __tablename__ = "artist_notifications"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    artist_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    actor_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    post_id = Column(String(36), ForeignKey("posts.id"), nullable=True, index=True)
    notif_type = Column(String(30), nullable=False, index=True)  # "like" | "comment"
    message = Column(String(300), nullable=False)
    preview_text = Column(Text, nullable=True)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class FanNotification(Base):
    """Notifications en temps réel pour les fans (lives démarrés, nouveaux posts, services, annonces)"""
    __tablename__ = "fan_notifications"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    fan_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    actor_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    notif_type = Column(String(30), nullable=False, index=True)  # live | post | service | community
    target_id = Column(String(36), nullable=True)
    message = Column(String(300), nullable=False)
    preview_text = Column(Text, nullable=True)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
