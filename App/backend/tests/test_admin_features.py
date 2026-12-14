import uuid
import pytest
from app.database import Base, engine, SessionLocal, ensure_schema_updates
from app.models.user import User, UserRole, KYCStatus
from app.models.post import Post, ContentType, Visibility
from app.models.live import LiveStream, LiveAccessType, LiveStatus
from app.models.wallet import ArtistWallet
from app.models.transaction import Transaction, TransactionType, PaymentMethod, TransactionStatus
from app.models.subscription import UserSubscription, SubscriptionTier, SubscriptionStatus
from app.api.admin import (
    get_admin_posts, moderate_post, get_admin_lives, intervene_live,
    get_artists_revenues, get_artists_ranking, PostModerationRequest, LiveInterventionRequest
)
from app.seed import ensure_default_admin
from app.services.auth_service import get_password_hash


def test_admin_console_endpoints():
    Base.metadata.create_all(bind=engine)
    ensure_schema_updates(engine)
    db = SessionLocal()
    uid = uuid.uuid4().hex[:8]

    try:
        # 1. Créer uniquement l'admin + données isolées dans la DB de test temporaire
        ensure_default_admin(db)

        admin_user = db.query(User).filter(User.role == UserRole.SUPER_ADMIN).first()
        assert admin_user is not None

        artist = User(
            email=f"art_admin_{uid}@cdar.ci",
            hashed_password=get_password_hash("Password123!"),
            role=UserRole.ARTIST,
            stage_name=f"Artist {uid}",
            category="Musique",
            country="CI",
            payout_momo_number="+2250700112233",
            payout_operator="orange_money",
            kyc_status=KYCStatus.VERIFIED,
        )
        fan = User(
            email=f"fan_admin_{uid}@cdar.ci",
            hashed_password=get_password_hash("Password123!"),
            role=UserRole.FAN,
            display_name=f"Fan {uid}",
            country="CI",
        )
        db.add_all([artist, fan])
        db.flush()

        post = Post(
            reference=f"POST-ADM-{uid}",
            artist_id=artist.id,
            title="Publication Test Admin",
            content_type=ContentType.MUSIC,
            visibility=Visibility.FREE,
            media_url="https://example.com/audio.mp3",
            is_published=True,
        )
        live = LiveStream(
            reference=f"LIVE-ADM-{uid}",
            artist_id=artist.id,
            title="Live Test Admin",
            access_type=LiveAccessType.FREE,
            status=LiveStatus.LIVE,
            current_viewers=3,
        )
        wallet = ArtistWallet(
            artist_id=artist.id,
            total_earned_cfa=8000.0,
            total_withdrawn_cfa=0.0,
            available_balance_cfa=8000.0,
        )
        txn = Transaction(
            reference=f"TXN-ADM-{uid}",
            fan_id=fan.id,
            artist_id=artist.id,
            transaction_type=TransactionType.SUBSCRIPTION,
            payment_method=PaymentMethod.ORANGE_MONEY,
            gross_amount_cfa=10000.0,
            platform_commission_cfa=2000.0,
            net_artist_cfa=8000.0,
            status=TransactionStatus.SUCCESSFUL,
            provider="mobile_money",
        )
        sub = UserSubscription(
            reference=f"SUB-ADM-{uid}",
            fan_id=fan.id,
            artist_id=artist.id,
            tier=SubscriptionTier.VIP,
            price_paid_cfa=10000.0,
            status=SubscriptionStatus.ACTIVE,
        )
        db.add_all([post, live, wallet, txn, sub])
        db.commit()

        # 2. Test Gestion & Vérification de Contenu (Sensibilité)
        posts = get_admin_posts(status_filter="all", search=None, artist_id=None, current_admin=admin_user, db=db)
        assert len(posts) > 0
        first_post = posts[0]
        assert "sensitivity_status" in first_post
        assert "is_blocked" in first_post

        # Test Modération d'un post
        mod_req = PostModerationRequest(
            sensitivity_status="sensitive",
            sensitivity_reason="Contenu explicite (+18 ans)",
            is_blocked=False,
            moderation_note="Validé par l'équipe avec avertissement de sensibilité"
        )
        mod_res = moderate_post(first_post["id"], mod_req, current_admin=admin_user, db=db)
        assert mod_res["success"] is True
        assert mod_res["sensitivity_status"] == "sensitive"

        # 3. Test Suivi des Lives (Sensibilité & Surveillance)
        lives = get_admin_lives(current_admin=admin_user, db=db)
        assert len(lives) > 0
        first_live = lives[0]
        assert "sensitivity_status" in first_live
        assert "current_viewers" in first_live

        # Test intervention modération sur live
        intervene_req = LiveInterventionRequest(
            action="set_sensitive",
            warning_message="Direct réservé à une audience adulte (+18)"
        )
        intervene_res = intervene_live(first_live["id"], intervene_req, current_admin=admin_user, db=db)
        assert intervene_res["success"] is True
        assert intervene_res["sensitivity_status"] == "sensitive"

        # 4. Test Suivi des Revenus par Artiste (Part 80% / Com 20%)
        rev_data = get_artists_revenues(current_admin=admin_user, db=db)
        assert "summary" in rev_data
        assert "artists" in rev_data
        assert len(rev_data["artists"]) > 0
        sample_artist_rev = rev_data["artists"][0]
        assert "gross_revenue_cfa" in sample_artist_rev
        assert "net_artist_cfa" in sample_artist_rev
        assert "commission_cdar_cfa" in sample_artist_rev
        assert "available_balance_cfa" in sample_artist_rev
        assert "payout_operator" in sample_artist_rev

        # 5. Test Classement des Artistes (Popularité / Fans / Catégories)
        ranking_pop = get_artists_ranking(sort_by="popularity", category=None, country=None, kyc_status=None, current_admin=admin_user, db=db)
        assert ranking_pop["total_ranked"] > 0
        assert ranking_pop["rankings"][0]["rank"] == 1
        assert "popularity_score" in ranking_pop["rankings"][0]
        assert "active_subscribers_count" in ranking_pop["rankings"][0]
        assert "badge" in ranking_pop["rankings"][0]

        # Test tri par abonnés
        ranking_subs = get_artists_ranking(sort_by="subscribers", category=None, country=None, kyc_status=None, current_admin=admin_user, db=db)
        assert ranking_subs["sort_by"] == "subscribers"

        # Test filtrage par pays
        ranking_ci = get_artists_ranking(sort_by="popularity", category=None, country="CI", kyc_status=None, current_admin=admin_user, db=db)
        assert all(a["country"] == "CI" for a in ranking_ci["rankings"])

    finally:
        db.close()
