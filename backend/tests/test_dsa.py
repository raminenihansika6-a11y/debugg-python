import json

from app.grading import classify, normalize
from app.judge import JudgeResult

BIN = 1001  # "First Occurrence in a Sorted List"


def _all():
    from app.seed_dsa import DATA
    return json.loads(DATA.read_text(encoding="utf-8"))


ALL_PROBLEMS = _all()


def problem(name):
    return next(p for p in ALL_PROBLEMS if p["id"] == name)


def code_lines(client, headers, pid=BIN):
    return client.get(f"/challenges/{pid}", headers=headers).json()["lines"]


def run(client, headers, lines, pid=BIN):
    return client.post(f"/challenges/{pid}/run", json={"lines": lines}, headers=headers)


def solve(client, headers, lines, pid=BIN):
    return client.post(f"/challenges/{pid}/solve", json={"lines": lines}, headers=headers)


def reference_lines(pid=BIN):
    return problem(pid)["reference"].rstrip("\n").split("\n")


# ---------- pure grading rules ----------

def test_normalize_ignores_trailing_spaces_and_edge_blank_lines():
    assert normalize("1 2 3  \n4\n\n") == normalize("\n1 2 3\n4")
    assert normalize("a\nb") != normalize("a b")


def test_classify_uses_judge_status_then_compares_output():
    ok = JudgeResult(stdout="3", status_id=3)
    assert classify(ok, "3\n") == "passed"
    assert classify(ok, "4") == "wrong_answer"
    assert classify(JudgeResult(status_id=5), "3") == "time_limit"
    assert classify(JudgeResult(status_id=6), "3") == "compile_error"
    assert classify(JudgeResult(stdout="3", status_id=11), "3") == "runtime_error"  # crashed even though output matched


# ---------- listing and detail: nothing hidden leaks ----------

def test_dsa_problems_are_listed_first_with_their_topic(client, auth_headers, dsa):
    items = client.get("/challenges", headers=auth_headers).json()
    assert len(items) == 70 + len(ALL_PROBLEMS) and items[0]["kind"] == "dsa" and items[0]["id"] == BIN
    assert items[0]["topic"] == "Binary Search" and items[-1]["kind"] == "snippet"


def test_detail_shows_statement_and_only_sample_tests(client, auth_headers, dsa):
    d = client.get(f"/challenges/{BIN}", headers=auth_headers).json()
    assert "FIRST" in d["description"] and len(d["samples"]) == 2
    assert d["samples"][1] == {"input": "6\n1 2 2 2 2 3\n2\n", "expected": "1"}
    raw = json.dumps(d)
    for t in problem(BIN)["tests"]:
        if not t["visible"]:
            assert t["stdin"] not in raw


def test_toy_challenges_have_no_samples(client, auth_headers, dsa):
    assert client.get("/challenges/101", headers=auth_headers).json()["samples"] == []


# ---------- run = sample tests only ----------

def test_run_on_buggy_code_fails_a_sample_and_never_touches_hidden_tests(client, auth_headers, dsa, local_judge):
    r = run(client, auth_headers, code_lines(client, auth_headers)).json()
    assert r["correct"] is False and "sample test 2" in r["output"]
    assert [t["visible"] for t in r["tests"]] == [True, True] and local_judge.calls == 2
    failing = r["tests"][1]
    assert (failing["verdict"], failing["expected"], failing["actual"]) == ("wrong_answer", "1", "2")


def test_run_with_the_right_fix_passes_samples_but_awards_nothing(client, auth_headers, dsa, local_judge):
    r = run(client, auth_headers, reference_lines()).json()
    assert r["correct"] is True and r["xp_gained"] == 0 and "2 tests passed" in r["output"]
    assert client.get("/auth/me", headers=auth_headers).json()["xp"] == 0


# ---------- solve = every test ----------

def test_solve_with_a_correct_fix_awards_xp_and_runs_all_tests(client, auth_headers, dsa, local_judge):
    r = solve(client, auth_headers, reference_lines()).json()
    assert r["correct"] and r["xp_gained"] == 60 and len(r["tests"]) == 6
    assert r["user"]["xp"] == 60 and r["user"]["solved_challenges"] == [BIN]
    assert r["bug_line"] is None and r["fixed"] is None  # nothing to reveal for DSA problems


def test_hidden_test_results_show_a_verdict_and_nothing_else(client, auth_headers, dsa, local_judge):
    r = solve(client, auth_headers, reference_lines()).json()
    hidden = [t for t in r["tests"] if not t["visible"]]
    assert len(hidden) == 4
    assert all(t["input"] is None and t["expected"] is None and t["actual"] is None for t in hidden)


def test_hardcoding_the_sample_answers_passes_run_but_fails_submit(client, auth_headers, dsa, local_judge):
    samples = {t["stdin"]: t["expected"] for t in problem(BIN)["tests"] if t["visible"]}
    cheat = ["import sys", f"print({samples!r}.get(sys.stdin.read(), '0'))"]
    assert run(client, auth_headers, cheat).json()["correct"] is True      # looks fine on the samples...
    r = solve(client, auth_headers, cheat).json()                          # ...hidden tests catch it
    assert r["correct"] is False and "hidden test" in r["output"] and r["xp_gained"] == 0
    assert client.get("/auth/me", headers=auth_headers).json()["xp"] == 0


def test_a_partial_fix_still_fails_the_hidden_tests(client, auth_headers, dsa, local_judge):
    lines = code_lines(client, auth_headers)
    i = next(n for n, l in enumerate(lines) if "return mid" in l)
    lines[i] = "            return max(mid - 1, 0) if mid > 0 and a[mid - 1] == t else mid"  # fixes only one step
    assert solve(client, auth_headers, lines).json()["correct"] is False


def test_repeat_solve_gives_no_extra_xp(client, auth_headers, dsa, local_judge):
    solve(client, auth_headers, reference_lines())
    r = solve(client, auth_headers, reference_lines()).json()
    assert r["already_solved"] and r["xp_gained"] == 0 and r["user"]["xp"] == 60


# ---------- DSA fixes may change any lines, and the number of lines ----------

def test_dsa_fixes_can_add_lines(client, auth_headers, dsa, local_judge):
    assert len(reference_lines()) != len(code_lines(client, auth_headers))
    assert solve(client, auth_headers, reference_lines()).json()["correct"] is True


def test_toy_challenges_keep_the_one_line_rule(client, auth_headers, dsa, fake_judge):
    lines = client.get("/challenges/101", headers=auth_headers).json()["lines"] + ["extra"]
    assert run(client, auth_headers, lines, pid=101).status_code == 422


# ---------- failures: errors, time limit, runner down, size ----------

def test_runtime_error_on_a_sample_shows_the_error(client, auth_headers, dsa, local_judge):
    r = run(client, auth_headers, ["raise ValueError('boom')"]).json()
    assert r["correct"] is False and r["tests"][0]["verdict"] == "runtime_error"
    assert "ValueError" in r["output"] and "boom" in r["tests"][0]["actual"]


def test_errors_on_hidden_tests_never_echo_the_hidden_input(client, auth_headers, dsa, local_judge):
    # Passes both samples, then crashes on every hidden test with an error message that contains its input.
    samples = {t["stdin"]: t["expected"] for t in problem(BIN)["tests"] if t["visible"]}
    crash = ["import sys", "d = sys.stdin.read()", f"samples = {samples!r}",
             "if d not in samples: raise ValueError(d)", "print(samples[d])"]
    r = solve(client, auth_headers, crash).json()
    assert r["correct"] is False and "hidden test 1 — runtime error" in r["output"]   # the first failure IS a hidden crash
    raw = json.dumps(r)
    for t in problem(BIN)["tests"]:
        if not t["visible"]:
            assert t["stdin"].strip() not in raw  # the input the crash message would have contained
    assert all(c["input"] is None and c["expected"] is None and c["actual"] is None for c in r["tests"] if not c["visible"])


def test_infinite_loop_is_a_time_limit_verdict(client, auth_headers, dsa, local_judge):
    from app.models import Challenge
    with client.Session() as db:
        db.get(Challenge, BIN).time_limit = 0.4
        db.commit()
    r = run(client, auth_headers, ["while True: pass"]).json()
    assert r["correct"] is False and r["tests"][0]["verdict"] == "time_limit" and "time limit" in r["output"]


def test_runner_down_is_a_clear_503_not_a_wrong_answer(client, auth_headers, dsa, local_judge):
    local_judge.unreachable = True
    r = solve(client, auth_headers, reference_lines())
    assert r.status_code == 503 and "unavailable" in r.json()["detail"]
    assert client.get("/auth/me", headers=auth_headers).json()["xp"] == 0


def test_oversized_code_is_rejected_before_running(client, auth_headers, dsa, local_judge):
    r = run(client, auth_headers, ["# " + "x" * 25000])
    assert r.status_code == 422 and local_judge.calls == 0


def test_dsa_endpoints_need_login(client, dsa):
    assert client.post(f"/challenges/{BIN}/run", json={"lines": ["x"]}).status_code == 401
    assert client.post(f"/challenges/{BIN}/solve", json={"lines": ["x"]}).status_code == 401


# ---------- every built-in problem, end to end through the API ----------

import pytest  # noqa: E402


@pytest.mark.parametrize("p", ALL_PROBLEMS, ids=lambda p: f"{p['id']}-{p['title']}")
def test_every_problem_is_solvable_and_its_bug_is_caught(client, auth_headers, dsa, local_judge, p):
    pid = p["id"]
    shown = client.get(f"/challenges/{pid}", headers=auth_headers).json()
    assert shown["lines"] == p["lines"] and len(shown["samples"]) == 2

    buggy = run(client, auth_headers, p["lines"], pid=pid).json()          # the starting code fails a sample
    assert buggy["correct"] is False and "sample test" in buggy["output"]

    fixed = solve(client, auth_headers, p["reference"].rstrip("\n").split("\n"), pid=pid).json()
    assert fixed["correct"] is True and fixed["xp_gained"] == p["xp"] and len(fixed["tests"]) == len(p["tests"])
