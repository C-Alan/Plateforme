from sqlalchemy import Column, String, Float, Boolean, DateTime, Enum, ForeignKey, Integer
from datetime import datetime, timedelta
import enum
import uuid

from app.database import Base


class SubscriptionTier(str, enum.Enum):
    SIMPLE = "simple"
    VIP = "vip"
    SUPER_FAN = "super_fan"


class BillingPeriod(str, enum.Enum):
    DAILY = "daily"
    MONTHLY = "monthly"
    QUARTERLY = "quarterly"
    YEARLY = "yearly"


class SubscriptionStatus(str, enum.Enum):
    ACTIVE = "active"
    PENDING = "pending"
    CANCELLED = "cancelled"
    EXPIRED = "expired"


class SubscriptionTierConfig(Base):
    """Configuration des 3 offres d'abonnement multi-périodes personnalisées par chaque créateur de contenu"""
    __tablename__ = "subscription_tier_configs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    artist_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    tier = Column(Enum(SubscriptionTier), nullable=False)
    price_cfa = Column(Float, nullable=False)  # Tarif mensuel de référence (30 jours) en F CFA
    description = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=True)

    # Périodes & réductions configurables par le créateur de contenu
    daily_enabled = Column(Boolean, default=True)
    daily_price_cfa = Column(Float, nullable=True)
    quarterly_enabled = Column(Boolean, default=True)
    quarterly_discount_percent = Column(Float, default=10.0)
    quarterly_price_cfa = Column(Float, nullable=True)
    yearly_enabled = Column(Boolean, default=True)
    yearly_discount_percent = Column(Float, default=20.0)
    yearly_price_cfa = Column(Float, nullable=True)


class UserSubscription(Base):
    """Abonnement d'un fan auprès d'un créateur de contenu"""
    __tablename__ = "user_subscriptions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    reference = Column(String(64), unique=True, index=True)  # Format SUB-[ART_ID]-[FAN_ID]-[AAAAMM]-[XXXX]
    fan_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    artist_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    tier = Column(Enum(SubscriptionTier), nullable=False)
    billing_period = Column(String(20), default=BillingPeriod.MONTHLY.value, nullable=False)
    duration_days = Column(Integer, default=30, nullable=False)
    price_paid_cfa = Column(Float, nullable=False)
    status = Column(Enum(SubscriptionStatus), default=SubscriptionStatus.ACTIVE)
    auto_renew = Column(Boolean, default=True)
    start_date = Column(DateTime, default=datetime.utcnow)
    end_date = Column(DateTime, default=lambda: datetime.utcnow() + timedelta(days=30))
    created_at = Column(DateTime, default=datetime.utcnow)
