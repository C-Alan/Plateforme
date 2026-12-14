from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import settings

# Pour SQLite en dev/test, check_same_thread=False est requis
connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema_updates(bind_engine):
    """Met à jour le schéma pour supporter les colonnes de sensibilité et modération si absentes"""
    try:
        inspector = inspect(bind_engine)
        tables = inspector.get_table_names()
        
        if "users" in tables:
            columns = [c["name"] for c in inspector.get_columns("users")]
            with bind_engine.connect() as conn:
                if "has_completed_onboarding" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN has_completed_onboarding BOOLEAN DEFAULT 0"))
                if "preferred_styles" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN preferred_styles TEXT"))
                if "followed_artist_ids" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN followed_artist_ids TEXT"))
                if "kyc_rejection_reason" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN kyc_rejection_reason TEXT"))
                if "suspension_reason" not in columns:
                    conn.execute(text("ALTER TABLE users ADD COLUMN suspension_reason TEXT"))
                conn.commit()

        if "posts" in tables:
            columns = [c["name"] for c in inspector.get_columns("posts")]
            with bind_engine.connect() as conn:
                if "sensitivity_status" not in columns:
                    conn.execute(text("ALTER TABLE posts ADD COLUMN sensitivity_status VARCHAR(30) DEFAULT 'safe'"))
                if "sensitivity_reason" not in columns:
                    conn.execute(text("ALTER TABLE posts ADD COLUMN sensitivity_reason VARCHAR(200)"))
                if "reported_count" not in columns:
                    conn.execute(text("ALTER TABLE posts ADD COLUMN reported_count INTEGER DEFAULT 0"))
                if "moderation_note" not in columns:
                    conn.execute(text("ALTER TABLE posts ADD COLUMN moderation_note TEXT"))
                if "is_blocked" not in columns:
                    conn.execute(text("ALTER TABLE posts ADD COLUMN is_blocked BOOLEAN DEFAULT 0"))
                conn.commit()

        if "live_streams" in tables:
            columns = [c["name"] for c in inspector.get_columns("live_streams")]
            with bind_engine.connect() as conn:
                if "sensitivity_status" not in columns:
                    conn.execute(text("ALTER TABLE live_streams ADD COLUMN sensitivity_status VARCHAR(30) DEFAULT 'safe'"))
                if "is_interrupted" not in columns:
                    conn.execute(text("ALTER TABLE live_streams ADD COLUMN is_interrupted BOOLEAN DEFAULT 0"))
                if "moderation_warning" not in columns:
                    conn.execute(text("ALTER TABLE live_streams ADD COLUMN moderation_warning VARCHAR(255)"))
                if "slow_mode_seconds" not in columns:
                    conn.execute(text("ALTER TABLE live_streams ADD COLUMN slow_mode_seconds INTEGER DEFAULT 0"))
                if "pinned_message_text" not in columns:
                    conn.execute(text("ALTER TABLE live_streams ADD COLUMN pinned_message_text VARCHAR(300)"))
                conn.commit()

        if "post_comments" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS post_comments ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "post_id VARCHAR(36) NOT NULL REFERENCES posts(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "content TEXT NOT NULL, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_post_comments_post_id ON post_comments (post_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_post_comments_user_id ON post_comments (user_id)"))
                conn.commit()

        if "collaboration_proposals" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS collaboration_proposals ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "reference VARCHAR(64), "
                    "sender_artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "recipient_artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "reference_post_id VARCHAR(36) REFERENCES posts(id), "
                    "collab_type VARCHAR(60) NOT NULL DEFAULT 'Featuring / Duo', "
                    "title VARCHAR(160) NOT NULL, "
                    "message TEXT NOT NULL, "
                    "proposed_split VARCHAR(100), "
                    "status VARCHAR(20) NOT NULL DEFAULT 'pending', "
                    "response_note TEXT, "
                    "responded_at DATETIME, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_collab_sender ON collaboration_proposals (sender_artist_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_collab_recipient ON collaboration_proposals (recipient_artist_id)"))
                conn.commit()

        if "collaboration_messages" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS collaboration_messages ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "collaboration_id VARCHAR(36) NOT NULL REFERENCES collaboration_proposals(id), "
                    "sender_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "content TEXT NOT NULL, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_collab_msg_collab_id ON collaboration_messages (collaboration_id)"))
                conn.commit()

        if "post_likes" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS post_likes ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "post_id VARCHAR(36) NOT NULL REFERENCES posts(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS uq_post_likes_post_user ON post_likes (post_id, user_id)"))
                conn.commit()

        if "artist_notifications" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS artist_notifications ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "actor_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "post_id VARCHAR(36) REFERENCES posts(id), "
                    "notif_type VARCHAR(30) NOT NULL, "
                    "message VARCHAR(300) NOT NULL, "
                    "preview_text TEXT, "
                    "is_read BOOLEAN DEFAULT 0, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_artist_notif_artist_id ON artist_notifications (artist_id)"))
                conn.commit()

        if "service_requests" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS service_requests ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "reference VARCHAR(64), "
                    "fan_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "service_type VARCHAR(80) NOT NULL, "
                    "title VARCHAR(160) NOT NULL, "
                    "description TEXT NOT NULL, "
                    "proposed_budget_cfa FLOAT DEFAULT 0.0, "
                    "event_date VARCHAR(80), "
                    "event_location VARCHAR(160), "
                    "terms_conditions TEXT, "
                    "status VARCHAR(30) NOT NULL DEFAULT 'pending', "
                    "artist_response_note TEXT, "
                    "admin_note TEXT, "
                    "admin_reviewed BOOLEAN DEFAULT 0, "
                    "responded_at DATETIME, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_srv_req_fan_id ON service_requests (fan_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_srv_req_artist_id ON service_requests (artist_id)"))
                conn.commit()

        if "service_request_messages" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS service_request_messages ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "service_request_id VARCHAR(36) NOT NULL REFERENCES service_requests(id), "
                    "sender_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "sender_role VARCHAR(20) NOT NULL, "
                    "content TEXT NOT NULL, "
                    "proposed_budget_cfa FLOAT, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_srv_msg_req_id ON service_request_messages (service_request_id)"))
                conn.commit()

        if "community_members" in tables:
            columns = [c["name"] for c in inspector.get_columns("community_members")]
            with bind_engine.connect() as conn:
                if "can_moderate_lives" not in columns:
                    conn.execute(text("ALTER TABLE community_members ADD COLUMN can_moderate_lives BOOLEAN DEFAULT 1"))
                conn.commit()

        if "live_chat_messages" in tables:
            columns = [c["name"] for c in inspector.get_columns("live_chat_messages")]
            with bind_engine.connect() as conn:
                if "is_deleted" not in columns:
                    conn.execute(text("ALTER TABLE live_chat_messages ADD COLUMN is_deleted BOOLEAN DEFAULT 0"))
                if "deleted_by_id" not in columns:
                    conn.execute(text("ALTER TABLE live_chat_messages ADD COLUMN deleted_by_id VARCHAR(36)"))
                conn.commit()

        if "community_messages" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS community_messages ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "community_id VARCHAR(36) NOT NULL REFERENCES artist_communities(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "content TEXT NOT NULL, "
                    "is_deleted BOOLEAN DEFAULT 0, "
                    "deleted_by_id VARCHAR(36) REFERENCES users(id), "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_comm_msg_comm_id ON community_messages (community_id)"))
                conn.commit()

        if "community_moderation_logs" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS community_moderation_logs ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "community_id VARCHAR(36) NOT NULL REFERENCES artist_communities(id), "
                    "actor_user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "target_user_id VARCHAR(36) REFERENCES users(id), "
                    "action VARCHAR(40) NOT NULL, "
                    "reason VARCHAR(255), "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_comm_mod_log_comm_id ON community_moderation_logs (community_id)"))
                conn.commit()

        if "live_moderators" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS live_moderators ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "live_id VARCHAR(36) NOT NULL REFERENCES live_streams(id), "
                    "artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "assigned_by_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_live_mod_live_id ON live_moderators (live_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_live_mod_user_id ON live_moderators (user_id)"))
                conn.commit()

        if "live_participant_sanctions" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS live_participant_sanctions ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "live_id VARCHAR(36) NOT NULL REFERENCES live_streams(id), "
                    "artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "target_user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "actor_user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "action_type VARCHAR(20) NOT NULL, "
                    "reason VARCHAR(255), "
                    "expires_at DATETIME, "
                    "is_active BOOLEAN DEFAULT 1, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_live_sanc_live_id ON live_participant_sanctions (live_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_live_sanc_target_id ON live_participant_sanctions (target_user_id)"))
                conn.commit()

        if "service_requests" in tables:
            columns = [c["name"] for c in inspector.get_columns("service_requests")]
            with bind_engine.connect() as conn:
                if "payment_status" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN payment_status VARCHAR(30) DEFAULT 'unpaid'"))
                if "escrow_amount_cfa" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN escrow_amount_cfa FLOAT DEFAULT 0.0"))
                if "delivery_note" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN delivery_note TEXT"))
                if "delivery_media_url" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN delivery_media_url TEXT"))
                if "delivered_at" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN delivered_at DATETIME"))
                if "completed_at" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN completed_at DATETIME"))
                conn.commit()

        if "fan_notifications" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS fan_notifications ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "fan_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "actor_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "notif_type VARCHAR(30) NOT NULL, "
                    "target_id VARCHAR(36), "
                    "message VARCHAR(300) NOT NULL, "
                    "preview_text TEXT, "
                    "is_read BOOLEAN DEFAULT 0, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_fan_notif_fan_id ON fan_notifications (fan_id)"))
                conn.commit()

        if "live_polls" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS live_polls ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "live_id VARCHAR(36) NOT NULL REFERENCES live_streams(id), "
                    "artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "question VARCHAR(255) NOT NULL, "
                    "options_json TEXT NOT NULL, "
                    "is_active BOOLEAN DEFAULT 1, "
                    "total_votes INTEGER DEFAULT 0, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_live_polls_live_id ON live_polls (live_id)"))
                conn.commit()

        if "live_poll_votes" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS live_poll_votes ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "poll_id VARCHAR(36) NOT NULL REFERENCES live_polls(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "option_id INTEGER NOT NULL, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_live_poll_votes_poll_id ON live_poll_votes (poll_id)"))
                conn.commit()

        if "post_reports" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS post_reports ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "post_id VARCHAR(36) NOT NULL REFERENCES posts(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "reason VARCHAR(255) NOT NULL, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_post_reports_post_id ON post_reports (post_id)"))
                conn.commit()

        if "user_sessions" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS user_sessions ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "device_info VARCHAR(255), "
                    "ip_address VARCHAR(64), "
                    "is_active BOOLEAN DEFAULT 1, "
                    "created_at DATETIME, "
                    "last_seen_at DATETIME, "
                    "expires_at DATETIME NOT NULL)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_user_sessions_user_id ON user_sessions (user_id)"))
                conn.commit()

        if "subscription_tier_configs" in tables:
            columns = [c["name"] for c in inspector.get_columns("subscription_tier_configs")]
            with bind_engine.connect() as conn:
                if "daily_enabled" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN daily_enabled BOOLEAN DEFAULT 1"))
                if "daily_price_cfa" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN daily_price_cfa FLOAT"))
                if "quarterly_enabled" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN quarterly_enabled BOOLEAN DEFAULT 1"))
                if "quarterly_discount_percent" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN quarterly_discount_percent FLOAT DEFAULT 10.0"))
                if "quarterly_price_cfa" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN quarterly_price_cfa FLOAT"))
                if "yearly_enabled" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN yearly_enabled BOOLEAN DEFAULT 1"))
                if "yearly_discount_percent" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN yearly_discount_percent FLOAT DEFAULT 20.0"))
                if "yearly_price_cfa" not in columns:
                    conn.execute(text("ALTER TABLE subscription_tier_configs ADD COLUMN yearly_price_cfa FLOAT"))
                conn.commit()

        if "user_subscriptions" in tables:
            columns = [c["name"] for c in inspector.get_columns("user_subscriptions")]
            with bind_engine.connect() as conn:
                if "billing_period" not in columns:
                    conn.execute(text("ALTER TABLE user_subscriptions ADD COLUMN billing_period VARCHAR(20) DEFAULT 'monthly'"))
                if "duration_days" not in columns:
                    conn.execute(text("ALTER TABLE user_subscriptions ADD COLUMN duration_days INTEGER DEFAULT 30"))
                conn.commit()

        if "post_views" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS post_views ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "post_id VARCHAR(36) NOT NULL REFERENCES posts(id), "
                    "artist_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "user_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "interaction_type VARCHAR(30) DEFAULT 'view', "
                    "view_count INTEGER NOT NULL DEFAULT 1, "
                    "created_at DATETIME, "
                    "last_viewed_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_post_views_post_id ON post_views (post_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_post_views_artist_id ON post_views (artist_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_post_views_user_id ON post_views (user_id)"))
                conn.commit()

        if "payout_requests" in tables:
            columns = [c["name"] for c in inspector.get_columns("payout_requests")]
            with bind_engine.connect() as conn:
                if "admin_note" not in columns:
                    conn.execute(text("ALTER TABLE payout_requests ADD COLUMN admin_note TEXT"))
                if "reviewed_by_admin_id" not in columns:
                    conn.execute(text("ALTER TABLE payout_requests ADD COLUMN reviewed_by_admin_id VARCHAR(36)"))
                if "reviewed_at" not in columns:
                    conn.execute(text("ALTER TABLE payout_requests ADD COLUMN reviewed_at DATETIME"))
                conn.commit()

        if "service_requests" in tables:
            columns = [c["name"] for c in inspector.get_columns("service_requests")]
            with bind_engine.connect() as conn:
                if "payment_method" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN payment_method VARCHAR(40)"))
                if "dispute_reason" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN dispute_reason TEXT"))
                if "disputed_at" not in columns:
                    conn.execute(text("ALTER TABLE service_requests ADD COLUMN disputed_at DATETIME"))
                conn.commit()

        if "admin_audit_logs" not in tables:
            with bind_engine.connect() as conn:
                conn.execute(text(
                    "CREATE TABLE IF NOT EXISTS admin_audit_logs ("
                    "id VARCHAR(36) PRIMARY KEY, "
                    "admin_id VARCHAR(36) NOT NULL REFERENCES users(id), "
                    "action VARCHAR(80) NOT NULL, "
                    "target_type VARCHAR(50) NOT NULL, "
                    "target_id VARCHAR(36) NOT NULL, "
                    "reason TEXT, "
                    "details TEXT, "
                    "created_at DATETIME)"
                ))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_admin_audit_admin_id ON admin_audit_logs (admin_id)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_admin_audit_target_id ON admin_audit_logs (target_id)"))
                conn.commit()
    except Exception as e:
        print(f"[SCHEMA] Migration warning: {e}")


def get_db():
    ensure_schema_updates(engine)
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# Auto-migration immédiate à l'import
try:
    ensure_schema_updates(engine)
except Exception:
    pass

