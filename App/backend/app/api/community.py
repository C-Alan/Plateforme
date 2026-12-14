from typing import List, Dict, Any, Optional
from datetime import datetime
import json
import uuid
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User, UserRole, KYCStatus
from app.models.community import (
    ArtistCommunity, CommunityMember, CommunityAnnouncement, CommunityPoll,
    CommunityMessage, CommunityModerationLog
)
from app.models.notification import FanNotification
from app.models.subscription import UserSubscription, SubscriptionStatus
from app.api.deps import get_current_user, require_artist, get_current_user_optional
from app.services.moderation import get_community_actor_role

router = APIRouter(prefix="/community", tags=["Communauté Créateur de Contenu & Fan Club"])


# Schémas Pydantic
class CommunityCreateRequest(BaseModel):
    name: str
    slogan: Optional[str] = None
    description: Optional[str] = None
    rules: Optional[str] = None
    badge_icon: Optional[str] = "👑"
    access_type: Optional[str] = "all_fans" # all_fans | vip_only | invite_only
    welcome_message: Optional[str] = None


class CommunityUpdateRequest(BaseModel):
    name: Optional[str] = None
    slogan: Optional[str] = None
    description: Optional[str] = None
    rules: Optional[str] = None
    badge_icon: Optional[str] = None
    access_type: Optional[str] = None
    welcome_message: Optional[str] = None
    is_active: Optional[bool] = None


class AnnouncementCreateRequest(BaseModel):
    title: str
    content: str
    is_pinned: Optional[bool] = True


class PollCreateRequest(BaseModel):
    question: str
    options: List[str] # ["Option 1", "Option 2", ...]


class PollVoteRequest(BaseModel):
    option_id: int


class MemberManageRequest(BaseModel):
    role: Optional[str] = None # member | moderator | top_fan | ambassador
    status: Optional[str] = None # active | warned | suspended
    moderation_note: Optional[str] = None
    add_warning: Optional[bool] = False
    can_moderate_lives: Optional[bool] = None


class CommunityMessageCreateRequest(BaseModel):
    content: str


class CommunityModerateMemberRequest(BaseModel):
    status: Optional[str] = None # active | warned | suspended
    moderation_note: Optional[str] = None
    add_warning: Optional[bool] = False


# Helper pour formater la communauté
def _format_community_messages(db: Session, community: ArtistCommunity, limit: int = 80):
    member_roles = {
        m.user_id: m.role
        for m in db.query(CommunityMember).filter(CommunityMember.community_id == community.id).all()
    }
    rows = (
        db.query(CommunityMessage, User)
        .join(User, CommunityMessage.user_id == User.id)
        .filter(CommunityMessage.community_id == community.id)
        .order_by(CommunityMessage.created_at.desc())
        .limit(limit)
        .all()
    )
    items = []
    for msg, u in reversed(rows):
        is_owner = u.id == community.artist_id
        comm_role = member_roles.get(u.id, "member")
        if is_owner:
            user_role = "artist"
            badge = f"{community.badge_icon or '👑'} Créateur de Contenu"
        elif comm_role == "moderator":
            user_role = "moderator"
            badge = "🛡️ Modérateur"
        elif comm_role == "top_fan":
            user_role = "super_fan"
            badge = "⭐ Top Fan"
        else:
            user_role = "fan"
            badge = "Membre"

        items.append({
            "id": msg.id,
            "community_id": msg.community_id,
            "user_id": u.id,
            "user_name": u.stage_name or u.display_name or u.email.split("@")[0],
            "user_role": user_role,
            "badge": badge,
            "content": "[Message supprimé par un modérateur]" if msg.is_deleted else msg.content,
            "is_deleted": bool(msg.is_deleted),
            "time": msg.created_at.strftime("%H:%M") if msg.created_at else "",
            "created_at": msg.created_at.isoformat() if msg.created_at else None,
        })
    return items


def format_community_response(db: Session, community: ArtistCommunity, current_user: Optional[User] = None):
    # Membres
    members_q = db.query(CommunityMember, User).join(User, CommunityMember.user_id == User.id).filter(
        CommunityMember.community_id == community.id
    ).all()

    members_list = []
    my_member = None
    for cm, u in members_q:
        if current_user and cm.user_id == current_user.id:
            my_member = cm
        members_list.append({
            "member_id": cm.id,
            "user_id": u.id,
            "name": u.display_name or u.stage_name or u.email.split("@")[0],
            "avatar_url": u.avatar_url or "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120",
            "country": u.country,
            "role": cm.role,
            "status": cm.status,
            "can_moderate_lives": True if cm.can_moderate_lives is None else bool(cm.can_moderate_lives),
            "warning_count": cm.warning_count,
            "moderation_note": cm.moderation_note,
            "joined_at": cm.joined_at.isoformat()
        })

    actor_role = get_community_actor_role(db, community, current_user)
    is_moderator = actor_role == "moderator"
    is_owner = actor_role == "owner"

    # Annonces
    announcements = db.query(CommunityAnnouncement).filter(
        CommunityAnnouncement.community_id == community.id
    ).order_by(CommunityAnnouncement.is_pinned.desc(), CommunityAnnouncement.created_at.desc()).all()

    announcements_list = [
        {
            "id": a.id,
            "title": a.title,
            "content": a.content,
            "is_pinned": a.is_pinned,
            "likes_count": a.likes_count,
            "created_at": a.created_at.isoformat()
        }
        for a in announcements
    ]

    # Sondages
    polls = db.query(CommunityPoll).filter(
        CommunityPoll.community_id == community.id
    ).order_by(CommunityPoll.created_at.desc()).all()

    polls_list = []
    for p in polls:
        try:
            opts = json.loads(p.options_json)
        except Exception:
            opts = []
        polls_list.append({
            "id": p.id,
            "question": p.question,
            "options": opts,
            "is_active": p.is_active,
            "total_votes": p.total_votes,
            "created_at": p.created_at.isoformat()
        })

    # Journal de modération (visible uniquement par le créateur de contenu, ses modérateurs actifs et l'admin)
    moderation_logs = []
    if actor_role in ("owner", "moderator", "platform_admin"):
        logs_rows = (
            db.query(CommunityModerationLog)
            .filter(CommunityModerationLog.community_id == community.id)
            .order_by(CommunityModerationLog.created_at.desc())
            .limit(40)
            .all()
        )
        user_ids = {l.actor_user_id for l in logs_rows} | {l.target_user_id for l in logs_rows if l.target_user_id}
        users_map = {
            u.id: (u.stage_name or u.display_name or u.email.split("@")[0])
            for u in db.query(User).filter(User.id.in_(user_ids)).all()
        } if user_ids else {}
        moderation_logs = [
            {
                "id": l.id,
                "action": l.action,
                "reason": l.reason,
                "actor_name": users_map.get(l.actor_user_id, "Modérateur"),
                "target_name": users_map.get(l.target_user_id, "Membre") if l.target_user_id else None,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs_rows
        ]

    messages_list = _format_community_messages(db, community)

    return {
        "has_community": True,
        "community": {
            "id": community.id,
            "artist_id": community.artist_id,
            "name": community.name,
            "slogan": community.slogan,
            "description": community.description,
            "rules": community.rules,
            "badge_icon": community.badge_icon,
            "access_type": community.access_type,
            "welcome_message": community.welcome_message,
            "is_active": community.is_active,
            "created_at": community.created_at.isoformat(),
            "members_count": len(members_list),
            "members": members_list,
            "announcements": announcements_list,
            "polls": polls_list,
            "messages": messages_list,
            "moderation_logs": moderation_logs,
            "is_owner": is_owner,
            "is_moderator": is_moderator,
            "my_role": "artist" if is_owner else (my_member.role if my_member else None),
            "my_status": my_member.status if my_member else None,
            "my_warning_count": my_member.warning_count if my_member else 0,
        }
    }


# 1. Obtenir la communauté du créateur de contenu connecté
@router.get("/my-community")
def get_my_artist_community(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Récupère l'espace communautaire du créateur de contenu connecté avec membres, annonces et sondages"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if not community:
        return {"has_community": False, "community": None}
    
    return format_community_response(db, community, current_artist)


# 2. Créer une nouvelle communauté pour le créateur de contenu
@router.post("/create")
def create_artist_community(
    data: CommunityCreateRequest,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Création du fan club / communauté officielle par le créateur de contenu"""
    existing = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Vous possédez déjà une communauté active.")

    artist_name = current_artist.stage_name or "le créateur de contenu"
    community = ArtistCommunity(
        artist_id=current_artist.id,
        name=data.name,
        slogan=data.slogan or f"Club officiel de {artist_name}",
        description=data.description or "Espace d'échange exclusif et d'annonces entre le créateur de contenu et ses fans les plus fidèles.",
        rules=data.rules or "1. Respect mutuel et bienveillance obligatoire.\n2. Pas de spam ni de propos diffamatoires.\n3. Soutien actif et valorisation de la culture africaine.",
        badge_icon=data.badge_icon or "👑",
        access_type=data.access_type or "all_fans",
        welcome_message=data.welcome_message or "Bienvenue dans ma communauté officielle CDAR ! Vous aurez accès aux exclusivités en premier."
    )
    db.add(community)
    db.commit()
    db.refresh(community)

    # Initialiser avec quelques abonnés existants du créateur de contenu s'il y en a
    subs = db.query(UserSubscription).filter(
        UserSubscription.artist_id == current_artist.id,
        UserSubscription.status == SubscriptionStatus.ACTIVE
    ).all()

    for s in subs:
        mem = CommunityMember(
            community_id=community.id,
            user_id=s.fan_id,
            role="top_fan" if s.tier.value == "super_fan" else "member",
            status="active"
        )
        db.add(mem)

    db.commit()
    return format_community_response(db, community, current_artist)


# 3. Mettre à jour les paramètres de la communauté
@router.put("/settings")
def update_community_settings(
    data: CommunityUpdateRequest,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Mise à jour des règles, slogan, accès et informations de la communauté"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    if data.name is not None: community.name = data.name
    if data.slogan is not None: community.slogan = data.slogan
    if data.description is not None: community.description = data.description
    if data.rules is not None: community.rules = data.rules
    if data.badge_icon is not None: community.badge_icon = data.badge_icon
    if data.access_type is not None: community.access_type = data.access_type
    if data.welcome_message is not None: community.welcome_message = data.welcome_message
    if data.is_active is not None: community.is_active = data.is_active

    db.commit()
    db.refresh(community)
    return format_community_response(db, community, current_artist)


# 4. Publier une annonce
@router.post("/announcements")
def create_announcement(
    data: AnnouncementCreateRequest,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Publication d'une annonce épinglée dans la communauté par le créateur de contenu"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Veuillez d'abord créer votre communauté")

    ann = CommunityAnnouncement(
        community_id=community.id,
        title=data.title,
        content=data.content,
        is_pinned=data.is_pinned if data.is_pinned is not None else True
    )
    db.add(ann)
    members = db.query(CommunityMember).filter(
        CommunityMember.community_id == community.id,
        CommunityMember.status != "suspended"
    ).all()
    for m in members:
        if m.user_id != current_artist.id:
            db.add(
                FanNotification(
                    fan_id=m.user_id,
                    actor_id=current_artist.id,
                    notif_type="community",
                    target_id=community.id,
                    message=f"📢 Annonce dans {community.name} : {data.title}",
                    preview_text=data.content[:180],
                    is_read=False,
                )
            )
    db.commit()
    return {"success": True, "announcement_id": ann.id}


# 5. Supprimer une annonce
@router.delete("/announcements/{announcement_id}")
def delete_announcement(
    announcement_id: str,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Suppression d'une annonce par le créateur de contenu administrateur"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    ann = db.query(CommunityAnnouncement).filter(
        CommunityAnnouncement.id == announcement_id,
        CommunityAnnouncement.community_id == community.id
    ).first()
    if not ann:
        raise HTTPException(status_code=404, detail="Annonce introuvable")

    db.delete(ann)
    db.commit()
    return {"success": True}


# 6. Créer un sondage interactif
@router.post("/polls")
def create_poll(
    data: PollCreateRequest,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Création d'un sondage interactif avec choix multiples pour les fans"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    options_data = [
        {"id": idx + 1, "text": opt.strip(), "votes": 0}
        for idx, opt in enumerate(data.options)
        if opt.strip()
    ]
    if len(options_data) < 2:
        raise HTTPException(status_code=400, detail="Un sondage doit comporter au moins 2 options.")

    poll = CommunityPoll(
        community_id=community.id,
        question=data.question,
        options_json=json.dumps(options_data),
        total_votes=0
    )
    db.add(poll)
    db.commit()
    return {"success": True, "poll_id": poll.id}


# 7. Voter sur un sondage (Fans & Créateurs de Contenu)
@router.post("/polls/{poll_id}/vote")
def vote_on_poll(
    poll_id: str,
    data: PollVoteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Enregistre le vote d'un utilisateur sur une option de sondage"""
    poll = db.query(CommunityPoll).filter(CommunityPoll.id == poll_id).first()
    if not poll or not poll.is_active:
        raise HTTPException(status_code=404, detail="Sondage introuvable ou clôturé")

    try:
        opts = json.loads(poll.options_json)
        found = False
        for opt in opts:
            if opt["id"] == data.option_id:
                opt["votes"] = opt.get("votes", 0) + 1
                found = True
                break
        if not found:
            raise HTTPException(status_code=400, detail="Option de vote invalide")

        poll.options_json = json.dumps(opts)
        poll.total_votes = (poll.total_votes or 0) + 1
        db.commit()
        return {"success": True, "total_votes": poll.total_votes, "options": opts}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Erreur lors du vote: {str(e)}")


# 8. Administrer un membre de la communauté (Rôle, Statut, Avertissement)
@router.put("/members/{member_id}/manage")
def manage_community_member(
    member_id: str,
    data: MemberManageRequest,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """
    Administration d'un membre par le créateur de contenu :
    - Rôles : member, moderator, top_fan, ambassador
    - Statut : active, warned, suspended
    - Avertissements et notes de modération
    """
    community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == current_artist.id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    member = db.query(CommunityMember).filter(
        CommunityMember.id == member_id,
        CommunityMember.community_id == community.id
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Membre introuvable")

    if data.role is not None:
        if data.role not in ["member", "moderator", "top_fan", "ambassador"]:
            raise HTTPException(status_code=400, detail="Rôle communautaire invalide")
        old_role = member.role
        member.role = data.role
        if data.role == "moderator" and member.can_moderate_lives is None:
            member.can_moderate_lives = True
        if old_role != data.role:
            db.add(CommunityModerationLog(
                community_id=community.id,
                actor_user_id=current_artist.id,
                target_user_id=member.user_id,
                action="promote_mod" if data.role == "moderator" else ("revoke_mod" if old_role == "moderator" else f"role_{data.role}"),
                reason=data.moderation_note
            ))

    if data.can_moderate_lives is not None:
        member.can_moderate_lives = bool(data.can_moderate_lives)

    if data.status is not None:
        member.status = data.status
        db.add(CommunityModerationLog(
            community_id=community.id,
            actor_user_id=current_artist.id,
            target_user_id=member.user_id,
            action="suspend" if data.status == "suspended" else ("reinstate" if data.status == "active" else data.status),
            reason=data.moderation_note
        ))
    if data.moderation_note is not None:
        member.moderation_note = data.moderation_note
    if data.add_warning:
        member.warning_count = (member.warning_count or 0) + 1
        member.status = "warned"
        db.add(CommunityModerationLog(
            community_id=community.id,
            actor_user_id=current_artist.id,
            target_user_id=member.user_id,
            action="warn",
            reason=data.moderation_note or "Avertissement émis par le créateur de contenu"
        ))

    db.commit()
    db.refresh(member)
    return {
        "success": True,
        "member_id": member.id,
        "new_role": member.role,
        "new_status": member.status,
        "can_moderate_lives": True if member.can_moderate_lives is None else bool(member.can_moderate_lives),
        "warning_count": member.warning_count
    }


# 8b. Modérer un membre (Créateur de Contenu OU Modérateur désigné de la communauté)
@router.put("/{community_id}/members/{member_id}/moderate")
def moderate_community_member(
    community_id: str,
    member_id: str,
    data: CommunityModerateMemberRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet à un modérateur désigné (ou au créateur de contenu) d'avertir, suspendre ou réintégrer un membre"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.id == community_id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    actor_role = get_community_actor_role(db, community, current_user)
    if actor_role not in ("owner", "moderator", "platform_admin"):
        raise HTTPException(status_code=403, detail="Réservé au créateur de contenu ou aux modérateurs de cette communauté")

    member = db.query(CommunityMember).filter(
        CommunityMember.id == member_id,
        CommunityMember.community_id == community.id
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Membre introuvable")

    if member.user_id == community.artist_id:
        raise HTTPException(status_code=403, detail="Impossible de sanctionner le créateur de contenu propriétaire")

    if actor_role == "moderator" and member.role == "moderator":
        raise HTTPException(status_code=403, detail="Un modérateur ne peut pas sanctionner un autre modérateur")

    if data.status is not None:
        if data.status not in ["active", "warned", "suspended"]:
            raise HTTPException(status_code=400, detail="Statut invalide")
        member.status = data.status
        db.add(CommunityModerationLog(
            community_id=community.id,
            actor_user_id=current_user.id,
            target_user_id=member.user_id,
            action="suspend" if data.status == "suspended" else ("reinstate" if data.status == "active" else data.status),
            reason=data.moderation_note
        ))

    if data.moderation_note is not None:
        member.moderation_note = data.moderation_note

    if data.add_warning:
        member.warning_count = (member.warning_count or 0) + 1
        if member.status != "suspended":
            member.status = "warned"
        db.add(CommunityModerationLog(
            community_id=community.id,
            actor_user_id=current_user.id,
            target_user_id=member.user_id,
            action="warn",
            reason=data.moderation_note or "Avertissement de modération"
        ))

    db.commit()
    db.refresh(member)
    return {
        "success": True,
        "member_id": member.id,
        "new_status": member.status,
        "warning_count": member.warning_count
    }


# 8c. Discussion communautaire persistée & modération des messages
@router.get("/{community_id}/messages")
def get_community_messages(
    community_id: str,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    community = db.query(ArtistCommunity).filter(ArtistCommunity.id == community_id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")
    return _format_community_messages(db, community)


@router.post("/{community_id}/messages")
def send_community_message(
    community_id: str,
    data: CommunityMessageCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    community = db.query(ArtistCommunity).filter(ArtistCommunity.id == community_id).first()
    if not community or not community.is_active:
        raise HTTPException(status_code=404, detail="Communauté introuvable ou désactivée")

    content = (data.content or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="Le message ne peut pas être vide")

    if current_user.id != community.artist_id:
        member = db.query(CommunityMember).filter(
            CommunityMember.community_id == community.id,
            CommunityMember.user_id == current_user.id
        ).first()
        if member and member.status == "suspended":
            raise HTTPException(status_code=403, detail="Vous êtes suspendu de cette communauté et ne pouvez plus publier.")
        if not member:
            if community.access_type == "vip_only":
                sub = db.query(UserSubscription).filter(
                    UserSubscription.fan_id == current_user.id,
                    UserSubscription.artist_id == community.artist_id,
                    UserSubscription.status == SubscriptionStatus.ACTIVE
                ).first()
                if not sub:
                    raise HTTPException(status_code=403, detail="Cette communauté est réservée aux abonnés VIP.")
            member = CommunityMember(
                community_id=community.id,
                user_id=current_user.id,
                role="member",
                status="active"
            )
            db.add(member)
            db.commit()

    msg = CommunityMessage(
        community_id=community.id,
        user_id=current_user.id,
        content=content[:1000]
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return _format_community_messages(db, community)[-1]


@router.delete("/{community_id}/messages/{message_id}")
def delete_community_message(
    community_id: str,
    message_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    community = db.query(ArtistCommunity).filter(ArtistCommunity.id == community_id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    actor_role = get_community_actor_role(db, community, current_user)
    if actor_role not in ("owner", "moderator", "platform_admin"):
        raise HTTPException(status_code=403, detail="Réservé au créateur de contenu ou aux modérateurs de cette communauté")

    msg = db.query(CommunityMessage).filter(
        CommunityMessage.id == message_id,
        CommunityMessage.community_id == community.id
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message introuvable")

    if actor_role == "moderator" and msg.user_id == community.artist_id:
        raise HTTPException(status_code=403, detail="Un modérateur ne peut pas supprimer un message du créateur de contenu")

    msg.is_deleted = True
    msg.deleted_by_id = current_user.id
    db.add(CommunityModerationLog(
        community_id=community.id,
        actor_user_id=current_user.id,
        target_user_id=msg.user_id,
        action="delete_message",
        reason="Message supprimé dans le salon communautaire"
    ))
    db.commit()
    return {"success": True, "message_id": msg.id}


# 8d. Annonces publiées/supprimées par le créateur de contenu ou un modérateur de la communauté
@router.post("/{community_id}/announcements")
def create_community_announcement_as_moderator(
    community_id: str,
    data: AnnouncementCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    community = db.query(ArtistCommunity).filter(ArtistCommunity.id == community_id).first()
    if not community:
        raise HTTPException(status_code=404, detail="Communauté introuvable")

    actor_role = get_community_actor_role(db, community, current_user)
    if actor_role not in ("owner", "moderator", "platform_admin"):
        raise HTTPException(status_code=403, detail="Réservé au créateur de contenu ou aux modérateurs de cette communauté")

    ann = CommunityAnnouncement(
        community_id=community.id,
        title=data.title,
        content=data.content,
        is_pinned=data.is_pinned if data.is_pinned is not None else True
    )
    db.add(ann)
    members = db.query(CommunityMember).filter(
        CommunityMember.community_id == community.id,
        CommunityMember.status != "suspended"
    ).all()
    for m in members:
        if m.user_id != current_artist.id:
            db.add(
                FanNotification(
                    fan_id=m.user_id,
                    actor_id=current_artist.id,
                    notif_type="community",
                    target_id=community.id,
                    message=f"📢 Annonce dans {community.name} : {data.title}",
                    preview_text=data.content[:180],
                    is_read=False,
                )
            )
    db.commit()
    return {"success": True, "announcement_id": ann.id}


# 9. Rejoindre une communauté (Pour les fans)
@router.post("/{community_id}/join")
def join_community(
    community_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Un fan rejoint le club officiel d'un créateur de contenu"""
    community = db.query(ArtistCommunity).filter(ArtistCommunity.id == community_id).first()
    if not community or not community.is_active:
        raise HTTPException(status_code=404, detail="Communauté introuvable ou désactivée")

    existing = db.query(CommunityMember).filter(
        CommunityMember.community_id == community_id,
        CommunityMember.user_id == current_user.id
    ).first()
    if existing:
        if existing.status == "suspended":
            raise HTTPException(status_code=403, detail="Votre accès à cette communauté a été suspendu.")
        return {"success": True, "message": "Vous êtes déjà membre de cette communauté"}

    member = CommunityMember(
        community_id=community.id,
        user_id=current_user.id,
        role="member",
        status="active"
    )
    db.add(member)
    db.commit()
    return {"success": True, "message": "Bienvenue dans la communauté !"}


# 10. Lister toutes les communautés actives des créateurs de contenu vérifiés (Pour les fans)
@router.get("/list")
def list_public_communities(
    artist_id: Optional[str] = None,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    """Liste les fan clubs et communautés actives des créateurs de contenu vérifiés"""
    query = db.query(ArtistCommunity, User).join(User, ArtistCommunity.artist_id == User.id).filter(
        ArtistCommunity.is_active == True,
        User.kyc_status == KYCStatus.VERIFIED
    )
    if artist_id:
        query = query.filter(ArtistCommunity.artist_id == artist_id)

    rows = query.order_by(ArtistCommunity.created_at.desc()).all()
    results = []
    for comm, artist in rows:
        formatted = format_community_response(db, comm, current_user)["community"]
        formatted["artist_name"] = artist.stage_name or artist.display_name or "Créateur de Contenu"
        formatted["artist_avatar"] = artist.avatar_url or "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200"
        formatted["artist_verified"] = bool(artist.is_verified)
        formatted["is_member"] = bool(
            current_user and db.query(CommunityMember).filter(
                CommunityMember.community_id == comm.id,
                CommunityMember.user_id == current_user.id
            ).first()
        )
        results.append(formatted)
    return results
