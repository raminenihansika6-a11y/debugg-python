USER = {"name": "Asha", "email": "Asha@Example.com", "password": "secret123"}


def test_register_starts_with_zero_score_and_user_role(client):
    r = client.post("/auth/register", json=USER)
    assert r.status_code == 201
    u = r.json()["user"]
    assert (u["xp"], u["solved"], u["streak"], u["role"]) == (0, 0, 0, "user")
    assert u["email"] == "asha@example.com"
    assert "password" not in u and "password_hash" not in u


def test_client_cannot_choose_role_or_xp(client):
    r = client.post("/auth/register", json={**USER, "role": "dev", "xp": 9999})
    u = r.json()["user"]
    assert u["role"] == "user" and u["xp"] == 0


def test_duplicate_email_rejected(client):
    client.post("/auth/register", json=USER)
    assert client.post("/auth/register", json=USER).status_code == 409


def test_login_and_me(client):
    client.post("/auth/register", json=USER)
    r = client.post("/auth/login", json={"email": "asha@example.com", "password": "secret123"})
    assert r.status_code == 200
    token = r.json()["access_token"]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200 and me.json()["name"] == "Asha"


def test_wrong_password_rejected(client):
    client.post("/auth/register", json=USER)
    r = client.post("/auth/login", json={"email": "asha@example.com", "password": "nope-nope"})
    assert r.status_code == 401


def test_me_requires_token(client):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
