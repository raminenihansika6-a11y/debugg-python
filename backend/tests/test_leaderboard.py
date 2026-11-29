from app.models import User


def make_users(client, specs):
    """specs: (name, xp, solved, streak) -> returns {name: auth headers}"""
    headers = {}
    for name, xp, solved, streak in specs:
        r = client.post("/auth/register", json={"name": name, "email": f"{name.lower()}@x.com", "password": "secret123"})
        headers[name] = {"Authorization": f"Bearer {r.json()['access_token']}"}
        with client.Session() as db:
            u = db.query(User).filter_by(email=f"{name.lower()}@x.com").one()
            u.xp, u.solved, u.streak = xp, solved, streak
            db.commit()
    return headers


def test_requires_login(client):
    assert client.get("/leaderboard").status_code == 401


def test_ranked_by_xp_with_tiebreaks_and_you_flag(client):
    h = make_users(client, [("Ann", 100, 2, 1), ("Bob", 300, 5, 4), ("Cid", 100, 3, 2), ("Dee", 100, 3, 0)])
    body = client.get("/leaderboard", headers=h["Cid"]).json()
    assert [e["name"] for e in body["entries"]] == ["Bob", "Cid", "Dee", "Ann"]  # xp, then solved, then oldest
    assert [e["rank"] for e in body["entries"]] == [1, 2, 3, 4]
    assert [e["is_you"] for e in body["entries"]] == [False, True, False, False]
    assert body["me"]["name"] == "Cid" and body["me"]["rank"] == 2
    assert body["total_players"] == 4


def test_only_public_fields_are_exposed(client):
    h = make_users(client, [("Ann", 10, 1, 1)])
    body = client.get("/leaderboard", headers=h["Ann"]).json()
    assert set(body["entries"][0]) == {"rank", "id", "name", "avatar", "xp", "solved", "streak", "is_you"}
    assert "@" not in str(body)


def test_limit_and_my_rank_outside_the_top(client):
    h = make_users(client, [("Ann", 500, 9, 1), ("Bob", 400, 8, 1), ("Cid", 10, 1, 1)])
    body = client.get("/leaderboard?limit=2", headers=h["Cid"]).json()
    assert [e["name"] for e in body["entries"]] == ["Ann", "Bob"]
    assert not any(e["is_you"] for e in body["entries"])
    assert body["me"]["rank"] == 3 and body["me"]["name"] == "Cid"  # still told where they stand
    assert client.get("/leaderboard?limit=0", headers=h["Cid"]).status_code == 422
    assert client.get("/leaderboard?limit=101", headers=h["Cid"]).status_code == 422


def test_devs_are_not_ranked_or_listed(client, dev_headers):
    h = make_users(client, [("Ann", 5, 1, 1)])
    body = client.get("/leaderboard", headers=dev_headers).json()
    assert [e["name"] for e in body["entries"]] == ["Ann"] and body["me"] is None
    assert body["total_players"] == 1


def test_solving_moves_you_up(client, fake_judge):
    from app.judge import JudgeResult
    h = make_users(client, [("Ann", 40, 1, 1), ("Bob", 0, 0, 0)])
    assert client.get("/leaderboard", headers=h["Bob"]).json()["me"]["rank"] == 2
    lines = client.get("/challenges/101", headers=h["Bob"]).json()["lines"]
    lines[1] = "    for i in range(1, 6):"
    client.post("/challenges/101/solve", json={"lines": lines}, headers=h["Bob"])  # +50 XP
    assert client.get("/leaderboard", headers=h["Bob"]).json()["me"]["rank"] == 1
