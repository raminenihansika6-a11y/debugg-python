from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import LeaderboardEntry, LeaderboardOut
from ..security import get_current_user

router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])

# Ranking order: most XP first, then most solved, then the older account (so ties are stable).
ORDER = (User.xp.desc(), User.solved.desc(), User.id.asc())


def _entry(user: User, rank: int, me_id: int) -> LeaderboardEntry:
    return LeaderboardEntry(
        rank=rank, id=user.id, name=user.name, avatar=user.avatar,
        xp=user.xp, solved=user.solved, streak=user.streak, is_you=user.id == me_id,
    )


def _rank_of(db: Session, u: User) -> int:
    ahead = db.scalar(
        select(func.count()).select_from(User).where(
            User.role == "user",
            or_(
                User.xp > u.xp,
                and_(User.xp == u.xp, User.solved > u.solved),
                and_(User.xp == u.xp, User.solved == u.solved, User.id < u.id),
            ),
        )
    )
    return ahead + 1


@router.get("", response_model=LeaderboardOut)
def leaderboard(
    limit: int = Query(50, ge=1, le=100),
    me: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    players = db.scalars(select(User).where(User.role == "user").order_by(*ORDER).limit(limit)).all()
    entries = [_entry(u, i, me.id) for i, u in enumerate(players, start=1)]
    total = db.scalar(select(func.count()).select_from(User).where(User.role == "user"))
    my_entry = _entry(me, _rank_of(db, me), me.id) if me.role == "user" else None  # devs are not ranked
    return LeaderboardOut(entries=entries, me=my_entry, total_players=total)
