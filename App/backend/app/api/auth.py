from datetime import datetime, timedelta
from typing import Optional
import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.user import User, UserSession, UserRole, KYCStatus
from app.models.subscription import SubscriptionTierConfig, SubscriptionTier
from app.models.wallet import ArtistWallet
from app.schemas.user import (
    UserRegisterFan, UserRegisterArtist, UserLogin, TokenResponse,
    UserProfileResponse, UserProfileUpdate, FanBecomeArtistRequest
)
from app.services.auth_service import get_password_hash, verify_password, create_access_token, decode_access_token
from app.services.subscription_pricing import resolve_multi_period_fields
from app.api.deps import get_current_user, oauth2_scheme

router = APIRouter(prefix="/auth", tags=["Authentification & Profils"])


def _issue_session_and_token(
    db: Session,
    user: User,
    request: Optional[Request] = None,
    replace_oldest: bool = False
):
    """
    Crée une session active en base et un JWT lié à son `sid`.
    Applique strictement la limite maximale de connexions simultanées (MAX_CONCURRENT_SESSIONS = 2).
    """
    now = datetime.utcnow()
    max_sessions = settings.MAX_CONCURRENT_SESSIONS

    # Désactiver les sessions expirées
    db.query(UserSession).filter(
        UserSession.user_id == user.id,
        UserSession.is_active == True,
        UserSession.expires_at <= now
    ).update({"is_active": False}, synchronize_session=False)

    active_sessions = (
        db.query(UserSession)
        .filter(
            UserSession.user_id == user.id,
            UserSession.is_active == True,
            UserSession.expires_at > now
        )
        .order_by(UserSession.last_seen_at.asc(), UserSession.created_at.asc())
        .all()
    )

    while len(active_sessions) >= max_sessions:
        if not replace_oldest:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Limite atteinte : ce compte possède déjà {max_sessions} connexions simultanées actives. Déconnectez un appareil ou remplacez la session la plus ancienne."
            )
        oldest = active_sessions.pop(0)
        oldest.is_active = False

    user_agent = (request.headers.get("user-agent") if request else None) or "Appareil CDAR"
    client_ip = (request.client.host if (request and request.client) else None)
    session_id = str(uuid.uuid4())
    expires_at = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    new_session = UserSession(
        id=session_id,
        user_id=user.id,
        device_info=user_agent[:250],
        ip_address=client_ip[:60] if client_ip else None,
        is_active=True,
        created_at=now,
        last_seen_at=now,
        expires_at=expires_at
    )
    db.add(new_session)
    db.commit()

    token = create_access_token({"sub": user.id, "role": user.role.value, "sid": session_id})
    return token, session_id, len(active_sessions) + 1


@router.post("/register/fan", response_model=TokenResponse)
def register_fan(data: UserRegisterFan, db: Session = Depends(get_db), request: Request = None):
    if data.email and db.query(User).filter(User.email == data.email).first():
        raise HTTPException(status_code=400, detail="Cet email est déjà utilisé")
    if data.phone_number and db.query(User).filter(User.phone_number == data.phone_number).first():
        raise HTTPException(status_code=400, detail="Ce numéro de téléphone est déjà utilisé")

    user = User(
        email=data.email,
        phone_number=data.phone_number,
        hashed_password=get_password_hash(data.password),
        role=UserRole.FAN,
        display_name=data.display_name,
        country=data.country
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token, sid, active_cnt = _issue_session_and_token(db, user, request=request, replace_oldest=False)
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        role=user.role,
        display_or_stage_name=user.display_name,
        session_id=sid,
        active_sessions_count=active_cnt
    )


@router.post("/register/artist", response_model=TokenResponse)
def register_artist(data: UserRegisterArtist, db: Session = Depends(get_db), request: Request = None):
    if data.email and db.query(User).filter(User.email == data.email).first():
        raise HTTPException(status_code=400, detail="Cet email est déjà utilisé")
    if data.phone_number and db.query(User).filter(User.phone_number == data.phone_number).first():
        raise HTTPException(status_code=400, detail="Ce numéro de téléphone est déjà utilisé")
    if db.query(User).filter(User.stage_name == data.stage_name).first():
        raise HTTPException(status_code=400, detail="Ce nom de scène est déjà pris")

    user = User(
        email=data.email,
        phone_number=data.phone_number,
        hashed_password=get_password_hash(data.password),
        role=UserRole.ARTIST,
        display_name=data.display_name,
        stage_name=data.stage_name,
        category=data.category,
        bio=data.bio,
        country=data.country,
        avatar_url=data.avatar_url,
        kyc_id_type=data.kyc_id_type or "cni",
        kyc_id_document_recto_url=data.kyc_id_document_recto_url,
        kyc_id_document_verso_url=data.kyc_id_document_verso_url,
        kyc_id_document_url=data.kyc_id_document_url or data.kyc_id_document_recto_url or data.kyc_id_document_verso_url,
        payout_momo_number=data.payout_momo_number,
        payout_operator=data.payout_operator,
        kyc_status=KYCStatus.PENDING  # En attente de validation KYC
    )
    db.add(user)
    db.flush()

    # Initialiser les 3 offres d'abonnement par défaut pour ce créateur de contenu
    default_tiers = [
        (SubscriptionTier.SIMPLE, 5000.0, "Accès aux publications abonnés"),
        (SubscriptionTier.VIP, 10000.0, "Accès publications + replays lives + vocal"),
        (SubscriptionTier.SUPER_FAN, 25000.0, "Accès total + badge exclusif + messagerie complète"),
    ]
    for tier, price, desc in default_tiers:
        tier_cfg = SubscriptionTierConfig(
            artist_id=user.id,
            tier=tier,
            price_cfa=price,
            description=desc,
            **resolve_multi_period_fields(price),
        )
        db.add(tier_cfg)

    db.commit()
    db.refresh(user)

    token, sid, active_cnt = _issue_session_and_token(db, user, request=request, replace_oldest=False)
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        role=user.role,
        display_or_stage_name=user.stage_name,
        session_id=sid,
        active_sessions_count=active_cnt
    )


@router.post("/login", response_model=TokenResponse)
def login(data: UserLogin, db: Session = Depends(get_db), request: Request = None):
    user = db.query(User).filter(
        (User.email == data.login) | (User.phone_number == data.login)
    ).first()

    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identifiants incorrects"
        )

    token, sid, active_cnt = _issue_session_and_token(
        db,
        user,
        request=request,
        replace_oldest=bool(data.replace_oldest)
    )
    name = user.stage_name if user.role == UserRole.ARTIST else user.display_name
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        role=user.role,
        display_or_stage_name=name,
        session_id=sid,
        active_sessions_count=active_cnt
    )


@router.post("/logout")
def logout_current_session(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    """Ferme la session courante et libère immédiatement un emplacement de connexion"""
    if token:
        payload = decode_access_token(token)
        sid = payload.get("sid") if payload else None
        if sid:
            session = db.query(UserSession).filter(UserSession.id == sid).first()
            if session:
                session.is_active = False
                db.commit()
    return {"status": "logged_out"}


@router.get("/sessions")
def list_my_active_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Liste les sessions actives du compte (maximum 2 simultanées)"""
    now = datetime.utcnow()
    sessions = (
        db.query(UserSession)
        .filter(
            UserSession.user_id == current_user.id,
            UserSession.is_active == True,
            UserSession.expires_at > now
        )
        .order_by(UserSession.last_seen_at.desc())
        .all()
    )
    current_sid = getattr(current_user, "_current_session_id", None)
    return {
        "max_sessions": settings.MAX_CONCURRENT_SESSIONS,
        "active_count": len(sessions),
        "sessions": [
            {
                "id": s.id,
                "device_info": s.device_info,
                "ip_address": s.ip_address,
                "created_at": s.created_at,
                "last_seen_at": s.last_seen_at,
                "expires_at": s.expires_at,
                "is_current": s.id == current_sid,
            }
            for s in sessions
        ],
    }


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Déconnecte à distance un appareil connecté sur ce compte"""
    session = db.query(UserSession).filter(
        UserSession.id == session_id,
        UserSession.user_id == current_user.id
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session introuvable")
    session.is_active = False
    db.commit()
    return {"status": "revoked", "session_id": session_id}


@router.post("/become-artist", response_model=TokenResponse)
def fan_become_artist(
    data: FanBecomeArtistRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet à un Fan authentifié de passer Créateur de Contenu (avec dossier KYC soumis pour validation admin)"""
    if current_user.role == UserRole.ARTIST:
        raise HTTPException(status_code=400, detail="Ce compte dispose déjà du statut Créateur de Contenu.")
    if current_user.role != UserRole.FAN:
        raise HTTPException(status_code=403, detail="Seuls les comptes Fan peuvent basculer vers un profil Créateur de Contenu.")

    stage_name = (data.stage_name or "").strip()
    if not stage_name:
        raise HTTPException(status_code=400, detail="Le nom de scène officiel est obligatoire.")
    if db.query(User).filter(User.stage_name == stage_name, User.id != current_user.id).first():
        raise HTTPException(status_code=400, detail="Ce nom de scène est déjà utilisé par un autre créateur de contenu.")

    momo_number = (data.payout_momo_number or "").strip()
    if not momo_number:
        raise HTTPException(status_code=400, detail="Le numéro Mobile Money de versement (80%) est obligatoire.")

    recto = (data.kyc_id_document_recto_url or "").strip() or None
    verso = (data.kyc_id_document_verso_url or "").strip() or None
    consolidated = (data.kyc_id_document_url or "").strip() or recto or verso
    if not recto or not verso:
        raise HTTPException(
            status_code=400,
            detail="Les photos RECTO et VERSO de la pièce d'identité sont obligatoires pour ouvrir un compte Créateur de Contenu."
        )

    current_user.role = UserRole.ARTIST
    current_user.stage_name = stage_name
    current_user.category = (data.category or "Musique & Rap Ivoire").strip()
    if data.display_name and data.display_name.strip():
        current_user.display_name = data.display_name.strip()
    if data.bio is not None and data.bio.strip():
        current_user.bio = data.bio.strip()
    if data.country and data.country.strip():
        current_user.country = data.country.strip()
    if data.avatar_url and data.avatar_url.strip():
        current_user.avatar_url = data.avatar_url.strip()

    current_user.payout_momo_number = momo_number
    current_user.payout_operator = (data.payout_operator or "orange_money").strip()
    current_user.kyc_id_type = (data.kyc_id_type or "cni").strip()
    current_user.kyc_id_document_recto_url = recto
    current_user.kyc_id_document_verso_url = verso
    current_user.kyc_id_document_url = consolidated
    current_user.kyc_status = KYCStatus.PENDING

    # Initialiser les 3 paliers d'abonnement si absents
    existing_tiers = db.query(SubscriptionTierConfig).filter(SubscriptionTierConfig.artist_id == current_user.id).all()
    if not existing_tiers:
        for tier, price, desc in [
            (SubscriptionTier.SIMPLE, 5000.0, "Accès aux publications abonnés"),
            (SubscriptionTier.VIP, 10000.0, "Accès publications + replays lives + vocal"),
            (SubscriptionTier.SUPER_FAN, 25000.0, "Accès total + badge exclusif + messagerie complète"),
        ]:
            db.add(SubscriptionTierConfig(
                artist_id=current_user.id,
                tier=tier,
                price_cfa=price,
                description=desc,
                **resolve_multi_period_fields(price),
            ))

    if not db.query(ArtistWallet).filter(ArtistWallet.artist_id == current_user.id).first():
        db.add(ArtistWallet(
            artist_id=current_user.id,
            total_earned_cfa=0.0,
            total_withdrawn_cfa=0.0,
            available_balance_cfa=0.0
        ))

    db.commit()
    db.refresh(current_user)

    current_sid = getattr(current_user, "_current_session_id", None)
    if current_sid:
        token = create_access_token({"sub": current_user.id, "role": current_user.role.value, "sid": current_sid})
        active_cnt = db.query(UserSession).filter(
            UserSession.user_id == current_user.id,
            UserSession.is_active == True,
            UserSession.expires_at > datetime.utcnow()
        ).count()
    else:
        token, current_sid, active_cnt = _issue_session_and_token(db, current_user)

    return TokenResponse(
        access_token=token,
        user_id=current_user.id,
        role=current_user.role,
        display_or_stage_name=current_user.stage_name,
        session_id=current_sid,
        active_sessions_count=active_cnt
    )


@router.get("/me", response_model=UserProfileResponse)
def get_my_profile(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/me", response_model=UserProfileResponse)
@router.patch("/me", response_model=UserProfileResponse)
def update_my_profile(
    data: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    """Met à jour les informations et coordonnées personnelles de l'utilisateur connecté (Fan, Créateur de Contenu, Admin)"""
    # 1. Vérification d'unicité de l'email si modifié
    if data.email is not None and data.email != current_user.email:
        if data.email.strip() != "":
            existing = db.query(User).filter(User.email == data.email, User.id != current_user.id).first()
            if existing:
                raise HTTPException(status_code=400, detail="Cette adresse email est déjà associée à un autre compte")
            current_user.email = data.email

    # 2. Vérification d'unicité du numéro de téléphone si modifié
    if data.phone_number is not None and data.phone_number != current_user.phone_number:
        if data.phone_number.strip() != "":
            existing = db.query(User).filter(User.phone_number == data.phone_number, User.id != current_user.id).first()
            if existing:
                raise HTTPException(status_code=400, detail="Ce numéro de téléphone est déjà associé à un autre compte")
            current_user.phone_number = data.phone_number

    # 3. Vérification du nom de scène si créateur de contenu
    if data.stage_name is not None and current_user.role == UserRole.ARTIST and data.stage_name != current_user.stage_name:
        existing = db.query(User).filter(User.stage_name == data.stage_name, User.id != current_user.id).first()
        if existing:
            raise HTTPException(status_code=400, detail="Ce nom de scène est déjà pris")
        current_user.stage_name = data.stage_name

    # 4. Mise à jour des champs communs
    if data.display_name is not None:
        current_user.display_name = data.display_name

    if data.country is not None:
        current_user.country = data.country

    if data.avatar_url is not None:
        current_user.avatar_url = data.avatar_url

    if data.has_completed_onboarding is not None:
        current_user.has_completed_onboarding = data.has_completed_onboarding

    if data.preferred_styles is not None:
        cleaned_styles = [str(s).strip() for s in data.preferred_styles if str(s).strip()]
        current_user.preferred_styles = json.dumps(cleaned_styles)

    if data.followed_artist_ids is not None:
        cleaned_artists = [str(a).strip() for a in data.followed_artist_ids if str(a).strip()]
        current_user.followed_artist_ids = json.dumps(cleaned_artists)

    # 5. Champs spécifiques créateurs de contenu
    if current_user.role == UserRole.ARTIST:
        if data.bio is not None:
            current_user.bio = data.bio
        if data.category is not None:
            current_user.category = data.category
        if data.banner_url is not None:
            current_user.banner_url = data.banner_url
        if data.payout_momo_number is not None:
            new_momo = data.payout_momo_number.strip()
            old_momo = (current_user.payout_momo_number or "").strip()
            if (
                current_user.kyc_status == KYCStatus.VERIFIED
                and old_momo
                and new_momo != old_momo
            ):
                if not data.current_password or not verify_password(data.current_password, current_user.hashed_password):
                    raise HTTPException(
                        status_code=400,
                        detail="Le mot de passe actuel est requis pour modifier le numéro Mobile Money d'un compte certifié"
                    )
            current_user.payout_momo_number = data.payout_momo_number
        if data.payout_operator is not None:
            current_user.payout_operator = data.payout_operator
        if data.kyc_id_type is not None:
            current_user.kyc_id_type = data.kyc_id_type
        if data.kyc_id_document_recto_url is not None:
            current_user.kyc_id_document_recto_url = data.kyc_id_document_recto_url
        if data.kyc_id_document_verso_url is not None:
            current_user.kyc_id_document_verso_url = data.kyc_id_document_verso_url
        if data.kyc_id_document_url is not None:
            current_user.kyc_id_document_url = data.kyc_id_document_url
        elif data.kyc_id_document_recto_url is not None:
            current_user.kyc_id_document_url = data.kyc_id_document_recto_url
        if data.resubmit_kyc and current_user.kyc_status in [KYCStatus.REJECTED, KYCStatus.NONE]:
            current_user.kyc_status = KYCStatus.PENDING
            current_user.kyc_rejection_reason = None

    # 6. Mise à jour du mot de passe si demandé (révoque toutes les autres sessions actives)
    if data.new_password:
        if not data.current_password or not verify_password(data.current_password, current_user.hashed_password):
            raise HTTPException(status_code=400, detail="Le mot de passe actuel est incorrect")
        current_user.hashed_password = get_password_hash(data.new_password)

        current_sid = None
        if token:
            payload = decode_access_token(token)
            if payload:
                current_sid = payload.get("sid")
        rev_query = db.query(UserSession).filter(
            UserSession.user_id == current_user.id,
            UserSession.is_active == True,
        )
        if current_sid:
            rev_query = rev_query.filter(UserSession.id != current_sid)
        rev_query.update({"is_active": False}, synchronize_session=False)

    db.commit()
    db.refresh(current_user)
    return current_user

