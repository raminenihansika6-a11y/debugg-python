"""Proves every built-in DSA problem is well formed, by actually running its code (no network needed)."""
import json
import subprocess
import sys

import pytest

from app.grading import normalize
from app.seed_dsa import DATA, seed_dsa_problems

PROBLEMS = json.loads(DATA.read_text(encoding="utf-8"))


def run(code: str, stdin: str):
    try:
        p = subprocess.run([sys.executable, "-c", code], input=stdin, capture_output=True, text=True, timeout=2.5)
    except subprocess.TimeoutExpired:  # an infinite loop counts as a failure
        return -1, ""
    return p.returncode, normalize(p.stdout)


@pytest.mark.parametrize("p", PROBLEMS, ids=lambda p: f"{p['id']}-{p['title']}")
def test_reference_solution_passes_every_test(p):
    for t in p["tests"]:
        rc, out = run(p["reference"], t["stdin"])
        assert rc == 0 and out == normalize(t["expected"]), t["stdin"]


@pytest.mark.parametrize("p", PROBLEMS, ids=lambda p: f"{p['id']}-{p['title']}")
def test_buggy_code_fails_at_least_one_sample_and_one_hidden_test(p):
    code = "\n".join(p["lines"])
    failed = lambda t: run(code, t["stdin"]) != (0, normalize(t["expected"]))  # noqa: E731
    assert any(failed(t) for t in p["tests"] if t["visible"]), "players need a failing sample to start from"
    assert any(failed(t) for t in p["tests"] if not t["visible"]), "hidden tests must catch the bug too"


def test_problem_data_is_consistent():
    ids = [p["id"] for p in PROBLEMS]
    assert len(ids) == len(set(ids)) and all(i >= 1001 for i in ids)
    for p in PROBLEMS:
        assert sum(t["visible"] for t in p["tests"]) == 2 and sum(not t["visible"] for t in p["tests"]) >= 3
        assert p["hint"] and p["topic"] and p["xp"] > 0


def test_seeding_is_idempotent_and_never_stores_reference_solutions(client):
    with client.Session() as db:
        assert seed_dsa_problems(db) == len(PROBLEMS)
        assert seed_dsa_problems(db) == 0
        from app.models import Challenge
        stored = json.dumps([c.lines for c in db.query(Challenge).filter_by(kind="dsa")])
        assert all(p["reference"].strip() not in stored for p in PROBLEMS)


def test_seeding_adds_only_the_missing_problems_to_an_existing_database(client):
    """An older database already has the first problems: new ones must arrive without touching the old rows."""
    from app.models import Challenge, ChallengeTest
    with client.Session() as db:
        seed_dsa_problems(db)
        newer = [p["id"] for p in PROBLEMS if p["id"] > 1006]
        db.query(ChallengeTest).filter(ChallengeTest.challenge_id.in_(newer)).delete()
        db.query(Challenge).filter(Challenge.id.in_(newer)).delete()
        db.get(Challenge, 1001).title = "Edited by an admin"
        db.commit()

        assert seed_dsa_problems(db) == len(newer)
        assert seed_dsa_problems(db) == 0
        assert db.get(Challenge, 1001).title == "Edited by an admin"            # old rows left alone
        assert db.query(ChallengeTest).filter_by(challenge_id=1001).count() == 6  # and not duplicated
        assert db.query(Challenge).filter_by(kind="dsa").count() == len(PROBLEMS)


def test_every_topic_the_site_promises_is_covered():
    topics = {p["topic"] for p in PROBLEMS}
    for expected in ["Linked List", "Trees", "Heap", "Graphs", "Union-Find", "Backtracking", "Greedy", "Hashing", "Strings",
                     "Divide and Conquer", "Dynamic Programming", "Stack", "Trie", "Binary Search", "Sliding Window", "Math", "Bit Manipulation"]:
        assert expected in topics, expected
