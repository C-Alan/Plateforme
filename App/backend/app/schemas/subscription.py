from pydantic import BaseModel, ConfigDict, field_validator
from typing import Optional, List
from datetime import datetime
from app.models.subscription import SubscriptionTier, SubscriptionStatus, BillingPeriod


class PeriodOptionResponse(BaseModel):
    period: BillingPeriod
    label: str
    duration_days: int
    enabled: bool = True
    price_cfa: float
    base_price_cfa: float
    discount_percent: float = 0.0
    savings_cfa: float = 0.0


class TierConfigCreateOrUpdate(BaseModel):
    tier: SubscriptionTier
    price_cfa: float  # Tarif mensuel (30 jours)
    description: Optional[str] = None
    daily_enabled: Optional[bool] = True
    daily_price_cfa: Optional[float] = None
    quarterly_enabled: Optional[bool] = True
    quarterly_discount_percent: Optional[float] = None
    quarterly_price_cfa: Optional[float] = None
    yearly_enabled: Optional[bool] = True
    yearly_discount_percent: Optional[float] = None
    yearly_price_cfa: Optional[float] = None


class TierConfigResponse(BaseModel):
    id: str
    artist_id: str
    tier: SubscriptionTier
    price_cfa: float
    description: Optional[str] = None
    is_active: bool
    daily_enabled: bool = True
    daily_price_cfa: float = 250.0
    quarterly_enabled: bool = True
    quarterly_discount_percent: float = 10.0
    quarterly_price_cfa: float = 13500.0
    yearly_enabled: bool = True
    yearly_discount_percent: float = 20.0
    yearly_price_cfa: float = 48000.0
    period_options: List[PeriodOptionResponse] = []

    model_config = ConfigDict(from_attributes=True)


class SubscriptionResponse(BaseModel):
    id: str
    reference: str
    fan_id: str
    artist_id: str
    artist_name: Optional[str] = None
    tier: SubscriptionTier
    billing_period: BillingPeriod = BillingPeriod.MONTHLY
    duration_days: int = 30
    price_paid_cfa: float
    status: SubscriptionStatus
    auto_renew: bool
    start_date: datetime
    end_date: datetime

    @field_validator("billing_period", mode="before")
    @classmethod
    def normalize_period(cls, v):
        if v is None:
            return BillingPeriod.MONTHLY
        if isinstance(v, str):
            return BillingPeriod(v.strip().lower())
        return v

    model_config = ConfigDict(from_attributes=True)
