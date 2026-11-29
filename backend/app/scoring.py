"""XP / streak rules. Pure functions so they are easy to unit test.

Same rules the React app used in submit(): first solve of a challenge gives its XP,
repeat solves give none; streak +1 for consecutive days, unchanged for the same day,
reset to 1 after a gap.
"""
from datetime import date, timedelta

from .models import User


def apply_solve(user: User, challenge_id: int, xp: int, today: date) -> int:
    """Update `user` in place and return the XP gained."""
    already = challenge_id in (user.solved_challenges or [])

    if user.last_solved_date == today:
        pass  # streak unchanged
    elif user.last_solved_date == today - timedelta(days=1):
        user.streak += 1
    else:
        user.streak = 1
    user.last_solved_date = today

    if already:
        return 0
    user.xp += xp
    user.solved += 1
    user.solved_challenges = [*(user.solved_challenges or []), challenge_id]  # new list: JSON change tracking
    return xp
