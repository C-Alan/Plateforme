import uuid
from fastapi.testclient import TestClient

import app.main as m


def test_max_two_simultaneous_sessions():
    client = TestClient(m.app)
    uid = uuid.uuid4().hex[:8]
    email = f"session_fan_{uid}@cdar.ci"
    password = "Password123!"

    # Inscription -> crée la session 1
    r_reg = client.post("/api/v1/auth/register/fan", json={
        "email": email,
        "password": password,
        "display_name": f"Fan {uid}",
        "country": "CI",
    })
    assert r_reg.status_code == 200, r_reg.text
    t1 = r_reg.json()["access_token"]
    assert r_reg.json()["active_sessions_count"] == 1

    # Connexion 2 -> crée la session 2 (les 2 sessions restent actives simultanément)
    r_l2 = client.post("/api/v1/auth/login", json={"login": email, "password": password})
    assert r_l2.status_code == 200, r_l2.text
    t2 = r_l2.json()["access_token"]
    assert r_l2.json()["active_sessions_count"] == 2

    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t1}"}).status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t2}"}).status_code == 200

    # Connexion 3 sans replace_oldest -> refusée (409)
    r_l3_blocked = client.post("/api/v1/auth/login", json={"login": email, "password": password})
    assert r_l3_blocked.status_code == 409, r_l3_blocked.text

    # Connexion 3 avec replace_oldest=True -> autorisée et déconnecte la session 1
    r_l3_replace = client.post("/api/v1/auth/login", json={
        "login": email,
        "password": password,
        "replace_oldest": True,
    })
    assert r_l3_replace.status_code == 200, r_l3_replace.text
    t3 = r_l3_replace.json()["access_token"]
    assert r_l3_replace.json()["active_sessions_count"] == 2

    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t1}"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t2}"}).status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t3}"}).status_code == 200

    # Logout de la session 2 -> libère un emplacement
    r_out = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {t2}"})
    assert r_out.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {t2}"}).status_code == 401

    # Connexion 4 réussit maintenant sans replace_oldest
    r_l4 = client.post("/api/v1/auth/login", json={"login": email, "password": password})
    assert r_l4.status_code == 200, r_l4.text
    assert r_l4.json()["active_sessions_count"] == 2
