from typing import Optional, List
from sqlalchemy.orm import Session
from datetime import datetime

from app.models.post import Post, ContentPurchase, PostComment, PostLike, Visibility
from app.models.subscription import UserSubscription, SubscriptionStatus
from app.models.user import User, UserRole
from app.schemas.post import PostResponse, PostCommentResponse


def check_can_view_media(db: Session, post: Post, user: Optional[User]) -> bool:
    """Détermine si un utilisateur a le droit d'accéder au média complet protégé"""
    if not user or not hasattr(user, 'id'):
        return post.visibility == Visibility.FREE

    # 1. Le créateur de contenu lui-même ou les modérateurs ont toujours accès
    if post.artist_id == user.id or user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]:
        return True

    # 2. Post public/gratuit
    if post.visibility == Visibility.FREE:
        return True

    # 3. Post PPV (Payant à l'unité)
    if post.visibility == Visibility.PPV:
        has_purchased = db.query(ContentPurchase).filter(
            ContentPurchase.post_id == post.id,
            ContentPurchase.fan_id == user.id
        ).first()
        return bool(has_purchased)

    # 4. Post réservé aux abonnés
    if post.visibility == Visibility.SUBSCRIBERS:
        active_sub = db.query(UserSubscription).filter(
            UserSubscription.artist_id == post.artist_id,
            UserSubscription.fan_id == user.id,
            UserSubscription.status == SubscriptionStatus.ACTIVE,
            UserSubscription.end_date >= datetime.utcnow()
        ).first()
        return bool(active_sub)

    return False


def format_post_response(db: Session, post: Post, user: Optional[User]) -> PostResponse:
    can_view = check_can_view_media(db, post, user)
    artist = db.query(User).filter(User.id == post.artist_id).first()
    
    artist_name = artist.stage_name if (artist and artist.stage_name) else (artist.display_name if artist else "Créateur de Contenu CDAR")
    artist_category = artist.category if (artist and artist.category) else "Musique"
    
    artist_avatar = artist.avatar_url if artist else None
    comments_count = db.query(PostComment).filter(PostComment.post_id == post.id).count()
    likes_count = db.query(PostLike).filter(PostLike.post_id == post.id).count()
    is_liked = (
        bool(
            db.query(PostLike).filter(
                PostLike.post_id == post.id,
                PostLike.user_id == user.id
            ).first()
        )
        if (user and hasattr(user, "id"))
        else False
    )

    return PostResponse(
        id=post.id,
        reference=post.reference,
        artist_id=post.artist_id,
        artist_name=artist_name,
        artist_category=artist_category,
        artist_avatar=artist_avatar,
        artist_verified=bool(artist and artist.is_verified),
        title=post.title,
        caption=post.caption,
        content_type=post.content_type,
        visibility=post.visibility,
        price_cfa=post.price_cfa,
        teaser_media_url=post.teaser_media_url,
        media_url=post.media_url if can_view else None,  # Masqué si verrouillé
        media_filename=getattr(post, 'media_filename', None),
        media_filesize=getattr(post, 'media_filesize', None),
        is_locked=not can_view,
        likes_count=likes_count,
        is_liked=is_liked,
        comments_count=comments_count,
        created_at=post.created_at,
        sensitivity_status=getattr(post, 'sensitivity_status', 'safe') or 'safe',
        sensitivity_reason=getattr(post, 'sensitivity_reason', None),
        reported_count=getattr(post, 'reported_count', 0) or 0,
        is_blocked=bool(getattr(post, 'is_blocked', False)),
        moderation_note=getattr(post, 'moderation_note', None)
    )


def format_comment_response(db: Session, comment: PostComment, post_artist_id: str) -> PostCommentResponse:
    author = db.query(User).filter(User.id == comment.user_id).first()
    role_val = author.role.value if (author and hasattr(author.role, "value")) else (str(author.role) if author else "fan")
    is_artist = bool(author and author.id == post_artist_id)
    author_name = (
        (author.stage_name or author.display_name)
        if (author and role_val == "artist")
        else (author.display_name if author else "Fan CDAR")
    ) or "Membre CDAR"

    return PostCommentResponse(
        id=comment.id,
        post_id=comment.post_id,
        user_id=comment.user_id,
        author_name=author_name,
        author_role=role_val,
        author_avatar=author.avatar_url if author else None,
        author_verified=bool(author and author.is_verified),
        is_post_artist=is_artist,
        content=comment.content,
        created_at=comment.created_at,
    )

