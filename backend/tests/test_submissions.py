from app.judge import JudgeResult

SUB = {
    "title": "Wrong sort order", "lang": "Python", "difficulty": "medium", "error_type": "Logic",
    "code": "arr = [3, 1, 2]\narr.sort()\nprint(arr[::-1])",
    "bug_line": 2, "fixed": "print(arr)", "hint": "Sorting is already ascending.",
    "expected_output": "[1, 2, 3]",
}


def submit(client, headers, **over):
    return client.post("/submissions", json={**SUB, **over}, headers=headers)


def test_submit_requires_login(client):
    assert client.post("/submissions", json=SUB).status_code == 401


def test_submit_creates_pending_submission_with_server_set_fields(client, auth_headers):
    r = submit(client, auth_headers, status="approved", xp=9999, author_id=77)  # client tries to cheat
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "pending" and body["xp"] == 80  # medium -> 80, set by the server
    assert "fixed" not in body and "code" not in body


def test_submission_validation(client, auth_headers):
    assert submit(client, auth_headers, bug_line=50).status_code == 422          # outside the code
    assert submit(client, auth_headers, lang="Cobol").status_code == 422
    assert submit(client, auth_headers, difficulty="insane").status_code == 422
    assert submit(client, auth_headers, expected_output="").status_code == 422   # runnable lang needs it
    assert submit(client, auth_headers, lang="HTML", expected_output="").status_code == 201


def test_my_submissions_only_shows_own(client, auth_headers, other_headers):
    submit(client, auth_headers)
    submit(client, other_headers, title="Someone else's")
    mine = client.get("/submissions/mine", headers=auth_headers).json()
    assert len(mine) == 1 and mine[0]["title"] == "Wrong sort order"


def test_normal_users_cannot_use_dev_endpoints(client, auth_headers):
    sub_id = submit(client, auth_headers).json()["id"]
    assert client.get("/submissions", headers=auth_headers).status_code == 403
    assert client.post(f"/submissions/{sub_id}/approve", headers=auth_headers).status_code == 403
    assert client.post(f"/submissions/{sub_id}/reject", headers=auth_headers).status_code == 403
    assert client.post("/challenges", json=SUB, headers=auth_headers).status_code == 403
    assert client.get("/submissions").status_code == 401


def test_dev_queue_shows_full_proposal_with_author(client, auth_headers, dev_headers):
    submit(client, auth_headers)
    q = client.get("/submissions", headers=dev_headers).json()
    assert len(q) == 1
    assert q[0]["fixed"] == "print(arr)" and q[0]["author_name"] == "Hani" and q[0]["code"].startswith("arr")


def test_approve_publishes_a_solvable_challenge(client, auth_headers, dev_headers, fake_judge):
    sub_id = submit(client, auth_headers).json()["id"]
    r = client.post(f"/submissions/{sub_id}/approve", headers=dev_headers).json()
    assert r["status"] == "approved" and r["challenge_id"]

    cid = r["challenge_id"]
    ch = client.get(f"/challenges/{cid}", headers=auth_headers).json()
    assert ch["title"] == "Wrong sort order" and ch["xp"] == 80 and len(ch["lines"]) == 3
    assert "fixed" not in ch and "expected_output" not in ch   # answer still hidden
    assert len(client.get("/challenges", headers=auth_headers).json()) == 71

    lines = ch["lines"]; lines[2] = "print(arr)"
    fake_judge.result = JudgeResult(stdout="[1, 2, 3]")
    s = client.post(f"/challenges/{cid}/solve", json={"lines": lines}, headers=auth_headers).json()
    assert s["correct"] and s["xp_gained"] == 80

    queue = client.get("/submissions", headers=dev_headers).json()
    assert queue == []                                           # no longer pending


def test_reject_records_reason_and_publishes_nothing(client, auth_headers, dev_headers):
    sub_id = submit(client, auth_headers).json()["id"]
    r = client.post(f"/submissions/{sub_id}/reject", json={"reason": "Too easy"}, headers=dev_headers).json()
    assert r["status"] == "rejected" and r["reject_reason"] == "Too easy" and r["challenge_id"] is None
    assert len(client.get("/challenges", headers=auth_headers).json()) == 70
    assert client.get("/submissions/mine", headers=auth_headers).json()[0]["status"] == "rejected"


def test_cannot_review_twice_or_unknown(client, auth_headers, dev_headers):
    sub_id = submit(client, auth_headers).json()["id"]
    client.post(f"/submissions/{sub_id}/approve", headers=dev_headers)
    assert client.post(f"/submissions/{sub_id}/approve", headers=dev_headers).status_code == 409
    assert client.post(f"/submissions/{sub_id}/reject", headers=dev_headers).status_code == 409
    assert client.post("/submissions/9999/approve", headers=dev_headers).status_code == 404


def test_dev_can_publish_directly_with_xp_override(client, dev_headers, auth_headers):
    r = client.post("/challenges", json={**SUB, "xp": 200}, headers=dev_headers)
    assert r.status_code == 201 and r.json()["xp"] == 200 and "fixed" not in r.json()
    assert len(client.get("/challenges", headers=auth_headers).json()) == 71
