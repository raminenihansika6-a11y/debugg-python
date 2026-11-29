from sqlalchemy import func, select

from app.models import Comment, Like


def new_post(client, headers, text="How do I spot off-by-one bugs?"):
    return client.post("/posts", json={"text": text}, headers=headers)


def test_requires_login(client):
    assert client.get("/posts").status_code == 401
    assert client.post("/posts", json={"text": "hi"}).status_code == 401


def test_create_post_sets_author_from_token_and_trims_text(client, auth_headers):
    r = client.post("/posts", json={"text": "  hello  ", "author_id": 99, "like_count": 50}, headers=auth_headers)
    assert r.status_code == 201
    p = r.json()
    assert p["text"] == "hello" and p["author_name"] == "Hani" and p["author_id"] != 99
    assert (p["like_count"], p["comment_count"], p["liked_by_me"]) == (0, 0, False)


def test_text_validation(client, auth_headers):
    assert new_post(client, auth_headers, text="   ").status_code == 422
    assert new_post(client, auth_headers, text="x" * 1001).status_code == 422
    assert new_post(client, auth_headers, text="x" * 1000).status_code == 201


def test_list_is_newest_first_with_pagination(client, auth_headers):
    for t in ("first", "second", "third"):
        new_post(client, auth_headers, text=t)
    assert [p["text"] for p in client.get("/posts", headers=auth_headers).json()] == ["third", "second", "first"]
    page = client.get("/posts?limit=1&offset=1", headers=auth_headers).json()
    assert [p["text"] for p in page] == ["second"]
    assert client.get("/posts?limit=0", headers=auth_headers).status_code == 422


def test_like_toggles_and_never_double_counts(client, auth_headers, other_headers):
    pid = new_post(client, auth_headers).json()["id"]
    assert client.post(f"/posts/{pid}/like", headers=auth_headers).json() == {"liked": True, "like_count": 1}
    assert client.post(f"/posts/{pid}/like", headers=other_headers).json() == {"liked": True, "like_count": 2}
    assert client.post(f"/posts/{pid}/like", headers=auth_headers).json() == {"liked": False, "like_count": 1}
    assert client.post("/posts/9999/like", headers=auth_headers).status_code == 404


def test_liked_by_me_depends_on_who_is_asking(client, auth_headers, other_headers):
    pid = new_post(client, auth_headers).json()["id"]
    client.post(f"/posts/{pid}/like", headers=auth_headers)
    mine = client.get("/posts", headers=auth_headers).json()[0]
    theirs = client.get("/posts", headers=other_headers).json()[0]
    assert (mine["liked_by_me"], mine["like_count"]) == (True, 1)
    assert (theirs["liked_by_me"], theirs["like_count"]) == (False, 1)


def test_comments_add_list_in_order_and_count(client, auth_headers, other_headers):
    pid = new_post(client, auth_headers).json()["id"]
    c1 = client.post(f"/posts/{pid}/comments", json={"text": "Print the loop index."}, headers=other_headers)
    assert c1.status_code == 201 and c1.json()["author_name"] == "Other"
    client.post(f"/posts/{pid}/comments", json={"text": "Thanks!"}, headers=auth_headers)
    texts = [c["text"] for c in client.get(f"/posts/{pid}/comments", headers=auth_headers).json()]
    assert texts == ["Print the loop index.", "Thanks!"]
    assert client.get("/posts", headers=auth_headers).json()[0]["comment_count"] == 2


def test_comment_validation_and_unknown_post(client, auth_headers):
    pid = new_post(client, auth_headers).json()["id"]
    assert client.post(f"/posts/{pid}/comments", json={"text": " "}, headers=auth_headers).status_code == 422
    assert client.post(f"/posts/{pid}/comments", json={"text": "y" * 501}, headers=auth_headers).status_code == 422
    assert client.post("/posts/9999/comments", json={"text": "hi"}, headers=auth_headers).status_code == 404
    assert client.get("/posts/9999/comments", headers=auth_headers).status_code == 404


def test_only_the_author_can_delete(client, auth_headers, other_headers):
    pid = new_post(client, auth_headers).json()["id"]
    assert client.delete(f"/posts/{pid}", headers=other_headers).status_code == 403
    assert client.delete("/posts/9999", headers=auth_headers).status_code == 404
    assert client.delete(f"/posts/{pid}", headers=auth_headers).status_code == 204
    assert client.get("/posts", headers=auth_headers).json() == []


def test_deleting_a_post_removes_its_comments_and_likes(client, auth_headers, other_headers):
    pid = new_post(client, auth_headers).json()["id"]
    client.post(f"/posts/{pid}/like", headers=other_headers)
    client.post(f"/posts/{pid}/comments", json={"text": "hi"}, headers=other_headers)
    client.delete(f"/posts/{pid}", headers=auth_headers)
    with client.Session() as db:
        assert db.scalar(select(func.count()).select_from(Comment)) == 0
        assert db.scalar(select(func.count()).select_from(Like)) == 0
    assert client.get(f"/posts/{pid}/comments", headers=auth_headers).status_code == 404
