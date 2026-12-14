from typing import List, Optional
from datetime import datetime
import json
import random
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.post import Post, ContentType, Visibility, PostComment, PostLike, PostReport, PostView
from app.models.notification import ArtistNotification
from app.models.user import User, UserRole, KYCStatus
from app.models.subscription import SubscriptionTierConfig, UserSubscription, SubscriptionStatus
from app.schemas.post import PostCreate, PostResponse, PostCommentCreate, PostCommentResponse
from app.schemas.user import ArtistPublicResponse
from app.services.post_service import format_post_response, format_comment_response
from app.services.notifications import notify_artist_fans
from app.services.fan_ranking import compute_fan_rankings
from app.api.deps import get_current_user, require_artist, get_current_user_optional

router = APIRouter(prefix="/posts", tags=["Publications & Feed"])


def generate_post_ref(artist_id: str) -> str:
    date_str = datetime.utcnow().strftime("%Y%m%d")
    rand_seq = random.randint(100, 999)
    return f"POST-{artist_id[:4]}-{date_str}-{rand_seq}"


@router.post("/", response_model=PostResponse)
def create_post(
    data: PostCreate,
    current_artist: User = Depends(require_artist),
    db: Session = Depends(get_db)
):
    ppv_price = 0.0
    if data.visibility == Visibility.PPV:
        ppv_price = float(data.price_cfa or 0.0)
        if ppv_price < 500.0 or ppv_price > 250000.0:
            raise HTTPException(
                status_code=400,
                detail="Le prix d'un contenu PPV doit être compris entre 500 et 250 000 F CFA."
            )

    post = Post(
        reference=generate_post_ref(current_artist.id),
        artist_id=current_artist.id,
        title=data.title,
        caption=data.caption,
        content_type=data.content_type,
        visibility=data.visibility,
        price_cfa=ppv_price,
        media_url=data.media_url,
        teaser_media_url=data.teaser_media_url,
        media_filename=data.media_filename,
        media_filesize=data.media_filesize,
        is_published=True
    )
    db.add(post)
    db.flush()
    artist_label = current_artist.stage_name or current_artist.display_name or "Un créateur de contenu"
    post_label = post.title or "un nouveau contenu exclusif"
    notify_artist_fans(
        db,
        artist=current_artist,
        notif_type="post",
        target_id=post.id,
        message=f"✨ {artist_label} vient de publier : « {post_label} »",
        preview_text=post.caption[:180] if post.caption else None,
    )
    db.commit()
    db.refresh(post)
    return format_post_response(db, post, current_artist)


def _parse_styles(raw_styles) -> List[str]:
    if not raw_styles:
        return []
    if isinstance(raw_styles, list):
        return [str(s).strip().lower() for s in raw_styles if str(s).strip()]
    if isinstance(raw_styles, str):
        try:
            parsed = json.loads(raw_styles)
            if isinstance(parsed, list):
                return [str(s).strip().lower() for s in parsed if str(s).strip()]
        except Exception:
            return [s.strip().lower() for s in raw_styles.split(",") if s.strip()]
    return []


def _post_matches_styles(post: PostResponse, styles: List[str]) -> bool:
    if not styles:
        return True
    ctype = (post.content_type.value if hasattr(post.content_type, "value") else str(post.content_type or "")).lower()
    vis = (post.visibility.value if hasattr(post.visibility, "value") else str(post.visibility or "")).lower()
    cat = (post.artist_category or "").lower()
    text_blob = f"{cat} {(post.title or '').lower()} {(post.caption or '').lower()}"

    for style in styles:
        if style == "musique" and (
            ctype == "music"
            or any(k in text_blob for k in ["musique", "rap", "afro", "zouglou", "variété", "variete", "concert", "album", "single", "masterclass"])
        ):
            return True
        if style == "videos" and (
            ctype == "video"
            or any(k in text_blob for k in ["vidéo", "video", "cinéma", "cinema", "clip", "websérie", "court-métrage", "film"])
        ):
            return True
        if style == "exclusivites" and (
            vis in ("subscribers", "ppv")
            or ctype in ("podcast", "story")
            or any(k in text_blob for k in ["vip", "backstage", "coulisse", "exclusi", "privé"])
        ):
            return True
        if style == "lives" and (
            ctype == "story"
            or any(k in text_blob for k in ["live", "direct", "streaming", "scène", "scene", "concert"])
        ):
            return True
        if style == "humour" and any(
            k in text_blob for k in ["humour", "stand-up", "standup", "comédie", "comedie", "sketch", "théâtre", "theatre", "spectacle"]
        ):
            return True
        if style == "culture" and (
            ctype == "photo"
            or any(k in text_blob for k in ["culture", "art", "mode", "danse", "chorégraphie", "choregraphie", "artisanat", "lifestyle", "peinture", "visuel"])
        ):
            return True
    return False


@router.get("/feed", response_model=List[PostResponse])
def get_feed(
    query: Optional[str] = None,
    content_type: Optional[str] = None,
    artist_id: Optional[str] = None,
    visibility: Optional[str] = None,
    styles: Optional[str] = None,
    personalized: bool = False,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    """Retourne le fil d'actualités avec recherche multi-critères, filtres et personnalisation par univers"""
    q = db.query(Post).join(User, Post.artist_id == User.id).filter(Post.is_published == True)

    is_admin = current_user and current_user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]
    if not is_admin:
        q = q.filter(Post.is_blocked != True, User.kyc_status == KYCStatus.VERIFIED)

    if artist_id:
        q = q.filter(Post.artist_id == artist_id)

    if content_type and content_type.upper() in ContentType.__members__:
        q = q.filter(Post.content_type == ContentType[content_type.upper()])

    if visibility and visibility.upper() in Visibility.__members__:
        q = q.filter(Post.visibility == Visibility[visibility.upper()])

    posts = q.order_by(Post.created_at.desc()).limit(100).all()

    formatted_posts = [format_post_response(db, post, current_user) for post in posts]

    active_styles = _parse_styles(styles) if styles else (
        _parse_styles(getattr(current_user, "preferred_styles", None))
        if (current_user and current_user.role == UserRole.FAN)
        else []
    )
    followed_ids = set(
        _parse_styles(getattr(current_user, "followed_artist_ids", None))
        if (current_user and current_user.role == UserRole.FAN)
        else []
    )

    if active_styles or followed_ids:
        if personalized:
            formatted_posts = [
                p for p in formatted_posts
                if (p.artist_id.lower() in followed_ids) or _post_matches_styles(p, active_styles)
            ]
        # Priorise : créateurs de contenu suivis > univers préférés > autres publications
        formatted_posts.sort(
            key=lambda p: (
                0 if (p.artist_id.lower() in followed_ids)
                else (1 if _post_matches_styles(p, active_styles) else 2)
            )
        )

    if query:
        search_term = query.strip().lower()
        formatted_posts = [
            p for p in formatted_posts
            if (
                (p.title and search_term in p.title.lower())
                or (p.caption and search_term in p.caption.lower())
                or (p.artist_name and search_term in p.artist_name.lower())
                or (p.artist_category and search_term in p.artist_category.lower())
            )
        ]

    return formatted_posts


def _artist_followers_map(db: Session) -> dict:
    """Calcule le nombre réel de fans uniques (suivis + abonnés actifs) par créateur de contenu"""
    followers_by_artist = {}
    fans = db.query(User.id, User.followed_artist_ids).filter(User.role == UserRole.FAN).all()
    for fan_id, raw_followed in fans:
        for art_id in _parse_styles(raw_followed):
            followers_by_artist.setdefault(art_id, set()).add(fan_id)

    active_subs = db.query(UserSubscription.artist_id, UserSubscription.fan_id).filter(
        UserSubscription.status == SubscriptionStatus.ACTIVE
    ).all()
    for art_id, fan_id in active_subs:
        followers_by_artist.setdefault(str(art_id).lower(), set()).add(fan_id)

    return {k: len(v) for k, v in followers_by_artist.items()}


@router.get("/artists", response_model=List[ArtistPublicResponse])
def get_artists(
    query: Optional[str] = None,
    category: Optional[str] = None,
    styles: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Retourne l'annuaire des créateurs de contenu vérifiés pour la recherche, le choix d'onboarding et la découverte"""
    users_query = db.query(User).filter(
        User.role == UserRole.ARTIST,
        User.kyc_status == KYCStatus.VERIFIED
    )

    if category and category.lower() != "tous":
        users_query = users_query.filter(User.category.ilike(f"%{category}%"))

    artists = users_query.all()
    followers_map = _artist_followers_map(db)
    filter_styles = _parse_styles(styles)
    results = []

    for art in artists:
        if query:
            q_term = query.strip().lower()
            match_name = art.stage_name and q_term in art.stage_name.lower()
            match_cat = art.category and q_term in art.category.lower()
            match_bio = art.bio and q_term in art.bio.lower()
            if not (match_name or match_cat or match_bio):
                continue

        if filter_styles:
            pseudo_post = PostResponse(
                id="",
                reference="",
                artist_id=art.id,
                artist_category=art.category,
                title=art.bio,
                caption=art.category,
                content_type=ContentType.MUSIC,
                visibility=Visibility.FREE,
                created_at=art.created_at
            )
            if not _post_matches_styles(pseudo_post, filter_styles):
                continue

        post_count = db.query(Post).filter(Post.artist_id == art.id, Post.is_published == True).count()

        min_tier = db.query(SubscriptionTierConfig.price_cfa).filter(
            SubscriptionTierConfig.artist_id == art.id,
            SubscriptionTierConfig.is_active == True
        ).order_by(SubscriptionTierConfig.price_cfa.asc()).first()

        min_price = min_tier[0] if min_tier else 5000.0

        avatar = art.avatar_url

        results.append(
            ArtistPublicResponse(
                id=art.id,
                stage_name=art.stage_name or art.display_name or "Créateur de Contenu",
                category=art.category or "Musique",
                bio=art.bio,
                country=art.country or "CI",
                avatar_url=avatar,
                kyc_status=art.kyc_status,
                post_count=post_count,
                followers_count=followers_map.get(art.id.lower(), 0),
                min_tier_price_cfa=min_price,
                created_at=art.created_at
            )
        )

    return results


@router.post("/artists/{artist_id}/follow")
def toggle_follow_artist(
    artist_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet à un fan de suivre ou ne plus suivre un créateur de contenu certifié"""
    artist = db.query(User).filter(
        User.id == artist_id,
        User.role == UserRole.ARTIST,
        User.kyc_status == KYCStatus.VERIFIED
    ).first()
    if not artist:
        raise HTTPException(status_code=404, detail="Créateur de Contenu certifié introuvable")

    current_followed = []
    if current_user.followed_artist_ids:
        try:
            parsed = json.loads(current_user.followed_artist_ids)
            if isinstance(parsed, list):
                current_followed = [str(a) for a in parsed if a]
        except Exception:
            current_followed = []

    if artist_id in current_followed:
        current_followed = [a for a in current_followed if a != artist_id]
        is_followed = False
    else:
        current_followed.append(artist_id)
        is_followed = True

    current_user.followed_artist_ids = json.dumps(current_followed)
    db.commit()
    db.refresh(current_user)

    followers_map = _artist_followers_map(db)
    return {
        "artist_id": artist_id,
        "is_followed": is_followed,
        "followed_artist_ids": current_followed,
        "followers_count": followers_map.get(artist_id.lower(), 0)
    }


@router.get("/artists/ranking")
def get_artists_ranking_public(
    sort_by: str = "popularity",
    category: Optional[str] = None,
    country: Optional[str] = None,
    kyc_status: Optional[str] = None,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    """Classement officiel des créateurs de contenu accessible aux fans, créateurs de contenu et administrateurs"""
    from app.api.admin import get_artists_ranking
    is_admin = current_user and current_user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]
    effective_kyc = kyc_status if (is_admin or kyc_status) else "verified"
    return get_artists_ranking(
        sort_by=sort_by,
        category=category,
        country=country,
        kyc_status=effective_kyc,
        current_admin=current_user,
        db=db
    )


@router.get("/fans/ranking")
def get_fans_ranking(
    artist_id: Optional[str] = None,
    sort_by: str = "score",
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    """Classement des fans par contenus vus/écoutés, réactions et créateur de contenu le plus suivi"""
    return compute_fan_rankings(
        db=db,
        current_user=current_user,
        artist_id=artist_id,
        sort_by=sort_by,
    )


@router.get("/{post_id}", response_model=PostResponse)
def get_post_detail(
    post_id: str,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    post = db.query(Post).join(User, Post.artist_id == User.id).filter(
        Post.id == post_id,
        Post.is_published == True,
        Post.is_blocked != True,
        User.kyc_status == KYCStatus.VERIFIED
    ).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication non trouvée")
    return format_post_response(db, post, current_user)


def _get_accessible_post_or_404(db: Session, post_id: str, current_user: Optional[User]) -> Post:
    is_admin = current_user and current_user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]
    post = db.query(Post).join(User, Post.artist_id == User.id).filter(
        Post.id == post_id,
        Post.is_published == True,
    ).first()
    if not post:
        raise HTTPException(status_code=404, detail="Publication non trouvée")

    artist = db.query(User).filter(User.id == post.artist_id).first()
    is_owner = current_user and current_user.id == post.artist_id
    if not is_admin and not is_owner:
        if post.is_blocked or not artist or artist.kyc_status != KYCStatus.VERIFIED:
            raise HTTPException(status_code=404, detail="Publication non disponible")
    return post


def _actor_display_name(user: User) -> str:
    role_val = user.role.value if hasattr(user.role, "value") else str(user.role)
    if role_val == UserRole.ARTIST.value and user.stage_name:
        return user.stage_name
    return user.display_name or "Un membre CDAR"


def _create_post_notification(
    db: Session,
    post: Post,
    actor: User,
    notif_type: str,
    message: str,
    preview_text: Optional[str] = None
):
    if not actor or actor.id == post.artist_id:
        return
    db.add(
        ArtistNotification(
            artist_id=post.artist_id,
            actor_id=actor.id,
            post_id=post.id,
            notif_type=notif_type,
            message=message[:300],
            preview_text=preview_text,
            is_read=False,
        )
    )


@router.post("/{post_id}/like")
def toggle_post_like(
    post_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet de liker ou unliker une publication et notifie le créateur de contenu"""
    post = _get_accessible_post_or_404(db, post_id, current_user)
    existing = db.query(PostLike).filter(
        PostLike.post_id == post.id,
        PostLike.user_id == current_user.id
    ).first()

    if existing:
        db.delete(existing)
        is_liked = False
    else:
        db.add(PostLike(post_id=post.id, user_id=current_user.id))
        is_liked = True
        actor_name = _actor_display_name(current_user)
        post_label = post.title or "votre publication"
        _create_post_notification(
            db,
            post=post,
            actor=current_user,
            notif_type="like",
            message=f"{actor_name} a aimé « {post_label} »",
            preview_text=post.title,
        )

    db.commit()
    likes_count = db.query(PostLike).filter(PostLike.post_id == post.id).count()
    return {"post_id": post.id, "is_liked": is_liked, "likes_count": likes_count}


class PostEngageRequest(BaseModel):
    interaction_type: str = "view"  # view | listen | watch


@router.post("/{post_id}/engage")
def record_post_engagement(
    post_id: str,
    data: Optional[PostEngageRequest] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Enregistre une consultation, écoute audio ou visionnage vidéo d'une publication"""
    post = _get_accessible_post_or_404(db, post_id, current_user)
    itype = (data.interaction_type if data else "view") or "view"
    itype = itype.strip().lower()
    if itype not in ("view", "listen", "watch"):
        itype = "view"

    existing = db.query(PostView).filter(
        PostView.post_id == post.id,
        PostView.user_id == current_user.id
    ).first()

    if existing:
        existing.view_count = int(existing.view_count or 0) + 1
        existing.last_viewed_at = datetime.utcnow()
        if itype in ("listen", "watch"):
            existing.interaction_type = itype
        view_count = existing.view_count
    else:
        pv = PostView(
            post_id=post.id,
            artist_id=post.artist_id,
            user_id=current_user.id,
            interaction_type=itype,
            view_count=1,
            created_at=datetime.utcnow(),
            last_viewed_at=datetime.utcnow(),
        )
        db.add(pv)
        view_count = 1

    db.commit()
    return {
        "post_id": post.id,
        "artist_id": post.artist_id,
        "interaction_type": itype,
        "view_count": view_count,
    }


@router.get("/{post_id}/comments", response_model=List[PostCommentResponse])
def get_post_comments(
    post_id: str,
    current_user: Optional[User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    """Liste tous les commentaires d'une publication"""
    post = _get_accessible_post_or_404(db, post_id, current_user)
    comments = (
        db.query(PostComment)
        .filter(PostComment.post_id == post.id)
        .order_by(PostComment.created_at.asc())
        .all()
    )
    return [format_comment_response(db, c, post.artist_id) for c in comments]


@router.post("/{post_id}/comments", response_model=PostCommentResponse)
def create_post_comment(
    post_id: str,
    data: PostCommentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet à un fan (ou au créateur de contenu) de commenter un contenu"""
    post = _get_accessible_post_or_404(db, post_id, current_user)
    clean_content = (data.content or "").strip()
    if not clean_content:
        raise HTTPException(status_code=400, detail="Le commentaire ne peut pas être vide")
    if len(clean_content) > 1000:
        raise HTTPException(status_code=400, detail="Le commentaire ne peut pas dépasser 1000 caractères")

    comment = PostComment(
        post_id=post.id,
        user_id=current_user.id,
        content=clean_content
    )
    db.add(comment)
    actor_name = _actor_display_name(current_user)
    post_label = post.title or "votre publication"
    _create_post_notification(
        db,
        post=post,
        actor=current_user,
        notif_type="comment",
        message=f"{actor_name} a commenté « {post_label} »",
        preview_text=clean_content[:240],
    )
    db.commit()
    db.refresh(comment)
    return format_comment_response(db, comment, post.artist_id)


@router.delete("/{post_id}/comments/{comment_id}")
def delete_post_comment(
    post_id: str,
    comment_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet à l'auteur du commentaire, au créateur de contenu du post ou à un admin de supprimer un commentaire"""
    post = _get_accessible_post_or_404(db, post_id, current_user)
    comment = db.query(PostComment).filter(
        PostComment.id == comment_id,
        PostComment.post_id == post.id
    ).first()
    if not comment:
        raise HTTPException(status_code=404, detail="Commentaire introuvable")

    is_admin = current_user.role in [UserRole.SUPER_ADMIN, UserRole.MODERATOR]
    if comment.user_id != current_user.id and post.artist_id != current_user.id and not is_admin:
        raise HTTPException(status_code=403, detail="Vous n'êtes pas autorisé à supprimer ce commentaire")

    db.delete(comment)
    db.commit()
    return {"status": "deleted", "comment_id": comment_id}


class PostReportRequest(BaseModel):
    reason: str = "Contenu inapproprié ou non conforme"


@router.post("/{post_id}/report")
def report_post(
    post_id: str,
    data: PostReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Permet à un fan de signaler une publication à la modération admin"""
    post = _get_accessible_post_or_404(db, post_id, current_user)
    if post.artist_id == current_user.id:
        raise HTTPException(status_code=400, detail="Vous ne pouvez pas signaler votre propre publication")

    existing = db.query(PostReport).filter(
        PostReport.post_id == post.id,
        PostReport.user_id == current_user.id
    ).first()
    if existing:
        return {
            "status": "already_reported",
            "post_id": post.id,
            "reported_count": post.reported_count or 1,
            "message": "Vous avez déjà signalé cette publication."
        }

    reason_clean = (data.reason or "Contenu inapproprié").strip()[:250]
    db.add(PostReport(post_id=post.id, user_id=current_user.id, reason=reason_clean))
    post.reported_count = (post.reported_count or 0) + 1
    if post.reported_count >= 5:
        # RG-AD4 : Mise en quarantaine automatique à partir de 5 signalements distincts
        post.sensitivity_status = "pending_review"
        post.is_published = False
        post.sensitivity_reason = reason_clean
    elif post.reported_count >= 3 and (post.sensitivity_status or "safe") == "safe":
        post.sensitivity_status = "flagged"
        post.sensitivity_reason = reason_clean
    db.commit()
    db.refresh(post)
    return {
        "status": "reported",
        "post_id": post.id,
        "reported_count": post.reported_count,
        "sensitivity_status": post.sensitivity_status,
        "message": "Signalement transmis à l'équipe de modération CDAR."
    }

