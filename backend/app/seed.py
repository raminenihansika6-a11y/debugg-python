import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Challenge

DATA = Path(__file__).parent / "data" / "challenges.json"


def seed_challenges(db: Session) -> int:
    """Load the built-in challenges once (no-op if the table already has rows)."""
    if db.scalar(select(func.count()).select_from(Challenge)):
        return 0
    items = json.loads(DATA.read_text(encoding="utf-8"))
    for c in items:
        db.add(Challenge(
            id=c["id"], lang=c["lang"], difficulty=c["difficulty"], error_type=c["errorType"],
            title=c["title"], xp=c["xp"], description=c["description"], lines=c["lines"],
            bug_line=c["bugLine"], fixed=c["fixed"], hint=c["hint"],
            expected_output=c["expectedOutput"],
        ))
    db.commit()
    return len(items)
