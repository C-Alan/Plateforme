from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User, UserRole
from app.models.post import Post
from app.models.notification import ArtistNotification, FanNotification
from app.api.deps import require_artist, get_current_user

router = APIRouter(prefix="/notifications", tags=["Notifications Créateur de Contenu"])


@router.get("/")
def get_artist_notifications(
    notif_type: Optional[str] = None,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    """Retourne les notifications de likes et commentaires pour le créateur de contenu connecté"""
    base_q = db.query(ArtistNotification).filter(
        ArtistNotification.artist_id == current_artist.id
    )

    unread_count = base_q.filter(ArtistNotification.is_read == False).count()
    likes_count = base_q.filter(ArtistNotification.notif_type == "like").count()
    comments_count = base_q.filter(ArtistNotification.notif_type == "comment").count()

    q = base_q
    if notif_type and notif_type.lower() in ("like", "comment"):
        q = q.filter(ArtistNotification.notif_type == notif_type.lower())

    rows = q.order_by(ArtistNotification.created_at.desc()).limit(100).all()

    items = []
    for n in rows:
        actor = db.query(User).filter(User.id == n.actor_id).first()
        post = db.query(Post).filter(Post.id == n.post_id).first() if n.post_id else None
        actor_role = (
            actor.role.value
            if (actor and hasattr(actor.role, "value"))
            else (str(actor.role) if actor else "fan")
        )
        actor_name = (
            (actor.stage_name or actor.display_name)
            if (actor and actor_role == UserRole.ARTIST.value)
            else (actor.display_name if actor else "Fan CDAR")
        ) or "Membre CDAR"

        items.append({
            "id": n.id,
            "notif_type": n.notif_type,
            "message": n.message,
            "preview_text": n.preview_text,
            "is_read": bool(n.is_read),
            "post_id": n.post_id,
            "post_title": post.title if post else None,
            "actor_id": n.actor_id,
            "actor_name": actor_name,
            "actor_avatar": actor.avatar_url if actor else None,
            "created_at": n.created_at,
        })

    return {
        "unread_count": unread_count,
        "likes_notifications_count": likes_count,
        "comments_notifications_count": comments_count,
        "items": items,
    }


@router.post("/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    notif = db.query(ArtistNotification).filter(
        ArtistNotification.id == notif_id,
        ArtistNotification.artist_id == current_artist.id,
    ).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification introuvable")
    notif.is_read = True
    db.commit()
    return {"status": "ok", "id": notif_id}


@router.post("/read-all")
def mark_all_notifications_read(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    db.query(ArtistNotification).filter(
        ArtistNotification.artist_id == current_artist.id,
        ArtistNotification.is_read == False,
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"status": "ok"}


# =========================================================================
# NOTIFICATIONS FAN (Lives démarrés, nouveaux posts, services, annonces)
# =========================================================================
@router.get("/fan")
def get_fan_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retourne les notifications destinées au fan connecté"""
    base_q = db.query(FanNotification).filter(FanNotification.fan_id == current_user.id)
    unread_count = base_q.filter(FanNotification.is_read == False).count()
    rows = base_q.order_by(FanNotification.created_at.desc()).limit(60).all()

    actor_ids = {n.actor_id for n in rows if n.actor_id}
    actors_map = {
        u.id: u for u in db.query(User).filter(User.id.in_(actor_ids)).all()
    } if actor_ids else {}

    items = []
    for n in rows:
        actor = actors_map.get(n.actor_id)
        actor_name = (
            (actor.stage_name or actor.display_name)
            if actor
            else "Créateur de Contenu CDAR"
        ) or "Créateur de Contenu CDAR"
        items.append({
            "id": n.id,
            "notif_type": n.notif_type,
            "target_id": n.target_id,
            "message": n.message,
            "preview_text": n.preview_text,
            "is_read": bool(n.is_read),
            "actor_id": n.actor_id,
            "actor_name": actor_name,
            "actor_avatar": actor.avatar_url if actor else None,
            "created_at": n.created_at,
        })

    return {
        "unread_count": unread_count,
        "items": items,
    }


@router.post("/fan/{notif_id}/read")
def mark_fan_notification_read(
    notif_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = db.query(FanNotification).filter(
        FanNotification.id == notif_id,
        FanNotification.fan_id == current_user.id,
    ).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification introuvable")
    notif.is_read = True
    db.commit()
    return {"status": "ok", "id": notif_id}


@router.post("/fan/read-all")
def mark_all_fan_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(FanNotification).filter(
        FanNotification.fan_id == current_user.id,
        FanNotification.is_read == False,
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"status": "ok"}
