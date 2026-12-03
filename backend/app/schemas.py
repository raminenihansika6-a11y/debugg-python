from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    avatar: str
    role: str
    xp: int
    solved: int
    streak: int
    last_solved_date: date | None
    solved_challenges: list[int]


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ChallengeOut(BaseModel):
    """What the browser may see BEFORE solving: no answer, no bug line, no expected output."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    lang: str
    difficulty: str
    error_type: str
    title: str
    xp: int
    description: str
    lines: list[str]
    kind: str = "snippet"
    topic: str | None = None


class SampleTest(BaseModel):
    input: str
    expected: str


class ChallengeDetailOut(ChallengeOut):
    samples: list[SampleTest] = []  # the visible tests of a DSA challenge (never the hidden ones)


class CaseResult(BaseModel):
    """Outcome of one test. Hidden tests only ever show a verdict: no input, expected or actual."""

    index: int
    visible: bool
    verdict: Literal["passed", "wrong_answer", "runtime_error", "time_limit", "compile_error"]
    input: str | None = None
    expected: str | None = None
    actual: str | None = None


class HintOut(BaseModel):
    hint: str


class SolveIn(BaseModel):
    lines: list[str] = Field(max_length=200)


class SolveOut(BaseModel):
    correct: bool
    output: str
    xp_gained: int = 0
    already_solved: bool = False
    # revealed only after a correct solve
    bug_line: int | None = None
    fixed: str | None = None
    user: UserOut | None = None
    tests: list[CaseResult] | None = None  # DSA challenges: one entry per test that was run


Lang = Literal["Python", "JavaScript", "Java", "C", "C++", "HTML", "CSS"]
Difficulty = Literal["easy", "medium", "hard"]
XP_BY_DIFFICULTY = {"easy": 50, "medium": 80, "hard": 120}


class SubmissionIn(BaseModel):
    """A complete challenge proposal (same fields the React upload form collected)."""

    title: str = Field(min_length=3, max_length=120)
    lang: Lang
    difficulty: Difficulty
    error_type: str = Field(default="Logic", min_length=1, max_length=32)
    description: str = Field(default="", max_length=500)
    code: str = Field(min_length=1, max_length=6000)  # the buggy code
    bug_line: int = Field(ge=0)  # 0-based index of the buggy line
    fixed: str = Field(min_length=1, max_length=500)  # what that line should be
    hint: str = Field(min_length=1, max_length=500)
    expected_output: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def check_code(self):
        n = len(self.code.split("\n"))
        if n > 200:
            raise ValueError("code may have at most 200 lines")
        if self.bug_line >= n:
            raise ValueError("bug_line is outside the code")
        if self.lang not in ("HTML", "CSS") and not self.expected_output.strip():
            raise ValueError("expected_output is required for runnable languages")
        return self


class ChallengeCreateIn(SubmissionIn):
    xp: int | None = Field(default=None, ge=1, le=500)  # devs may override the difficulty default


class SubmissionOut(BaseModel):
    """What the author sees about their own submission."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    lang: str
    difficulty: str
    xp: int
    status: str
    reject_reason: str | None
    challenge_id: int | None
    created_at: datetime


class SubmissionReviewOut(SubmissionOut):
    """What a dev sees in the queue: the whole proposal, including the answer."""

    author_id: int
    author_name: str
    author_avatar: str
    error_type: str
    description: str
    code: str
    bug_line: int
    fixed: str
    hint: str
    expected_output: str


class RejectIn(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


class LeaderboardEntry(BaseModel):
    """Public fields only: no email, no solved-challenge ids."""

    rank: int
    id: int
    name: str
    avatar: str
    xp: int
    solved: int
    streak: int
    is_you: bool = False


class LeaderboardOut(BaseModel):
    entries: list[LeaderboardEntry]
    me: LeaderboardEntry | None  # your own rank, even when you are outside the top `limit`
    total_players: int


PostText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
CommentText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class PostIn(BaseModel):
    text: PostText


class CommentIn(BaseModel):
    text: CommentText


class PostOut(BaseModel):
    id: int
    author_id: int
    author_name: str
    author_avatar: str
    text: str
    created_at: datetime
    like_count: int
    comment_count: int
    liked_by_me: bool


class CommentOut(BaseModel):
    id: int
    author_id: int
    author_name: str
    author_avatar: str
    text: str
    created_at: datetime


class LikeOut(BaseModel):
    liked: bool
    like_count: int
