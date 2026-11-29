from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    """Mirrors the Firestore `users/{uid}` document from the React app."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    avatar: Mapped[str] = mapped_column(String(16), default="🚀")
    role: Mapped[str] = mapped_column(String(8), default="user")  # "user" | "dev"
    xp: Mapped[int] = mapped_column(Integer, default=0)
    solved: Mapped[int] = mapped_column(Integer, default=0)
    streak: Mapped[int] = mapped_column(Integer, default=0)
    last_solved_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    solved_challenges: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Challenge(Base):
    """Mirrors the CHALLENGES constant (and later the Firestore `challenges` collection)."""

    __tablename__ = "challenges"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    lang: Mapped[str] = mapped_column(String(16), index=True)
    difficulty: Mapped[str] = mapped_column(String(8))
    error_type: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(120))
    xp: Mapped[int] = mapped_column(Integer)
    description: Mapped[str] = mapped_column(String(500))
    lines: Mapped[list] = mapped_column(JSON)  # the buggy code, one string per line
    # --- answer data: stored server-side, never sent to the browser before a correct solve ---
    bug_line: Mapped[int] = mapped_column(Integer)
    fixed: Mapped[str] = mapped_column(String(500))
    hint: Mapped[str] = mapped_column(String(500))
    expected_output: Mapped[str] = mapped_column(String(1000))
