from datetime import datetime, timedelta
import random
from typing import Optional
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.services.payment_interface import BasePaymentGateway
from app.models.transaction import Transaction, TransactionType, PaymentMethod, TransactionStatus
from app.models.subscription import (
    UserSubscription,
    SubscriptionTier,
    SubscriptionStatus,
    SubscriptionTierConfig,
    BillingPeriod,
)
from app.services.subscription_pricing import BILLING_PERIOD_META, resolve_subscription_charge
from app.models.post import ContentPurchase, Post, Visibility
from app.models.user import User, KYCStatus
from app.models.wallet import ArtistWallet, PayoutRequest, PayoutStatus
from app.config import settings

PAYOUT_AUTO_APPROVAL_LIMIT_CFA = 50000.0


class MockPaymentGateway(BasePaymentGateway):
    """
    Passerelle de paiement et de virement Mobile Money & Cartes (Orange Money, Wave, MTN MoMo).
    Gère la répartition 80% Créateur de Contenu / 20% Plateforme et le déblocage en temps réel.
    """

    def _generate_txn_ref(self) -> str:
        date_str = datetime.utcnow().strftime("%Y%m")
        rand_num = random.randint(10000, 99999)
        return f"TXN-{date_str}-{rand_num}"

    def _generate_sub_ref(self, artist_id: str, fan_id: str) -> str:
        date_str = datetime.utcnow().strftime("%Y%m")
        rand_num = random.randint(1000, 9999)
        return f"SUB-{artist_id[:4]}-{fan_id[:4]}-{date_str}-{rand_num}"

    def _generate_achat_ref(self, fan_id: str, post_id: str) -> str:
        date_str = datetime.utcnow().strftime("%Y%m")
        rand_num = random.randint(1000, 9999)
        return f"ACHAT-{fan_id[:4]}-{post_id[:4]}-{date_str}-{rand_num}"

    def _generate_payout_ref(self, artist_id: str) -> str:
        date_str = datetime.utcnow().strftime("%Y%m")
        rand_num = random.randint(100, 999)
        return f"VERS-{artist_id[:4]}-{date_str}-{rand_num}"

    def process_payment(
        self,
        db: Session,
        fan_id: str,
        artist_id: str,
        transaction_type: TransactionType,
        payment_method: PaymentMethod,
        amount_cfa: float,
        meta_id: Optional[str] = None,
        billing_period: Optional[BillingPeriod] = BillingPeriod.MONTHLY,
        simulation_mode: str = "instant_success"
    ) -> Transaction:
        sub_tier_enum = None
        sub_period_enum = BillingPeriod.MONTHLY
        sub_duration_days = 30

        if transaction_type == TransactionType.SUBSCRIPTION and meta_id:
            raw_meta = str(meta_id).strip()
            if ":" in raw_meta:
                tier_part, period_part = raw_meta.split(":", 1)
                sub_tier_enum = SubscriptionTier(tier_part.strip().lower())
                sub_period_enum = BillingPeriod(period_part.strip().lower())
            else:
                sub_tier_enum = SubscriptionTier(raw_meta.lower())
                sub_period_enum = billing_period or BillingPeriod.MONTHLY

            tier_cfg = db.query(SubscriptionTierConfig).filter(
                SubscriptionTierConfig.artist_id == artist_id,
                SubscriptionTierConfig.tier == sub_tier_enum,
                SubscriptionTierConfig.is_active == True
            ).first()
            if tier_cfg:
                amount_cfa, sub_duration_days, sub_period_enum = resolve_subscription_charge(
                    tier_cfg, sub_period_enum
                )
            else:
                sub_duration_days = BILLING_PERIOD_META[sub_period_enum]["duration_days"]

        elif transaction_type == TransactionType.PPV_PURCHASE:
            if not meta_id:
                raise HTTPException(status_code=400, detail="Identifiant de publication PPV manquant")
            post = db.query(Post).filter(
                Post.id == meta_id,
                Post.artist_id == artist_id,
                Post.is_published == True,
                Post.is_blocked != True,
            ).first()
            if not post:
                raise HTTPException(status_code=404, detail="Publication PPV introuvable ou indisponible")
            if post.visibility != Visibility.PPV or (post.price_cfa or 0.0) <= 0:
                raise HTTPException(status_code=400, detail="Cette publication n'est pas en mode PPV payant")
            already_bought = db.query(ContentPurchase).filter(
                ContentPurchase.post_id == post.id,
                ContentPurchase.fan_id == fan_id,
            ).first()
            if already_bought:
                raise HTTPException(status_code=400, detail="Vous avez déjà acheté cette publication")
            if float(amount_cfa or 0.0) < float(post.price_cfa):
                raise HTTPException(
                    status_code=400,
                    detail=f"Montant insuffisant : le prix officiel de ce contenu PPV est de {int(post.price_cfa)} F CFA"
                )
            amount_cfa = float(post.price_cfa)

        # Calcul 80% Créateur de Contenu / 20% Plateforme
        commission = amount_cfa * (settings.PLATFORM_COMMISSION_PERCENT / 100.0)
        net_artist = amount_cfa - commission

        txn_status = (
            TransactionStatus.SUCCESSFUL
            if simulation_mode == "instant_success"
            else TransactionStatus.FAILED
        )

        txn = Transaction(
            reference=self._generate_txn_ref(),
            fan_id=fan_id,
            artist_id=artist_id,
            transaction_type=transaction_type,
            payment_method=payment_method,
            gross_amount_cfa=amount_cfa,
            platform_commission_cfa=commission,
            net_artist_cfa=net_artist,
            status=txn_status,
            provider="mobile_money",
            meta_info=f"{sub_tier_enum.value}:{sub_period_enum.value}" if sub_tier_enum else meta_id
        )
        db.add(txn)

        if txn_status == TransactionStatus.SUCCESSFUL:
            # 1. Traiter selon le type d'opération
            if transaction_type == TransactionType.SUBSCRIPTION and sub_tier_enum:
                now = datetime.utcnow()
                existing_active = db.query(UserSubscription).filter(
                    UserSubscription.fan_id == fan_id,
                    UserSubscription.artist_id == artist_id,
                    UserSubscription.tier == sub_tier_enum,
                    UserSubscription.status == SubscriptionStatus.ACTIVE,
                    UserSubscription.end_date > now,
                ).order_by(UserSubscription.end_date.desc()).first()
                base_start = existing_active.end_date if existing_active else now
                end_date = base_start + timedelta(days=sub_duration_days)
                sub = UserSubscription(
                    reference=self._generate_sub_ref(artist_id, fan_id),
                    fan_id=fan_id,
                    artist_id=artist_id,
                    tier=sub_tier_enum,
                    billing_period=sub_period_enum.value,
                    duration_days=sub_duration_days,
                    price_paid_cfa=amount_cfa,
                    status=SubscriptionStatus.ACTIVE,
                    start_date=now,
                    end_date=end_date
                )
                db.add(sub)

                # En cas d'upgrade vers un palier supérieur, couper auto_renew sur les paliers inférieurs actifs
                tier_order = {SubscriptionTier.SIMPLE: 1, SubscriptionTier.VIP: 2, SubscriptionTier.SUPER_FAN: 3}
                other_active = db.query(UserSubscription).filter(
                    UserSubscription.fan_id == fan_id,
                    UserSubscription.artist_id == artist_id,
                    UserSubscription.tier != sub_tier_enum,
                    UserSubscription.status == SubscriptionStatus.ACTIVE,
                    UserSubscription.end_date > now,
                ).all()
                for prev_sub in other_active:
                    if tier_order.get(prev_sub.tier, 0) < tier_order.get(sub_tier_enum, 0):
                        prev_sub.auto_renew = False

            elif transaction_type == TransactionType.PPV_PURCHASE and meta_id:
                # Déblocage de la publication unitaire
                purchase = ContentPurchase(
                    reference=self._generate_achat_ref(fan_id, meta_id),
                    fan_id=fan_id,
                    post_id=meta_id,
                    artist_id=artist_id,
                    price_paid_cfa=amount_cfa
                )
                db.add(purchase)

            elif transaction_type == TransactionType.LIVE_TICKET:
                # Ticket live géré dans lives.py (LiveTicket)
                pass

            elif transaction_type == TransactionType.TIP:
                # Pourboire direct
                pass

            # 2. Alimenter le portefeuille du créateur de contenu (+80%)
            wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == artist_id).first()
            if not wallet:
                wallet = ArtistWallet(
                    artist_id=artist_id,
                    total_earned_cfa=net_artist,
                    total_withdrawn_cfa=0.0,
                    available_balance_cfa=net_artist
                )
                db.add(wallet)
            else:
                wallet.total_earned_cfa += net_artist
                wallet.available_balance_cfa += net_artist
                wallet.updated_at = datetime.utcnow()

        db.commit()
        db.refresh(txn)
        return txn

    def process_payout(
        self,
        db: Session,
        artist_id: str,
        amount_cfa: float,
        operator: str,
        destination_number: str,
        simulation_mode: str = "instant_completed"
    ) -> PayoutRequest:
        artist = db.query(User).filter(User.id == artist_id).first()
        if not artist or not artist.is_active or artist.kyc_status != KYCStatus.VERIFIED:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Seul un créateur de contenu actif et certifié (KYC validé) peut effectuer un retrait."
            )

        if amount_cfa < settings.MIN_PAYOUT_AMOUNT:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Le montant minimum de retrait est de {settings.MIN_PAYOUT_AMOUNT:,.0f} F CFA"
            )

        wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == artist_id).first()
        if not wallet or wallet.available_balance_cfa < amount_cfa:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Solde insuffisant pour effectuer ce retrait"
            )

        # Règle RG-A6 / RG-AD5 : Retrait >= 50 000 F CFA soumis à validation Super Admin
        requires_admin_review = float(amount_cfa) >= PAYOUT_AUTO_APPROVAL_LIMIT_CFA
        payout_status = (
            PayoutStatus.COMPLETED
            if (not requires_admin_review and simulation_mode == "instant_completed")
            else PayoutStatus.PENDING
        )

        # Réserver immédiatement le solde disponible ; total_withdrawn_cfa est crédité uniquement à l'exécution effective
        wallet.available_balance_cfa -= amount_cfa
        if payout_status == PayoutStatus.COMPLETED:
            wallet.total_withdrawn_cfa += amount_cfa
        wallet.updated_at = datetime.utcnow()

        payout = PayoutRequest(
            reference=self._generate_payout_ref(artist_id),
            artist_id=artist_id,
            amount_cfa=amount_cfa,
            operator=operator,
            destination_number=destination_number,
            status=payout_status,
            created_at=datetime.utcnow(),
            processed_at=datetime.utcnow() if payout_status == PayoutStatus.COMPLETED else None
        )
        db.add(payout)
        db.commit()
        db.refresh(payout)
        return payout


def get_payment_gateway() -> BasePaymentGateway:
    """Factory injectant la passerelle de paiement Mobile Money active"""
    return MockPaymentGateway()
