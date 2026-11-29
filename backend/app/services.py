from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Challenge
from .schemas import XP_BY_DIFFICULTY


def create_challenge(db: Session, data, xp: int | None = None) -> Challenge:
    """Insert a new challenge from a validated SubmissionIn-shaped object. Caller commits."""
    next_id = (db.scalar(select(func.max(Challenge.id))) or 0) + 1
    challenge = Challenge(
        id=next_id,
        lang=data.lang,
        difficulty=data.difficulty,
        error_type=data.error_type,
        title=data.title.strip(),
        xp=xp or XP_BY_DIFFICULTY[data.difficulty],
        description=(data.description or data.hint),
        lines=data.code.split("\n"),
        bug_line=data.bug_line,
        fixed=data.fixed,
        hint=data.hint,
        expected_output=data.expected_output,
    )
    db.add(challenge)
    db.flush()
    return challenge
