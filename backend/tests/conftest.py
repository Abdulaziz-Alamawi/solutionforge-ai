import os
import secrets
import sys
import tempfile
from pathlib import Path

import pytest
from dotenv import dotenv_values
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

local = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".local" / "share"))
if os.environ.get("LOCALAPPDATA"):
    local = local / "SolutionForgeAI"
else:
    local = local / "solutionforge-ai"
local = Path(os.environ.get("SOLUTIONFORGE_DATA_DIR", local))

test_url = os.environ.get("TEST_DATABASE_URL")
if not test_url:
    base = dotenv_values(local / ".env").get("DATABASE_URL")
    if not base:
        raise RuntimeError("Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.")
    test_url = make_url(base).set(database="solutionforge_test").render_as_string(hide_password=False)

if not (make_url(test_url).database or "").endswith("_test"):
    raise RuntimeError("The test database name must end in _test.")

_temp = tempfile.TemporaryDirectory(prefix="solutionforge-tests-", dir=str(local) if local.exists() else None)
os.environ["SOLUTIONFORGE_DATA_DIR"] = _temp.name
os.environ["DATABASE_URL"] = test_url
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = secrets.token_urlsafe(48)
os.environ["OPENAI_API_KEY"] = ""
os.environ["WORKERS_ENABLED"] = "false"
os.environ["RESEARCH_PROVIDER"] = "none"

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.database.base import Base  # noqa: E402
from app.database.session import get_engine, session_scope  # noqa: E402
from app.main import create_app  # noqa: E402
from app.providers import set_provider  # noqa: E402

HEADERS = {"X-SolutionForge-CSRF": "1"}
PASSWORD = "SecureTest12345"


@pytest.fixture(scope="session", autouse=True)
def database():
    config = Config(str(BACKEND / "alembic.ini"))
    command.upgrade(config, "head")
    yield
    set_provider(None)
    _temp.cleanup()


@pytest.fixture(autouse=True)
def clean_database(database):
    from app.core.config import get_settings

    settings = get_settings()
    settings.rate_limit_enabled = True
    settings.openai_api_key = settings.openai_api_key.__class__("")
    with get_engine().begin() as connection:
        tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
        connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    (settings.data_dir / "setup-token").unlink(missing_ok=True)
    yield
    set_provider(None)


@pytest.fixture
def app():
    return create_app()


@pytest.fixture
def client(app):
    with TestClient(app, headers=HEADERS) as c:
        yield c


@pytest.fixture
def make_user(app):
    clients = []

    def factory(email="user@example.com", admin=False):
        c = TestClient(app, headers=HEADERS)
        c.__enter__()
        clients.append(c)
        if admin:
            from app.services.auth import create_user

            with session_scope() as db:
                create_user(db, email, PASSWORD, "Test Administrator", role="admin")
            response = c.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
        else:
            response = c.post(
                "/api/v1/auth/register",
                json={"email": email, "password": PASSWORD, "full_name": "Test User"},
            )
        assert response.status_code in (200, 201), response.text
        return c

    yield factory
    for c in reversed(clients):
        c.__exit__(None, None, None)


@pytest.fixture
def user(make_user):
    return make_user()


def create_project(client, **overrides):
    data = {
        "name": "Data center renewal",
        "customer_name": "Example Customer",
        "domain": "infrastructure",
        "description": "Renew the customer data center.",
        "requirements_text": "The customer requires 3 servers.\nThe solution must provide high availability.",
        "objectives": ["Improve availability"],
    }
    data.update(overrides)
    response = client.post("/api/v1/projects", json=data)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def project(user):
    return create_project(user)


@pytest.fixture
def key():
    return lambda: secrets.token_hex(12)
