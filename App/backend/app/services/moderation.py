from datetime import datetime
from typing import Optional
from sqlalchemy.orm import Session

from app.models.user import User, UserRole
from app.models.community import ArtistCommunity, CommunityMember
from app.models.live import LiveStream, LiveModerator, LiveParticipantSanction


def is_platform_moderator(user: Optional[User]) -> bool:
    return bool(user and user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR])


def get_community_actor_role(db: Session, community: ArtistCommunity, user: Optional[User]) -> Optional[str]:
    """
    Retourne le rôle d'administration sur une communauté donnée :
    'owner' | 'platform_admin' | 'moderator' | None.
    Un modérateur de communauté reste strictement local à cette communauté.
    """
    if not user:
        return None
    if user.id == community.artist_id:
        return "owner"
    if is_platform_moderator(user):
        return "platform_admin"

    member = db.query(CommunityMember).filter(
        CommunityMember.community_id == community.id,
        CommunityMember.user_id == user.id,
        CommunityMember.role == "moderator",
        CommunityMember.status == "active"
    ).first()
    if member:
        return "moderator"
    return None


def is_live_moderator_for_artist(db: Session, live: LiveStream, user: Optional[User]) -> bool:
    """
    Vérifie si l'utilisateur a été désigné modérateur par le créateur de contenu :
    - explicitement sur ce live (LiveModerator), OU
    - via la communauté officielle du créateur de contenu (CommunityMember.role == 'moderator' avec can_moderate_lives=True).
    """
    if not user or user.id == live.artist_id:
        return False

    explicit = db.query(LiveModerator).filter(
        LiveModerator.live_id == live.id,
        LiveModerator.user_id == user.id
    ).first()
    if explicit:
        return True

    community = db.query(ArtistCommunity).filter(
        ArtistCommunity.artist_id == live.artist_id,
        ArtistCommunity.is_active == True
    ).first()
    if not community:
        return False

    comm_mod = db.query(CommunityMember).filter(
        CommunityMember.community_id == community.id,
        CommunityMember.user_id == user.id,
        CommunityMember.role == "moderator",
        CommunityMember.status == "active",
        CommunityMember.can_moderate_lives == True
    ).first()
    return bool(comm_mod)


def get_live_moderator_role(db: Session, live: LiveStream, user: Optional[User]) -> Optional[str]:
    """Retourne 'owner' | 'platform_admin' | 'moderator' | None pour un live donné."""
    if not user:
        return None
    if user.id == live.artist_id:
        return "owner"
    if is_platform_moderator(user):
        return "platform_admin"
    if is_live_moderator_for_artist(db, live, user):
        return "moderator"
    return None


def get_active_live_sanction(
    db: Session,
    live_id: str,
    user_id: str,
    action_type: Optional[str] = None
) -> Optional[LiveParticipantSanction]:
    """Retourne la sanction active la plus récente (mute ou ban) si elle n'est pas expirée."""
    now = datetime.utcnow()
    q = db.query(LiveParticipantSanction).filter(
        LiveParticipantSanction.live_id == live_id,
        LiveParticipantSanction.target_user_id == user_id,
        LiveParticipantSanction.is_active == True
    )
    if action_type:
        q = q.filter(LiveParticipantSanction.action_type == action_type)

    sanctions = q.order_by(LiveParticipantSanction.created_at.desc()).all()
    for s in sanctions:
        if s.expires_at is None or s.expires_at > now:
            return s
        # Marquer expirée paresseusement
        s.is_active = False
        db.commit()
    return None
