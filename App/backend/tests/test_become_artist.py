import uuid
from fastapi.testclient import TestClient

import app.main as m


def test_fan_become_artist_full_lifecycle():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    fan_email = f"fan_to_artist_{uid}@cdar.ci"
    password = "Password123!"
    stage_name = f"Artiste {uid}"

    # 1. Inscription d'un Fan -> 1 session active
    r_reg = client.post("/api/v1/auth/register/fan", json={
        "email": fan_email,
        "password": password,
        "display_name": f"Fan {uid}",
        "country": "CI",
    })
    assert r_reg.status_code == 200, r_reg.text
    fan_data = r_reg.json()
    fan_token = fan_data["access_token"]
    fan_id = fan_data["user_id"]
    initial_sid = fan_data["session_id"]
    assert fan_data["role"] == "fan"
    assert fan_data["active_sessions_count"] == 1

    # 2. Tentative de passage Artiste sans pièces KYC recto/verso -> 400
    r_missing_kyc = client.post(
        "/api/v1/auth/become-artist",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "stage_name": stage_name,
            "category": "Musique",
            "payout_momo_number": "0701020304",
            "payout_operator": "Wave",
            "kyc_id_type": "CNI",
            "kyc_id_document_recto_url": "",
            "kyc_id_document_verso_url": "",
        },
    )
    assert r_missing_kyc.status_code == 400, r_missing_kyc.text

    # 3. Soumission valide du passage Fan -> Artiste (même session conservée)
    r_upgrade = client.post(
        "/api/v1/auth/become-artist",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "stage_name": stage_name,
            "display_name": f"Nom Civil {uid}",
            "category": "Musique",
            "bio": "Créateur sur CDAR",
            "country": "CI",
            "payout_momo_number": "0701020304",
            "payout_operator": "Wave",
            "kyc_id_type": "CNI",
            "kyc_id_document_recto_url": "data:image/png;base64,RECTO_TEST",
            "kyc_id_document_verso_url": "data:image/png;base64,VERSO_TEST",
        },
    )
    assert r_upgrade.status_code == 200, r_upgrade.text
    artist_data = r_upgrade.json()
    artist_token = artist_data["access_token"]
    assert artist_data["user_id"] == fan_id
    assert artist_data["role"] == "artist"
    assert artist_data["display_or_stage_name"] == stage_name
    assert artist_data["session_id"] == initial_sid
    assert artist_data["active_sessions_count"] == 1

    # 4. Vérification du profil: rôle artiste, kyc_status == pending
    r_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {artist_token}"})
    assert r_me.status_code == 200, r_me.text
    me_json = r_me.json()
    assert me_json["role"] == "artist"
    assert me_json["kyc_status"] == "pending"
    assert me_json["stage_name"] == stage_name

    # 5. Publication impossible tant que le KYC est en attente -> 403
    r_post_pending = client.post(
        "/api/v1/posts/",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={
            "title": "Premier son",
            "caption": "Test avant validation",
            "content_type": "music",
            "visibility": "free",
            "media_url": "https://cdn.example.com/track.mp3",
        },
    )
    assert r_post_pending.status_code == 403, r_post_pending.text

    # 6. Second appel à /become-artist refusé car déjà artiste -> 400
    r_again = client.post(
        "/api/v1/auth/become-artist",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={
            "stage_name": f"{stage_name}-bis",
            "category": "Musique",
            "payout_momo_number": "0701020304",
            "payout_operator": "Wave",
            "kyc_id_type": "CNI",
            "kyc_id_document_recto_url": "data:image/png;base64,RECTO_TEST",
            "kyc_id_document_verso_url": "data:image/png;base64,VERSO_TEST",
        },
    )
    assert r_again.status_code == 400, r_again.text

    # 7. Connexion Admin et validation KYC de l'artiste
    r_admin = client.post("/api/v1/auth/login", json={
        "login": "admin@cdar.ci",
        "password": "Password123!",
        "replace_oldest": True,
    })
    assert r_admin.status_code == 200, r_admin.text
    admin_token = r_admin.json()["access_token"]

    r_approve = client.post(
        f"/api/v1/admin/approve-artist/{fan_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert r_approve.status_code == 200, r_approve.text

    # 8. Une fois approuvé, l'artiste publie du contenu, a un portefeuille et 3 paliers d'abonnement
    r_post_ok = client.post(
        "/api/v1/posts/",
        headers={"Authorization": f"Bearer {artist_token}"},
        json={
            "title": "Premier son officiel",
            "caption": "Disponible pour la communauté",
            "content_type": "music",
            "visibility": "free",
            "media_url": "https://cdn.example.com/track.mp3",
        },
    )
    assert r_post_ok.status_code == 200, r_post_ok.text
    assert r_post_ok.json()["artist_id"] == fan_id

    r_wallet = client.get("/api/v1/wallet/balance", headers={"Authorization": f"Bearer {artist_token}"})
    assert r_wallet.status_code == 200, r_wallet.text
    assert r_wallet.json()["available_balance_cfa"] == 0.0

    r_tiers = client.get(f"/api/v1/subscriptions/artist/{fan_id}/tiers")
    assert r_tiers.status_code == 200, r_tiers.text
    assert len(r_tiers.json()) == 3
