import uuid
from fastapi.testclient import TestClient

import app.main as m


def test_fan_ranking_by_views_listens_and_reactions():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    password = "Password123!"

    # 1. Créer 2 artistes validés par l'admin
    r_admin = client.post("/api/v1/auth/login", json={
        "login": "admin@cdar.ci",
        "password": password,
        "replace_oldest": True,
    })
    assert r_admin.status_code == 200, r_admin.text
    admin_token = r_admin.json()["access_token"]

    artists = []
    for idx in (1, 2):
        r_a = client.post("/api/v1/auth/register/artist", json={
            "email": f"rank_art{idx}_{uid}@cdar.ci",
            "password": password,
            "stage_name": f"Artiste Rank {idx} {uid}",
            "category": "Rap Ivoire",
            "country": "CI",
            "payout_momo_number": f"070102030{idx}",
            "payout_operator": "wave",
            "kyc_id_type": "cni",
            "kyc_id_document_recto_url": "data:image/png;base64,RECTO",
            "kyc_id_document_verso_url": "data:image/png;base64,VERSO",
        })
        assert r_a.status_code == 200, r_a.text
        art_token = r_a.json()["access_token"]
        art_id = r_a.json()["user_id"]
        assert client.post(
            f"/api/v1/admin/approve-artist/{art_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        ).status_code == 200
        r_post = client.post(
            "/api/v1/posts/",
            headers={"Authorization": f"Bearer {art_token}"},
            json={
                "title": f"Track {idx}",
                "caption": "Extrait",
                "content_type": "music",
                "visibility": "free",
                "media_url": "https://cdn.example.com/track.mp3",
            },
        )
        assert r_post.status_code == 200, r_post.text
        artists.append({"id": art_id, "post_id": r_post.json()["id"], "name": f"Artiste Rank {idx} {uid}"})

    art1, art2 = artists[0], artists[1]

    # 2. Créer 2 fans
    fans = []
    for idx in (1, 2):
        r_f = client.post("/api/v1/auth/register/fan", json={
            "email": f"rank_fan{idx}_{uid}@cdar.ci",
            "password": password,
            "display_name": f"Fan Rank {idx} {uid}",
            "country": "CI",
        })
        assert r_f.status_code == 200, r_f.text
        fans.append({"id": r_f.json()["user_id"], "token": r_f.json()["access_token"]})

    fan1, fan2 = fans[0], fans[1]

    # 3. Fan 1 écoute Artiste 1 (3 écoutes), suit Artiste 1, like + commente Artiste 1 ;
    #    Fan 1 écoute aussi Artiste 2 (1 écoute)
    for _ in range(3):
        r_eng1 = client.post(
            f"/api/v1/posts/{art1['post_id']}/engage",
            headers={"Authorization": f"Bearer {fan1['token']}"},
            json={"interaction_type": "listen"},
        )
        assert r_eng1.status_code == 200, r_eng1.text
    assert r_eng1.json()["view_count"] == 3

    assert client.post(
        f"/api/v1/posts/artists/{art1['id']}/follow",
        headers={"Authorization": f"Bearer {fan1['token']}"},
    ).status_code == 200
    assert client.post(
        f"/api/v1/posts/{art1['post_id']}/like",
        headers={"Authorization": f"Bearer {fan1['token']}"},
    ).status_code == 200
    assert client.post(
        f"/api/v1/posts/{art1['post_id']}/comments",
        headers={"Authorization": f"Bearer {fan1['token']}"},
        json={"content": "Lourd ce morceau !"},
    ).status_code == 200

    assert client.post(
        f"/api/v1/posts/{art2['post_id']}/engage",
        headers={"Authorization": f"Bearer {fan1['token']}"},
        json={"interaction_type": "listen"},
    ).status_code == 200

    # 4. Fan 2 écoute Artiste 1 une seule fois (1 écoute, 0 réaction)
    assert client.post(
        f"/api/v1/posts/{art1['post_id']}/engage",
        headers={"Authorization": f"Bearer {fan2['token']}"},
        json={"interaction_type": "listen"},
    ).status_code == 200

    # 5. Vérifier le classement de Fan 1 par artiste (Artiste 1 doit être #1 favori, et Fan 1 rang #1 / 2 chez Artiste 1)
    r_rank_f1 = client.get(
        f"/api/v1/posts/fans/ranking?artist_id={art1['id']}&sort_by=score",
        headers={"Authorization": f"Bearer {fan1['token']}"},
    )
    assert r_rank_f1.status_code == 200, r_rank_f1.text
    data_f1 = r_rank_f1.json()
    assert data_f1["my_summary"]["my_rank"] == 1
    assert data_f1["my_summary"]["views_count"] == 3
    assert data_f1["my_summary"]["listens_count"] == 3
    assert data_f1["my_summary"]["reactions_count"] == 2  # 1 like + 1 commentaire
    assert len(data_f1["my_artist_rankings"]) == 2
    assert data_f1["my_artist_rankings"][0]["artist_id"] == art1["id"]
    assert data_f1["my_artist_rankings"][0]["my_rank"] == 1
    assert data_f1["my_artist_rankings"][0]["total_fans"] == 2
    assert data_f1["my_artist_rankings"][0]["is_following"] is True

    # 6. Vérifier le classement pour Fan 2 chez Artiste 1 (rang #2 / 2) et tri par vues/écoutes
    r_rank_f2 = client.get(
        f"/api/v1/posts/fans/ranking?artist_id={art1['id']}&sort_by=views",
        headers={"Authorization": f"Bearer {fan2['token']}"},
    )
    assert r_rank_f2.status_code == 200, r_rank_f2.text
    data_f2 = r_rank_f2.json()
    assert data_f2["my_summary"]["my_rank"] == 2
    assert data_f2["rankings"][0]["fan_id"] == fan1["id"]
    assert data_f2["rankings"][1]["fan_id"] == fan2["id"]
    assert data_f2["rankings"][1]["is_me"] is True

    # 7. Vérifier le classement global des fans (sans artist_id)
    r_global = client.get(
        "/api/v1/posts/fans/ranking?sort_by=reactions",
        headers={"Authorization": f"Bearer {fan1['token']}"},
    )
    assert r_global.status_code == 200, r_global.text
    global_data = r_global.json()
    assert global_data["my_summary"]["reactions_count"] == 2
    assert global_data["my_summary"]["views_count"] == 4  # 3 sur art1 + 1 sur art2
    assert global_data["rankings"][0]["fan_id"] == fan1["id"]
    assert global_data["rankings"][0]["top_artist_id"] == art1["id"]
