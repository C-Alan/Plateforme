import json
from collections import defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.post import ContentPurchase, Post, PostComment, PostLike, PostView
from app.models.subscription import SubscriptionStatus, UserSubscription
from app.models.transaction import Transaction, TransactionStatus, TransactionType
from app.models.user import KYCStatus, User, UserRole


def _parse_followed_ids(raw) -> List[str]:
    if not raw:
        return []
    if isinstance(raw, list):
        return [str(x) for x in raw if x]
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(x) for x in parsed if x]
        except Exception:
            return [s.strip() for s in raw.split(",") if s.strip()]
    return []


def _fan_badge(score: int) -> str:
    if score >= 500:
        return "👑 Ambassadeur Ultime"
    if score >= 250:
        return "🔥 Fan Inconditionnel"
    if score >= 100:
        return "🎧 Auditeur Fidèle"
    if score > 0:
        return "⭐ Supporter Actif"
    return "🌱 Nouveau Fan"


def _compute_pair_score(entry: dict) -> int:
    tier_bonus_map = {"super_fan": 120, "vip": 80, "simple": 50}
    tier_bonus = tier_bonus_map.get(str(entry.get("subscription_tier") or "").lower(), 0)
    scored_views = entry.get("scored_views_count", entry["views_count"])
    return int(
        scored_views * 10
        + entry["likes_count"] * 15
        + entry["comments_count"] * 25
        + (40 if entry["is_following"] else 0)
        + tier_bonus
        + entry["ppv_count"] * 35
        + int(entry["tips_cfa"] // 500) * 10
    )


def _sort_key_for_mode(sort_by: str):
    mode = (sort_by or "score").lower()
    if mode == "views":
        return lambda x: (x["views_count"], x["unique_contents_count"], x["reactions_count"], x["score"])
    if mode == "reactions":
        return lambda x: (x["reactions_count"], x["likes_count"], x["comments_count"], x["score"])
    if mode == "support":
        return lambda x: (
            1 if x.get("subscription_tier") else 0,
            1 if x.get("is_following") else 0,
            x.get("followed_artists_count", 0),
            x.get("active_subscriptions_count", 0),
            x["tips_cfa"],
            x["score"],
        )
    return lambda x: (x["score"], x["views_count"], x["reactions_count"])


def _new_pair_metrics() -> dict:
    return {
        "unique_post_ids": set(),
        "views_count": 0,
        "scored_views_count": 0,
        "listens_count": 0,
        "watches_count": 0,
        "likes_count": 0,
        "comments_count": 0,
        "is_following": False,
        "subscription_tier": None,
        "ppv_count": 0,
        "tips_cfa": 0.0,
    }


def compute_fan_rankings(
    db: Session,
    current_user: Optional[User] = None,
    artist_id: Optional[str] = None,
    sort_by: str = "score",
) -> Dict[str, Any]:
    """Calcule le classement réel des fans (global, par créateur de contenu, par vues/écoutes et par réactions)."""
    artists = (
        db.query(User)
        .filter(
            User.role == UserRole.ARTIST,
            User.kyc_status == KYCStatus.VERIFIED,
            User.is_active == True,
        )
        .all()
    )
    artists_map: Dict[str, User] = {a.id: a for a in artists}

    fans = db.query(User).filter(User.role == UserRole.FAN, User.is_active == True).all()
    fans_map: Dict[str, User] = {f.id: f for f in fans}
    if current_user and current_user.id not in fans_map and current_user.role == UserRole.FAN:
        fans_map[current_user.id] = current_user

    posts = db.query(Post).all()
    post_meta: Dict[str, Dict[str, str]] = {
        p.id: {
            "artist_id": p.artist_id,
            "content_type": p.content_type.value if hasattr(p.content_type, "value") else str(p.content_type),
        }
        for p in posts
    }

    # metrics[fan_id][artist_id]
    metrics: Dict[str, Dict[str, dict]] = defaultdict(lambda: defaultdict(_new_pair_metrics))

    def ensure_pair(fid: str, aid: str) -> Optional[dict]:
        if not fid or not aid or fid == aid or fid not in fans_map or aid not in artists_map:
            return None
        return metrics[fid][aid]

    # 1. Vues, écoutes audio et visionnages vidéo
    for pv in db.query(PostView).all():
        aid = pv.artist_id or post_meta.get(pv.post_id, {}).get("artist_id")
        pair = ensure_pair(pv.user_id, aid)
        if not pair:
            continue
        cnt = int(pv.view_count or 1)
        pair["unique_post_ids"].add(pv.post_id)
        pair["views_count"] += cnt
        # RG-F7 : plafonnement du score à 10 vues par contenu pour éviter le farming
        pair["scored_views_count"] += min(cnt, 10)
        itype = (pv.interaction_type or "view").lower()
        ctype = (post_meta.get(pv.post_id, {}).get("content_type") or "").lower()
        if itype == "listen" or ctype in ("music", "podcast"):
            pair["listens_count"] += cnt
        elif itype == "watch" or ctype == "video":
            pair["watches_count"] += cnt

    # 2. Réactions : Likes
    for lk in db.query(PostLike).all():
        aid = post_meta.get(lk.post_id, {}).get("artist_id")
        pair = ensure_pair(lk.user_id, aid)
        if pair:
            pair["likes_count"] += 1

    # 3. Réactions : Commentaires
    for cm in db.query(PostComment).all():
        aid = post_meta.get(cm.post_id, {}).get("artist_id")
        pair = ensure_pair(cm.user_id, aid)
        if pair:
            pair["comments_count"] += 1

    # 4. Créateurs de Contenu suivis
    for fid, fan_obj in fans_map.items():
        for aid in _parse_followed_ids(fan_obj.followed_artist_ids):
            pair = ensure_pair(fid, aid)
            if pair:
                pair["is_following"] = True

    # 5. Abonnements actifs
    now = datetime.utcnow()
    tier_rank = {"simple": 1, "vip": 2, "super_fan": 3}
    active_subs = (
        db.query(UserSubscription)
        .filter(
            UserSubscription.status == SubscriptionStatus.ACTIVE,
            UserSubscription.end_date >= now,
        )
        .all()
    )
    for sub in active_subs:
        pair = ensure_pair(sub.fan_id, sub.artist_id)
        if not pair:
            continue
        t_val = sub.tier.value if hasattr(sub.tier, "value") else str(sub.tier)
        cur_t = pair["subscription_tier"]
        if not cur_t or tier_rank.get(t_val, 0) > tier_rank.get(cur_t, 0):
            pair["subscription_tier"] = t_val

    # 6. Achats PPV
    for pur in db.query(ContentPurchase).all():
        pair = ensure_pair(pur.fan_id, pur.artist_id)
        if pair:
            pair["ppv_count"] += 1

    # 7. Pourboires (Tips)
    tips = (
        db.query(Transaction)
        .filter(
            Transaction.transaction_type == TransactionType.TIP,
            Transaction.status == TransactionStatus.SUCCESSFUL,
        )
        .all()
    )
    for tx in tips:
        pair = ensure_pair(tx.fan_id, tx.artist_id)
        if pair:
            pair["tips_cfa"] += float(tx.gross_amount_cfa or 0.0)

    # Finaliser les scores par paire (fan, artist) et classer par créateur de contenu
    by_artist_rows: Dict[str, List[dict]] = defaultdict(list)
    for fid, artist_dict in metrics.items():
        fan_obj = fans_map[fid]
        for aid, raw in artist_dict.items():
            reactions = raw["likes_count"] + raw["comments_count"]
            row = {
                "fan_id": fid,
                "display_name": fan_obj.display_name or fan_obj.email.split("@")[0] if fan_obj.email else "Fan CDAR",
                "avatar_url": fan_obj.avatar_url,
                "country": fan_obj.country or "CI",
                "artist_id": aid,
                "unique_contents_count": len(raw["unique_post_ids"]),
                "views_count": raw["views_count"],
                "scored_views_count": raw["scored_views_count"],
                "listens_count": raw["listens_count"],
                "watches_count": raw["watches_count"],
                "likes_count": raw["likes_count"],
                "comments_count": raw["comments_count"],
                "reactions_count": reactions,
                "is_following": raw["is_following"],
                "subscription_tier": raw["subscription_tier"],
                "ppv_count": raw["ppv_count"],
                "tips_cfa": raw["tips_cfa"],
            }
            row["score"] = _compute_pair_score(row)
            if row["score"] > 0:
                row["badge"] = _fan_badge(row["score"])
                by_artist_rows[aid].append(row)

    key_fn = _sort_key_for_mode(sort_by)
    rank_lookup: Dict[tuple, tuple] = {}
    for aid, rows in by_artist_rows.items():
        rows.sort(key=key_fn, reverse=True)
        total_for_art = len(rows)
        for idx, r in enumerate(rows):
            r["rank"] = idx + 1
            r["total_fans"] = total_for_art
            rank_lookup[(r["fan_id"], aid)] = (idx + 1, total_for_art)

    # Classement personnel du fan connecté chez chacun de ses créateurs de contenu
    my_artist_rankings: List[dict] = []
    if current_user and current_user.id in metrics:
        for aid, raw in metrics[current_user.id].items():
            rk = rank_lookup.get((current_user.id, aid))
            if not rk:
                continue
            art_obj = artists_map[aid]
            reactions = raw["likes_count"] + raw["comments_count"]
            entry = {
                "artist_id": aid,
                "stage_name": art_obj.stage_name or art_obj.display_name or "Créateur de Contenu CDAR",
                "category": art_obj.category or "Musique",
                "country": art_obj.country or "CI",
                "avatar_url": art_obj.avatar_url,
                "is_verified": bool(art_obj.is_verified),
                "my_rank": rk[0],
                "total_fans": rk[1],
                "unique_contents_count": len(raw["unique_post_ids"]),
                "views_count": raw["views_count"],
                "scored_views_count": raw["scored_views_count"],
                "listens_count": raw["listens_count"],
                "watches_count": raw["watches_count"],
                "likes_count": raw["likes_count"],
                "comments_count": raw["comments_count"],
                "reactions_count": reactions,
                "is_following": raw["is_following"],
                "subscription_tier": raw["subscription_tier"],
                "ppv_count": raw["ppv_count"],
                "tips_cfa": raw["tips_cfa"],
            }
            entry["score"] = _compute_pair_score(entry)
            entry["badge"] = _fan_badge(entry["score"])
            my_artist_rankings.append(entry)
        my_artist_rankings.sort(key=key_fn, reverse=True)

    # Classement général des fans (global ou filtré sur artist_id)
    leaderboard_rows: List[dict] = []
    if artist_id and artist_id != "all":
        for r in by_artist_rows.get(artist_id, []):
            art_obj = artists_map.get(artist_id)
            leaderboard_rows.append({
                **r,
                "is_me": bool(current_user and r["fan_id"] == current_user.id),
                "followed_artists_count": 1 if r["is_following"] else 0,
                "active_subscriptions_count": 1 if r["subscription_tier"] else 0,
                "top_artist_id": artist_id,
                "top_artist_name": art_obj.stage_name if art_obj else None,
            })
    else:
        for fid, fan_obj in fans_map.items():
            artist_entries = [r for aid, rows in by_artist_rows.items() for r in rows if r["fan_id"] == fid]
            if not artist_entries:
                continue
            top_art_entry = max(artist_entries, key=lambda e: (e["score"], e["views_count"], e["reactions_count"]))
            top_art = artists_map.get(top_art_entry["artist_id"])
            total_score = sum(e["score"] for e in artist_entries)
            total_views = sum(e["views_count"] for e in artist_entries)
            total_listens = sum(e["listens_count"] for e in artist_entries)
            total_watches = sum(e["watches_count"] for e in artist_entries)
            total_unique = sum(e["unique_contents_count"] for e in artist_entries)
            total_likes = sum(e["likes_count"] for e in artist_entries)
            total_comments = sum(e["comments_count"] for e in artist_entries)
            total_reactions = total_likes + total_comments
            followed_cnt = sum(1 for e in artist_entries if e["is_following"])
            subs_cnt = sum(1 for e in artist_entries if e["subscription_tier"])
            total_tips = sum(e["tips_cfa"] for e in artist_entries)
            leaderboard_rows.append({
                "fan_id": fid,
                "display_name": fan_obj.display_name or (fan_obj.email.split("@")[0] if fan_obj.email else "Fan CDAR"),
                "avatar_url": fan_obj.avatar_url,
                "country": fan_obj.country or "CI",
                "is_me": bool(current_user and fid == current_user.id),
                "score": total_score,
                "badge": _fan_badge(total_score),
                "unique_contents_count": total_unique,
                "views_count": total_views,
                "listens_count": total_listens,
                "watches_count": total_watches,
                "likes_count": total_likes,
                "comments_count": total_comments,
                "reactions_count": total_reactions,
                "followed_artists_count": followed_cnt,
                "active_subscriptions_count": subs_cnt,
                "tips_cfa": total_tips,
                "top_artist_id": top_art.id if top_art else None,
                "top_artist_name": (top_art.stage_name or top_art.display_name) if top_art else None,
            })

        leaderboard_rows.sort(key=key_fn, reverse=True)
        for idx, r in enumerate(leaderboard_rows):
            r["rank"] = idx + 1

    # Résumé personnel global du fan connecté
    my_row_in_board = next((r for r in leaderboard_rows if r["is_me"]), None)
    my_summary = {
        "my_rank": my_row_in_board["rank"] if my_row_in_board else None,
        "total_ranked_fans": len(leaderboard_rows),
        "score": my_row_in_board["score"] if my_row_in_board else 0,
        "badge": my_row_in_board["badge"] if my_row_in_board else _fan_badge(0),
        "views_count": my_row_in_board["views_count"] if my_row_in_board else 0,
        "listens_count": my_row_in_board["listens_count"] if my_row_in_board else 0,
        "watches_count": my_row_in_board["watches_count"] if my_row_in_board else 0,
        "likes_count": my_row_in_board["likes_count"] if my_row_in_board else 0,
        "comments_count": my_row_in_board["comments_count"] if my_row_in_board else 0,
        "reactions_count": my_row_in_board["reactions_count"] if my_row_in_board else 0,
        "followed_artists_count": sum(1 for e in my_artist_rankings if e["is_following"]),
        "active_subscriptions_count": sum(1 for e in my_artist_rankings if e["subscription_tier"]),
        "top_artist": my_artist_rankings[0] if my_artist_rankings else None,
    }

    available_artists = [
        {
            "id": a.id,
            "stage_name": a.stage_name or a.display_name or "Créateur de Contenu CDAR",
            "avatar_url": a.avatar_url,
            "category": a.category or "Musique",
            "is_verified": bool(a.is_verified),
        }
        for a in artists
    ]

    return {
        "sort_by": sort_by,
        "artist_filter": artist_id or "all",
        "total_ranked_fans": len(leaderboard_rows),
        "rankings": leaderboard_rows,
        "my_artist_rankings": my_artist_rankings,
        "my_summary": my_summary,
        "available_artists": available_artists,
    }
