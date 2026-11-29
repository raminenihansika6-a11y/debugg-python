from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Integer, PrimaryKeyConstraint, String, Text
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


class Submission(Base):
    """A user-proposed challenge waiting for a dev to approve or reject it."""

    __tablename__ = "submissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    lang: Mapped[str] = mapped_column(String(16))
    difficulty: Mapped[str] = mapped_column(String(8))
    error_type: Mapped[str] = mapped_column(String(32))
    description: Mapped[str] = mapped_column(String(500))
    code: Mapped[str] = mapped_column(Text)
    bug_line: Mapped[int] = mapped_column(Integer)
    fixed: Mapped[str] = mapped_column(String(500))
    hint: Mapped[str] = mapped_column(String(500))
    expected_output: Mapped[str] = mapped_column(String(1000))
    xp: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(8), default="pending", index=True)  # pending | approved | rejected
    reject_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    challenge_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # set when approved
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Post(Base):
    __tablename__ = "posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    text: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )


class Comment(Base):
    __tablename__ = "comments"

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    text: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class Like(Base):
    """One row per (post, user): the composite key is what stops double-liking."""

    __tablename__ = "likes"
    __table_args__ = (PrimaryKeyConstraint("post_id", "user_id"),)

    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
