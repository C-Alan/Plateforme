from typing import List, Optional, Tuple
from fastapi import HTTPException

from app.models.subscription import BillingPeriod, SubscriptionTierConfig
from app.schemas.subscription import PeriodOptionResponse, TierConfigResponse

BILLING_PERIOD_META = {
    BillingPeriod.DAILY: {"label": "Journalier", "duration_days": 1, "months_factor": 1.0 / 30.0},
    BillingPeriod.MONTHLY: {"label": "Par mois", "duration_days": 30, "months_factor": 1.0},
    BillingPeriod.QUARTERLY: {"label": "Par trimestre", "duration_days": 90, "months_factor": 3.0},
    BillingPeriod.YEARLY: {"label": "Par an", "duration_days": 365, "months_factor": 12.0},
}


def round_cfa(amount: float, step: int = 50) -> float:
    if amount <= 0:
        return 0.0
    if step <= 1:
        return float(round(amount))
    return float(max(step, round(amount / step) * step))


def default_daily_price(monthly_price: float) -> float:
    return max(200.0, round_cfa(monthly_price * 0.05, step=50))


def resolve_multi_period_fields(
    monthly_price: float,
    daily_enabled: Optional[bool] = True,
    daily_price_cfa: Optional[float] = None,
    quarterly_enabled: Optional[bool] = True,
    quarterly_discount_percent: Optional[float] = None,
    quarterly_price_cfa: Optional[float] = None,
    yearly_enabled: Optional[bool] = True,
    yearly_discount_percent: Optional[float] = None,
    yearly_price_cfa: Optional[float] = None,
) -> dict:
    """Calcule et valide de façon cohérente les prix et % de réduction des 4 périodes."""
    d_enabled = True if daily_enabled is None else bool(daily_enabled)
    q_enabled = True if quarterly_enabled is None else bool(quarterly_enabled)
    y_enabled = True if yearly_enabled is None else bool(yearly_enabled)

    d_price = float(daily_price_cfa) if daily_price_cfa is not None else default_daily_price(monthly_price)
    if d_enabled and (d_price < 100.0 or d_price > monthly_price):
        raise HTTPException(
            status_code=400,
            detail="Le tarif journalier doit être compris entre 100 F CFA et le tarif mensuel.",
        )

    q_base = float(monthly_price) * 3.0
    if quarterly_price_cfa is not None:
        q_price = float(quarterly_price_cfa)
        if q_enabled and (q_price < 1000.0 or q_price > q_base):
            raise HTTPException(
                status_code=400,
                detail="Le tarif trimestriel doit être compris entre 1 000 F CFA et 3× le tarif mensuel.",
            )
        q_disc = round(max(0.0, (1.0 - (q_price / q_base)) * 100.0), 1) if q_base > 0 else 0.0
    else:
        q_disc = 10.0 if quarterly_discount_percent is None else float(quarterly_discount_percent)
        if q_disc < 0.0 or q_disc > 75.0:
            raise HTTPException(
                status_code=400,
                detail="La réduction trimestrielle doit être comprise entre 0% et 75%.",
            )
        q_price = round_cfa(q_base * (1.0 - q_disc / 100.0), step=50)
        q_disc = round(max(0.0, (1.0 - (q_price / q_base)) * 100.0), 1) if q_base > 0 else 0.0

    y_base = float(monthly_price) * 12.0
    if yearly_price_cfa is not None:
        y_price = float(yearly_price_cfa)
        if y_enabled and (y_price < 1000.0 or y_price > y_base):
            raise HTTPException(
                status_code=400,
                detail="Le tarif annuel doit être compris entre 1 000 F CFA et 12× le tarif mensuel.",
            )
        y_disc = round(max(0.0, (1.0 - (y_price / y_base)) * 100.0), 1) if y_base > 0 else 0.0
    else:
        y_disc = 20.0 if yearly_discount_percent is None else float(yearly_discount_percent)
        if y_disc < 0.0 or y_disc > 80.0:
            raise HTTPException(
                status_code=400,
                detail="La réduction annuelle doit être comprise entre 0% et 80%.",
            )
        y_price = round_cfa(y_base * (1.0 - y_disc / 100.0), step=50)
        y_disc = round(max(0.0, (1.0 - (y_price / y_base)) * 100.0), 1) if y_base > 0 else 0.0

    return {
        "daily_enabled": d_enabled,
        "daily_price_cfa": d_price,
        "quarterly_enabled": q_enabled,
        "quarterly_discount_percent": q_disc,
        "quarterly_price_cfa": q_price,
        "yearly_enabled": y_enabled,
        "yearly_discount_percent": y_disc,
        "yearly_price_cfa": y_price,
    }


def _normalized_values_from_config(cfg: SubscriptionTierConfig) -> dict:
    monthly = float(cfg.price_cfa)
    d_enabled = True if getattr(cfg, "daily_enabled", None) is None else bool(cfg.daily_enabled)
    d_price = (
        float(cfg.daily_price_cfa)
        if getattr(cfg, "daily_price_cfa", None) is not None
        else default_daily_price(monthly)
    )

    q_base = monthly * 3.0
    q_enabled = True if getattr(cfg, "quarterly_enabled", None) is None else bool(cfg.quarterly_enabled)
    q_disc_raw = getattr(cfg, "quarterly_discount_percent", None)
    q_price_raw = getattr(cfg, "quarterly_price_cfa", None)
    if q_price_raw is not None:
        q_price = float(q_price_raw)
    else:
        disc = 10.0 if q_disc_raw is None else float(q_disc_raw)
        q_price = round_cfa(q_base * (1.0 - disc / 100.0), step=50)
    q_disc = round(max(0.0, (1.0 - (q_price / q_base)) * 100.0), 1) if q_base > 0 else 0.0

    y_base = monthly * 12.0
    y_enabled = True if getattr(cfg, "yearly_enabled", None) is None else bool(cfg.yearly_enabled)
    y_disc_raw = getattr(cfg, "yearly_discount_percent", None)
    y_price_raw = getattr(cfg, "yearly_price_cfa", None)
    if y_price_raw is not None:
        y_price = float(y_price_raw)
    else:
        disc = 20.0 if y_disc_raw is None else float(y_disc_raw)
        y_price = round_cfa(y_base * (1.0 - disc / 100.0), step=50)
    y_disc = round(max(0.0, (1.0 - (y_price / y_base)) * 100.0), 1) if y_base > 0 else 0.0

    return {
        "monthly": monthly,
        "daily_enabled": d_enabled,
        "daily_price_cfa": d_price,
        "quarterly_enabled": q_enabled,
        "quarterly_discount_percent": q_disc,
        "quarterly_price_cfa": q_price,
        "yearly_enabled": y_enabled,
        "yearly_discount_percent": y_disc,
        "yearly_price_cfa": y_price,
    }


def build_period_options(cfg: SubscriptionTierConfig) -> List[PeriodOptionResponse]:
    vals = _normalized_values_from_config(cfg)
    monthly = vals["monthly"]
    q_base = monthly * 3.0
    y_base = monthly * 12.0

    return [
        PeriodOptionResponse(
            period=BillingPeriod.DAILY,
            label="Journalier",
            duration_days=1,
            enabled=vals["daily_enabled"],
            price_cfa=vals["daily_price_cfa"],
            base_price_cfa=vals["daily_price_cfa"],
            discount_percent=0.0,
            savings_cfa=0.0,
        ),
        PeriodOptionResponse(
            period=BillingPeriod.MONTHLY,
            label="Par mois",
            duration_days=30,
            enabled=True,
            price_cfa=monthly,
            base_price_cfa=monthly,
            discount_percent=0.0,
            savings_cfa=0.0,
        ),
        PeriodOptionResponse(
            period=BillingPeriod.QUARTERLY,
            label="Par trimestre",
            duration_days=90,
            enabled=vals["quarterly_enabled"],
            price_cfa=vals["quarterly_price_cfa"],
            base_price_cfa=q_base,
            discount_percent=vals["quarterly_discount_percent"],
            savings_cfa=max(0.0, round(q_base - vals["quarterly_price_cfa"], 0)),
        ),
        PeriodOptionResponse(
            period=BillingPeriod.YEARLY,
            label="Par an",
            duration_days=365,
            enabled=vals["yearly_enabled"],
            price_cfa=vals["yearly_price_cfa"],
            base_price_cfa=y_base,
            discount_percent=vals["yearly_discount_percent"],
            savings_cfa=max(0.0, round(y_base - vals["yearly_price_cfa"], 0)),
        ),
    ]


def format_tier_config_response(cfg: SubscriptionTierConfig) -> TierConfigResponse:
    vals = _normalized_values_from_config(cfg)
    return TierConfigResponse(
        id=cfg.id,
        artist_id=cfg.artist_id,
        tier=cfg.tier,
        price_cfa=vals["monthly"],
        description=cfg.description,
        is_active=bool(cfg.is_active),
        daily_enabled=vals["daily_enabled"],
        daily_price_cfa=vals["daily_price_cfa"],
        quarterly_enabled=vals["quarterly_enabled"],
        quarterly_discount_percent=vals["quarterly_discount_percent"],
        quarterly_price_cfa=vals["quarterly_price_cfa"],
        yearly_enabled=vals["yearly_enabled"],
        yearly_discount_percent=vals["yearly_discount_percent"],
        yearly_price_cfa=vals["yearly_price_cfa"],
        period_options=build_period_options(cfg),
    )


def resolve_subscription_charge(
    cfg: SubscriptionTierConfig,
    billing_period: Optional[BillingPeriod] = BillingPeriod.MONTHLY,
) -> Tuple[float, int, BillingPeriod]:
    period = billing_period or BillingPeriod.MONTHLY
    options = {opt.period: opt for opt in build_period_options(cfg)}
    opt = options.get(period)
    if not opt or not opt.enabled:
        raise HTTPException(
            status_code=400,
            detail=f"La période d'abonnement « {BILLING_PERIOD_META.get(period, {}).get('label', period.value)} » n'est pas activée par ce créateur de contenu.",
        )
    return opt.price_cfa, opt.duration_days, period
