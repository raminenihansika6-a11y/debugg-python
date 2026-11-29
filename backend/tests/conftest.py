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
    yield TestClient(app)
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
