import json
from typing import Optional
from sqlalchemy.orm import Session

from app.models.user import User, UserRole
from app.models.subscription import UserSubscription, SubscriptionStatus
from app.models.notification import FanNotification


def notify_artist_fans(
    db: Session,
    artist: User,
    notif_type: str,
    target_id: Optional[str],
    message: str,
    preview_text: Optional[str] = None,
) -> int:
    """Crée une FanNotification pour chaque fan abonné actif ou suivant le créateur de contenu."""
    if not artist:
        return 0

    fan_ids = set()

    # 1. Abonnés actifs
    active_subs = db.query(UserSubscription.fan_id).filter(
        UserSubscription.artist_id == artist.id,
        UserSubscription.status == SubscriptionStatus.ACTIVE
    ).all()
    for (fid,) in active_subs:
        if fid and fid != artist.id:
            fan_ids.add(fid)

    # 2. Fans qui suivent le créateur de contenu
    fans = db.query(User.id, User.followed_artist_ids).filter(User.role == UserRole.FAN).all()
    artist_id_lower = str(artist.id).lower()
    for fid, raw_followed in fans:
        if not raw_followed or fid == artist.id:
            continue
        try:
            parsed = json.loads(raw_followed) if isinstance(raw_followed, str) else raw_followed
            if isinstance(parsed, list) and any(str(x).lower() == artist_id_lower for x in parsed):
                fan_ids.add(fid)
        except Exception:
            if artist_id_lower in str(raw_followed).lower():
                fan_ids.add(fid)

    for fid in fan_ids:
        db.add(
            FanNotification(
                fan_id=fid,
                actor_id=artist.id,
                notif_type=notif_type,
                target_id=target_id,
                message=message[:300],
                preview_text=preview_text[:300] if preview_text else None,
                is_read=False,
            )
        )
    return len(fan_ids)
