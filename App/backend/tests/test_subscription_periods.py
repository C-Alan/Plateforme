import uuid
from fastapi.testclient import TestClient

import app.main as m


def test_artist_multi_period_subscriptions_and_discounts():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    password = "Password123!"
    artist_email = f"sub_art_{uid}@cdar.ci"
    fan_email = f"sub_fan_{uid}@cdar.ci"
    stage_name = f"Artiste Promo {uid}"

    # 1. Créer artiste et valider KYC via admin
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

    # 2. Validation tarif invalide (journalier < 100 F) -> 400
    r_bad = client.put(
        "/api/v1/subscriptions/my-tiers",
        headers={"Authorization": f"Bearer {artist_token}"},
        json=[
            {
                "tier": "simple",
                "price_cfa": 5000,
                "daily_enabled": True,
                "daily_price_cfa": 50,
            }
        ],
    )
    assert r_bad.status_code == 400, r_bad.text

    # 3. Configuration des 4 périodes & réductions (Simple: journalier 300F, mensuel 6000F, trimestre -15%, annuel -30%)
    r_update = client.put(
        "/api/v1/subscriptions/my-tiers",
        headers={"Authorization": f"Bearer {artist_token}"},
        json=[
            {
                "tier": "simple",
                "price_cfa": 6000,
                "description": "Offre Standard multi-périodes",
                "daily_enabled": True,
                "daily_price_cfa": 300,
                "quarterly_enabled": True,
                "quarterly_discount_percent": 15,
                "yearly_enabled": True,
                "yearly_discount_percent": 30,
            },
            {
                "tier": "vip",
                "price_cfa": 10000,
                "description": "Offre VIP multi-périodes",
                "daily_enabled": True,
                "daily_price_cfa": 500,
                "quarterly_enabled": True,
                "quarterly_discount_percent": 20,
                "yearly_enabled": True,
                "yearly_discount_percent": 35,
            },
            {
                "tier": "super_fan",
                "price_cfa": 25000,
                "description": "Offre Super Fan sans pass journalier",
                "daily_enabled": False,
                "quarterly_enabled": True,
                "quarterly_discount_percent": 10,
                "yearly_enabled": True,
                "yearly_discount_percent": 25,
            },
        ],
    )
    assert r_update.status_code == 200, r_update.text

    # Vérifier la grille publique retournée aux fans
    r_tiers = client.get(f"/api/v1/subscriptions/artist/{artist_id}/tiers")
    assert r_tiers.status_code == 200, r_tiers.text
    tiers_by_key = {t["tier"]: t for t in r_tiers.json()}

    simple_cfg = tiers_by_key["simple"]
    assert simple_cfg["daily_price_cfa"] == 300.0
    assert simple_cfg["quarterly_price_cfa"] == 15300.0  # 6000 * 3 * 0.85
    assert simple_cfg["quarterly_discount_percent"] == 15.0
    assert simple_cfg["yearly_price_cfa"] == 50400.0  # 6000 * 12 * 0.70
    assert simple_cfg["yearly_discount_percent"] == 30.0
    assert len(simple_cfg["period_options"]) == 4

    q_opt = next(p for p in simple_cfg["period_options"] if p["period"] == "quarterly")
    assert q_opt["duration_days"] == 90
    assert q_opt["savings_cfa"] == 2700.0

    # 4. Inscription d'un Fan et paiements sur différentes périodes
    r_fan = client.post("/api/v1/auth/register/fan", json={
        "email": fan_email,
        "password": password,
        "display_name": f"Fan {uid}",
        "country": "CI",
    })
    assert r_fan.status_code == 200, r_fan.text
    fan_token = r_fan.json()["access_token"]

    # 4a. Période désactivée (super_fan + daily) -> refusée (400)
    r_disabled = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "artist_id": artist_id,
            "transaction_type": "subscription",
            "payment_method": "wave",
            "amount_cfa": 1000,
            "meta_id": "super_fan",
            "billing_period": "daily",
        },
    )
    assert r_disabled.status_code == 400, r_disabled.text

    # 4b. Pass Journalier Simple (le backend applique bien 300 F même si amount_cfa envoyé est différent)
    r_daily = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "artist_id": artist_id,
            "transaction_type": "subscription",
            "payment_method": "wave",
            "amount_cfa": 999,
            "meta_id": "simple",
            "billing_period": "daily",
        },
    )
    assert r_daily.status_code == 200, r_daily.text
    assert r_daily.json()["gross_amount_cfa"] == 300.0
    assert r_daily.json()["net_artist_cfa"] == 240.0

    # 4c. Abonnement Trimestriel VIP (-20% sur 30 000 = 24 000 F)
    r_quarterly = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "artist_id": artist_id,
            "transaction_type": "subscription",
            "payment_method": "orange_money",
            "amount_cfa": 24000,
            "meta_id": "vip",
            "billing_period": "quarterly",
        },
    )
    assert r_quarterly.status_code == 200, r_quarterly.text
    assert r_quarterly.json()["gross_amount_cfa"] == 24000.0
    assert r_quarterly.json()["net_artist_cfa"] == 19200.0

    # 4d. Abonnement Annuel Super Fan (-25% sur 300 000 = 225 000 F)
    r_yearly = client.post(
        "/api/v1/payments/checkout",
        headers={"Authorization": f"Bearer {fan_token}"},
        json={
            "artist_id": artist_id,
            "transaction_type": "subscription",
            "payment_method": "mtn_momo",
            "amount_cfa": 225000,
            "meta_id": "super_fan",
            "billing_period": "yearly",
        },
    )
    assert r_yearly.status_code == 200, r_yearly.text
    assert r_yearly.json()["gross_amount_cfa"] == 225000.0

    # 5. Vérifier l'historique des abonnements du fan
    r_my_subs = client.get("/api/v1/subscriptions/my-subscriptions", headers={"Authorization": f"Bearer {fan_token}"})
    assert r_my_subs.status_code == 200, r_my_subs.text
    subs = r_my_subs.json()
    assert len(subs) == 3
    by_tier = {s["tier"]: s for s in subs}
    assert by_tier["simple"]["billing_period"] == "daily"
    assert by_tier["simple"]["duration_days"] == 1
    assert by_tier["simple"]["artist_name"] == stage_name
    assert by_tier["vip"]["billing_period"] == "quarterly"
    assert by_tier["vip"]["duration_days"] == 90
    assert by_tier["super_fan"]["billing_period"] == "yearly"
    assert by_tier["super_fan"]["duration_days"] == 365
