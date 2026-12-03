from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from .config import settings
from .database import Base, SessionLocal, engine
from .models import User
from .routers import auth, challenges, leaderboard, posts, submissions
from .seed import seed_challenges
from .seed_dsa import seed_dsa_problems
from .security import hash_password


def seed_dev_user() -> None:
    """Create the dev/admin account from env vars (replaces the hardcoded client login)."""
    if not (settings.dev_email and settings.dev_password):
        return
    with SessionLocal() as db:
        if not db.scalar(select(User).where(User.email == settings.dev_email.lower())):
            db.add(User(name="Dev Admin", email=settings.dev_email.lower(),
                        password_hash=hash_password(settings.dev_password),
                        role="dev", avatar="🛠️"))
            db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    seed_dev_user()
    with SessionLocal() as db:
        seed_challenges(db)
        seed_dsa_problems(db)
    yield


app = FastAPI(title="Debugg API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(challenges.router)
app.include_router(submissions.router)
app.include_router(leaderboard.router)
app.include_router(posts.router)


@app.get("/health")
def health():
    return {"status": "ok"}
