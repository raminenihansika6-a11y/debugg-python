import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.judge import JudgeResult, get_judge
from app.main import app
from app.seed import seed_challenges


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)
    with Session() as db:
        seed_challenges(db)

    def override():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    test_client = TestClient(app)
    test_client.Session = Session  # lets tests reach the database directly
    yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def auth_headers(client):
    r = client.post("/auth/register", json={"name": "Hani", "email": "hani@example.com", "password": "secret123"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def fake_judge():
    """Swap Judge0 for a controllable fake: set fake_judge.result to a JudgeResult or None."""
    class Fake:
        result = JudgeResult(stdout="1\n2\n3\n4\n5")

        async def __call__(self, lang, source):
            self.last = (lang, source)
            return self.result

    fake = Fake()
    app.dependency_overrides[get_judge] = lambda: fake
    return fake


@pytest.fixture()
def dev_headers(client):
    """A logged-in dev account (promoted straight in the database, like the env-var seed does)."""
    from app.models import User
    r = client.post("/auth/register", json={"name": "Dev", "email": "dev@example.com", "password": "secret123"})
    with client.Session() as db:
        db.query(User).filter_by(email="dev@example.com").one().role = "dev"
        db.commit()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def other_headers(client):
    r = client.post("/auth/register", json={"name": "Other", "email": "other@example.com", "password": "secret123"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def dsa(client):
    """Load the built-in DSA problems into the test database (not seeded by default)."""
    from app.seed_dsa import seed_dsa_problems
    with client.Session() as db:
        seed_dsa_problems(db)


@pytest.fixture()
def local_judge():
    """A stand-in for Judge0 that really runs the submitted Python, so grading is tested end to end."""
    import subprocess
    import sys

    class Local:
        calls = 0
        unreachable = False

        async def __call__(self, lang, source, stdin="", time_limit=None):
            self.calls += 1
            if self.unreachable:
                return None
            try:
                p = subprocess.run([sys.executable, "-c", source], input=stdin, capture_output=True,
                                   text=True, timeout=time_limit or 2)
            except subprocess.TimeoutExpired:
                return JudgeResult(status_id=5, status="Time Limit Exceeded")
            if p.returncode != 0:
                return JudgeResult(stdout=p.stdout.strip(), stderr=p.stderr.strip(), status_id=11, status="Runtime Error")
            return JudgeResult(stdout=p.stdout.strip(), status_id=3, status="Accepted")

    judge = Local()
    app.dependency_overrides[get_judge] = lambda: judge
    return judge
