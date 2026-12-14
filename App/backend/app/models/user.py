from sqlalchemy import Column, String, Boolean, DateTime, Enum, Text, ForeignKey
from datetime import datetime
import enum
import uuid

from app.database import Base


class UserRole(str, enum.Enum):
    FAN = "fan"
    ARTIST = "artist"
    MODERATOR = "moderator"
    SUPER_ADMIN = "super_admin"


class KYCStatus(str, enum.Enum):
    NONE = "none"
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = Column(String(255), unique=True, index=True, nullable=True)
    phone_number = Column(String(50), unique=True, index=True, nullable=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), default=UserRole.FAN, nullable=False)
    country = Column(String(50), nullable=False, default="CI")  # CI, SN, CM, etc.
    is_active = Column(Boolean, default=True)
    has_completed_onboarding = Column(Boolean, default=False)
    preferred_styles = Column(Text, nullable=True)  # Liste JSON des univers CDAR choisis par le Fan
    followed_artist_ids = Column(Text, nullable=True)  # Liste JSON des IDs de créateurs de contenu suivis par le Fan
    created_at = Column(DateTime, default=datetime.utcnow)

    # Profil Fan
    display_name = Column(String(100), nullable=True)
    avatar_url = Column(String(500), nullable=True)

    # Profil Créateur de Contenu (si role == ARTIST)
    stage_name = Column(String(100), unique=True, index=True, nullable=True)
    bio = Column(Text, nullable=True)
    category = Column(String(100), nullable=True)  # Musique, Comédie, Danse, Mode, etc.
    banner_url = Column(String(500), nullable=True)
    payout_momo_number = Column(String(50), nullable=True)
    payout_operator = Column(String(50), nullable=True)  # orange, mtn, wave
    kyc_status = Column(Enum(KYCStatus), default=KYCStatus.NONE)
    kyc_id_type = Column(String(50), nullable=True, default="cni")  # cni, passeport, permis, carte_consulaire
    kyc_id_document_recto_url = Column(Text, nullable=True)  # Photo Recto de la pièce légale (URL ou DataURL base64)
    kyc_id_document_verso_url = Column(Text, nullable=True)  # Photo Verso de la pièce légale (URL ou DataURL base64)
    kyc_id_document_url = Column(Text, nullable=True)  # Document principal ou consolidé
    kyc_selfie_url = Column(Text, nullable=True)
    kyc_rejection_reason = Column(Text, nullable=True)
    suspension_reason = Column(Text, nullable=True)

    @property
    def is_verified(self) -> bool:
        """Indique si le compte créateur de contenu a été certifié par l'administration via KYC."""
        return self.role == UserRole.ARTIST and self.kyc_status == KYCStatus.VERIFIED


class AdminAuditLog(Base):
    """Journal d'audit immuable des actions d'administration et de modération"""
    __tablename__ = "admin_audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    admin_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    action = Column(String(80), nullable=False, index=True)
    target_type = Column(String(50), nullable=False)  # user | post | live | payout | service
    target_id = Column(String(36), nullable=False, index=True)
    reason = Column(Text, nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class UserSession(Base):
    """Sessions actives par compte (maximum 2 connexions simultanées autorisées)"""
    __tablename__ = "user_sessions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    device_info = Column(String(255), nullable=True)
    ip_address = Column(String(64), nullable=True)
    is_active = Column(Boolean, default=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_seen_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=False)

