from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..judge import LANG_IDS, get_judge
from ..models import Challenge, User
from ..schemas import ChallengeCreateIn, ChallengeOut, HintOut, SolveIn, SolveOut, UserOut
from ..scoring import apply_solve
from ..security import get_current_user, require_dev
from ..services import create_challenge

router = APIRouter(prefix="/challenges", tags=["challenges"])


def today():
    return datetime.now(timezone.utc).date()


def _get_or_404(db: Session, challenge_id: int) -> Challenge:
    challenge = db.get(Challenge, challenge_id)
    if challenge is None:
        raise HTTPException(404, "Challenge not found")
    return challenge


@router.get("", response_model=list[ChallengeOut])
def list_challenges(
    lang: str | None = None,
    difficulty: str | None = Query(None, pattern="^(easy|medium|hard)$"),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = select(Challenge).order_by(Challenge.id)
    if lang:
        q = q.where(Challenge.lang == lang)
    if difficulty:
        q = q.where(Challenge.difficulty == difficulty)
    return db.scalars(q).all()


@router.post("", response_model=ChallengeOut, status_code=status.HTTP_201_CREATED)
def publish_challenge(body: ChallengeCreateIn, _: User = Depends(require_dev), db: Session = Depends(get_db)):
    """Dev-only: publish a challenge directly, without the submission queue."""
    challenge = create_challenge(db, body, xp=body.xp)
    db.commit()
    db.refresh(challenge)
    return challenge


@router.get("/{challenge_id}", response_model=ChallengeOut)
def get_challenge(challenge_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _get_or_404(db, challenge_id)


@router.get("/{challenge_id}/hint", response_model=HintOut)
def get_hint(challenge_id: int, _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return HintOut(hint=_get_or_404(db, challenge_id).hint)


@router.post("/{challenge_id}/solve", response_model=SolveOut)
async def solve(
    challenge_id: int,
    body: SolveIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    judge=Depends(get_judge),
):
    c = _get_or_404(db, challenge_id)

    # Only the buggy line may be edited: same length, every other line untouched.
    if len(body.lines) != len(c.lines) or any(
        new != old for i, (new, old) in enumerate(zip(body.lines, c.lines)) if i != c.bug_line
    ):
        raise HTTPException(422, "Only the buggy line may be changed")

    if c.lang not in LANG_IDS:  # HTML / CSS: compare the fixed line
        correct = body.lines[c.bug_line] == c.fixed
        output = "✅ " + c.expected_output if correct else f"❌ Not fixed yet. Check line {c.bug_line + 1}"
    else:
        result = await judge(c.lang, "\n".join(body.lines))
        if result is None:  # Judge0 unreachable -> fall back to comparing the fixed line (as the old client did)
            correct = body.lines[c.bug_line] == c.fixed
            output = c.expected_output if correct else f"❌ Bug not fixed yet. Check line {c.bug_line + 1}"
        elif result.stdout:
            correct = result.stdout == c.expected_output.strip()
            output = result.stdout if correct else f"{result.stdout}\n\n⚠️ Expected:\n{c.expected_output}"
        elif result.stderr:
            correct, output = False, "❌ Runtime Error:\n" + result.stderr
        elif result.compile_output:
            correct, output = False, "❌ Compile Error:\n" + result.compile_output
        else:
            correct, output = False, "⚠️ Status: " + result.status

    if not correct:
        return SolveOut(correct=False, output=output)

    already = c.id in (user.solved_challenges or [])
    gained = apply_solve(user, c.id, c.xp, today())
    db.commit()
    db.refresh(user)
    return SolveOut(
        correct=True, output=output, xp_gained=gained, already_solved=already,
        bug_line=c.bug_line, fixed=c.fixed, user=UserOut.model_validate(user),
    )
