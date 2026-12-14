from typing import List, Dict, Any, Optional
from datetime import datetime
import uuid
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from sqlalchemy.orm import Session
from sqlalchemy import func, desc

from app.database import get_db
from app.models.user import User, UserRole, KYCStatus, UserSession, AdminAuditLog
from app.models.post import Post, ContentType, Visibility
from app.models.live import LiveStream, LiveStatus, LiveAccessType, LiveChatMessage
from app.models.notification import ArtistNotification
from app.models.subscription import UserSubscription, SubscriptionStatus
from app.models.wallet import ArtistWallet, PayoutRequest, PayoutStatus
from app.models.transaction import Transaction, TransactionStatus, TransactionType
from app.schemas.user import UserProfileResponse
from app.services.audit_service import log_admin_action
from app.api.deps import require_admin, require_super_admin, get_current_user_optional

router = APIRouter(prefix="/admin", tags=["Administration & Modération"])


class RejectArtistRequest(BaseModel):
    reason: Optional[str] = None


class UserModerationActionRequest(BaseModel):
    reason: str


class PayoutReviewRequest(BaseModel):
    action: str  # approve | reject
    admin_note: Optional[str] = None


class PostModerationRequest(BaseModel):
    sensitivity_status: Optional[str] = None  # safe, sensitive, flagged, pending_review, blocked
    sensitivity_reason: Optional[str] = None
    is_blocked: Optional[bool] = None
    is_published: Optional[bool] = None
    moderation_note: Optional[str] = None


class LiveInterventionRequest(BaseModel):
    action: str  # interrupt, set_sensitive, set_safe, send_warning
    warning_message: Optional[str] = None


# -------------------------------------------------------------
# 1. GOUVERNANCE KYC DES CRÉATEURS DE CONTENU
# -------------------------------------------------------------

@router.get("/pending-artists", response_model=List[UserProfileResponse])
def get_pending_artists(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Liste des comptes créateurs de contenu en attente de validation KYC"""
    return db.query(User).filter(
        User.role == UserRole.ARTIST,
        User.kyc_status == KYCStatus.PENDING
    ).all()


@router.post("/approve-artist/{artist_id}", response_model=UserProfileResponse)
def approve_artist(
    artist_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Valide le KYC d'un créateur de contenu et lui donne l'autorisation complète de publication"""
    artist = db.query(User).filter(User.id == artist_id, User.role == UserRole.ARTIST).first()
    if not artist:
        raise HTTPException(status_code=404, detail="Créateur de Contenu introuvable")

    artist.kyc_status = KYCStatus.VERIFIED
    artist.kyc_rejection_reason = None
    db.add(
        ArtistNotification(
            artist_id=artist.id,
            actor_id=current_admin.id,
            post_id=None,
            notif_type="kyc_status",
            message="🎉 Félicitations ! Votre vérification d'identité (KYC) est validée. Vous êtes certifié CDAR.",
            preview_text="Vous pouvez désormais publier, lancer des lives et recevoir des paiements.",
            is_read=False,
        )
    )
    log_admin_action(
        db,
        admin_id=current_admin.id,
        action="kyc_approve",
        target_type="user",
        target_id=artist.id,
        reason="Validation du dossier KYC",
    )
    db.commit()
    db.refresh(artist)
    return artist


@router.post("/reject-artist/{artist_id}", response_model=UserProfileResponse)
def reject_artist(
    artist_id: str,
    payload: Optional[RejectArtistRequest] = Body(default=None),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Rejette le dossier KYC d'un créateur de contenu avec motif enregistré et notification"""
    artist = db.query(User).filter(User.id == artist_id, User.role == UserRole.ARTIST).first()
    if not artist:
        raise HTTPException(status_code=404, detail="Créateur de Contenu introuvable")

    reason_text = ((payload.reason if payload else None) or "").strip()
    if not reason_text:
        reason_text = "Pièce d'identité illisible, expirée ou informations bancaires Mobile Money non concordantes."

    artist.kyc_status = KYCStatus.REJECTED
    artist.kyc_rejection_reason = reason_text[:1000]
    db.add(
        ArtistNotification(
            artist_id=artist.id,
            actor_id=current_admin.id,
            post_id=None,
            notif_type="kyc_status",
            message="❌ Votre dossier KYC a été refusé. Veuillez corriger et soumettre à nouveau vos pièces.",
            preview_text=artist.kyc_rejection_reason[:200],
            is_read=False,
        )
    )
    log_admin_action(
        db,
        admin_id=current_admin.id,
        action="kyc_reject",
        target_type="user",
        target_id=artist.id,
        reason=artist.kyc_rejection_reason,
    )
    db.commit()
    db.refresh(artist)
    return artist


# -------------------------------------------------------------
# 2. GESTION / VÉRIFICATION DE CONTENU (SENSIBILITÉ & MODÉRATION)
# -------------------------------------------------------------

@router.get("/posts")
def get_admin_posts(
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = None,
    artist_id: Optional[str] = None,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> List[Dict[str, Any]]:
    """Retourne toutes les publications avec leurs statuts de sensibilité et modération"""
    query = db.query(Post)

    if artist_id:
        query = query.filter(Post.artist_id == artist_id)

    if status_filter and status_filter != "all":
        if status_filter == "blocked":
            query = query.filter(Post.is_blocked == True)
        else:
            query = query.filter(Post.sensitivity_status == status_filter)

    posts = query.order_by(Post.created_at.desc()).limit(150).all()

    # Récupérer les créateurs de contenu en cache dictionnaire
    artist_ids = list({p.artist_id for p in posts})
    artists_map = {a.id: a for a in db.query(User).filter(User.id.in_(artist_ids)).all()} if artist_ids else {}

    results = []
    for post in posts:
        artist = artists_map.get(post.artist_id)
        artist_name = artist.stage_name if (artist and artist.stage_name) else (artist.display_name if artist else "Créateur de Contenu")
        artist_avatar = getattr(artist, 'avatar_url', None) or "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200"

        # Filtrage texte de recherche
        if search:
            s = search.lower().strip()
            match_title = post.title and s in post.title.lower()
            match_caption = post.caption and s in post.caption.lower()
            match_artist = artist_name and s in artist_name.lower()
            match_reason = post.sensitivity_reason and s in post.sensitivity_reason.lower()
            if not (match_title or match_caption or match_artist or match_reason):
                continue

        results.append({
            "id": post.id,
            "reference": post.reference,
            "title": post.title or "Sans titre",
            "caption": post.caption or "",
            "content_type": post.content_type.value if hasattr(post.content_type, 'value') else str(post.content_type),
            "visibility": post.visibility.value if hasattr(post.visibility, 'value') else str(post.visibility),
            "price_cfa": post.price_cfa or 0.0,
            "media_url": post.media_url,
            "teaser_media_url": post.teaser_media_url,
            "is_published": bool(post.is_published),
            "is_blocked": bool(getattr(post, 'is_blocked', False)),
            "sensitivity_status": getattr(post, 'sensitivity_status', 'safe') or 'safe',
            "sensitivity_reason": getattr(post, 'sensitivity_reason', None),
            "reported_count": getattr(post, 'reported_count', 0) or 0,
            "moderation_note": getattr(post, 'moderation_note', None),
            "created_at": post.created_at.isoformat() if post.created_at else datetime.utcnow().isoformat(),
            "artist_id": post.artist_id,
            "artist_name": artist_name,
            "artist_category": getattr(artist, 'category', 'Musique') or 'Musique',
            "artist_country": getattr(artist, 'country', 'CI') or 'CI',
            "artist_avatar": artist_avatar
        })

    return results


@router.post("/posts/{post_id}/moderate")
def moderate_post(
    post_id: str,
    payload: PostModerationRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Met à jour le statut de sensibilité, blocage ou censure d'un contenu"""
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication introuvable")

    if payload.sensitivity_status is not None:
        post.sensitivity_status = payload.sensitivity_status
        if payload.sensitivity_status == "blocked":
            post.is_blocked = True
            post.is_published = False
        elif payload.sensitivity_status == "safe":
            post.is_blocked = False
            post.is_published = True

    if payload.sensitivity_reason is not None:
        post.sensitivity_reason = payload.sensitivity_reason

    if payload.is_blocked is not None:
        post.is_blocked = payload.is_blocked
        if payload.is_blocked:
            post.is_published = False

    if payload.is_published is not None:
        post.is_published = payload.is_published

    if payload.moderation_note is not None:
        post.moderation_note = payload.moderation_note

    log_admin_action(
        db,
        admin_id=current_admin.id,
        action="post_moderate",
        target_type="post",
        target_id=post.id,
        reason=payload.sensitivity_reason or payload.moderation_note,
        details=f"status={post.sensitivity_status}, blocked={post.is_blocked}, published={post.is_published}",
    )

    db.commit()
    db.refresh(post)

    return {
        "success": True,
        "message": f"Publication {post.reference} mise à jour avec succès",
        "post_id": post.id,
        "sensitivity_status": post.sensitivity_status,
        "is_blocked": post.is_blocked,
        "is_published": post.is_published
    }


@router.delete("/posts/{post_id}")
def delete_post_admin(
    post_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Supprime définitivement un contenu non conforme"""
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication introuvable")

    ref = post.reference
    log_admin_action(
        db,
        admin_id=current_admin.id,
        action="post_delete",
        target_type="post",
        target_id=post.id,
        reason=f"Suppression définitive de {ref}",
    )
    db.delete(post)
    db.commit()
    return {"success": True, "message": f"Publication {ref} supprimée avec succès"}


# -------------------------------------------------------------
# 3. SUIVI DES CONTENUS / LIVES (SURVEILLANCE SENSIBILITÉ)
# -------------------------------------------------------------

@router.get("/lives")
def get_admin_lives(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> List[Dict[str, Any]]:
    """Supervision de tous les Lives en direct, programmés et passés avec sensibilité"""
    lives = db.query(LiveStream).order_by(
        # Priorité aux lives en direct
        (LiveStream.status == LiveStatus.LIVE).desc(),
        LiveStream.created_at.desc()
    ).limit(50).all()

    artist_ids = list({l.artist_id for l in lives})
    artists_map = {a.id: a for a in db.query(User).filter(User.id.in_(artist_ids)).all()} if artist_ids else {}

    results = []
    for live in lives:
        artist = artists_map.get(live.artist_id)
        artist_name = artist.stage_name if (artist and artist.stage_name) else (artist.display_name if artist else "Créateur de Contenu")
        artist_avatar = getattr(artist, 'avatar_url', None) or "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200"

        # Messages du chat pour surveiller la modération
        messages = db.query(LiveChatMessage).filter(LiveChatMessage.live_id == live.id).order_by(LiveChatMessage.created_at.desc()).limit(10).all()
        chat_count = db.query(LiveChatMessage).filter(LiveChatMessage.live_id == live.id).count()

        # Signalements estimés dans le chat
        flagged_chat_count = sum(1 for m in messages if any(bad in (m.message or "").lower() for bad in ["arnaque", "haine", "violence", "insulte"]))

        results.append({
            "id": live.id,
            "reference": live.reference,
            "title": live.title,
            "description": live.description or "",
            "access_type": live.access_type.value if hasattr(live.access_type, 'value') else str(live.access_type),
            "ticket_price_cfa": live.ticket_price_cfa or 0.0,
            "status": live.status.value if hasattr(live.status, 'value') else str(live.status),
            "stream_url": live.stream_url,
            "replay_url": live.replay_url,
            "current_viewers": live.current_viewers or 0,
            "total_tips_cfa": live.total_tips_cfa or 0.0,
            "started_at": live.started_at.isoformat() if live.started_at else None,
            "ended_at": live.ended_at.isoformat() if live.ended_at else None,
            "created_at": live.created_at.isoformat() if live.created_at else datetime.utcnow().isoformat(),
            "sensitivity_status": getattr(live, 'sensitivity_status', 'safe') or 'safe',
            "is_interrupted": bool(getattr(live, 'is_interrupted', False)),
            "moderation_warning": getattr(live, 'moderation_warning', None),
            "artist_id": live.artist_id,
            "artist_name": artist_name,
            "artist_category": getattr(artist, 'category', 'Musique') or 'Musique',
            "artist_avatar": artist_avatar,
            "chat_messages_count": chat_count,
            "flagged_chat_messages_count": flagged_chat_count,
            "recent_chat_sample": [
                {
                    "id": m.id,
                    "user_name": m.user_name,
                    "message": m.message,
                    "badge": m.badge,
                    "is_tip": m.is_tip,
                    "tip_amount_cfa": m.tip_amount_cfa,
                    "created_at": m.created_at.isoformat()
                }
                for m in reversed(messages[:5])
            ]
        })

    return results


@router.post("/lives/{live_id}/intervene")
def intervene_live(
    live_id: str,
    payload: LiveInterventionRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Intervention d'urgence ou régulation de sensibilité sur un Live en direct"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Session Live introuvable")

    warning = payload.warning_message or ""

    if payload.action == "interrupt":
        # Coupure immédiate du live pour infraction
        live.status = LiveStatus.ENDED
        live.is_interrupted = True
        live.ended_at = datetime.utcnow()
        live.sensitivity_status = "high_risk"
        live.moderation_warning = warning or "Direct interrompu par la modération CDAR pour non-conformité."

        # Notification dans le chat
        msg = LiveChatMessage(
            live_id=live.id,
            user_id=current_admin.id if hasattr(current_admin, 'id') else "admin-cdar",
            user_name="Modération CDAR (Système)",
            user_role="admin",
            badge="system_alert",
            message=f"🚨 CE DIRECT A ÉTÉ INTERROMPU PAR L'ADMINISTRATION : {live.moderation_warning}"
        )
        db.add(msg)

    elif payload.action == "set_sensitive":
        live.sensitivity_status = "sensitive"
        live.moderation_warning = warning or "Diffusion classée sensible (+18 ans)."

    elif payload.action == "set_safe":
        live.sensitivity_status = "safe"
        live.is_interrupted = False
        live.moderation_warning = None

    elif payload.action == "send_warning":
        live.moderation_warning = warning
        # Message d'avertissement dans le chat
        msg = LiveChatMessage(
            live_id=live.id,
            user_id=current_admin.id if hasattr(current_admin, 'id') else "admin-cdar",
            user_name="Modération CDAR (Alerte)",
            user_role="admin",
            badge="system_alert",
            message=f"⚠️ AVERTISSEMENT OFFICIEL : {warning}"
        )
        db.add(msg)

    log_admin_action(
        db,
        admin_id=current_admin.id,
        action=f"live_{payload.action}",
        target_type="live",
        target_id=live.id,
        reason=warning or live.moderation_warning,
    )

    db.commit()
    db.refresh(live)

    return {
        "success": True,
        "message": f"Action '{payload.action}' appliquée avec succès sur le live {live.reference}",
        "live_id": live.id,
        "status": live.status.value if hasattr(live.status, 'value') else str(live.status),
        "sensitivity_status": live.sensitivity_status,
        "is_interrupted": live.is_interrupted
    }


# -------------------------------------------------------------
# 4. SUIVI DES REVENUS PAR CRÉATEUR DE CONTENU
# -------------------------------------------------------------

@router.get("/artists/revenues")
def get_artists_revenues(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Tableau de bord financier complet ventilé par créateur (Part 80% / Commission CDAR 20%)"""
    artists = db.query(User).filter(User.role == UserRole.ARTIST).all()

    artists_revenues = []
    total_platform_gross = 0.0
    total_platform_commission = 0.0
    total_platform_payouts = 0.0

    for artist in artists:
        # Transactions réussies liées à ce créateur de contenu
        txns = db.query(Transaction).filter(
            Transaction.artist_id == artist.id,
            Transaction.status == TransactionStatus.SUCCESSFUL
        ).order_by(Transaction.created_at.desc()).all()

        gross_cfa = sum(t.gross_amount_cfa for t in txns)
        com_cfa = sum(t.platform_commission_cfa for t in txns)
        net_cfa = sum(t.net_artist_cfa for t in txns)

        # Ventilation par type de revenu
        sub_cfa = sum(t.gross_amount_cfa for t in txns if t.transaction_type == TransactionType.SUBSCRIPTION)
        ppv_cfa = sum(t.gross_amount_cfa for t in txns if t.transaction_type == TransactionType.PPV_PURCHASE)
        tip_cfa = sum(t.gross_amount_cfa for t in txns if t.transaction_type == TransactionType.TIP)
        live_ticket_cfa = sum(t.gross_amount_cfa for t in txns if t.transaction_type == TransactionType.LIVE_TICKET)

        # Portefeuille du créateur de contenu
        wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == artist.id).first()
        available_balance = wallet.available_balance_cfa if wallet else max(0.0, net_cfa)
        total_withdrawn = wallet.total_withdrawn_cfa if wallet else 0.0

        # Retraits validés
        completed_payouts = db.query(PayoutRequest).filter(
            PayoutRequest.artist_id == artist.id,
            PayoutRequest.status == PayoutStatus.COMPLETED
        ).all()
        payouts_sum = sum(p.amount_cfa for p in completed_payouts)
        if payouts_sum > total_withdrawn:
            total_withdrawn = payouts_sum

        total_platform_gross += gross_cfa
        total_platform_commission += com_cfa
        total_platform_payouts += total_withdrawn

        artists_revenues.append({
            "artist_id": artist.id,
            "stage_name": artist.stage_name or artist.display_name or "Créateur de Contenu",
            "email": artist.email,
            "category": artist.category or "Musique",
            "country": artist.country or "CI",
            "avatar_url": getattr(artist, 'avatar_url', None) or "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200",
            "payout_operator": artist.payout_operator or "orange_money",
            "payout_momo_number": artist.payout_momo_number or "Non renseigné",
            "kyc_status": artist.kyc_status.value if hasattr(artist.kyc_status, 'value') else str(artist.kyc_status),
            "is_verified": bool(artist.is_verified),
            "gross_revenue_cfa": gross_cfa,
            "net_artist_cfa": net_cfa,
            "commission_cdar_cfa": com_cfa,
            "available_balance_cfa": available_balance,
            "total_withdrawn_cfa": total_withdrawn,
            "total_transactions_count": len(txns),
            "breakdown": {
                "subscriptions_cfa": sub_cfa,
                "ppv_cfa": ppv_cfa,
                "tips_cfa": tip_cfa,
                "live_tickets_cfa": live_ticket_cfa
            },
            "recent_transactions": [
                {
                    "reference": t.reference,
                    "type": t.transaction_type.value if hasattr(t.transaction_type, 'value') else str(t.transaction_type),
                    "method": t.payment_method.value if hasattr(t.payment_method, 'value') else str(t.payment_method),
                    "gross": t.gross_amount_cfa,
                    "net": t.net_artist_cfa,
                    "commission": t.platform_commission_cfa,
                    "date": t.created_at.isoformat()
                }
                for t in txns[:5]
            ]
        })

    # Tri par défaut par chiffre d'affaires brut décroissant
    artists_revenues.sort(key=lambda a: a["gross_revenue_cfa"], reverse=True)

    return {
        "summary": {
            "total_artists": len(artists),
            "total_gross_volume_cfa": total_platform_gross,
            "total_platform_commission_cfa": total_platform_commission,
            "total_artists_net_share_cfa": total_platform_gross - total_platform_commission,
            "total_payouts_completed_cfa": total_platform_payouts
        },
        "artists": artists_revenues
    }


# -------------------------------------------------------------
# 5. CLASSEMENT DES CRÉATEURS DE CONTENU PAR POPULARITÉ / FANS / CATÉGORIE
# -------------------------------------------------------------

@router.get("/artists/ranking")
def get_artists_ranking(
    sort_by: str = Query("popularity", description="popularity | subscribers | revenue | posts | engagement"),
    category: Optional[str] = None,
    country: Optional[str] = None,
    kyc_status: Optional[str] = None,
    current_admin: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Classement multi-critères des créateurs avec scores de popularité et télémétrie fan"""
    query = db.query(User).filter(User.role == UserRole.ARTIST)

    if category and category != "all":
        query = query.filter(User.category.ilike(f"%{category}%"))

    if country and country != "all":
        query = query.filter(User.country == country.upper())

    if kyc_status and kyc_status != "all":
        query = query.filter(User.kyc_status == kyc_status)

    artists = query.all()
    ranking_list = []

    for artist in artists:
        # Abonnés VIP actifs
        active_subs_count = db.query(UserSubscription).filter(
            UserSubscription.artist_id == artist.id,
            UserSubscription.status == SubscriptionStatus.ACTIVE,
            UserSubscription.end_date >= datetime.utcnow()
        ).count()

        # Total abonnements historiques
        all_subs_count = db.query(UserSubscription).filter(
            UserSubscription.artist_id == artist.id
        ).count()

        # Nombre de publications
        posts_count = db.query(Post).filter(Post.artist_id == artist.id).count()

        # Nombre de lives & spectateurs réels
        artist_lives = db.query(LiveStream).filter(LiveStream.artist_id == artist.id).all()
        lives_count = len(artist_lives)
        live_viewers_total = sum((l.current_viewers or 0) for l in artist_lives)

        # Chiffre d'affaires
        txns = db.query(Transaction).filter(
            Transaction.artist_id == artist.id,
            Transaction.status == TransactionStatus.SUCCESSFUL
        ).all()
        gross_cfa = sum(t.gross_amount_cfa for t in txns)
        tips_cfa = sum(t.gross_amount_cfa for t in txns if t.transaction_type == TransactionType.TIP)

        # Score de popularité calculé sur les données réelles
        popularity_score = int(
            (active_subs_count * 150) +
            (all_subs_count * 40) +
            (gross_cfa / 50) +
            (posts_count * 25) +
            (lives_count * 60) +
            (tips_cfa / 20)
        )

        # Portée réelle (abonnés actifs + spectateurs lives)
        estimated_reach = active_subs_count + live_viewers_total

        # Badge honorifique calculé
        if popularity_score > 5000:
            badge = "👑 Top Star Africaine"
        elif popularity_score > 2000:
            badge = "🔥 Tendance Majeure"
        elif active_subs_count > 0:
            badge = "⭐ Créateur Établi"
        else:
            badge = "🌱 Étoile Montante"

        real_engagement = (
            min(100.0, ((active_subs_count + len(txns)) / max(1, all_subs_count + posts_count)) * 100.0)
            if (active_subs_count > 0 or len(txns) > 0)
            else 0.0
        )

        ranking_list.append({
            "artist_id": artist.id,
            "stage_name": artist.stage_name or artist.display_name or "Créateur de Contenu CDAR",
            "category": artist.category or "Musique",
            "country": artist.country or "CI",
            "bio": artist.bio or "",
            "avatar_url": getattr(artist, 'avatar_url', None),
            "kyc_status": artist.kyc_status.value if hasattr(artist.kyc_status, 'value') else str(artist.kyc_status),
            "is_verified": bool(artist.is_verified),
            "active_subscribers_count": active_subs_count,
            "total_subscribers_history": all_subs_count,
            "posts_count": posts_count,
            "lives_count": lives_count,
            "gross_revenue_cfa": gross_cfa,
            "popularity_score": popularity_score,
            "estimated_reach": estimated_reach,
            "badge": badge,
            "engagement_rate": f"{real_engagement:.1f}%"
        })

    # Tri selon le critère demandé
    if sort_by == "subscribers":
        ranking_list.sort(key=lambda x: (x["active_subscribers_count"], x["popularity_score"]), reverse=True)
    elif sort_by == "revenue":
        ranking_list.sort(key=lambda x: (x["gross_revenue_cfa"], x["popularity_score"]), reverse=True)
    elif sort_by == "posts":
        ranking_list.sort(key=lambda x: (x["posts_count"], x["popularity_score"]), reverse=True)
    elif sort_by == "engagement":
        ranking_list.sort(key=lambda x: (x["estimated_reach"], x["popularity_score"]), reverse=True)
    else:  # 'popularity' par défaut
        ranking_list.sort(key=lambda x: x["popularity_score"], reverse=True)

    # Attribution du rang dynamique (1, 2, 3...)
    for idx, item in enumerate(ranking_list):
        item["rank"] = idx + 1

    return {
        "total_ranked": len(ranking_list),
        "sort_by": sort_by,
        "category_filter": category or "all",
        "country_filter": country or "all",
        "rankings": ranking_list
    }


# -------------------------------------------------------------
# 6. STATISTIQUES GLOBALES PLATEFORME (ORIGINEL)
# -------------------------------------------------------------

@router.get("/stats")
def get_platform_stats(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Retourne la télémétrie financière et utilisateur globale de la plateforme"""
    total_users = db.query(User).count()
    total_artists = db.query(User).filter(User.role == UserRole.ARTIST).count()
    total_fans = db.query(User).filter(User.role == UserRole.FAN).count()
    verified_artists = db.query(User).filter(User.role == UserRole.ARTIST, User.kyc_status == KYCStatus.VERIFIED).count()
    pending_kyc = db.query(User).filter(User.role == UserRole.ARTIST, User.kyc_status == KYCStatus.PENDING).count()

    # Modération
    total_posts = db.query(Post).count()
    sensitive_posts = db.query(Post).filter(Post.sensitivity_status.in_(["sensitive", "flagged", "pending_review"])).count()
    blocked_posts = db.query(Post).filter(Post.is_blocked == True).count()

    # Lives
    active_lives = db.query(LiveStream).filter(LiveStream.status == LiveStatus.LIVE).count()

    # Calculs financiers
    successful_txns = db.query(Transaction).filter(Transaction.status == TransactionStatus.SUCCESSFUL).all()
    gross_volume = sum(t.gross_amount_cfa for t in successful_txns)
    platform_commission = sum(t.platform_commission_cfa for t in successful_txns)
    artist_share = sum(t.net_artist_cfa for t in successful_txns)

    # Retraits
    completed_payouts = db.query(PayoutRequest).filter(PayoutRequest.status == PayoutStatus.COMPLETED).all()
    total_payouts = sum(p.amount_cfa for p in completed_payouts)

    # 10 dernières transactions
    recent_transactions = [
        {
            "id": t.id,
            "reference": t.reference,
            "fan_id": t.fan_id,
            "artist_id": t.artist_id,
            "type": t.transaction_type.value if hasattr(t.transaction_type, 'value') else str(t.transaction_type),
            "method": t.payment_method.value if hasattr(t.payment_method, 'value') else str(t.payment_method),
            "gross": t.gross_amount_cfa,
            "commission": t.platform_commission_cfa,
            "net": t.net_artist_cfa,
            "status": t.status.value if hasattr(t.status, 'value') else str(t.status),
            "date": t.created_at.isoformat()
        }
        for t in db.query(Transaction).order_by(Transaction.created_at.desc()).limit(10).all()
    ]

    return {
        "total_users": total_users,
        "total_artists": total_artists,
        "total_fans": total_fans,
        "verified_artists": verified_artists,
        "pending_kyc": pending_kyc,
        "total_posts": total_posts,
        "sensitive_posts": sensitive_posts,
        "blocked_posts": blocked_posts,
        "active_lives": active_lives,
        "gross_volume_cfa": gross_volume,
        "platform_commission_cfa": platform_commission,
        "artist_net_share_cfa": artist_share,
        "total_payouts_completed_cfa": total_payouts,
        "recent_transactions": recent_transactions
    }


# -------------------------------------------------------------
# 7. GOUVERNANCE UTILISATEURS, RETRAITS >= 50K & JOURNAL D'AUDIT
# -------------------------------------------------------------

@router.get("/users")
def get_admin_users(
    role: Optional[str] = None,
    search: Optional[str] = None,
    is_active: Optional[bool] = None,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Liste les comptes de la plateforme pour le suivi administratif"""
    query = db.query(User)
    if role and role != "all":
        try:
            query = query.filter(User.role == UserRole(role))
        except ValueError:
            pass
    if is_active is not None:
        query = query.filter(User.is_active == is_active)
    users = query.order_by(User.created_at.desc()).all()

    term = (search or "").strip().lower()
    results = []
    for u in users:
        haystack = f"{u.display_name or ''} {u.stage_name or ''} {u.email or ''} {u.phone_number or ''}".lower()
        if term and term not in haystack:
            continue
        results.append({
            "id": u.id,
            "display_name": u.display_name,
            "stage_name": u.stage_name,
            "email": u.email,
            "phone_number": u.phone_number,
            "country": u.country,
            "role": u.role.value if hasattr(u.role, "value") else str(u.role),
            "kyc_status": u.kyc_status.value if hasattr(u.kyc_status, "value") else str(u.kyc_status),
            "kyc_rejection_reason": u.kyc_rejection_reason,
            "is_active": bool(u.is_active),
            "suspension_reason": u.suspension_reason,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        })
    return results


@router.post("/users/{user_id}/suspend")
def suspend_user_account(
    user_id: str,
    payload: UserModerationActionRequest,
    current_admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Suspend un compte utilisateur et révoque immédiatement toutes ses sessions actives (RG-AD6)"""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")
    if target.id == current_admin.id:
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas suspendre votre propre compte")
    if target.role == UserRole.SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Impossible de suspendre un compte Super Admin")

    reason_clean = (payload.reason or "").strip()
    if len(reason_clean) < 5:
        raise HTTPException(status_code=400, detail="Veuillez fournir un motif de suspension (5 caractères minimum)")

    target.is_active = False
    target.suspension_reason = reason_clean[:1000]
    db.query(UserSession).filter(
        UserSession.user_id == target.id,
        UserSession.is_active == True,
    ).update({"is_active": False}, synchronize_session=False)

    log_admin_action(
        db,
        admin_id=current_admin.id,
        action="user_suspend",
        target_type="user",
        target_id=target.id,
        reason=target.suspension_reason,
    )
    db.commit()
    return {
        "success": True,
        "user_id": target.id,
        "is_active": False,
        "suspension_reason": target.suspension_reason,
    }


@router.post("/users/{user_id}/reactivate")
def reactivate_user_account(
    user_id: str,
    current_admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Réactive un compte suspendu et l'enregistre dans le journal d'audit"""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")

    target.is_active = True
    target.suspension_reason = None
    log_admin_action(
        db,
        admin_id=current_admin.id,
        action="user_reactivate",
        target_type="user",
        target_id=target.id,
        reason="Réactivation administrative du compte",
    )
    db.commit()
    return {"success": True, "user_id": target.id, "is_active": True}


@router.get("/payouts")
def get_admin_payouts(
    status_filter: Optional[str] = Query(None, alias="status"),
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Liste des demandes de retrait créateurs de contenu (inclut les retraits >= 50 000 F CFA en attente d'approbation)"""
    query = db.query(PayoutRequest).order_by(PayoutRequest.created_at.desc())
    if status_filter and status_filter != "all":
        try:
            query = query.filter(PayoutRequest.status == PayoutStatus(status_filter))
        except ValueError:
            pass
    payouts = query.limit(150).all()

    artist_ids = list({p.artist_id for p in payouts})
    artists_map = {a.id: a for a in db.query(User).filter(User.id.in_(artist_ids)).all()} if artist_ids else {}

    results = []
    for p in payouts:
        art = artists_map.get(p.artist_id)
        results.append({
            "id": p.id,
            "reference": p.reference,
            "artist_id": p.artist_id,
            "artist_name": (art.stage_name or art.display_name) if art else "Créateur de Contenu CDAR",
            "amount_cfa": p.amount_cfa,
            "operator": p.operator,
            "destination_number": p.destination_number,
            "status": p.status.value if hasattr(p.status, "value") else str(p.status),
            "admin_note": p.admin_note,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "processed_at": p.processed_at.isoformat() if p.processed_at else None,
            "reviewed_at": p.reviewed_at.isoformat() if p.reviewed_at else None,
        })
    return results


@router.post("/payouts/{payout_id}/review")
def review_admin_payout(
    payout_id: str,
    payload: PayoutReviewRequest,
    current_admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Validation ou rejet d'un retrait en attente (ex. montant >= 50 000 F CFA, RG-AD5)"""
    payout = db.query(PayoutRequest).filter(PayoutRequest.id == payout_id).first()
    if not payout:
        raise HTTPException(status_code=404, detail="Demande de retrait introuvable")
    if payout.status != PayoutStatus.PENDING:
        raise HTTPException(status_code=400, detail="Ce retrait a déjà été traité")

    wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == payout.artist_id).first()
    if not wallet:
        raise HTTPException(status_code=404, detail="Portefeuille créateur de contenu introuvable")

    action = (payload.action or "").strip().lower()
    note = (payload.admin_note or "").strip()
    now = datetime.utcnow()

    if action == "approve":
        payout.status = PayoutStatus.COMPLETED
        payout.processed_at = now
        payout.reviewed_at = now
        payout.reviewed_by_admin_id = current_admin.id
        payout.admin_note = note or "Retrait approuvé par le Super Admin."
        wallet.total_withdrawn_cfa += float(payout.amount_cfa)
        wallet.updated_at = now

        db.add(
            ArtistNotification(
                artist_id=payout.artist_id,
                actor_id=current_admin.id,
                post_id=None,
                notif_type="payout",
                message=f"💸 Votre retrait de {int(payout.amount_cfa):,} F CFA ({payout.reference}) a été validé et viré !".replace(",", " "),
                preview_text=payout.admin_note[:200],
                is_read=False,
            )
        )
        log_admin_action(
            db,
            admin_id=current_admin.id,
            action="payout_approve",
            target_type="payout",
            target_id=payout.id,
            reason=payout.admin_note,
            details=f"amount_cfa={payout.amount_cfa}",
        )
    elif action == "reject":
        payout.status = PayoutStatus.REJECTED
        payout.processed_at = now
        payout.reviewed_at = now
        payout.reviewed_by_admin_id = current_admin.id
        payout.admin_note = note or "Retrait refusé : contrôle de conformité non validé."
        wallet.available_balance_cfa += float(payout.amount_cfa)
        wallet.updated_at = now

        db.add(
            ArtistNotification(
                artist_id=payout.artist_id,
                actor_id=current_admin.id,
                post_id=None,
                notif_type="payout",
                message=f"⚠️ Retrait {payout.reference} refusé : {int(payout.amount_cfa):,} F CFA recrédités sur votre solde.".replace(",", " "),
                preview_text=payout.admin_note[:200],
                is_read=False,
            )
        )
        log_admin_action(
            db,
            admin_id=current_admin.id,
            action="payout_reject",
            target_type="payout",
            target_id=payout.id,
            reason=payout.admin_note,
            details=f"refunded_cfa={payout.amount_cfa}",
        )
    else:
        raise HTTPException(status_code=400, detail="Action invalide (utilisez 'approve' ou 'reject')")

    db.commit()
    db.refresh(payout)
    return {
        "success": True,
        "payout_id": payout.id,
        "status": payout.status.value if hasattr(payout.status, "value") else str(payout.status),
        "admin_note": payout.admin_note,
        "available_balance_cfa": wallet.available_balance_cfa,
    }


@router.get("/audit-logs")
def get_admin_audit_logs(
    limit: int = 100,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Consulte l'historique immuable des actions d'administration et de modération"""
    safe_limit = min(max(1, limit), 300)
    logs = db.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(safe_limit).all()
    admin_ids = list({l.admin_id for l in logs})
    admins_map = {a.id: a for a in db.query(User).filter(User.id.in_(admin_ids)).all()} if admin_ids else {}

    return [
        {
            "id": l.id,
            "admin_id": l.admin_id,
            "admin_name": admins_map[l.admin_id].display_name if l.admin_id in admins_map else "Admin CDAR",
            "action": l.action,
            "target_type": l.target_type,
            "target_id": l.target_id,
            "reason": l.reason,
            "details": l.details,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in logs
    ]
