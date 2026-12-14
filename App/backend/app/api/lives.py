import random
import uuid
import json
from datetime import datetime, timedelta
from typing import List, Optional, Dict
from fastapi import APIRouter, Depends, HTTPException, status, WebSocket, WebSocketDisconnect, Body, Query
from sqlalchemy.orm import Session

from app.database import get_db, SessionLocal
from app.models.user import User, UserSession, UserRole, KYCStatus
from app.models.live import (
    LiveStream, LiveTicket, LiveChatMessage, LiveModerator, LiveParticipantSanction,
    LivePoll, LivePollVote, LiveAccessType, LiveStatus
)
from app.models.community import ArtistCommunity, CommunityMember
from app.models.subscription import UserSubscription, SubscriptionStatus, SubscriptionTier
from app.models.transaction import Transaction, TransactionType, PaymentMethod, TransactionStatus
from app.models.wallet import ArtistWallet
from app.schemas.live import (
    LiveCreate, LiveStopRequest, LiveResponse, LiveChatMessageCreate,
    LiveChatMessageResponse, LiveTipCreate, LiveTicketPurchaseRequest,
    LiveModeratorAssignRequest, LiveUserModerateRequest,
    LivePinRequest, LiveSlowModeRequest, LivePollCreateRequest, LivePollVoteRequest
)
from app.api.deps import get_current_user, require_artist
from app.services.auth_service import decode_access_token
from app.services.mock_payment_gateway import get_payment_gateway
from app.services.notifications import notify_artist_fans
from app.services.moderation import (
    get_live_moderator_role, is_live_moderator_for_artist, get_active_live_sanction, is_platform_moderator
)

router = APIRouter(prefix="/lives", tags=["Lives & Événements en Direct"])


class _LiveRoomState:
    def __init__(self):
        self.broadcaster_ws: Optional[WebSocket] = None
        self.broadcaster_user_id: Optional[str] = None
        self.viewers: Dict[str, WebSocket] = {}
        self.viewer_users: Dict[str, str] = {}


_LIVE_ROOMS: Dict[str, _LiveRoomState] = {}


def _get_room(live_id: str) -> _LiveRoomState:
    if live_id not in _LIVE_ROOMS:
        _LIVE_ROOMS[live_id] = _LiveRoomState()
    return _LIVE_ROOMS[live_id]


async def _broadcast_room_event(live_id: str, payload: dict):
    room = _LIVE_ROOMS.get(live_id)
    if not room:
        return
    serialized = json.dumps(payload)
    if room.broadcaster_ws is not None:
        try:
            await room.broadcaster_ws.send_text(serialized)
        except Exception:
            pass
    for vid, vws in list(room.viewers.items()):
        try:
            await vws.send_text(serialized)
        except Exception:
            room.viewers.pop(vid, None)
            room.viewer_users.pop(vid, None)


async def _disconnect_banned_viewer(live_id: str, target_user_id: str, reason: Optional[str] = None):
    room = _LIVE_ROOMS.get(live_id)
    if not room:
        return
    for vid, uid in list(room.viewer_users.items()):
        if uid == target_user_id:
            ws = room.viewers.pop(vid, None)
            room.viewer_users.pop(vid, None)
            if ws is not None:
                try:
                    await ws.send_text(json.dumps({
                        "type": "user_moderated",
                        "target_user_id": target_user_id,
                        "action": "ban",
                        "reason": reason or "Exclu du live par la modération",
                    }))
                    await ws.close(code=4403)
                except Exception:
                    pass


def _is_room_broadcasting(live_id: str) -> bool:
    room = _LIVE_ROOMS.get(live_id)
    return bool(room and room.broadcaster_ws is not None)


def _generate_live_ref(artist_id: str) -> str:
    date_str = datetime.utcnow().strftime("%Y%m%d")
    rand_num = random.randint(100, 999)
    return f"LIVE-{artist_id[:4]}-{date_str}-{rand_num}"


def _user_has_live_access(live: LiveStream, user: Optional[User], db: Session) -> bool:
    if not user:
        return live.access_type == LiveAccessType.FREE
    if user.id == live.artist_id or user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]:
        return True
    if get_active_live_sanction(db, live.id, user.id, "ban"):
        return False
    if is_live_moderator_for_artist(db, live, user):
        return True
    if live.access_type == LiveAccessType.FREE:
        return True

    # 1. Vérifier si l'utilisateur a acheté un ticket PPV
    ticket = db.query(LiveTicket).filter(
        LiveTicket.live_id == live.id,
        LiveTicket.fan_id == user.id
    ).first()
    if ticket:
        return True

    # 2. Vérifier les abonnements actifs
    active_sub = db.query(UserSubscription).filter(
        UserSubscription.fan_id == user.id,
        UserSubscription.artist_id == live.artist_id,
        UserSubscription.status == SubscriptionStatus.ACTIVE,
        UserSubscription.end_date > datetime.utcnow()
    ).first()

    if active_sub:
        # Super Fan a accès à tous les lives
        if active_sub.tier == SubscriptionTier.SUPER_FAN:
            return True
        # Si le live est pour abonnés VIP
        if live.access_type == LiveAccessType.SUBSCRIBERS:
            if live.min_tier == "simple":
                return True
            if live.min_tier in ["vip", "super_fan"] and active_sub.tier in [SubscriptionTier.VIP, SubscriptionTier.SUPER_FAN]:
                return True

    return False


def _build_live_response(live: LiveStream, current_user: Optional[User], db: Session, hide_restricted_urls: bool = False) -> LiveResponse:
    resp = LiveResponse.model_validate(live)
    resp.artist_name = live.artist.stage_name if live.artist else "Créateur de Contenu"
    resp.artist_avatar = live.artist.avatar_url if live.artist else None
    resp.artist_verified = bool(live.artist and live.artist.is_verified)
    resp.has_access = _user_has_live_access(live, current_user, db)
    resp.is_artist = bool(current_user and current_user.id == live.artist_id)
    resp.is_moderator = bool(current_user and is_live_moderator_for_artist(db, live, current_user))
    ban_sanction = get_active_live_sanction(db, live.id, current_user.id, "ban") if current_user else None
    mute_sanction = get_active_live_sanction(db, live.id, current_user.id, "mute") if current_user else None
    resp.is_banned = bool(ban_sanction)
    resp.muted_until = mute_sanction.expires_at if mute_sanction else None
    resp.slow_mode_seconds = live.slow_mode_seconds or 0
    resp.pinned_message_text = live.pinned_message_text
    resp.is_broadcasting = _is_room_broadcasting(live.id)
    if hide_restricted_urls and not resp.has_access:
        resp.stream_url = None
        resp.replay_url = None
    return resp


@router.post("", response_model=LiveResponse)
def create_live(
    data: LiveCreate,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Programmer ou créer un live (Créateur de Contenu vérifié)"""
    live = LiveStream(
        reference=_generate_live_ref(current_artist.id),
        artist_id=current_artist.id,
        title=data.title,
        description=data.description,
        access_type=data.access_type,
        ticket_price_cfa=data.ticket_price_cfa if data.access_type == LiveAccessType.PPV_TICKET else 0.0,
        min_tier=data.min_tier,
        status=LiveStatus.SCHEDULED,
        stream_url=data.stream_url,
        current_viewers=0,
        total_tips_cfa=0.0
    )
    db.add(live)
    db.commit()
    db.refresh(live)

    res = LiveResponse.model_validate(live)
    res.artist_name = current_artist.stage_name or current_artist.display_name
    res.artist_verified = bool(current_artist.is_verified)
    res.has_access = True
    res.is_artist = True
    return res


@router.post("/{live_id}/start", response_model=LiveResponse)
def start_live(
    live_id: str,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Lancer la diffusion en direct"""
    live = db.query(LiveStream).filter(
        LiveStream.id == live_id,
        LiveStream.artist_id == current_artist.id
    ).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    live.status = LiveStatus.LIVE
    live.started_at = datetime.utcnow()
    live.current_viewers = 0

    # Message de bienvenue automatique dans le tchat
    bot_msg = LiveChatMessage(
        live_id=live.id,
        user_id=current_artist.id,
        user_name=current_artist.stage_name or "Créateur de Contenu",
        user_role="artist",
        badge="artist",
        message="🔥 Le Live commence maintenant ! Bienvenue à tous, posez vos questions dans le chat."
    )
    db.add(bot_msg)
    artist_label = current_artist.stage_name or current_artist.display_name or "Un créateur de contenu"
    notify_artist_fans(
        db,
        artist=current_artist,
        notif_type="live",
        target_id=live.id,
        message=f"🔴 {artist_label} est en DIRECT maintenant : « {live.title} »",
        preview_text=live.description or "Rejoignez le live en plein écran sur CDAR !",
    )
    db.commit()
    db.refresh(live)

    res = LiveResponse.model_validate(live)
    res.artist_name = current_artist.stage_name
    res.artist_verified = bool(current_artist.is_verified)
    res.has_access = True
    res.is_artist = True
    return res


@router.post("/{live_id}/stop", response_model=LiveResponse)
def stop_live(
    live_id: str,
    data: Optional[LiveStopRequest] = Body(default=None),
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Arrêter le live et enregistrer le replay réel si capturé"""
    live = db.query(LiveStream).filter(
        LiveStream.id == live_id,
        LiveStream.artist_id == current_artist.id
    ).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    live.status = LiveStatus.ENDED
    live.ended_at = datetime.utcnow()
    if data and data.replay_url:
        live.replay_url = data.replay_url
    else:
        live.replay_url = None
    live.replay_expires_at = datetime.utcnow() + timedelta(hours=48)
    live.current_viewers = 0

    end_msg = LiveChatMessage(
        live_id=live.id,
        user_id=current_artist.id,
        user_name="Système CDAR",
        user_role="moderator",
        badge="system",
        message="🏁 Le live est terminé."
    )
    db.add(end_msg)
    db.commit()
    db.refresh(live)

    res = LiveResponse.model_validate(live)
    res.artist_name = current_artist.stage_name
    res.artist_verified = bool(current_artist.is_verified)
    res.has_access = True
    res.is_artist = True
    res.is_broadcasting = False
    return res


@router.get("/active", response_model=List[LiveResponse])
def get_active_lives(
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Lister les lives en direct, programmés ou en replay valide (< 48h)"""
    now = datetime.utcnow()
    query = db.query(LiveStream).join(User, LiveStream.artist_id == User.id).filter(
        (LiveStream.status == LiveStatus.LIVE) |
        (LiveStream.status == LiveStatus.SCHEDULED) |
        ((LiveStream.status == LiveStatus.ENDED) & (LiveStream.replay_expires_at > now))
    )
    is_admin = current_user and current_user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]
    if not is_admin:
        query = query.filter(
            (User.kyc_status == KYCStatus.VERIFIED) | (LiveStream.artist_id == current_user.id)
        )
    lives = query.order_by(LiveStream.created_at.desc()).all()

    result = [_build_live_response(l, current_user, db) for l in lives]
    return result


@router.get("/{live_id}", response_model=LiveResponse)
def get_live_detail(
    live_id: str,
    current_user: Optional[User] = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Consulter un live avec vérification des droits d'accès"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    return _build_live_response(live, current_user, db, hide_restricted_urls=True)


@router.post("/{live_id}/join", response_model=LiveResponse)
def join_live_stream(
    live_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Enregistre l'entrée d'un spectateur dans un live et renvoie le détail complet"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    if current_user.id != live.artist_id and not get_active_live_sanction(db, live.id, current_user.id, "ban"):
        live.current_viewers = (live.current_viewers or 0) + 1
        db.commit()
        db.refresh(live)

    return _build_live_response(live, current_user, db, hide_restricted_urls=True)


@router.websocket("/{live_id}/ws")
async def live_webrtc_signaling(websocket: WebSocket, live_id: str):
    """Signalisation WebRTC temps réel entre le créateur de contenu diffuseur et les fans spectateurs"""
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=4401)
        return

    payload = decode_access_token(token)
    user_id = payload.get("sub") if payload else None
    sid = payload.get("sid") if payload else None
    if not user_id or not sid:
        await websocket.close(code=4401)
        return

    db = SessionLocal()
    try:
        now = datetime.utcnow()
        session = db.query(UserSession).filter(
            UserSession.id == sid,
            UserSession.user_id == user_id,
            UserSession.is_active == True,
            UserSession.expires_at > now
        ).first()
        user = db.query(User).filter(User.id == user_id, User.is_active == True).first() if session else None
        live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
        if not session or not user:
            await websocket.close(code=4401)
            return
        if not live:
            await websocket.close(code=4404)
            return

        is_broadcaster = user.id == live.artist_id
        if not is_broadcaster and not _user_has_live_access(live, user, db):
            await websocket.close(code=4403)
            return
    finally:
        db.close()

    await websocket.accept()
    room = _get_room(live_id)
    peer_id = f"{user_id}-{uuid.uuid4().hex[:6]}"

    if is_broadcaster:
        room.broadcaster_ws = websocket
        room.broadcaster_user_id = user_id
        # Indique à tous les spectateurs déjà en salle que le flux créateur de contenu est en ligne
        for vid, vws in list(room.viewers.items()):
            try:
                await vws.send_text(json.dumps({"type": "broadcaster_online", "viewer_id": vid}))
            except Exception:
                room.viewers.pop(vid, None)
        # Demande au diffuseur d'envoyer une offre WebRTC à chaque spectateur en attente
        await websocket.send_text(json.dumps({
            "type": "room_ready",
            "viewer_ids": list(room.viewers.keys()),
        }))
    else:
        room.viewers[peer_id] = websocket
        room.viewer_users[peer_id] = user_id
        await websocket.send_text(json.dumps({
            "type": "joined_room",
            "viewer_id": peer_id,
            "broadcaster_online": room.broadcaster_ws is not None,
        }))
        if room.broadcaster_ws is not None:
            try:
                await room.broadcaster_ws.send_text(json.dumps({
                    "type": "viewer_joined",
                    "viewer_id": peer_id,
                }))
            except Exception:
                room.broadcaster_ws = None

    try:
        while True:
            raw = await websocket.receive_text()
            data = json.loads(raw)
            msg_type = data.get("type")

            if is_broadcaster:
                target_id = data.get("target_id")
                if target_id and target_id in room.viewers:
                    try:
                        await room.viewers[target_id].send_text(json.dumps(data))
                    except Exception:
                        room.viewers.pop(target_id, None)
                elif msg_type == "reaction":
                    for vws in list(room.viewers.values()):
                        try:
                            await vws.send_text(json.dumps(data))
                        except Exception:
                            pass
            else:
                if msg_type in ("answer", "ice_candidate"):
                    if room.broadcaster_ws is not None:
                        data["from_id"] = peer_id
                        try:
                            await room.broadcaster_ws.send_text(json.dumps(data))
                        except Exception:
                            room.broadcaster_ws = None
                elif msg_type == "request_offer":
                    if room.broadcaster_ws is not None:
                        try:
                            await room.broadcaster_ws.send_text(json.dumps({
                                "type": "viewer_joined",
                                "viewer_id": peer_id,
                            }))
                        except Exception:
                            room.broadcaster_ws = None
                elif msg_type == "reaction":
                    if room.broadcaster_ws is not None:
                        try:
                            await room.broadcaster_ws.send_text(json.dumps(data))
                        except Exception:
                            pass
                    for vid, vws in list(room.viewers.items()):
                        if vid != peer_id:
                            try:
                                await vws.send_text(json.dumps(data))
                            except Exception:
                                pass
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        if is_broadcaster:
            if room.broadcaster_ws is websocket:
                room.broadcaster_ws = None
                room.broadcaster_user_id = None
                for vws in list(room.viewers.values()):
                    try:
                        await vws.send_text(json.dumps({"type": "broadcaster_offline"}))
                    except Exception:
                        pass
        else:
            room.viewers.pop(peer_id, None)
            room.viewer_users.pop(peer_id, None)
            if room.broadcaster_ws is not None:
                try:
                    await room.broadcaster_ws.send_text(json.dumps({
                        "type": "viewer_left",
                        "viewer_id": peer_id,
                    }))
                except Exception:
                    room.broadcaster_ws = None


@router.post("/{live_id}/leave")
def leave_live_stream(
    live_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Décrémente le compteur de spectateurs lorsqu'un fan quitte le live"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    if current_user.id != live.artist_id and (live.current_viewers or 0) > 0:
        live.current_viewers = max(0, (live.current_viewers or 0) - 1)
        db.commit()
        db.refresh(live)

    return {"status": "left", "current_viewers": live.current_viewers or 0}


@router.post("/{live_id}/ticket")
def purchase_live_ticket(
    live_id: str,
    data: LiveTicketPurchaseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Acheter un ticket pour un Live Payant via Mobile Money"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    if live.access_type != LiveAccessType.PPV_TICKET:
        raise HTTPException(status_code=400, detail="Ce live ne requiert pas de ticket payant")

    if live.artist_id == current_user.id:
        raise HTTPException(status_code=400, detail="Vous êtes le créateur de contenu hôte de ce live")

    # Vérifier si déjà acheté
    existing_ticket = db.query(LiveTicket).filter(
        LiveTicket.live_id == live.id,
        LiveTicket.fan_id == current_user.id
    ).first()
    if existing_ticket:
        return {"status": "already_owned", "message": "Ticket déjà en votre possession"}

    gateway = get_payment_gateway()
    txn = gateway.process_payment(
        db=db,
        fan_id=current_user.id,
        artist_id=live.artist_id,
        transaction_type=TransactionType.LIVE_TICKET,
        payment_method=PaymentMethod(data.payment_method) if data.payment_method in [m.value for m in PaymentMethod] else PaymentMethod.ORANGE_MONEY,
        amount_cfa=live.ticket_price_cfa,
        meta_id=live.id
    )

    ticket = LiveTicket(
        reference=f"TCK-{live.id[:4]}-{current_user.id[:4]}-{datetime.utcnow().strftime('%H%M%S')}",
        live_id=live.id,
        fan_id=current_user.id,
        price_paid_cfa=live.ticket_price_cfa,
        payment_method=data.payment_method
    )
    db.add(ticket)
    db.commit()

    return {
        "status": "success",
        "ticket_reference": ticket.reference,
        "message": "Ticket validé ! Vous pouvez maintenant accéder au Live."
    }


@router.get("/{live_id}/messages", response_model=List[LiveChatMessageResponse])
def get_live_messages(
    live_id: str,
    db: Session = Depends(get_db)
):
    """Récupérer les derniers messages du tchat en direct"""
    msgs = db.query(LiveChatMessage).filter(
        LiveChatMessage.live_id == live_id
    ).order_by(LiveChatMessage.created_at.desc()).limit(60).all()
    results = []
    for m in reversed(msgs):
        item = LiveChatMessageResponse.model_validate(m)
        if m.is_deleted:
            item.message = "[Message supprimé par un modérateur]"
            item.is_deleted = True
        results.append(item)
    return results


@router.post("/{live_id}/messages", response_model=LiveChatMessageResponse)
def send_live_message(
    live_id: str,
    data: LiveChatMessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Envoyer un message ou réaction dans le chat en direct"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    if current_user.id != live.artist_id:
        ban = get_active_live_sanction(db, live.id, current_user.id, "ban")
        if ban:
            raise HTTPException(status_code=403, detail="Vous avez été exclu de ce live par la modération.")
        mute = get_active_live_sanction(db, live.id, current_user.id, "mute")
        if mute:
            remaining = ""
            if mute.expires_at:
                mins = max(1, int((mute.expires_at - datetime.utcnow()).total_seconds() // 60) + 1)
                remaining = f" ({mins} min restante(s))"
            raise HTTPException(status_code=403, detail=f"Vous êtes temporairement réduit au silence dans ce chat{remaining}.")

        comm = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == live.artist_id).first()
        if comm:
            suspended = db.query(CommunityMember).filter(
                CommunityMember.community_id == comm.id,
                CommunityMember.user_id == current_user.id,
                CommunityMember.status == "suspended"
            ).first()
            if suspended:
                raise HTTPException(status_code=403, detail="Votre compte est suspendu de la communauté de ce créateur de contenu.")

    # Déterminer badge de l'utilisateur
    is_mod_or_admin = is_live_moderator_for_artist(db, live, current_user) or is_platform_moderator(current_user)
    badge = None
    if current_user.id == live.artist_id:
        badge = "artist"
    elif is_mod_or_admin:
        badge = "moderator"
    else:
        if (live.slow_mode_seconds or 0) > 0:
            last_msg = (
                db.query(LiveChatMessage)
                .filter(
                    LiveChatMessage.live_id == live.id,
                    LiveChatMessage.user_id == current_user.id,
                    LiveChatMessage.is_tip == False,
                )
                .order_by(LiveChatMessage.created_at.desc())
                .first()
            )
            if last_msg and last_msg.created_at:
                elapsed = (datetime.utcnow() - last_msg.created_at).total_seconds()
                if elapsed < live.slow_mode_seconds:
                    wait_s = max(1, int(live.slow_mode_seconds - elapsed) + 1)
                    raise HTTPException(
                        status_code=429,
                        detail=f"Mode lent activé : patientez encore {wait_s}s avant d'envoyer un message."
                    )

        sub = db.query(UserSubscription).filter(
            UserSubscription.fan_id == current_user.id,
            UserSubscription.artist_id == live.artist_id,
            UserSubscription.status == SubscriptionStatus.ACTIVE,
            UserSubscription.end_date > datetime.utcnow()
        ).first()
        if sub:
            badge = sub.tier.value

    chat_msg = LiveChatMessage(
        live_id=live.id,
        user_id=current_user.id,
        user_name=current_user.display_name or current_user.stage_name or "Fan",
        user_role=current_user.role.value,
        badge=badge,
        message=data.message,
        is_tip=False,
        tip_amount_cfa=0.0
    )
    db.add(chat_msg)
    db.commit()
    db.refresh(chat_msg)
    return chat_msg


@router.post("/{live_id}/tip", response_model=LiveChatMessageResponse)
def send_live_tip(
    live_id: str,
    data: LiveTipCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Envoyer un don / pourboire en direct pendant le live"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    if current_user.id != live.artist_id and get_active_live_sanction(db, live.id, current_user.id, "ban"):
        raise HTTPException(status_code=403, detail="Vous avez été exclu de ce live.")

    if data.amount_cfa < 100:
        raise HTTPException(status_code=400, detail="Montant minimum : 100 F CFA")

    gateway = get_payment_gateway()
    gateway.process_payment(
        db=db,
        fan_id=current_user.id,
        artist_id=live.artist_id,
        transaction_type=TransactionType.TIP,
        payment_method=PaymentMethod(data.payment_method) if data.payment_method in [m.value for m in PaymentMethod] else PaymentMethod.ORANGE_MONEY,
        amount_cfa=data.amount_cfa,
        meta_id=live.id
    )

    live.total_tips_cfa += data.amount_cfa

    donor_name = current_user.display_name or current_user.stage_name or "Fan"
    tip_msg = LiveChatMessage(
        live_id=live.id,
        user_id=current_user.id,
        user_name=donor_name,
        user_role=current_user.role.value,
        badge="donor",
        message=f"🎁 A envoyé un don en direct de {data.amount_cfa:,.0f} F CFA !",
        is_tip=True,
        tip_amount_cfa=data.amount_cfa
    )
    db.add(tip_msg)
    db.commit()
    db.refresh(tip_msg)
    return tip_msg


# =========================================================================
# MODÉRATION & GESTION DES MODÉRATEURS DE LIVE PAR LE CRÉATEUR DE CONTENU
# =========================================================================
@router.get("/{live_id}/moderators")
def get_live_moderation_panel(
    live_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liste des modérateurs du live (directs + hérités de la communauté), candidats et sanctions actives"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    actor_role = get_live_moderator_role(db, live, current_user)
    if not actor_role:
        raise HTTPException(status_code=403, detail="Accès réservé au créateur de contenu et aux modérateurs de ce live")

    # 1. Modérateurs explicitement assignés à ce live
    explicit_rows = (
        db.query(LiveModerator, User)
        .join(User, LiveModerator.user_id == User.id)
        .filter(LiveModerator.live_id == live.id)
        .all()
    )
    moderators_map: Dict[str, dict] = {}
    for lm, u in explicit_rows:
        moderators_map[u.id] = {
            "user_id": u.id,
            "name": u.display_name or u.stage_name or u.email.split("@")[0],
            "avatar_url": u.avatar_url,
            "source": "live",
            "can_remove_direct": True,
            "assigned_at": lm.created_at.isoformat() if lm.created_at else None,
        }

    # 2. Modérateurs hérités de la communauté officielle du créateur de contenu
    community = db.query(ArtistCommunity).filter(
        ArtistCommunity.artist_id == live.artist_id,
        ArtistCommunity.is_active == True
    ).first()
    candidates = []
    if community:
        comm_members = (
            db.query(CommunityMember, User)
            .join(User, CommunityMember.user_id == User.id)
            .filter(CommunityMember.community_id == community.id, CommunityMember.status != "suspended")
            .all()
        )
        for cm, u in comm_members:
            if u.id == live.artist_id:
                continue
            can_mod_live = True if cm.can_moderate_lives is None else bool(cm.can_moderate_lives)
            if cm.role == "moderator" and cm.status == "active" and can_mod_live:
                if u.id in moderators_map:
                    moderators_map[u.id]["source"] = "community+live"
                else:
                    moderators_map[u.id] = {
                        "user_id": u.id,
                        "name": u.display_name or u.stage_name or u.email.split("@")[0],
                        "avatar_url": u.avatar_url,
                        "source": "community",
                        "can_remove_direct": False,
                        "assigned_at": cm.joined_at.isoformat() if cm.joined_at else None,
                    }
            else:
                candidates.append({
                    "user_id": u.id,
                    "name": u.display_name or u.stage_name or u.email.split("@")[0],
                    "avatar_url": u.avatar_url,
                    "role": cm.role,
                })

    # 3. Sanctions actives
    now = datetime.utcnow()
    sanction_rows = (
        db.query(LiveParticipantSanction, User)
        .join(User, LiveParticipantSanction.target_user_id == User.id)
        .filter(
            LiveParticipantSanction.live_id == live.id,
            LiveParticipantSanction.is_active == True
        )
        .order_by(LiveParticipantSanction.created_at.desc())
        .all()
    )
    sanctions = []
    for s, u in sanction_rows:
        if s.expires_at and s.expires_at <= now:
            s.is_active = False
            continue
        sanctions.append({
            "id": s.id,
            "target_user_id": u.id,
            "target_name": u.display_name or u.stage_name or u.email.split("@")[0],
            "action_type": s.action_type,
            "reason": s.reason,
            "expires_at": s.expires_at.isoformat() if s.expires_at else None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })
    db.commit()

    return {
        "moderators": list(moderators_map.values()),
        "candidates": candidates,
        "active_sanctions": sanctions,
    }


@router.post("/{live_id}/moderators")
async def assign_live_moderator(
    live_id: str,
    data: LiveModeratorAssignRequest,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Désigner un utilisateur comme modérateur de ce live (Créateur de Contenu propriétaire uniquement)"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    if live.artist_id != current_artist.id and current_artist.role != UserRole.SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Seul le créateur de contenu propriétaire peut nommer un modérateur")

    if data.user_id == live.artist_id:
        raise HTTPException(status_code=400, detail="Le créateur de contenu est déjà administrateur de son live")

    target = db.query(User).filter(User.id == data.user_id, User.is_active == True).first()
    if not target:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")

    existing = db.query(LiveModerator).filter(
        LiveModerator.live_id == live.id,
        LiveModerator.user_id == target.id
    ).first()
    if not existing:
        db.add(LiveModerator(
            live_id=live.id,
            artist_id=live.artist_id,
            user_id=target.id,
            assigned_by_id=current_artist.id
        ))
        db.commit()

    await _broadcast_room_event(live.id, {
        "type": "moderator_updated",
        "user_id": target.id,
        "is_moderator": True,
    })
    return {"success": True, "user_id": target.id}


@router.delete("/{live_id}/moderators/{user_id}")
async def remove_live_moderator(
    live_id: str,
    user_id: str,
    revoke_community_live: bool = Query(default=False),
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    """Retirer un modérateur d'un live (Créateur de Contenu propriétaire uniquement)"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    if live.artist_id != current_artist.id and current_artist.role != UserRole.SUPER_ADMIN:
        raise HTTPException(status_code=403, detail="Seul le créateur de contenu propriétaire peut révoquer un modérateur")

    db.query(LiveModerator).filter(
        LiveModerator.live_id == live.id,
        LiveModerator.user_id == user_id
    ).delete()

    if revoke_community_live:
        community = db.query(ArtistCommunity).filter(ArtistCommunity.artist_id == live.artist_id).first()
        if community:
            cm = db.query(CommunityMember).filter(
                CommunityMember.community_id == community.id,
                CommunityMember.user_id == user_id
            ).first()
            if cm:
                cm.can_moderate_lives = False

    db.commit()
    still_mod = is_live_moderator_for_artist(db, live, db.query(User).filter(User.id == user_id).first())
    await _broadcast_room_event(live.id, {
        "type": "moderator_updated",
        "user_id": user_id,
        "is_moderator": still_mod,
    })
    return {"success": True, "still_moderator_via_community": still_mod}


@router.delete("/{live_id}/messages/{message_id}")
async def delete_live_message(
    live_id: str,
    message_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Supprimer un message du chat en direct (Créateur de Contenu ou Modérateur du live)"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    actor_role = get_live_moderator_role(db, live, current_user)
    if not actor_role:
        raise HTTPException(status_code=403, detail="Action réservée au créateur de contenu ou aux modérateurs de ce live")

    msg = db.query(LiveChatMessage).filter(
        LiveChatMessage.id == message_id,
        LiveChatMessage.live_id == live.id
    ).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message introuvable")

    if actor_role == "moderator" and msg.user_id == live.artist_id:
        raise HTTPException(status_code=403, detail="Un modérateur ne peut pas supprimer un message du créateur de contenu")

    msg.is_deleted = True
    msg.deleted_by_id = current_user.id
    db.commit()

    await _broadcast_room_event(live.id, {
        "type": "chat_message_deleted",
        "message_id": msg.id,
    })
    return {"success": True, "message_id": msg.id}


@router.post("/{live_id}/moderate-user")
async def moderate_live_participant(
    live_id: str,
    data: LiveUserModerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Appliquer ou lever une sanction (mute temporaire ou exclusion) pendant un live"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")

    actor_role = get_live_moderator_role(db, live, current_user)
    if not actor_role:
        raise HTTPException(status_code=403, detail="Action réservée au créateur de contenu ou aux modérateurs de ce live")

    if data.target_user_id == live.artist_id:
        raise HTTPException(status_code=403, detail="Impossible de sanctionner le créateur de contenu diffuseur")

    target_user = db.query(User).filter(User.id == data.target_user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Utilisateur cible introuvable")

    if actor_role == "moderator" and (is_platform_moderator(target_user) or is_live_moderator_for_artist(db, live, target_user)):
        raise HTTPException(status_code=403, detail="Un modérateur ne peut pas sanctionner un autre modérateur")

    action = (data.action or "").lower()
    if action not in ("mute", "ban", "unmute", "unban"):
        raise HTTPException(status_code=400, detail="Action de modération invalide (mute, ban, unmute, unban)")

    if action in ("unmute", "unban"):
        target_type = "mute" if action == "unmute" else "ban"
        db.query(LiveParticipantSanction).filter(
            LiveParticipantSanction.live_id == live.id,
            LiveParticipantSanction.target_user_id == target_user.id,
            LiveParticipantSanction.action_type == target_type,
            LiveParticipantSanction.is_active == True
        ).update({"is_active": False})
        db.commit()
        await _broadcast_room_event(live.id, {
            "type": "user_moderated",
            "target_user_id": target_user.id,
            "action": action,
        })
        return {"success": True, "action": action, "target_user_id": target_user.id}

    expires_at = None
    if action == "mute":
        mins = max(1, min(int(data.duration_minutes or 5), 1440))
        expires_at = datetime.utcnow() + timedelta(minutes=mins)

    # Désactiver ancienne sanction du même type
    db.query(LiveParticipantSanction).filter(
        LiveParticipantSanction.live_id == live.id,
        LiveParticipantSanction.target_user_id == target_user.id,
        LiveParticipantSanction.action_type == action,
        LiveParticipantSanction.is_active == True
    ).update({"is_active": False})

    sanction = LiveParticipantSanction(
        live_id=live.id,
        artist_id=live.artist_id,
        target_user_id=target_user.id,
        actor_user_id=current_user.id,
        action_type=action,
        reason=data.reason or ("Réduit au silence dans le chat" if action == "mute" else "Exclu du live"),
        expires_at=expires_at,
        is_active=True
    )
    db.add(sanction)
    db.commit()

    await _broadcast_room_event(live.id, {
        "type": "user_moderated",
        "target_user_id": target_user.id,
        "action": action,
        "expires_at": expires_at.isoformat() if expires_at else None,
        "reason": sanction.reason,
    })

    if action == "ban":
        await _disconnect_banned_viewer(live.id, target_user.id, sanction.reason)

    return {
        "success": True,
        "action": action,
        "target_user_id": target_user.id,
        "expires_at": expires_at.isoformat() if expires_at else None,
    }


# =========================================================================
# INTERACTIVITÉ AVANCÉE DU LIVE (ÉPINGLAGE, MODE LENT, SONDAGES ÉCLAIR)
# =========================================================================
@router.post("/{live_id}/pin")
async def pin_live_message(
    live_id: str,
    data: LivePinRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Épingler ou désépingler un message en haut du chat du live (Créateur de Contenu ou Modérateur)"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    if not get_live_moderator_role(db, live, current_user):
        raise HTTPException(status_code=403, detail="Réservé au créateur de contenu ou aux modérateurs de ce live")

    clean_msg = (data.message or "").strip()[:300] or None
    live.pinned_message_text = clean_msg
    db.commit()

    await _broadcast_room_event(live.id, {
        "type": "pinned_message_updated",
        "pinned_message_text": clean_msg,
    })
    return {"success": True, "pinned_message_text": clean_msg}


@router.post("/{live_id}/slow-mode")
async def set_live_slow_mode(
    live_id: str,
    data: LiveSlowModeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Activer ou ajuster le mode lent du chat en direct (0 = désactivé)"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    if not get_live_moderator_role(db, live, current_user):
        raise HTTPException(status_code=403, detail="Réservé au créateur de contenu ou aux modérateurs de ce live")

    secs = max(0, min(int(data.seconds or 0), 120))
    live.slow_mode_seconds = secs
    db.commit()

    await _broadcast_room_event(live.id, {
        "type": "slow_mode_updated",
        "slow_mode_seconds": secs,
    })
    return {"success": True, "slow_mode_seconds": secs}


def _format_live_poll(db: Session, poll: LivePoll, current_user: Optional[User] = None) -> dict:
    try:
        opts = json.loads(poll.options_json)
    except Exception:
        opts = []
    my_vote = None
    if current_user:
        v = db.query(LivePollVote).filter(
            LivePollVote.poll_id == poll.id,
            LivePollVote.user_id == current_user.id
        ).first()
        if v:
            my_vote = v.option_id
    return {
        "id": poll.id,
        "live_id": poll.live_id,
        "question": poll.question,
        "options": opts,
        "is_active": bool(poll.is_active),
        "total_votes": poll.total_votes or 0,
        "my_vote": my_vote,
        "created_at": poll.created_at.isoformat() if poll.created_at else None,
    }


@router.get("/{live_id}/polls")
def get_live_polls(
    live_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    polls = db.query(LivePoll).filter(LivePoll.live_id == live.id).order_by(LivePoll.created_at.desc()).limit(10).all()
    return [_format_live_poll(db, p, current_user) for p in polls]


@router.post("/{live_id}/polls")
async def create_live_poll(
    live_id: str,
    data: LivePollCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Lancer un sondage éclair pendant le live (Créateur de Contenu ou Modérateur)"""
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    if not get_live_moderator_role(db, live, current_user):
        raise HTTPException(status_code=403, detail="Réservé au créateur de contenu ou aux modérateurs de ce live")

    opts = [
        {"id": idx + 1, "text": opt.strip(), "votes": 0}
        for idx, opt in enumerate(data.options)
        if opt and opt.strip()
    ]
    if not data.question.strip() or len(opts) < 2:
        raise HTTPException(status_code=400, detail="Renseignez une question et au moins 2 options")

    # Clôturer les sondages précédents actifs sur ce live
    db.query(LivePoll).filter(LivePoll.live_id == live.id, LivePoll.is_active == True).update({"is_active": False})

    poll = LivePoll(
        live_id=live.id,
        artist_id=live.artist_id,
        question=data.question.strip()[:255],
        options_json=json.dumps(opts),
        is_active=True,
        total_votes=0
    )
    db.add(poll)
    db.commit()
    db.refresh(poll)

    formatted = _format_live_poll(db, poll, current_user)
    await _broadcast_room_event(live.id, {
        "type": "live_poll_updated",
        "poll": formatted,
    })
    return formatted


@router.post("/{live_id}/polls/{poll_id}/vote")
async def vote_live_poll(
    live_id: str,
    poll_id: str,
    data: LivePollVoteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    live = db.query(LiveStream).filter(LiveStream.id == live_id).first()
    if not live:
        raise HTTPException(status_code=404, detail="Live non trouvé")
    poll = db.query(LivePoll).filter(LivePoll.id == poll_id, LivePoll.live_id == live.id).first()
    if not poll or not poll.is_active:
        raise HTTPException(status_code=404, detail="Sondage introuvable ou clôturé")

    existing_vote = db.query(LivePollVote).filter(
        LivePollVote.poll_id == poll.id,
        LivePollVote.user_id == current_user.id
    ).first()
    if existing_vote:
        return _format_live_poll(db, poll, current_user)

    opts = json.loads(poll.options_json)
    found = False
    for opt in opts:
        if opt["id"] == data.option_id:
            opt["votes"] = opt.get("votes", 0) + 1
            found = True
            break
    if not found:
        raise HTTPException(status_code=400, detail="Option invalide")

    poll.options_json = json.dumps(opts)
    poll.total_votes = (poll.total_votes or 0) + 1
    db.add(LivePollVote(poll_id=poll.id, user_id=current_user.id, option_id=data.option_id))
    db.commit()
    db.refresh(poll)

    formatted = _format_live_poll(db, poll, current_user)
    await _broadcast_room_event(live.id, {
        "type": "live_poll_updated",
        "poll": formatted,
    })
    return formatted

