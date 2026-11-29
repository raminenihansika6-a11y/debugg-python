from app.judge import JudgeResult

PY = 101      # Python "Off-by-one Loop", bug on line index 1, 50 XP
HTML = None   # filled lazily below


def fixed_lines(client, headers, cid, bug_line, fixed):
    lines = client.get(f"/challenges/{cid}", headers=headers).json()["lines"]
    lines[bug_line] = fixed
    return lines


def test_requires_login(client):
    assert client.get("/challenges").status_code == 401


def test_list_has_all_70_and_filters(client, auth_headers):
    assert len(client.get("/challenges", headers=auth_headers).json()) == 70
    py = client.get("/challenges?lang=Python", headers=auth_headers).json()
    assert len(py) == 10 and all(c["lang"] == "Python" for c in py)
    easy = client.get("/challenges?difficulty=easy", headers=auth_headers).json()
    assert easy and all(c["difficulty"] == "easy" for c in easy)


def test_answers_are_never_sent_before_solving(client, auth_headers):
    for c in [client.get("/challenges", headers=auth_headers).json()[0],
              client.get(f"/challenges/{PY}", headers=auth_headers).json()]:
        for secret in ("fixed", "bug_line", "expected_output", "hint"):
            assert secret not in c


def test_hint_has_its_own_endpoint(client, auth_headers):
    assert "range" in client.get(f"/challenges/{PY}/hint", headers=auth_headers).json()["hint"]
    assert client.get("/challenges/99999", headers=auth_headers).status_code == 404


def test_correct_solve_awards_xp_streak_and_reveals_answer(client, auth_headers, fake_judge):
    lines = fixed_lines(client, auth_headers, PY, 1, "    for i in range(1, 6):")
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers).json()
    assert r["correct"] and r["xp_gained"] == 50 and not r["already_solved"]
    assert r["bug_line"] == 1 and r["fixed"] == "    for i in range(1, 6):"
    assert (r["user"]["xp"], r["user"]["solved"], r["user"]["streak"]) == (50, 1, 1)
    assert r["user"]["solved_challenges"] == [PY]
    assert fake_judge.last[0] == "Python"


def test_solving_twice_gives_no_extra_xp(client, auth_headers, fake_judge):
    lines = fixed_lines(client, auth_headers, PY, 1, "    for i in range(1, 6):")
    client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers)
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers).json()
    assert r["correct"] and r["already_solved"] and r["xp_gained"] == 0
    assert r["user"]["xp"] == 50 and r["user"]["solved"] == 1


def test_wrong_output_gives_nothing_and_no_answer(client, auth_headers, fake_judge):
    fake_judge.result = JudgeResult(stdout="0\n1\n2\n3\n4")
    lines = client.get(f"/challenges/{PY}", headers=auth_headers).json()["lines"]
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers).json()
    assert r["correct"] is False and "Expected" in r["output"]
    assert r["xp_gained"] == 0 and r["fixed"] is None and r["user"] is None
    assert client.get("/auth/me", headers=auth_headers).json()["xp"] == 0


def test_runtime_and_compile_errors_reported(client, auth_headers, fake_judge):
    lines = fixed_lines(client, auth_headers, PY, 1, "    for i in range(")
    fake_judge.result = JudgeResult(stderr="SyntaxError: boom")
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers).json()
    assert not r["correct"] and r["output"].startswith("❌ Runtime Error")
    fake_judge.result = JudgeResult(compile_output="error: x")
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers).json()
    assert r["output"].startswith("❌ Compile Error")


def test_cannot_rewrite_other_lines_to_cheat(client, auth_headers, fake_judge):
    lines = client.get(f"/challenges/{PY}", headers=auth_headers).json()["lines"]
    lines[2] = '        print("1\\n2\\n3\\n4\\n5")'  # try to just print the expected output
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines}, headers=auth_headers)
    assert r.status_code == 422
    r = client.post(f"/challenges/{PY}/solve", json={"lines": lines[:-1]}, headers=auth_headers)
    assert r.status_code == 422


def test_judge_down_falls_back_to_comparing_fixed_line(client, auth_headers, fake_judge):
    fake_judge.result = None
    wrong = client.get(f"/challenges/{PY}", headers=auth_headers).json()["lines"]
    assert not client.post(f"/challenges/{PY}/solve", json={"lines": wrong}, headers=auth_headers).json()["correct"]
    right = fixed_lines(client, auth_headers, PY, 1, "    for i in range(1, 6):")
    assert client.post(f"/challenges/{PY}/solve", json={"lines": right}, headers=auth_headers).json()["correct"]


def test_html_challenges_are_checked_by_the_fixed_line_without_judge0(client, auth_headers, fake_judge):
    from app.models import Challenge
    from app.main import app
    from app.database import get_db
    db = next(app.dependency_overrides[get_db]())
    c = db.query(Challenge).filter_by(lang="HTML").first()
    right = fixed_lines(client, auth_headers, c.id, c.bug_line, c.fixed)
    r = client.post(f"/challenges/{c.id}/solve", json={"lines": right}, headers=auth_headers).json()
    assert r["correct"] and r["xp_gained"] == c.xp
    assert not hasattr(fake_judge, "last")  # Judge0 never called for HTML


# ---- /run: test a fix without scoring ----

def test_run_checks_a_fix_but_never_awards_xp_or_reveals_the_answer(client, auth_headers, fake_judge):
    lines = fixed_lines(client, auth_headers, PY, 1, "    for i in range(1, 6):")
    r = client.post(f"/challenges/{PY}/run", json={"lines": lines}, headers=auth_headers).json()
    assert r["correct"] is True and r["xp_gained"] == 0
    assert r["fixed"] is None and r["bug_line"] is None and r["user"] is None
    me = client.get("/auth/me", headers=auth_headers).json()
    assert (me["xp"], me["solved"], me["streak"], me["solved_challenges"]) == (0, 0, 0, [])


def test_run_reports_a_wrong_fix(client, auth_headers, fake_judge):
    fake_judge.result = JudgeResult(stdout="0\n1\n2\n3\n4")
    lines = client.get(f"/challenges/{PY}", headers=auth_headers).json()["lines"]
    r = client.post(f"/challenges/{PY}/run", json={"lines": lines}, headers=auth_headers).json()
    assert r["correct"] is False and "Expected" in r["output"]


def test_run_has_the_same_guards_as_solve(client, auth_headers, fake_judge):
    assert client.post(f"/challenges/{PY}/run", json={"lines": ["x"]}).status_code == 401
    lines = client.get(f"/challenges/{PY}", headers=auth_headers).json()["lines"]
    lines[2] = 'print("1\\n2\\n3\\n4\\n5")'
    assert client.post(f"/challenges/{PY}/run", json={"lines": lines}, headers=auth_headers).status_code == 422
    assert client.post("/challenges/9999/run", json={"lines": lines}, headers=auth_headers).status_code == 404
