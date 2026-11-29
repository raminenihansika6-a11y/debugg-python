from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Submission, User
from ..schemas import (XP_BY_DIFFICULTY, RejectIn, SubmissionIn, SubmissionOut,
                       SubmissionReviewOut)
from ..security import get_current_user, require_dev
from ..services import create_challenge

router = APIRouter(prefix="/submissions", tags=["submissions"])


def _review_out(sub: Submission, db: Session) -> SubmissionReviewOut:
    author = db.get(User, sub.author_id)
    return SubmissionReviewOut(
        **SubmissionOut.model_validate(sub).model_dump(),
        author_id=sub.author_id, author_name=author.name, author_avatar=author.avatar,
        error_type=sub.error_type, description=sub.description, code=sub.code,
        bug_line=sub.bug_line, fixed=sub.fixed, hint=sub.hint, expected_output=sub.expected_output,
    )


def _pending_or_error(db: Session, submission_id: int) -> Submission:
    sub = db.get(Submission, submission_id)
    if sub is None:
        raise HTTPException(404, "Submission not found")
    if sub.status != "pending":
        raise HTTPException(409, f"Submission already {sub.status}")
    return sub


@router.post("", response_model=SubmissionOut, status_code=status.HTTP_201_CREATED)
def submit(body: SubmissionIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # status, author and xp are always set by the server, never by the client
    sub = Submission(
        author_id=user.id, status="pending", xp=XP_BY_DIFFICULTY[body.difficulty],
        **body.model_dump(),
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


@router.get("/mine", response_model=list[SubmissionOut])
def my_submissions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = select(Submission).where(Submission.author_id == user.id).order_by(Submission.id.desc())
    return db.scalars(q).all()


@router.get("", response_model=list[SubmissionReviewOut])
def review_queue(
    status_filter: str = Query("pending", alias="status", pattern="^(pending|approved|rejected)$"),
    _: User = Depends(require_dev),
    db: Session = Depends(get_db),
):
    q = select(Submission).where(Submission.status == status_filter).order_by(Submission.id)
    return [_review_out(s, db) for s in db.scalars(q).all()]


@router.post("/{submission_id}/approve", response_model=SubmissionOut)
def approve(submission_id: int, _: User = Depends(require_dev), db: Session = Depends(get_db)):
    sub = _pending_or_error(db, submission_id)
    challenge = create_challenge(db, sub, xp=sub.xp)  # the submission has all the SubmissionIn fields
    sub.status = "approved"
    sub.challenge_id = challenge.id
    db.commit()
    db.refresh(sub)
    return sub


@router.post("/{submission_id}/reject", response_model=SubmissionOut)
def reject(submission_id: int, body: RejectIn | None = None, _: User = Depends(require_dev),
           db: Session = Depends(get_db)):
    sub = _pending_or_error(db, submission_id)
    sub.status = "rejected"
    sub.reject_reason = body.reason if body else None
    db.commit()
    db.refresh(sub)
    return sub
