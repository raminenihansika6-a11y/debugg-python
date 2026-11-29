from datetime import date

from app.models import User
from app.scoring import apply_solve

D = date(2026, 11, 29)


def user(**kw):
    base = dict(xp=0, solved=0, streak=0, last_solved_date=None, solved_challenges=[])
    return User(**{**base, **kw})


def test_first_ever_solve_starts_streak_at_1():
    u = user()
    assert apply_solve(u, 7, 50, D) == 50
    assert (u.xp, u.solved, u.streak, u.last_solved_date) == (50, 1, 1, D)


def test_consecutive_day_extends_streak():
    u = user(streak=3, last_solved_date=date(2026, 11, 28))
    apply_solve(u, 7, 50, D)
    assert u.streak == 4


def test_same_day_keeps_streak():
    u = user(streak=3, last_solved_date=D)
    apply_solve(u, 7, 50, D)
    assert u.streak == 3


def test_gap_resets_streak():
    u = user(streak=9, last_solved_date=date(2026, 11, 20))
    apply_solve(u, 7, 50, D)
    assert u.streak == 1


def test_repeat_challenge_gives_no_xp_but_still_counts_for_streak():
    u = user(xp=50, solved=1, solved_challenges=[7], streak=1, last_solved_date=date(2026, 11, 28))
    assert apply_solve(u, 7, 50, D) == 0
    assert (u.xp, u.solved, u.streak) == (50, 1, 2)
