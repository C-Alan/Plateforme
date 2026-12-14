from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User, UserRole, KYCStatus
from app.models.wallet import ArtistWallet, PayoutRequest
from app.models.transaction import Transaction, TransactionStatus
from app.schemas.wallet import WalletResponse, PayoutRequestCreate, PayoutResponse
from app.schemas.payment import TransactionResponse
from app.services.mock_payment_gateway import get_payment_gateway
from app.api.deps import require_artist

router = APIRouter(prefix="/wallet", tags=["Portefeuille & Retraits Créateur de Contenu"])


@router.get("/balance", response_model=WalletResponse)
def get_artist_wallet(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Consulte le solde disponible et l'historique financier du créateur de contenu"""
    wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == current_artist.id).first()
    if not wallet:
        wallet = ArtistWallet(
            artist_id=current_artist.id,
            total_earned_cfa=0.0,
            total_withdrawn_cfa=0.0,
            available_balance_cfa=0.0
        )
        db.add(wallet)
        db.commit()
        db.refresh(wallet)
    return wallet


@router.get("/transactions", response_model=List[TransactionResponse])
def get_artist_transactions(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Historique des paiements reçus par le créateur de contenu (abonnements, PPV, pourboires)"""
    txns = db.query(Transaction).filter(
        Transaction.artist_id == current_artist.id
    ).order_by(Transaction.created_at.desc()).limit(100).all()
    return txns


@router.post("/payout-request", response_model=PayoutResponse)
def request_payout(
    data: PayoutRequestCreate,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """
    Exécute une demande de retrait vers Mobile Money (Orange, Wave, MTN).
    - Vérifie le solde minimum (5 000 F CFA).
    - Débite le solde disponible du portefeuille.
    - Émet le virement automatique et génère le reçu officiel VERS-...
    """
    gateway = get_payment_gateway()
    payout = gateway.process_payout(
        db=db,
        artist_id=current_artist.id,
        amount_cfa=data.amount_cfa,
        operator=data.operator,
        destination_number=data.destination_number,
        simulation_mode=data.simulation_mode
    )
    return payout


@router.get("/payouts", response_model=List[PayoutResponse])
def get_payout_history(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Historique des demandes de versements effectués"""
    payouts = db.query(PayoutRequest).filter(
        PayoutRequest.artist_id == current_artist.id
    ).order_by(PayoutRequest.created_at.desc()).all()
    return payouts


@router.get("/analytics")
def get_artist_analytics(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """
    Statistiques exhaustives des activités du créateur de contenu auprès de ses fans et communautés,
    mesure précise de l'engagement généré et dynamique de croissance.
    """
    from datetime import datetime, timedelta
    from app.models.subscription import UserSubscription, SubscriptionStatus, SubscriptionTier
    from app.models.post import Post, ContentPurchase, PostComment, PostLike
    from app.models.live import LiveStream
    from app.models.community import ArtistCommunity, CommunityMember, CommunityAnnouncement, CommunityPoll
    from app.models.transaction import Transaction, TransactionStatus, TransactionType

    now = datetime.utcnow()

    # 1. Activités de publications
    all_posts = db.query(Post).filter(Post.artist_id == current_artist.id).order_by(Post.created_at.desc()).all()
    posts_count = len(all_posts)

    music_count = sum(1 for p in all_posts if str(p.content_type).lower() in ("music", "contenttype.music"))
    video_count = sum(1 for p in all_posts if str(p.content_type).lower() in ("video", "contenttype.video"))
    photo_count = sum(1 for p in all_posts if str(p.content_type).lower() in ("photo", "contenttype.photo"))
    podcast_count = sum(1 for p in all_posts if str(p.content_type).lower() in ("podcast", "contenttype.podcast"))

    free_posts_count = sum(1 for p in all_posts if str(p.visibility).lower() in ("free", "visibility.free"))
    vip_posts_count = sum(1 for p in all_posts if str(p.visibility).lower() in ("subscribers", "visibility.subscribers"))
    ppv_posts_count = sum(1 for p in all_posts if str(p.visibility).lower() in ("ppv", "visibility.ppv"))

    # 2. Activités Lives et Événements Directs
    all_lives = db.query(LiveStream).filter(LiveStream.artist_id == current_artist.id).all()
    lives_count = len(all_lives)
    total_live_spectators = sum((l.current_viewers or 0) for l in all_lives) if all_lives else 0

    # 3. Activités Communautaires & Administration
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    community_id = community.id if community else None
    community_members_count = db.query(CommunityMember).filter(CommunityMember.community_id == community_id).count() if community_id else 0
    announcements_count = db.query(CommunityAnnouncement).filter(CommunityAnnouncement.community_id == community_id).count() if community_id else 0
    polls_count = db.query(CommunityPoll).filter(CommunityPoll.community_id == community_id).count() if community_id else 0

    # 4. Abonnements et Dynamique des Fans
    active_subscriptions = db.query(UserSubscription).filter(
        UserSubscription.artist_id == current_artist.id,
        UserSubscription.status == SubscriptionStatus.ACTIVE,
        UserSubscription.end_date >= now
    ).all()
    active_subs_count = len(active_subscriptions)

    total_subs = db.query(UserSubscription).filter(
        UserSubscription.artist_id == current_artist.id
    ).count()

    simple_tier_count = sum(1 for s in active_subscriptions if s.tier == SubscriptionTier.SIMPLE)
    vip_tier_count = sum(1 for s in active_subscriptions if s.tier == SubscriptionTier.VIP)
    super_fan_tier_count = sum(1 for s in active_subscriptions if s.tier == SubscriptionTier.SUPER_FAN)

    # 5. Transactions Financières & Pourboires (Tips)
    txns = db.query(Transaction).filter(
        Transaction.artist_id == current_artist.id,
        Transaction.status == TransactionStatus.SUCCESSFUL
    ).all()
    gross_cfa = sum(t.gross_amount_cfa for t in txns)

    tips_txns = [t for t in txns if t.transaction_type == TransactionType.TIP]
    tips_count = len(tips_txns)
    tips_total_cfa = sum(t.gross_amount_cfa for t in tips_txns)

    ppv_purchases = db.query(ContentPurchase).filter(ContentPurchase.artist_id == current_artist.id).all()
    ppv_purchases_count = len(ppv_purchases)
    ppv_revenue_cfa = sum(p.price_paid_cfa for p in ppv_purchases)

    # 6. Taux d'Engagement réel des Fans & Rétention
    retention_rate = round((active_subs_count / total_subs) * 100.0, 1) if total_subs > 0 else 0.0
    total_estimated_views = total_live_spectators
    post_ids = [p.id for p in all_posts]
    total_estimated_likes = (
        db.query(PostLike).filter(PostLike.post_id.in_(post_ids)).count()
        if post_ids
        else 0
    )
    total_estimated_comments = (
        db.query(PostComment).filter(PostComment.post_id.in_(post_ids)).count()
        if post_ids
        else 0
    )
    total_interactions = total_estimated_likes + total_estimated_comments
    if active_subs_count > 0 or len(txns) > 0 or total_interactions > 0:
        engagement_rate = round(
            min(
                100.0,
                ((active_subs_count + len(txns) + community_members_count + total_interactions) / max(1, total_subs + posts_count)) * 25.0,
            ),
            1,
        )
    else:
        engagement_rate = 0.0

    # 7. Taux d'Évolution réel sur les 30 derniers jours
    recent_subs_count = db.query(UserSubscription).filter(
        UserSubscription.artist_id == current_artist.id,
        UserSubscription.start_date >= (now - timedelta(days=30))
    ).count()
    previous_subs = max(0, total_subs - recent_subs_count)
    if previous_subs > 0:
        monthly_growth_rate = round((recent_subs_count / previous_subs) * 100.0, 1)
    elif recent_subs_count > 0:
        monthly_growth_rate = 100.0
    else:
        monthly_growth_rate = 0.0

    # Score de popularité CDAR réel
    popularity_score = int(
        (active_subs_count * 150) +
        (total_subs * 40) +
        (gross_cfa / 50) +
        (posts_count * 25) +
        (lives_count * 60) +
        (community_members_count * 30)
    )

    # Rang officiel sur la plateforme
    all_artists = db.query(User).filter(
        User.role == UserRole.ARTIST,
        User.kyc_status == KYCStatus.VERIFIED
    ).all()
    scores = []
    for art in all_artists:
        a_subs = db.query(UserSubscription).filter(
            UserSubscription.artist_id == art.id,
            UserSubscription.status == SubscriptionStatus.ACTIVE,
            UserSubscription.end_date >= now
        ).count()
        a_posts = db.query(Post).filter(Post.artist_id == art.id).count()
        a_lives = db.query(LiveStream).filter(LiveStream.artist_id == art.id).count()
        score = (a_subs * 150) + (a_posts * 25) + (a_lives * 60)
        scores.append((art.id, score))
    scores.sort(key=lambda x: x[1], reverse=True)
    rank = next((idx + 1 for idx, item in enumerate(scores) if item[0] == current_artist.id), 1)

    # 8. Performance par Format d'Activité (données réelles)
    format_performance = [
        {
            "format": "Lives & Concerts Virtuels",
            "icon": "Radio",
            "count": lives_count,
            "engagement_rate": 100.0 if lives_count > 0 and total_live_spectators > 0 else 0.0,
            "avg_interactions": round(total_live_spectators / lives_count) if lives_count > 0 else 0,
            "trend": f"{lives_count} session(s)",
            "color": "rose"
        },
        {
            "format": "Morceaux & Musique Audio",
            "icon": "Music",
            "count": music_count,
            "engagement_rate": engagement_rate if music_count > 0 else 0.0,
            "avg_interactions": active_subs_count if music_count > 0 else 0,
            "trend": f"{music_count} titre(s)",
            "color": "amber"
        },
        {
            "format": "Vidéos & Clips Exclusifs",
            "icon": "Video",
            "count": video_count,
            "engagement_rate": engagement_rate if video_count > 0 else 0.0,
            "avg_interactions": ppv_purchases_count if video_count > 0 else 0,
            "trend": f"{video_count} vidéo(s)",
            "color": "purple"
        },
        {
            "format": "Publications Communauté & Sondages",
            "icon": "Users",
            "count": announcements_count + polls_count,
            "engagement_rate": 100.0 if community_members_count > 0 and (announcements_count + polls_count) > 0 else 0.0,
            "avg_interactions": community_members_count,
            "trend": f"{community_members_count} membre(s)",
            "color": "emerald"
        },
        {
            "format": "Photos & Galeries de Scène",
            "icon": "Camera",
            "count": photo_count,
            "engagement_rate": engagement_rate if photo_count > 0 else 0.0,
            "avg_interactions": active_subs_count if photo_count > 0 else 0,
            "trend": f"{photo_count} photo(s)",
            "color": "blue"
        }
    ]

    # 9. Top Publications réelles (avec ventes PPV, likes et commentaires réels)
    top_posts_data = []
    for idx, p in enumerate(all_posts[:5]):
        p_sales = sum(1 for pur in ppv_purchases if pur.post_id == p.id)
        p_likes = db.query(PostLike).filter(PostLike.post_id == p.id).count()
        p_comments = db.query(PostComment).filter(PostComment.post_id == p.id).count()
        p_total_eng = p_sales + p_likes + p_comments
        top_posts_data.append({
            "id": p.id,
            "title": p.title or f"Publication #{p.reference or idx+1}",
            "content_type": str(p.content_type).split(".")[-1].lower(),
            "visibility": str(p.visibility).split(".")[-1].lower(),
            "price_cfa": p.price_cfa or 0,
            "views": p_sales,
            "likes": p_likes,
            "comments": p_comments,
            "engagement_rate": round(min(100.0, p_total_eng * 15.0), 1) if p_total_eng > 0 else 0.0,
            "created_at": p.created_at.strftime("%d/%m/%Y") if p.created_at else "Récemment"
        })

    # 10. Top Fans réels (abonnés et donateurs réels uniquement)
    top_fans_data = []
    seen_fans = set()
    fan_countries = {}
    for sub in active_subscriptions:
        fan_user = db.query(User).filter(User.id == sub.fan_id).first()
        if fan_user and fan_user.id not in seen_fans:
            seen_fans.add(fan_user.id)
            c_code = (fan_user.country or "CI").upper()
            fan_countries[c_code] = fan_countries.get(c_code, 0) + 1
            fan_tips_sum = sum(t.gross_amount_cfa for t in tips_txns if t.fan_id == fan_user.id)
            fan_tx_count = sum(1 for t in txns if t.fan_id == fan_user.id)
            loyalty_months = max(1, int((now - sub.start_date).days / 30)) if sub.start_date else 1
            top_fans_data.append({
                "id": fan_user.id,
                "name": fan_user.display_name or fan_user.stage_name or "Fan",
                "avatar_url": fan_user.avatar_url,
                "tier_label": "Super Fan (Palier 3)" if sub.tier == SubscriptionTier.SUPER_FAN else "Fan VIP (Palier 2)" if sub.tier == SubscriptionTier.VIP else "Fan Actif (Palier 1)",
                "badge": "👑 Super Fan" if sub.tier == SubscriptionTier.SUPER_FAN else "💎 Fan VIP" if sub.tier == SubscriptionTier.VIP else "⭐ Abonné",
                "country": c_code,
                "total_tips_cfa": fan_tips_sum,
                "reactions_count": fan_tx_count,
                "loyalty_months": loyalty_months
            })

    # 11. Répartition Géographique réelle de l'Audience
    country_names = {
        "CI": "Côte d'Ivoire",
        "SN": "Sénégal",
        "CM": "Cameroun",
        "ML": "Mali",
        "CD": "RD Congo",
        "BF": "Burkina Faso",
        "TG": "Togo",
        "BJ": "Bénin",
        "FR": "France & Diaspora"
    }
    total_country_fans = sum(fan_countries.values())
    geographic_distribution = [
        {
            "country": country_names.get(code, code),
            "code": code,
            "percentage": round((cnt / total_country_fans) * 100.0, 1),
            "fans_count": cnt
        }
        for code, cnt in sorted(fan_countries.items(), key=lambda x: x[1], reverse=True)
    ] if total_country_fans > 0 else []

    # 12. Données Chronologiques réelles sur les 7 derniers jours
    days_fr = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
    all_likes_rows = db.query(PostLike).filter(PostLike.post_id.in_(post_ids)).all() if post_ids else []
    all_comments_rows = db.query(PostComment).filter(PostComment.post_id.in_(post_ids)).all() if post_ids else []
    trend_series = []
    for offset in range(6, -1, -1):
        day_dt = (now - timedelta(days=offset)).date()
        day_txns = [t for t in txns if t.created_at and t.created_at.date() == day_dt]
        day_subs = db.query(UserSubscription).filter(
            UserSubscription.artist_id == current_artist.id,
            UserSubscription.start_date >= datetime.combine(day_dt, datetime.min.time()),
            UserSubscription.start_date <= datetime.combine(day_dt, datetime.max.time())
        ).count()
        day_posts = sum(1 for p in all_posts if p.created_at and p.created_at.date() == day_dt)
        day_likes = sum(1 for lk in all_likes_rows if lk.created_at and lk.created_at.date() == day_dt)
        day_comments = sum(1 for cm in all_comments_rows if cm.created_at and cm.created_at.date() == day_dt)
        trend_series.append({
            "day": days_fr[day_dt.weekday()],
            "views": day_posts,
            "likes": day_likes,
            "comments": day_comments,
            "reactions": len(day_txns) + day_subs + day_likes + day_comments,
            "new_fans": day_subs,
            "revenue_cfa": int(sum(t.net_artist_cfa for t in day_txns))
        })

    # 13. Recommandations basées sur l'état réel du compte
    smart_insights = []
    if posts_count == 0:
        smart_insights.append({
            "id": 1,
            "type": "opportunity",
            "title": "Publiez votre premier contenu",
            "description": "Votre studio est prêt. Publiez un premier morceau, vidéo ou photo pour apparaître dans le fil d'actualité des fans.",
            "impact": "Lancement"
        })
    if active_subs_count == 0:
        smart_insights.append({
            "id": 2,
            "type": "retention",
            "title": "Configurez vos paliers VIP",
            "description": "Ajustez vos 3 paliers d'abonnement dans l'onglet Paliers VIP et partagez du contenu découverte gratuit pour convertir vos premiers abonnés.",
            "impact": "Acquisition"
        })

    return {
        # Clés de compatibilité ascendante avec DashboardOverview
        "engagement": {
            "rate": engagement_rate,
            "status": "Élevé" if engagement_rate >= 70 else "En Progression" if engagement_rate > 0 else "Démarrage",
            "active_vip_fans": active_subs_count,
            "retention_rate": retention_rate,
            "average_reactions_per_post": round((len(txns) + total_interactions) / posts_count, 1) if posts_count > 0 else 0,
            "vip_messages_response_rate": 0.0
        },
        "evolution": {
            "growth_rate": monthly_growth_rate,
            "period": "ce mois-ci",
            "popularity_score": popularity_score,
            "popularity_gain": recent_subs_count * 150,
            "platform_rank": rank,
            "total_ranked_artists": len(all_artists),
            "content_regularity": min(100.0, float(posts_count * 20)) if posts_count > 0 else 0.0,
            "badge": "👑 Top Star" if rank == 1 and popularity_score > 0 else "🔥 Tendance Majeure" if rank <= 3 and popularity_score > 0 else "🌱 Nouveau Créateur"
        },
        # Nouvelles métriques exhaustives réelles
        "activities": {
            "total_posts": posts_count,
            "posts_music": music_count,
            "posts_video": video_count,
            "posts_photo": photo_count,
            "posts_podcast": podcast_count,
            "posts_free": free_posts_count,
            "posts_vip": vip_posts_count,
            "posts_ppv": ppv_posts_count,
            "total_lives": lives_count,
            "total_live_spectators": total_live_spectators,
            "community_members": community_members_count,
            "announcements_count": announcements_count,
            "polls_count": polls_count,
            "ppv_sales_count": ppv_purchases_count,
            "ppv_revenue_cfa": ppv_revenue_cfa,
            "tips_received_count": tips_count,
            "tips_total_cfa": tips_total_cfa
        },
        "engagement_metrics": {
            "global_rate": engagement_rate,
            "total_views": total_estimated_views,
            "total_likes": total_estimated_likes,
            "total_comments": total_estimated_comments,
            "total_shares": 0,
            "vip_messages_response_rate": 0.0,
            "retention_rate": retention_rate,
            "active_vip_fans": active_subs_count,
            "simple_tier_count": simple_tier_count,
            "vip_tier_count": vip_tier_count,
            "super_fan_tier_count": super_fan_tier_count
        },
        "format_performance": format_performance,
        "top_posts": top_posts_data,
        "top_fans": top_fans_data,
        "geographic_distribution": geographic_distribution,
        "trend_series": trend_series,
        "smart_insights": smart_insights
    }
