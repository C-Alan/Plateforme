import uuid
from fastapi.testclient import TestClient

import app.main as m


def test_artist_certification_badge_fields_across_endpoints():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    password = "Password123!"
    artist_email = f"badge_art_{uid}@cdar.ci"
    fan_email = f"badge_fan_{uid}@cdar.ci"
    stage_name = f"Star Certifiée {uid}"

    # 1. Inscription d'un artiste (KYC initialement en attente -> is_verified == False)
    r_art = client.post("/api/v1/auth/register/artist", json={
        "email": artist_email,
        "password": password,
        "stage_name": stage_name,
        "category": "Musique",
        "country": "CI",
        "payout_momo_number": "0701020304",
        "payout_operator": "wave",
        "kyc_id_type": "cni",
        "kyc_id_document_recto_url": "data:image/png;base64,RECTO",
        "kyc_id_document_verso_url": "data:image/png;base64,VERSO",
    })
    assert r_art.status_code == 200, r_art.text
    artist_token = r_art.json()["access_token"]
    artist_id = r_art.json()["user_id"]

    r_me_pending = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {artist_token}"})
    assert r_me_pending.status_code == 200, r_me_pending.text
    assert r_me_pending.json()["kyc_status"] == "pending"
    assert r_me_pending.json()["is_verified"] is False

    # 2. Inscription d'un fan -> is_verified == False
    r_fan = client.post("/api/v1/auth/register/fan", json={
        "email": fan_email,
        "password": password,
        "display_name": f"Fan {uid}",
        "country": "CI",
    })
    assert r_fan.status_code == 200, r_fan.text
    fan_token = r_fan.json()["access_token"]

    r_fan_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {fan_token}"})
    assert r_fan_me.status_code == 200, r_fan_me.text
    assert r_fan_me.json()["is_verified"] is False

    # Avant approbation admin, l'artiste n'apparaît pas dans la liste publique certifiée
    r_artists_before = client.get("/api/v1/posts/artists")
    assert r_artists_before.status_code == 200
    assert not any(a["id"] == artist_id for a in r_artists_before.json())

    # 3. Approbation par le Super Admin -> is_verified == True
    r_admin = client.post("/api/v1/auth/login", json={
        "login": "admin@cdar.ci",
        "password": "Password123!",
        "replace_oldest": True,
    })
    assert r_admin.status_code == 200, r_admin.text
    admin_token = r_admin.json()["access_token"]

    r_approve = client.post(
        f"/api/v1/admin/approve-artist/{artist_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert r_approve.status_code == 200, r_approve.text

    r_me_verified = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {artist_token}"})
    assert r_me_verified.status_code == 200, r_me_verified.text
    assert r_me_verified.json()["kyc_status"] == "verified"
    assert r_me_verified.json()["is_verified"] is True

    # 4. Catalogue public & classement exposent is_verified == True
    r_artists_after = client.get("/api/v1/posts/artists")
    assert r_artists_after.status_code == 200
    matched_art = next((a for a in r_artists_after.json() if a["id"] == artist_id), None)
    assert matched_art is not None
    assert matched_art["kyc_status"] == "verified"
    assert matched_art["is_verified"] is True

    r_ranking = client.get("/api/v1/posts/artists/ranking")
    assert r_ranking.status_code == 200
    ranked_art = next((a for a in r_ranking.json()["rankings"] if a["artist_id"] == artist_id), None)
    assert ranked_art is not None
    assert ranked_art["is_verified"] is True

    # 5. Publication + commentaires : artist_verified == True et author_verified selon l'auteur
    r_post = client.post(
        "/api/v1/posts/",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={
            "title": "Single Certifié",
            "caption": "Extrait officiel",
            "content_type": "music",
            "visibility": "free",
            "media_url": "https://cdn.example.com/single.mp3",
        },
    )
    assert r_post.status_code == 200, r_post.text
    post_json = r_post.json()
    post_id = post_json["id"]
    assert post_json["artist_verified"] is True

    r_feed = client.get("/api/v1/posts/feed")
    assert r_feed.status_code == 200
    feed_post = next((p for p in r_feed.json() if p["id"] == post_id), None)
    assert feed_post is not None
    assert feed_post["artist_verified"] is True

    r_c_art = client.post(
        f"/api/v1/posts/{post_id}/comments",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={"content": "Merci la famille !"},
    )
    assert r_c_art.status_code == 200, r_c_art.text
    assert r_c_art.json()["author_verified"] is True

    r_c_fan = client.post(
        f"/api/v1/posts/{post_id}/comments",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={"content": "Super son !"},
    )
    assert r_c_fan.status_code == 200, r_c_fan.text
    assert r_c_fan.json()["author_verified"] is False

    # 6. Lives : artist_verified == True
    r_live = client.post(
        "/api/v1/lives",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={
            "title": f"Showcase {uid}",
            "access_type": "free",
        },
    )
    assert r_live.status_code == 200, r_live.text
    assert r_live.json()["artist_verified"] is True

    r_lives_active = client.get("/api/v1/lives/active", headers={"Authorization": f"Bearer {fan_token}"})
    assert r_lives_active.status_code == 200
    active_live = next((l for l in r_lives_active.json() if l["id"] == r_live.json()["id"]), None)
    assert active_live is not None
    assert active_live["artist_verified"] is True

    # 7. Communauté & Services : artist_verified == True
    r_comm = client.post(
        "/api/v1/community/create",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={"name": f"Club {uid}"},
    )
    assert r_comm.status_code == 200, r_comm.text

    r_comm_list = client.get(f"/api/v1/community/list?artist_id={artist_id}")
    assert r_comm_list.status_code == 200, r_comm_list.text
    assert len(r_comm_list.json()) == 1
    assert r_comm_list.json()[0]["artist_verified"] is True

    r_srv = client.post(
        "/api/v1/services/",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "artist_id": artist_id,
            "service_type": "Dédicace Vidéo",
            "title": "Joyeux anniversaire",
            "description": "Message vidéo personnalisé svp",
            "proposed_budget_cfa": 15000,
        },
    )
    assert r_srv.status_code == 200, r_srv.text
    assert r_srv.json()["artist_verified"] is True
