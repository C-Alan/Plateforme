from typing import List
from datetime import datetime
import random
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User, UserRole, KYCStatus
from app.models.post import Post
from app.models.collaboration import (
    CollaborationProposal,
    CollaborationMessage,
    CollaborationStatus,
)
from app.schemas.collaboration import (
    CollaborationCreate,
    CollaborationRespond,
    CollaborationMessageCreate,
    CollaborationMessageResponse,
    CollaborationResponse,
)
from app.api.deps import require_artist

router = APIRouter(prefix="/collaborations", tags=["Collaborations Créateurs de Contenu"])


def _artist_display(user: User) -> str:
    if not user:
        return "Créateur de Contenu CDAR"
    return user.stage_name or user.display_name or "Créateur de Contenu CDAR"


def _format_collaboration(db: Session, collab: CollaborationProposal) -> CollaborationResponse:
    sender = db.query(User).filter(User.id == collab.sender_artist_id).first()
    recipient = db.query(User).filter(User.id == collab.recipient_artist_id).first()
    ref_post = (
        db.query(Post).filter(Post.id == collab.reference_post_id).first()
        if collab.reference_post_id
        else None
    )

    msgs = (
        db.query(CollaborationMessage)
        .filter(CollaborationMessage.collaboration_id == collab.id)
        .order_by(CollaborationMessage.created_at.asc())
        .all()
    )
    formatted_msgs = []
    for m in msgs:
        m_user = db.query(User).filter(User.id == m.sender_id).first()
        formatted_msgs.append(
            CollaborationMessageResponse(
                id=m.id,
                collaboration_id=m.collaboration_id,
                sender_id=m.sender_id,
                sender_name=_artist_display(m_user),
                sender_avatar=m_user.avatar_url if m_user else None,
                content=m.content,
                created_at=m.created_at,
            )
        )

    return CollaborationResponse(
        id=collab.id,
        reference=collab.reference or f"COL-{collab.id[:6]}",
        sender_artist_id=collab.sender_artist_id,
        sender_name=_artist_display(sender),
        sender_category=sender.category if sender else None,
        sender_avatar=sender.avatar_url if sender else None,
        recipient_artist_id=collab.recipient_artist_id,
        recipient_name=_artist_display(recipient),
        recipient_category=recipient.category if recipient else None,
        recipient_avatar=recipient.avatar_url if recipient else None,
        reference_post_id=collab.reference_post_id,
        reference_post_title=ref_post.title if ref_post else None,
        collab_type=collab.collab_type,
        title=collab.title,
        message=collab.message,
        proposed_split=collab.proposed_split,
        status=collab.status,
        response_note=collab.response_note,
        responded_at=collab.responded_at,
        created_at=collab.created_at,
        messages=formatted_msgs,
    )


@router.get("/", response_model=List[CollaborationResponse])
def list_my_collaborations(
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    """Liste les propositions de collaboration envoyées et reçues par le créateur de contenu"""
    collabs = (
        db.query(CollaborationProposal)
        .filter(
            or_(
                CollaborationProposal.sender_artist_id == current_artist.id,
                CollaborationProposal.recipient_artist_id == current_artist.id,
            )
        )
        .order_by(CollaborationProposal.created_at.desc())
        .all()
    )
    return [_format_collaboration(db, c) for c in collabs]


@router.post("/", response_model=CollaborationResponse)
def propose_collaboration(
    data: CollaborationCreate,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    """Permet à un créateur de contenu certifié de proposer une collaboration à un autre créateur de contenu certifié"""
    if data.recipient_artist_id == current_artist.id:
        raise HTTPException(
            status_code=400,
            detail="Vous ne pouvez pas vous envoyer une proposition à vous-même",
        )

    recipient = (
        db.query(User)
        .filter(
            User.id == data.recipient_artist_id,
            User.role == UserRole.ARTIST,
            User.kyc_status == KYCStatus.VERIFIED,
        )
        .first()
    )
    if not recipient:
        raise HTTPException(
            status_code=404,
            detail="Créateur de Contenu destinataire introuvable ou non vérifié",
        )

    title = (data.title or "").strip()
    message = (data.message or "").strip()
    if not title or not message:
        raise HTTPException(
            status_code=400,
            detail="Le titre et le message de proposition sont obligatoires",
        )

    ref = f"COL-{current_artist.id[:4]}-{recipient.id[:4]}-{datetime.utcnow().strftime('%Y%m%d')}-{random.randint(100, 999)}"
    collab = CollaborationProposal(
        reference=ref,
        sender_artist_id=current_artist.id,
        recipient_artist_id=recipient.id,
        reference_post_id=data.reference_post_id or None,
        collab_type=(data.collab_type or "Featuring / Duo").strip(),
        title=title[:160],
        message=message[:2000],
        proposed_split=(data.proposed_split or "").strip() or None,
        status=CollaborationStatus.PENDING,
    )
    db.add(collab)
    db.commit()
    db.refresh(collab)
    return _format_collaboration(db, collab)


@router.post("/{collab_id}/respond", response_model=CollaborationResponse)
def respond_collaboration(
    collab_id: str,
    data: CollaborationRespond,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    """Accepter, décliner (destinataire) ou annuler (expéditeur) une proposition de collaboration"""
    collab = db.query(CollaborationProposal).filter(CollaborationProposal.id == collab_id).first()
    if not collab:
        raise HTTPException(status_code=404, detail="Proposition de collaboration introuvable")

    if data.status in [CollaborationStatus.ACCEPTED, CollaborationStatus.DECLINED]:
        if collab.recipient_artist_id != current_artist.id:
            raise HTTPException(
                status_code=403,
                detail="Seul le créateur de contenu destinataire peut accepter ou décliner cette proposition",
            )
    elif data.status == CollaborationStatus.CANCELLED:
        if collab.sender_artist_id != current_artist.id:
            raise HTTPException(
                status_code=403,
                detail="Seul l'initiateur peut annuler sa proposition",
            )
    else:
        raise HTTPException(status_code=400, detail="Statut de réponse invalide")

    collab.status = data.status
    collab.responded_at = datetime.utcnow()
    clean_note = (data.response_note or "").strip()
    if clean_note:
        collab.response_note = clean_note
        db.add(
            CollaborationMessage(
                collaboration_id=collab.id,
                sender_id=current_artist.id,
                content=clean_note,
            )
        )

    db.commit()
    db.refresh(collab)
    return _format_collaboration(db, collab)


@router.post("/{collab_id}/messages", response_model=CollaborationMessageResponse)
def send_collaboration_message(
    collab_id: str,
    data: CollaborationMessageCreate,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db),
):
    """Échanger des messages dans le cadre d'une collaboration entre deux créateurs de contenu"""
    collab = db.query(CollaborationProposal).filter(CollaborationProposal.id == collab_id).first()
    if not collab:
        raise HTTPException(status_code=404, detail="Collaboration introuvable")

    if current_artist.id not in [collab.sender_artist_id, collab.recipient_artist_id]:
        raise HTTPException(status_code=403, detail="Accès refusé à cette collaboration")

    clean_content = (data.content or "").strip()
    if not clean_content:
        raise HTTPException(status_code=400, detail="Le message ne peut pas être vide")

    msg = CollaborationMessage(
        collaboration_id=collab.id,
        sender_id=current_artist.id,
        content=clean_content[:2000],
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)

    return CollaborationMessageResponse(
        id=msg.id,
        collaboration_id=msg.collaboration_id,
        sender_id=msg.sender_id,
        sender_name=_artist_display(current_artist),
        sender_avatar=current_artist.avatar_url,
        content=msg.content,
        created_at=msg.created_at,
    )
