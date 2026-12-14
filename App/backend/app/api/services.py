from typing import List, Optional
from datetime import datetime
import random
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User, UserRole, KYCStatus
from app.models.notification import ArtistNotification, FanNotification
from app.models.transaction import Transaction, TransactionType, PaymentMethod, TransactionStatus
from app.models.wallet import ArtistWallet
from app.config import settings
from app.models.service_request import (
    ServiceRequest,
    ServiceRequestMessage,
    ServiceRequestStatus,
)
from app.schemas.service_request import (
    ServiceRequestCreate,
    ServiceRequestRespond,
    ServiceRequestMessageCreate,
    ServiceRequestAdminRegulate,
    ServiceDisputeCreate,
    ServiceEscrowPayRequest,
    ServiceDeliverRequest,
    ServiceRequestMessageResponse,
    ServiceRequestResponse,
)
from app.services.audit_service import log_admin_action
from app.api.deps import get_current_user, require_admin

router = APIRouter(prefix="/services", tags=["Services Personnalisés Fan-Créateur de Contenu"])


def _resolve_payment_method(raw: Optional[str]) -> PaymentMethod:
    val = (raw or "orange_money").strip().lower()
    mapping = {
        "orange_money": PaymentMethod.ORANGE_MONEY,
        "wave": PaymentMethod.WAVE,
        "mtn_momo": PaymentMethod.MTN_MOMO,
        "card": PaymentMethod.CARD,
    }
    return mapping.get(val, PaymentMethod.ORANGE_MONEY)


def _user_label(user: Optional[User], fallback: str = "Membre CDAR") -> str:
    if not user:
        return fallback
    if user.role == UserRole.ARTIST and user.stage_name:
        return user.stage_name
    return user.display_name or fallback


def _is_service_locked(req: ServiceRequest) -> bool:
    """Retourne True si le service est finalisé ou plus valide (clôturé/verrouillé)."""
    return bool(
        req.completed_at is not None
        or req.payment_status in ["released", "refunded"]
        or req.status in [
            ServiceRequestStatus.DECLINED,
            ServiceRequestStatus.CANCELLED,
            ServiceRequestStatus.BLOCKED_ADMIN,
        ]
    )


def _format_service_request(db: Session, req: ServiceRequest) -> ServiceRequestResponse:
    fan = db.query(User).filter(User.id == req.fan_id).first()
    artist = db.query(User).filter(User.id == req.artist_id).first()
    msgs = (
        db.query(ServiceRequestMessage)
        .filter(ServiceRequestMessage.service_request_id == req.id)
        .order_by(ServiceRequestMessage.created_at.asc())
        .all()
    )
    formatted_msgs = []
    for m in msgs:
        m_user = db.query(User).filter(User.id == m.sender_id).first()
        formatted_msgs.append(
            ServiceRequestMessageResponse(
                id=m.id,
                service_request_id=m.service_request_id,
                sender_id=m.sender_id,
                sender_name=_user_label(m_user),
                sender_role=m.sender_role,
                sender_avatar=m_user.avatar_url if m_user else None,
                content=m.content,
                proposed_budget_cfa=m.proposed_budget_cfa,
                created_at=m.created_at,
            )
        )

    return ServiceRequestResponse(
        id=req.id,
        reference=req.reference or f"SRV-{req.id[:6]}",
        fan_id=req.fan_id,
        fan_name=_user_label(fan, "Fan CDAR"),
        fan_avatar=fan.avatar_url if fan else None,
        fan_country=fan.country if fan else "CI",
        artist_id=req.artist_id,
        artist_name=_user_label(artist, "Créateur de Contenu CDAR"),
        artist_category=artist.category if artist else None,
        artist_avatar=artist.avatar_url if artist else None,
        artist_verified=bool(artist and artist.is_verified),
        service_type=req.service_type,
        title=req.title,
        description=req.description,
        proposed_budget_cfa=req.proposed_budget_cfa or 0.0,
        event_date=req.event_date,
        event_location=req.event_location,
        terms_conditions=req.terms_conditions,
        status=req.status,
        artist_response_note=req.artist_response_note,
        admin_note=req.admin_note,
        admin_reviewed=bool(req.admin_reviewed),
        payment_status=req.payment_status or "unpaid",
        escrow_amount_cfa=req.escrow_amount_cfa or 0.0,
        delivery_note=req.delivery_note,
        delivery_media_url=req.delivery_media_url,
        delivered_at=req.delivered_at,
        completed_at=req.completed_at,
        responded_at=req.responded_at,
        created_at=req.created_at,
        messages=formatted_msgs,
    )


@router.post("/", response_model=ServiceRequestResponse)
def create_service_request(
    data: ServiceRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permet à un fan de soumettre une proposition de service personnalisé à un créateur de contenu certifié"""
    if data.artist_id == current_user.id:
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas vous adresser une demande à vous-même")

    artist = db.query(User).filter(
        User.id == data.artist_id,
        User.role == UserRole.ARTIST,
        User.kyc_status == KYCStatus.VERIFIED,
    ).first()
    if not artist:
        raise HTTPException(status_code=404, detail="Créateur de Contenu certifié introuvable")

    title = (data.title or "").strip()
    description = (data.description or "").strip()
    if not title or not description:
        raise HTTPException(status_code=400, detail="Le titre et la description du service sont obligatoires")

    if data.proposed_budget_cfa is not None and data.proposed_budget_cfa < 0:
        raise HTTPException(status_code=400, detail="Le budget proposé ne peut pas être négatif")

    ref = f"SRV-{current_user.id[:4]}-{artist.id[:4]}-{datetime.utcnow().strftime('%Y%m%d')}-{random.randint(100, 999)}"
    req = ServiceRequest(
        reference=ref,
        fan_id=current_user.id,
        artist_id=artist.id,
        service_type=(data.service_type or "Dédicace / Service sur-mesure").strip(),
        title=title[:160],
        description=description[:2500],
        proposed_budget_cfa=float(data.proposed_budget_cfa or 0.0),
        event_date=(data.event_date or "").strip() or None,
        event_location=(data.event_location or "").strip() or None,
        terms_conditions=(data.terms_conditions or "").strip() or None,
        status=ServiceRequestStatus.PENDING,
        admin_reviewed=False,
    )
    db.add(req)
    db.flush()

    # Notifie également le créateur de contenu dans son centre de notifications
    fan_label = _user_label(current_user, "Un fan")
    db.add(
        ArtistNotification(
            artist_id=artist.id,
            actor_id=current_user.id,
            post_id=None,
            notif_type="service_request",
            message=f"{fan_label} vous propose un service : « {req.title} »",
            preview_text=f"{req.service_type} • Budget : {int(req.proposed_budget_cfa or 0):,} F CFA".replace(",", " "),
            is_read=False,
        )
    )

    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)


@router.get("/my-requests", response_model=List[ServiceRequestResponse])
def list_my_service_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liste les demandes de services du fan ou reçues par le créateur de contenu"""
    if current_user.role == UserRole.ARTIST:
        rows = (
            db.query(ServiceRequest)
            .filter(ServiceRequest.artist_id == current_user.id)
            .order_by(ServiceRequest.created_at.desc())
            .all()
        )
    else:
        rows = (
            db.query(ServiceRequest)
            .filter(ServiceRequest.fan_id == current_user.id)
            .order_by(ServiceRequest.created_at.desc())
            .all()
        )
    return [_format_service_request(db, r) for r in rows]


@router.post("/{request_id}/respond", response_model=ServiceRequestResponse)
def respond_to_service_request(
    request_id: str,
    data: ServiceRequestRespond,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permet au créateur de contenu d'accepter, refuser ou négocier les conditions du service (ou au fan d'annuler)"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )

    if req.status == ServiceRequestStatus.BLOCKED_ADMIN:
        raise HTTPException(status_code=403, detail="Ce dossier a été suspendu par l'administration")
    if _is_service_locked(req) or req.status == ServiceRequestStatus.ACCEPTED:
        raise HTTPException(
            status_code=400,
            detail="Ce service est déjà accepté, finalisé ou clôturé et est désormais verrouillé"
        )

    if data.status in [ServiceRequestStatus.ACCEPTED, ServiceRequestStatus.DECLINED]:
        if current_user.id != req.artist_id:
            raise HTTPException(status_code=403, detail="Seul le créateur de contenu concerné peut accepter ou refuser ce service")
    elif data.status == ServiceRequestStatus.NEGOTIATING:
        if current_user.id not in [req.artist_id, req.fan_id]:
            raise HTTPException(status_code=403, detail="Accès non autorisé")
    elif data.status == ServiceRequestStatus.CANCELLED:
        if current_user.id != req.fan_id:
            raise HTTPException(status_code=403, detail="Seul le fan demandeur peut annuler sa demande")
    else:
        raise HTTPException(status_code=400, detail="Transition de statut non autorisée")

    req.status = data.status
    req.responded_at = datetime.utcnow()
    if data.proposed_budget_cfa is not None and data.proposed_budget_cfa >= 0:
        req.proposed_budget_cfa = float(data.proposed_budget_cfa)
    if data.terms_conditions is not None and data.terms_conditions.strip():
        req.terms_conditions = data.terms_conditions.strip()

    note = (data.artist_response_note or "").strip()
    if note:
        if current_user.id == req.artist_id:
            req.artist_response_note = note
        sender_role = "artist" if current_user.id == req.artist_id else "fan"
        db.add(
            ServiceRequestMessage(
                service_request_id=req.id,
                sender_id=current_user.id,
                sender_role=sender_role,
                content=note,
                proposed_budget_cfa=data.proposed_budget_cfa,
            )
        )

    # Toute modification majeure ou accord attire l'attention de suivi Admin
    req.admin_reviewed = False

    if current_user.id == req.artist_id:
        artist_user = db.query(User).filter(User.id == req.artist_id).first()
        artist_label = _user_label(artist_user, "Le créateur de contenu")
        status_label = (
            "a accepté" if data.status == ServiceRequestStatus.ACCEPTED
            else "a refusé" if data.status == ServiceRequestStatus.DECLINED
            else "souhaite négocier"
        )
        db.add(
            FanNotification(
                fan_id=req.fan_id,
                actor_id=req.artist_id,
                notif_type="service",
                target_id=req.id,
                message=f"{artist_label} {status_label} votre service « {req.title} »",
                preview_text=note[:200] if note else f"Budget : {int(req.proposed_budget_cfa or 0):,} F CFA".replace(",", " "),
                is_read=False,
            )
        )

    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)


@router.post("/{request_id}/pay-escrow", response_model=ServiceRequestResponse)
def pay_service_escrow(
    request_id: str,
    data: ServiceEscrowPayRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Le fan place le montant convenu en séquestre CDAR après acceptation du créateur de contenu"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )
    if current_user.id != req.fan_id:
        raise HTTPException(status_code=403, detail="Seul le fan demandeur peut régler ce service")
    if req.status != ServiceRequestStatus.ACCEPTED:
        raise HTTPException(status_code=400, detail="Le service doit d'abord être accepté par le créateur de contenu")
    if (req.payment_status or "unpaid") != "unpaid":
        raise HTTPException(status_code=400, detail="Ce service a déjà fait l'objet d'un paiement")
    if (req.proposed_budget_cfa or 0) <= 0:
        raise HTTPException(status_code=400, detail="Le montant convenu doit être supérieur à 0 F CFA")

    req.payment_status = "escrowed"
    req.payment_method = data.payment_method
    req.escrow_amount_cfa = float(req.proposed_budget_cfa)

    fan_label = _user_label(current_user, "Un fan")
    db.add(
        ServiceRequestMessage(
            service_request_id=req.id,
            sender_id=current_user.id,
            sender_role="fan",
            content=f"🔒 Paiement de {int(req.escrow_amount_cfa):,} F CFA sécurisé en séquestre CDAR ({data.payment_method}).".replace(",", " "),
            proposed_budget_cfa=req.escrow_amount_cfa,
        )
    )
    db.add(
        ArtistNotification(
            artist_id=req.artist_id,
            actor_id=current_user.id,
            post_id=None,
            notif_type="service_request",
            message=f"🔒 {fan_label} a déposé {int(req.escrow_amount_cfa):,} F CFA en séquestre pour « {req.title} »".replace(",", " "),
            preview_text="Vous pouvez maintenant réaliser et livrer la prestation.",
            is_read=False,
        )
    )
    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)


@router.post("/{request_id}/deliver", response_model=ServiceRequestResponse)
def deliver_service_request(
    request_id: str,
    data: ServiceDeliverRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Le créateur de contenu livre sa prestation (note et/ou fichier/lien vidéo ou audio)"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )
    if current_user.id != req.artist_id:
        raise HTTPException(status_code=403, detail="Seul le créateur de contenu concerné peut livrer cette prestation")
    if _is_service_locked(req):
        raise HTTPException(status_code=400, detail="Ce service est déjà finalisé ou clôturé")
    if req.payment_status == "disputed":
        raise HTTPException(status_code=400, detail="Livraison bloquée pendant un litige en cours")
    if req.status != ServiceRequestStatus.ACCEPTED:
        raise HTTPException(status_code=400, detail="Le service doit être au statut accepté pour être livré")

    clean_note = (data.delivery_note or "").strip()
    clean_media = (data.delivery_media_url or "").strip() or None
    if not clean_note and not clean_media:
        raise HTTPException(status_code=400, detail="Ajoutez un message de livraison ou un fichier média")

    req.delivery_note = clean_note or "Prestation livrée par le créateur de contenu."
    if clean_media:
        req.delivery_media_url = clean_media
    req.delivered_at = datetime.utcnow()

    artist_label = _user_label(current_user, "Le créateur de contenu")
    db.add(
        ServiceRequestMessage(
            service_request_id=req.id,
            sender_id=current_user.id,
            sender_role="artist",
            content=f"📦 Prestation livrée : {req.delivery_note}",
        )
    )
    db.add(
        FanNotification(
            fan_id=req.fan_id,
            actor_id=req.artist_id,
            notif_type="service",
            target_id=req.id,
            message=f"📦 {artist_label} a livré votre service « {req.title} » !",
            preview_text=req.delivery_note[:200],
            is_read=False,
        )
    )
    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)


@router.post("/{request_id}/confirm-delivery", response_model=ServiceRequestResponse)
def confirm_service_delivery(
    request_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Le fan confirme la réception de la prestation et libère les 80% du séquestre vers le portefeuille créateur de contenu"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )
    if current_user.id != req.fan_id:
        raise HTTPException(status_code=403, detail="Seul le fan demandeur peut confirmer la livraison")
    if not req.delivered_at:
        raise HTTPException(status_code=400, detail="Le créateur de contenu n'a pas encore livré cette prestation")
    if req.payment_status == "released":
        return _format_service_request(db, req)

    if req.payment_status == "escrowed" and (req.escrow_amount_cfa or 0) > 0:
        gross = float(req.escrow_amount_cfa)
        commission = gross * (settings.PLATFORM_COMMISSION_PERCENT / 100.0)
        net_artist = gross - commission

        txn = Transaction(
            reference=f"TXN-SRV-{datetime.utcnow().strftime('%Y%m')}-{random.randint(10000, 99999)}",
            fan_id=req.fan_id,
            artist_id=req.artist_id,
            transaction_type=TransactionType.PPV_PURCHASE,
            payment_method=_resolve_payment_method(req.payment_method),
            gross_amount_cfa=gross,
            platform_commission_cfa=commission,
            net_artist_cfa=net_artist,
            status=TransactionStatus.SUCCESSFUL,
            provider="escrow_mobile_money",
            meta_info=f"service:{req.id}",
        )
        db.add(txn)

        wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == req.artist_id).first()
        if not wallet:
            wallet = ArtistWallet(
                artist_id=req.artist_id,
                total_earned_cfa=net_artist,
                total_withdrawn_cfa=0.0,
                available_balance_cfa=net_artist,
            )
            db.add(wallet)
        else:
            wallet.total_earned_cfa += net_artist
            wallet.available_balance_cfa += net_artist
            wallet.updated_at = datetime.utcnow()

        req.payment_status = "released"
        fan_label = _user_label(current_user, "Le fan")
        db.add(
            ArtistNotification(
                artist_id=req.artist_id,
                actor_id=req.fan_id,
                post_id=None,
                notif_type="service_request",
                message=f"✅ {fan_label} a validé la livraison de « {req.title} » (+{int(net_artist):,} F CFA)".replace(",", " "),
                preview_text="Votre portefeuille a été crédité (80% net).",
                is_read=False,
            )
        )

    req.completed_at = datetime.utcnow()
    db.add(
        ServiceRequestMessage(
            service_request_id=req.id,
            sender_id=current_user.id,
            sender_role="fan",
            content="✅ Réception confirmée par le fan. Prestation finalisée !",
        )
    )
    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)


@router.post("/{request_id}/messages", response_model=ServiceRequestMessageResponse)
def send_service_message(
    request_id: str,
    data: ServiceRequestMessageCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Échanger sur les modalités et tarifs d'un service entre Fan, Créateur de Contenu ou Modérateur Admin"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )

    is_admin = current_user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]
    if current_user.id not in [req.fan_id, req.artist_id] and not is_admin:
        raise HTTPException(status_code=403, detail="Accès refusé à cette discussion")

    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou plus valide : les échanges sont verrouillés"
        )

    clean_content = (data.content or "").strip()
    if not clean_content:
        raise HTTPException(status_code=400, detail="Le message ne peut pas être vide")

    if is_admin:
        sender_role = "admin"
    elif current_user.id == req.artist_id:
        sender_role = "artist"
    else:
        sender_role = "fan"

    if data.proposed_budget_cfa is not None:
        if req.status == ServiceRequestStatus.ACCEPTED or (req.payment_status or "unpaid") != "unpaid":
            raise HTTPException(
                status_code=400,
                detail="Le tarif est verrouillé après acceptation du service ou mise en séquestre"
            )
        if data.proposed_budget_cfa >= 0 and not is_admin:
            req.proposed_budget_cfa = float(data.proposed_budget_cfa)

    if req.status == ServiceRequestStatus.PENDING and sender_role == "artist":
        req.status = ServiceRequestStatus.NEGOTIATING

    msg = ServiceRequestMessage(
        service_request_id=req.id,
        sender_id=current_user.id,
        sender_role=sender_role,
        content=clean_content[:2000],
        proposed_budget_cfa=data.proposed_budget_cfa,
    )
    db.add(msg)

    if sender_role == "fan":
        fan_label = _user_label(current_user, "Un fan")
        db.add(
            ArtistNotification(
                artist_id=req.artist_id,
                actor_id=current_user.id,
                post_id=None,
                notif_type="service_request",
                message=f"{fan_label} a répondu sur le service « {req.title} »",
                preview_text=clean_content[:200],
                is_read=False,
            )
        )

    db.commit()
    db.refresh(msg)
    return ServiceRequestMessageResponse(
        id=msg.id,
        service_request_id=msg.service_request_id,
        sender_id=msg.sender_id,
        sender_name=_user_label(current_user),
        sender_role=msg.sender_role,
        sender_avatar=current_user.avatar_url,
        content=msg.content,
        proposed_budget_cfa=msg.proposed_budget_cfa,
        created_at=msg.created_at,
    )


@router.post("/{request_id}/dispute", response_model=ServiceRequestResponse)
def dispute_service_request(
    request_id: str,
    data: ServiceDisputeCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permet au fan ou au créateur de contenu d'ouvrir un litige sur un service dont les fonds sont en séquestre"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )
    if current_user.id not in [req.fan_id, req.artist_id]:
        raise HTTPException(status_code=403, detail="Seuls le fan et le créateur de contenu concernés peuvent ouvrir un litige")
    if req.payment_status != "escrowed":
        raise HTTPException(
            status_code=400,
            detail="Un litige ne peut être ouvert que lorsque le montant est actuellement en séquestre"
        )

    reason_clean = (data.reason or "").strip()
    if len(reason_clean) < 5:
        raise HTTPException(status_code=400, detail="Veuillez préciser un motif de litige (5 caractères minimum)")

    sender_role = "fan" if current_user.id == req.fan_id else "artist"
    req.payment_status = "disputed"
    req.dispute_reason = reason_clean[:1000]
    req.disputed_at = datetime.utcnow()

    db.add(
        ServiceRequestMessage(
            service_request_id=req.id,
            sender_id=current_user.id,
            sender_role=sender_role,
            content=f"⚠️ Litige ouvert ({sender_role}) : {req.dispute_reason}",
        )
    )

    actor_label = _user_label(current_user, "Un membre")
    if sender_role == "fan":
        db.add(
            ArtistNotification(
                artist_id=req.artist_id,
                actor_id=current_user.id,
                post_id=None,
                notif_type="service_request",
                message=f"⚠️ {actor_label} a ouvert un litige sur « {req.title} »",
                preview_text=req.dispute_reason[:200],
                is_read=False,
            )
        )
    else:
        db.add(
            FanNotification(
                fan_id=req.fan_id,
                artist_id=req.artist_id,
                notif_type="service_update",
                target_id=req.id,
                message=f"⚠️ {actor_label} a signalé un litige sur « {req.title} »",
                preview_text=req.dispute_reason[:200],
                is_read=False,
            )
        )

    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)


@router.get("/admin/all")
def get_all_service_requests_admin(
    status: Optional[str] = None,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Supervision Admin : liste toutes les propositions de services Fan-Créateur de Contenu et les alertes non vérifiées"""
    all_rows = db.query(ServiceRequest).order_by(ServiceRequest.created_at.desc()).all()
    unreviewed_count = sum(1 for r in all_rows if not r.admin_reviewed)
    pending_count = sum(1 for r in all_rows if r.status in [ServiceRequestStatus.PENDING, ServiceRequestStatus.NEGOTIATING])
    accepted_count = sum(1 for r in all_rows if r.status == ServiceRequestStatus.ACCEPTED)
    blocked_count = sum(1 for r in all_rows if r.status == ServiceRequestStatus.BLOCKED_ADMIN)

    filtered = all_rows
    if status and status != "all":
        if status == "unreviewed":
            filtered = [r for r in all_rows if not r.admin_reviewed]
        else:
            filtered = [
                r for r in all_rows
                if (r.status.value if hasattr(r.status, "value") else str(r.status)) == status
            ]

    return {
        "total_count": len(all_rows),
        "unreviewed_count": unreviewed_count,
        "pending_count": pending_count,
        "accepted_count": accepted_count,
        "blocked_count": blocked_count,
        "items": [_format_service_request(db, r) for r in filtered],
    }


@router.post("/admin/{request_id}/regulate", response_model=ServiceRequestResponse)
def regulate_service_request_admin(
    request_id: str,
    data: ServiceRequestAdminRegulate,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Permet à l'administrateur de valider la conformité, avertir, bloquer ou arbitrer un séquestre/litige"""
    req = db.query(ServiceRequest).filter(ServiceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Demande de service introuvable")
    if _is_service_locked(req):
        raise HTTPException(
            status_code=400,
            detail="Ce service est finalisé ou clôturé : aucune action de régulation n'est plus autorisée"
        )

    action = (data.action or "").strip().lower()
    note = (data.admin_note or "").strip()
    req.admin_reviewed = True

    if action == "approve_compliance":
        req.admin_note = note or "Conforme aux conditions générales CDAR (validé par l'administration)."
    elif action == "warn":
        req.admin_note = note or "Avertissement réglementaire émis par l'administration CDAR."
    elif action == "block":
        req.status = ServiceRequestStatus.BLOCKED_ADMIN
        if req.payment_status in ["escrowed", "disputed"]:
            req.payment_status = "refunded"
        req.admin_note = note or "Prestation suspendue par l'administration pour non-conformité."
    elif action == "force_release":
        if req.payment_status not in ["escrowed", "disputed"] or (req.escrow_amount_cfa or 0) <= 0:
            raise HTTPException(
                status_code=400,
                detail="La libération forcée requiert des fonds actuellement en séquestre ou en litige"
            )
        gross = float(req.escrow_amount_cfa)
        commission = gross * (settings.PLATFORM_COMMISSION_PERCENT / 100.0)
        net_artist = gross - commission

        txn = Transaction(
            reference=f"TXN-ARB-{datetime.utcnow().strftime('%Y%m')}-{random.randint(10000, 99999)}",
            fan_id=req.fan_id,
            artist_id=req.artist_id,
            transaction_type=TransactionType.PPV_PURCHASE,
            payment_method=_resolve_payment_method(req.payment_method),
            gross_amount_cfa=gross,
            platform_commission_cfa=commission,
            net_artist_cfa=net_artist,
            status=TransactionStatus.SUCCESSFUL,
            provider="admin_arbitration_release",
            meta_info=f"service:{req.id}",
        )
        db.add(txn)

        wallet = db.query(ArtistWallet).filter(ArtistWallet.artist_id == req.artist_id).first()
        if not wallet:
            wallet = ArtistWallet(
                artist_id=req.artist_id,
                total_earned_cfa=net_artist,
                total_withdrawn_cfa=0.0,
                available_balance_cfa=net_artist,
            )
            db.add(wallet)
        else:
            wallet.total_earned_cfa += net_artist
            wallet.available_balance_cfa += net_artist
            wallet.updated_at = datetime.utcnow()

        req.payment_status = "released"
        req.status = ServiceRequestStatus.ACCEPTED
        req.completed_at = datetime.utcnow()
        req.admin_note = note or "Arbitrage Admin : séquestre libéré en faveur du créateur de contenu."
        db.add(
            ArtistNotification(
                artist_id=req.artist_id,
                actor_id=current_admin.id,
                post_id=None,
                notif_type="service_request",
                message=f"⚖️ Arbitrage CDAR : séquestre libéré pour « {req.title} » (+{int(net_artist):,} F CFA)".replace(",", " "),
                preview_text=req.admin_note[:200],
                is_read=False,
            )
        )
    elif action == "force_refund":
        if req.payment_status not in ["escrowed", "disputed"]:
            raise HTTPException(
                status_code=400,
                detail="Le remboursement forcé requiert un séquestre ou un litige actif"
            )
        req.payment_status = "refunded"
        req.status = ServiceRequestStatus.CANCELLED
        req.admin_note = note or "Arbitrage Admin : remboursement intégral accordé au fan."
        db.add(
            FanNotification(
                fan_id=req.fan_id,
                artist_id=req.artist_id,
                notif_type="service_update",
                target_id=req.id,
                message=f"⚖️ Arbitrage CDAR : remboursement validé pour « {req.title} »",
                preview_text=req.admin_note[:200],
                is_read=False,
            )
        )
    else:
        raise HTTPException(status_code=400, detail="Action administrative invalide")

    if note or action in ["force_release", "force_refund", "block"]:
        db.add(
            ServiceRequestMessage(
                service_request_id=req.id,
                sender_id=current_admin.id,
                sender_role="admin",
                content=f"[Régulation Admin] {req.admin_note}",
            )
        )

    log_admin_action(
        db,
        admin_id=current_admin.id,
        action=f"service_{action}",
        target_type="service",
        target_id=req.id,
        reason=req.admin_note,
    )

    db.commit()
    db.refresh(req)
    return _format_service_request(db, req)
