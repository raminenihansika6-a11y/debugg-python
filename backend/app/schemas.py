from datetime import date

from pydantic import BaseModel, ConfigDict, EmailStr, Field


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
