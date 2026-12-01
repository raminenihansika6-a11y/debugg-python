import json
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Challenge, ChallengeTest

DATA = Path(__file__).parent / "data" / "dsa_problems.json"


def seed_dsa_problems(db: Session) -> int:
    """Add any built-in DSA problem that is not in the database yet (matched by id) and return how many were added.
    Existing rows are never changed, so new problems arrive on the next start without touching old ones.
    The JSON also holds each reference solution (used only by the test suite to prove every problem is
    solvable); it is deliberately NOT stored in the database."""
    have = set(db.scalars(select(Challenge.id).where(Challenge.kind == "dsa")))
    items = [p for p in json.loads(DATA.read_text(encoding="utf-8")) if p["id"] not in have]
    for p in items:
        db.add(Challenge(
            id=p["id"], kind="dsa", lang=p["lang"], difficulty=p["difficulty"], error_type=p["topic"],
            topic=p["topic"], title=p["title"], xp=p["xp"], description=p["description"], lines=p["lines"],
            time_limit=p["time_limit"], hint=p["hint"],
        ))
        for pos, t in enumerate(p["tests"]):
            db.add(ChallengeTest(challenge_id=p["id"], position=pos, stdin=t["stdin"], expected=t["expected"], visible=t["visible"]))
    db.commit()
    return len(items)
