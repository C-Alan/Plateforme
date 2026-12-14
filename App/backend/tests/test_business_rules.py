import uuid
from fastapi.testclient import TestClient

import app.main as m


PASSWORD = "Password123!"


def _login_admin(client: TestClient) -> str:
    r = client.post("/api/v1/auth/login", json={
        "login": "admin@cdar.ci",
        "password": PASSWORD,
        "replace_oldest": True,
    })
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _register_artist(client: TestClient, admin_token: str, uid: str, idx: int = 1, approve: bool = True) -> dict:
    r = client.post("/api/v1/auth/register/artist", json={
        "email": f"rg_art_{idx}_{uid}@cdar.ci",
        "password": PASSWORD,
        "stage_name": f"Artiste RG {idx} {uid}",
        "category": "Musique",
        "country": "CI",
        "payout_momo_number": f"07090807{idx:02d}",
        "payout_operator": "wave",
        "kyc_id_type": "cni",
        "kyc_id_document_recto_url": "data:image/png;base64,RECTO",
        "kyc_id_document_verso_url": "data:image/png;base64,VERSO",
    })
    assert r.status_code == 200, r.text
    data = r.json()
    if approve:
        res = client.post(
            f"/api/v1/admin/approve-artist/{data['user_id']}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert res.status_code == 200, res.text
    return {"id": data["user_id"], "token": data["access_token"], "name": f"Artiste RG {idx} {uid}"}


def _register_fan(client: TestClient, uid: str, idx: int = 1) -> dict:
    r = client.post("/api/v1/auth/register/fan", json={
        "email": f"rg_fan_{idx}_{uid}@cdar.ci",
        "password": PASSWORD,
        "display_name": f"Fan RG {idx} {uid}",
        "country": "CI",
    })
    assert r.status_code == 200, r.text
    data = r.json()
    return {"id": data["user_id"], "token": data["access_token"], "email": f"rg_fan_{idx}_{uid}@cdar.ci"}


def test_payment_integrity_ppv_bounds_and_live_tickets():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    admin_token = _login_admin(client)
    artist = _register_artist(client, admin_token, uid, idx=1, approve=True)
    unverified_artist = _register_artist(client, admin_token, uid, idx=2, approve=False)
    fan = _register_fan(client, uid, idx=1)

    # 1. PPV hors bornes [500, 250 000] refusé
    r_bad_ppv = client.post(
        "/api/v1/posts/",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={
            "title": "Trop bas",
            "content_type": "music",
            "visibility": "ppv",
            "price_cfa": 100.0,
            "media_url": "https://cdn.example.com/bad.mp3",
        },
    )
    assert r_bad_ppv.status_code == 400, r_bad_ppv.text

    r_good_ppv = client.post(
        "/api/v1/posts/",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={
            "title": "Single Exclusif",
            "content_type": "music",
            "visibility": "ppv",
            "price_cfa": 2000.0,
            "media_url": "https://cdn.example.com/good.mp3",
        },
    )
    assert r_good_ppv.status_code == 200, r_good_ppv.text
    post_id = r_good_ppv.json()["id"]

    # 2. Paiement ou pourboire vers artiste non vérifié bloqué
    r_unverified_tip = client.post(
        "/api/v1/payments/tip",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"artist_id": unverified_artist["id"], "amount_cfa": 1000.0, "payment_method": "orange_money"},
    )
    assert r_unverified_tip.status_code == 404, r_unverified_tip.text

    # 3. Auto-paiement bloqué
    r_self_tip = client.post(
        "/api/v1/payments/tip",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"artist_id": artist["id"], "amount_cfa": 1000.0, "payment_method": "wave"},
    )
    assert r_self_tip.status_code == 400

    # 4. Falsification du prix PPV côté client rejetée
    r_tamper = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={
            "artist_id": artist["id"],
            "transaction_type": "ppv_purchase",
            "amount_cfa": 100.0,
            "payment_method": "orange_money",
            "meta_id": post_id,
        },
    )
    assert r_tamper.status_code == 400

    # 5. Achat PPV valide puis blocage du doublon
    r_buy = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={
            "artist_id": artist["id"],
            "transaction_type": "ppv_purchase",
            "amount_cfa": 2000.0,
            "payment_method": "orange_money",
            "meta_id": post_id,
        },
    )
    assert r_buy.status_code == 200, r_buy.text

    r_dup = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={
            "artist_id": artist["id"],
            "transaction_type": "ppv_purchase",
            "amount_cfa": 2000.0,
            "payment_method": "orange_money",
            "meta_id": post_id,
        },
    )
    assert r_dup.status_code == 400

    # 6. Ticket Live PPV -> transaction LIVE_TICKET, auto-achat refusé
    r_live = client.post(
        "/api/v1/lives",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={
            "title": "Concert Privé",
            "description": "Live payant",
            "access_type": "ppv_ticket",
            "ticket_price_cfa": 3000.0,
        },
    )
    assert r_live.status_code == 200, r_live.text
    live_id = r_live.json()["id"]

    r_start = client.post(
        f"/api/v1/lives/{live_id}/start",
        headers={"Authorization": f"Bearer {artist['token']}"},
    )
    assert r_start.status_code == 200, r_start.text

    r_self_ticket = client.post(
        f"/api/v1/lives/{live_id}/ticket",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"payment_method": "orange_money"},
    )
    assert r_self_ticket.status_code == 400

    r_ticket = client.post(
        f"/api/v1/lives/{live_id}/ticket",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"payment_method": "orange_money"},
    )
    assert r_ticket.status_code == 200, r_ticket.text

    r_txns = client.get("/api/v1/payments/my-transactions", headers={"Authorization": f"Bearer {fan['token']}"})
    assert r_txns.status_code == 200
    types = [t["transaction_type"] for t in r_txns.json()]
    assert "live_ticket" in types


def test_subscription_tier_hierarchy_and_auto_renew():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    admin_token = _login_admin(client)
    artist = _register_artist(client, admin_token, uid, idx=3, approve=True)
    fan = _register_fan(client, uid, idx=2)

    # 1. Hiérarchie invalide VIP < Simple refusée
    r_bad_tiers = client.put(
        "/api/v1/subscriptions/my-tiers",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json=[
            {"tier": "simple", "price_cfa": 5000},
            {"tier": "vip", "price_cfa": 2000},
            {"tier": "super_fan", "price_cfa": 10000},
        ],
    )
    assert r_bad_tiers.status_code == 400

    r_good_tiers = client.put(
        "/api/v1/subscriptions/my-tiers",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json=[
            {"tier": "simple", "price_cfa": 2000},
            {"tier": "vip", "price_cfa": 5000},
            {"tier": "super_fan", "price_cfa": 10000},
        ],
    )
    assert r_good_tiers.status_code == 200, r_good_tiers.text

    # 2. Souscription Simple + bascule auto_renew + cancel conservant le statut actif
    r_sub_simple = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={
            "artist_id": artist["id"],
            "transaction_type": "subscription",
            "amount_cfa": 2000.0,
            "payment_method": "wave",
            "meta_id": "simple:monthly",
        },
    )
    assert r_sub_simple.status_code == 200, r_sub_simple.text

    r_subs = client.get("/api/v1/subscriptions/my-subscriptions", headers={"Authorization": f"Bearer {fan['token']}"})
    assert r_subs.status_code == 200
    simple_sub = r_subs.json()[0]
    assert simple_sub["auto_renew"] is True

    r_cancel = client.post(
        f"/api/v1/subscriptions/{simple_sub['id']}/cancel",
        headers={"Authorization": f"Bearer {fan['token']}"},
    )
    assert r_cancel.status_code == 200, r_cancel.text
    assert r_cancel.json()["auto_renew"] is False
    assert r_cancel.json()["status"] == "active"

    # Réactiver puis vérifier coupure automatique lors d'un upgrade vers VIP
    r_react = client.patch(
        f"/api/v1/subscriptions/{simple_sub['id']}/auto-renew",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"auto_renew": True},
    )
    assert r_react.status_code == 200
    assert r_react.json()["auto_renew"] is True

    r_sub_vip = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={
            "artist_id": artist["id"],
            "transaction_type": "subscription",
            "amount_cfa": 5000.0,
            "payment_method": "wave",
            "meta_id": "vip:monthly",
        },
    )
    assert r_sub_vip.status_code == 200, r_sub_vip.text

    subs_after = client.get("/api/v1/subscriptions/my-subscriptions", headers={"Authorization": f"Bearer {fan['token']}"}).json()
    by_id = {s["id"]: s for s in subs_after}
    assert by_id[simple_sub["id"]]["auto_renew"] is False


def test_payout_threshold_admin_review_and_momo_password_guard():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    admin_token = _login_admin(client)
    artist = _register_artist(client, admin_token, uid, idx=4, approve=True)
    fan = _register_fan(client, uid, idx=3)

    # Créditer le wallet artiste à 80% de 160 000 = 128 000 F CFA
    r_tip = client.post(
        "/api/v1/payments/tip",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"artist_id": artist["id"], "amount_cfa": 160000.0, "payment_method": "orange_money"},
    )
    assert r_tip.status_code == 200, r_tip.text

    # 1. Modification du numéro MoMo d'un artiste certifié sans mot de passe refusée
    r_momo_no_pw = client.put(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"payout_momo_number": "0799887766"},
    )
    assert r_momo_no_pw.status_code == 400

    r_momo_ok = client.put(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"payout_momo_number": "0799887766", "current_password": PASSWORD},
    )
    assert r_momo_ok.status_code == 200

    # 2. Retrait < 50 000 F instantané ; >= 50 000 F en attente Admin
    r_small = client.post(
        "/api/v1/wallet/payout-request",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"amount_cfa": 10000.0, "operator": "wave", "destination_number": "0799887766"},
    )
    assert r_small.status_code == 200, r_small.text
    assert r_small.json()["status"] == "completed"

    r_large = client.post(
        "/api/v1/wallet/payout-request",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"amount_cfa": 55000.0, "operator": "wave", "destination_number": "0799887766"},
    )
    assert r_large.status_code == 200, r_large.text
    large_id = r_large.json()["id"]
    assert r_large.json()["status"] == "pending"

    # Rejet admin -> recrédite les 55 000 F sur available_balance_cfa
    r_rej = client.post(
        f"/api/v1/admin/payouts/{large_id}/review",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "reject", "admin_note": "Vérification complémentaire"},
    )
    assert r_rej.status_code == 200, r_rej.text
    assert r_rej.json()["status"] == "rejected"
    assert r_rej.json()["available_balance_cfa"] == 118000.0

    # Nouveau retrait >= 50 000 -> Approbation admin
    r_large2 = client.post(
        "/api/v1/wallet/payout-request",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"amount_cfa": 60000.0, "operator": "wave", "destination_number": "0799887766"},
    )
    assert r_large2.status_code == 200
    large2_id = r_large2.json()["id"]

    r_app = client.post(
        f"/api/v1/admin/payouts/{large2_id}/review",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "approve", "admin_note": "Virement validé"},
    )
    assert r_app.status_code == 200, r_app.text
    assert r_app.json()["status"] == "completed"


def test_service_budget_lock_dispute_and_arbitration():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    admin_token = _login_admin(client)
    artist = _register_artist(client, admin_token, uid, idx=5, approve=True)
    fan = _register_fan(client, uid, idx=4)

    # Créer et accepter un service
    r_srv = client.post(
        "/api/v1/services/",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={
            "artist_id": artist["id"],
            "service_type": "Dédicace Vidéo",
            "title": "Dédicace Anniversaire",
            "description": "Souhait d'anniversaire personnalisé",
            "proposed_budget_cfa": 25000.0,
        },
    )
    assert r_srv.status_code == 200, r_srv.text
    srv_id = r_srv.json()["id"]

    r_acc = client.post(
        f"/api/v1/services/{srv_id}/respond",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"status": "accepted"},
    )
    assert r_acc.status_code == 200

    # Tentative de modifier le budget après acceptation -> refusée
    r_lock = client.post(
        f"/api/v1/services/{srv_id}/messages",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"content": "Je change le prix", "proposed_budget_cfa": 1000.0},
    )
    assert r_lock.status_code == 400

    # Mise en séquestre, ouverture de litige et arbitrage Admin force_release
    r_esc = client.post(
        f"/api/v1/services/{srv_id}/pay-escrow",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"payment_method": "wave"},
    )
    assert r_esc.status_code == 200, r_esc.text
    assert r_esc.json()["payment_status"] == "escrowed"

    r_disp = client.post(
        f"/api/v1/services/{srv_id}/dispute",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"reason": "Délai dépassé sans nouvelle"},
    )
    assert r_disp.status_code == 200, r_disp.text
    assert r_disp.json()["payment_status"] == "disputed"

    r_rel = client.post(
        f"/api/v1/services/admin/{srv_id}/regulate",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "force_release", "admin_note": "Preuve de livraison conforme"},
    )
    assert r_rel.status_code == 200, r_rel.text
    assert r_rel.json()["payment_status"] == "released"
    assert r_rel.json()["status"] == "accepted"
    assert r_rel.json()["completed_at"] is not None

    w = client.get("/api/v1/wallet/balance", headers={"Authorization": f"Bearer {artist['token']}"}).json()
    assert w["available_balance_cfa"] == 20000.0  # 80% de 25 000 F

    # Une fois finalisé, toute nouvelle action (chat, livraison, décision, régulation) est bloquée (400)
    assert client.post(
        f"/api/v1/services/{srv_id}/messages",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"content": "Message après clôture"},
    ).status_code == 400
    assert client.post(
        f"/api/v1/services/{srv_id}/deliver",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"delivery_note": "Seconde livraison"},
    ).status_code == 400
    assert client.post(
        f"/api/v1/services/{srv_id}/respond",
        headers={"Authorization": f"Bearer {fan['token']}"},
        json={"status": "cancelled"},
    ).status_code == 400
    assert client.post(
        f"/api/v1/services/admin/{srv_id}/regulate",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"action": "warn", "admin_note": "Test post-finalisation"},
    ).status_code == 400


def test_kyc_reject_resubmit_report_quarantine_suspension_and_audit():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    admin_token = _login_admin(client)
    artist = _register_artist(client, admin_token, uid, idx=6, approve=False)
    verified_art = _register_artist(client, admin_token, uid, idx=7, approve=True)

    # 1. Rejet KYC avec motif puis resoumission
    r_rej = client.post(
        f"/api/v1/admin/reject-artist/{artist['id']}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"reason": "Verso de la CNI flou"},
    )
    assert r_rej.status_code == 200, r_rej.text
    assert r_rej.json()["kyc_status"] == "rejected"
    assert r_rej.json()["kyc_rejection_reason"] == "Verso de la CNI flou"

    r_resub = client.put(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {artist['token']}"},
        json={"resubmit_kyc": True, "kyc_id_document_verso_url": "data:image/png;base64,NEW_VERSO"},
    )
    assert r_resub.status_code == 200
    assert r_resub.json()["kyc_status"] == "pending"
    assert r_resub.json()["kyc_rejection_reason"] is None

    # 2. Mise en quarantaine automatique à 5 signalements
    r_post = client.post(
        "/api/v1/posts/",
        headers={"Authorization": f"Bearer {verified_art['token']}"},
        json={
            "title": "Post Sensible",
            "content_type": "photo",
            "visibility": "free",
            "media_url": "https://cdn.example.com/post.jpg",
        },
    )
    assert r_post.status_code == 200, r_post.text
    post_id = r_post.json()["id"]

    fans = [_register_fan(client, uid, idx=10 + i) for i in range(5)]
    for f in fans:
        rr = client.post(
            f"/api/v1/posts/{post_id}/report",
            headers={"Authorization": f"Bearer {f['token']}"},
            json={"reason": "Contenu inapproprié"},
        )
        assert rr.status_code == 200
    assert rr.json()["sensitivity_status"] == "pending_review"

    # 3. Changement de mot de passe révoque les autres sessions
    target_fan = fans[0]
    r_log2 = client.post("/api/v1/auth/login", json={"login": target_fan["email"], "password": PASSWORD})
    assert r_log2.status_code == 200
    token_other = r_log2.json()["access_token"]

    r_pw = client.put(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {target_fan['token']}"},
        json={"current_password": PASSWORD, "new_password": "NewPassword123!"},
    )
    assert r_pw.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token_other}"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {target_fan['token']}"}).status_code == 200

    # 4. Suspension compte révoque immédiatement les sessions restantes + audit log présent
    r_susp = client.post(
        f"/api/v1/admin/users/{target_fan['id']}/suspend",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"reason": "Comportement abusif"},
    )
    assert r_susp.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {target_fan['token']}"}).status_code == 401

    r_logs = client.get("/api/v1/admin/audit-logs", headers={"Authorization": f"Bearer {admin_token}"})
    assert r_logs.status_code == 200
    actions = [l["action"] for l in r_logs.json()]
    assert "user_suspend" in actions
    assert "kyc_reject" in actions
