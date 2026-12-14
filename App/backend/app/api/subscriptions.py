from typing import List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.subscription import SubscriptionTierConfig, UserSubscription, SubscriptionTier
from app.models.user import User
from app.schemas.subscription import TierConfigResponse, TierConfigCreateOrUpdate, SubscriptionResponse
from app.services.subscription_pricing import (
    resolve_multi_period_fields,
    format_tier_config_response,
)
from app.api.deps import get_current_user, require_artist

router = APIRouter(prefix="/subscriptions", tags=["Abonnements"])


@router.get("/artist/{artist_id}/tiers", response_model=List[TierConfigResponse])
def get_artist_subscription_tiers(artist_id: str, db: Session = Depends(get_db)):
    """Affiche les 3 offres (Simple, VIP, Super Fan) et leurs périodes tarifaires configurées par un créateur de contenu"""
    tiers = db.query(SubscriptionTierConfig).filter(
        SubscriptionTierConfig.artist_id == artist_id,
        SubscriptionTierConfig.is_active == True
    ).all()
    return [format_tier_config_response(t) for t in tiers]


@router.put("/my-tiers", response_model=List[TierConfigResponse])
def update_my_tiers(
    configs: List[TierConfigCreateOrUpdate],
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Permet au créateur de contenu de modifier les tarifs, périodes (jour/mois/trimestre/an) et réductions de ses offres"""
    # RG-A1: Vérification de la hiérarchie tarifaire Simple <= VIP <= Super Fan
    existing_all = db.query(SubscriptionTierConfig).filter(
        SubscriptionTierConfig.artist_id == current_artist.id
    ).all()
    price_map = {t.tier: float(t.price_cfa) for t in existing_all}
    for item in configs:
        price_map[item.tier] = float(item.price_cfa)
    p_simple = price_map.get(SubscriptionTier.SIMPLE)
    p_vip = price_map.get(SubscriptionTier.VIP)
    p_super = price_map.get(SubscriptionTier.SUPER_FAN)
    if p_simple is not None and p_vip is not None and p_simple > p_vip:
        raise HTTPException(status_code=400, detail="Le tarif mensuel VIP doit être supérieur ou égal au tarif Simple.")
    if p_vip is not None and p_super is not None and p_vip > p_super:
        raise HTTPException(status_code=400, detail="Le tarif mensuel Super Fan doit être supérieur ou égal au tarif VIP.")
    if p_simple is not None and p_super is not None and p_simple > p_super:
        raise HTTPException(status_code=400, detail="Le tarif mensuel Super Fan doit être supérieur ou égal au tarif Simple.")

    results = []
    for item in configs:
        if item.price_cfa < 1000.0 or item.price_cfa > 100000.0:
            raise HTTPException(
                status_code=400,
                detail="Le tarif mensuel d'un palier doit être compris entre 1 000 F et 100 000 F CFA"
            )

        period_fields = resolve_multi_period_fields(
            monthly_price=item.price_cfa,
            daily_enabled=item.daily_enabled,
            daily_price_cfa=item.daily_price_cfa,
            quarterly_enabled=item.quarterly_enabled,
            quarterly_discount_percent=item.quarterly_discount_percent,
            quarterly_price_cfa=item.quarterly_price_cfa,
            yearly_enabled=item.yearly_enabled,
            yearly_discount_percent=item.yearly_discount_percent,
            yearly_price_cfa=item.yearly_price_cfa,
        )

        existing = db.query(SubscriptionTierConfig).filter(
            SubscriptionTierConfig.artist_id == current_artist.id,
            SubscriptionTierConfig.tier == item.tier
        ).first()

        if existing:
            existing.price_cfa = item.price_cfa
            if item.description is not None:
                existing.description = item.description
            for k, v in period_fields.items():
                setattr(existing, k, v)
            results.append(existing)
        else:
            cfg = SubscriptionTierConfig(
                artist_id=current_artist.id,
                tier=item.tier,
                price_cfa=item.price_cfa,
                description=item.description,
                **period_fields,
            )
            db.add(cfg)
            results.append(cfg)

    db.commit()
    for r in results:
        db.refresh(r)
    return [format_tier_config_response(r) for r in results]


@router.get("/my-subscriptions", response_model=List[SubscriptionResponse])
def get_fan_subscriptions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retourne la liste des abonnements du fan avec le nom du créateur de contenu et la période choisie"""
    subs = db.query(UserSubscription).filter(
        UserSubscription.fan_id == current_user.id
    ).order_by(UserSubscription.created_at.desc()).all()

    artist_ids = list({s.artist_id for s in subs if s.artist_id})
    artists_map = {}
    if artist_ids:
        for art in db.query(User).filter(User.id.in_(artist_ids)).all():
            artists_map[art.id] = art.stage_name or art.display_name or "Créateur de Contenu CDAR"

    out = []
    for s in subs:
        resp = SubscriptionResponse.model_validate(s)
        resp.artist_name = artists_map.get(s.artist_id, "Créateur de Contenu CDAR")
        out.append(resp)
    return out


class AutoRenewUpdateRequest(BaseModel):
    auto_renew: bool


@router.patch("/{sub_id}/auto-renew", response_model=SubscriptionResponse)
def toggle_subscription_auto_renew(
    sub_id: str,
    data: AutoRenewUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet au fan d'activer ou couper le renouvellement automatique d'un abonnement"""
    sub = db.query(UserSubscription).filter(
        UserSubscription.id == sub_id,
        UserSubscription.fan_id == current_user.id
    ).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Abonnement introuvable")

    sub.auto_renew = bool(data.auto_renew)
    db.commit()
    db.refresh(sub)
    resp = SubscriptionResponse.model_validate(sub)
    artist = db.query(User).filter(User.id == sub.artist_id).first()
    resp.artist_name = (artist.stage_name or artist.display_name) if artist else "Créateur de Contenu CDAR"
    return resp


@router.post("/{sub_id}/cancel", response_model=SubscriptionResponse)
def cancel_subscription_renewal(
    sub_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Résilie le renouvellement automatique tout en maintenant l'accès déjà payé jusqu'à end_date"""
    return toggle_subscription_auto_renew(
        sub_id=sub_id,
        data=AutoRenewUpdateRequest(auto_renew=False),
        current_user=current_user,
        db=db,
    )
