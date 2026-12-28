import io
from datetime import timedelta

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.database.base import utcnow
from app.database.session import session_scope
from app.models import User, UserTrial
from tests.conftest import PASSWORD, create_project


def test_health(client):
    assert client.get("/api/v1/health").status_code == 200
    ready = client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["pgvector"] is True
    assert client.get("/api/openapi.json").status_code == 200


def test_ai_timeout_allows_long_rfp_calls():
    assert get_settings().ai_timeout_seconds >= 300


def test_auth_lifecycle(user):
    assert user.get("/api/v1/auth/me").json()["role"] == "user"
    assert user.post("/api/v1/auth/logout").status_code == 200
    assert user.get("/api/v1/auth/me").status_code == 401
    bad = user.post("/api/v1/auth/login", json={"email": "user@example.com", "password": "wrong"})
    assert bad.status_code == 401
    good = user.post("/api/v1/auth/login", json={"email": "user@example.com", "password": PASSWORD})
    assert good.status_code == 200
    cookie = good.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_registration_cannot_create_admin(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "a@example.com", "password": PASSWORD, "full_name": "A", "role": "admin"},
    )
    assert response.status_code == 422


def test_initial_admin_setup(client):
    path = get_settings().data_dir / "setup-token"
    token = path.read_text()
    body = {"email": "owner@example.com", "password": PASSWORD, "full_name": "Owner", "setup_token": "wrong"}
    assert client.post("/api/v1/auth/setup", json=body).status_code == 403
    body["setup_token"] = token
    response = client.post("/api/v1/auth/setup", json=body)
    assert response.status_code == 201, response.text
    assert response.json()["user"]["role"] == "admin"
    assert not path.exists()
    assert client.post("/api/v1/auth/setup", json=body).status_code == 409


def test_configured_initial_admin_setup(client, monkeypatch):
    from pydantic import SecretStr

    from app.main import ensure_setup_token

    token = "configured-setup-token-" + "x" * 32
    settings = get_settings()
    monkeypatch.setattr(settings, "initial_setup_token", SecretStr(token))
    ensure_setup_token()
    assert not (settings.data_dir / "setup-token").exists()
    body = {"email": "owner@example.com", "password": PASSWORD, "full_name": "Owner", "setup_token": "wrong"}
    assert client.post("/api/v1/auth/setup", json=body).status_code == 403
    body["setup_token"] = token
    response = client.post("/api/v1/auth/setup", json=body)
    assert response.status_code == 201, response.text
    assert response.json()["user"]["role"] == "admin"
    assert client.post("/api/v1/auth/setup", json=body).status_code == 409


def test_csrf(user):
    response = user.post("/api/v1/projects", json={"name": "X", "domain": "cloud"}, headers={"X-SolutionForge-CSRF": ""})
    assert response.status_code == 403
    response = user.post(
        "/api/v1/projects",
        json={"name": "X", "domain": "cloud"},
        headers={"Origin": "https://evil.example"},
    )
    assert response.status_code == 403


def test_project_create_defaults_domain(user):
    response = user.post("/api/v1/projects", json={"name": "Direct question", "requirements_text": "Research current rack servers."})
    assert response.status_code == 201, response.text
    assert response.json()["domain"] == "infrastructure"


def test_project_lifecycle_and_limits(user):
    first = create_project(user, idempotency_key="project-key-1")
    duplicate = create_project(user, idempotency_key="project-key-1")
    assert first["id"] == duplicate["id"]
    create_project(user, name="Second")
    response = user.post("/api/v1/projects", json={"name": "Third", "domain": "cloud"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "projects_limit_reached"
    pid = first["id"]
    assert user.patch(f"/api/v1/projects/{pid}", json={"name": "Renamed"}).json()["name"] == "Renamed"
    assert user.post(f"/api/v1/projects/{pid}/archive").json()["archived_at"]
    assert user.patch(f"/api/v1/projects/{pid}", json={"name": "Blocked"}).status_code == 409
    assert user.post(f"/api/v1/projects/{pid}/restore").json()["archived_at"] is None
    assert user.get("/api/v1/dashboard").json()["projects"]["total"] == 2


def make_files():
    from docx import Document
    from openpyxl import Workbook
    from reportlab.pdfgen import canvas

    pdf = io.BytesIO()
    c = canvas.Canvas(pdf)
    c.drawString(72, 720, "The customer requires three servers.")
    c.save()

    docx = io.BytesIO()
    doc = Document()
    doc.add_heading("Requirements", 1)
    doc.add_paragraph("The customer requires three servers.")
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Item"
    table.cell(0, 1).text = "Quantity"
    table.cell(1, 0).text = "Server"
    table.cell(1, 1).text = "3"
    doc.save(docx)

    xlsx = io.BytesIO()
    wb = Workbook()
    wb.active.append(["Item", "Quantity"])
    wb.active.append(["Server", 3])
    wb.save(xlsx)

    return {
        "pdf": pdf.getvalue(),
        "docx": docx.getvalue(),
        "xlsx": xlsx.getvalue(),
        "csv": b"Item,Quantity\nServer,3\n",
        "txt": b"The customer requires three servers.",
    }


@pytest.mark.parametrize("kind", ["pdf", "docx", "xlsx", "csv", "txt"])
def test_document_formats(user, project, kind):
    content = make_files()[kind]
    response = user.post(
        f"/api/v1/projects/{project['id']}/documents",
        files={"file": (f"requirements.{kind}", content)},
    )
    assert response.status_code == 201, response.text
    doc = response.json()
    assert doc["status"] == "extracted", doc
    detail = user.get(f"/api/v1/documents/{doc['id']}").json()
    assert detail["pages"]
    if kind in ("docx", "xlsx", "csv"):
        assert any(p["tables"] for p in detail["pages"])
    assert user.get(f"/api/v1/documents/{doc['id']}/download").content == content
    search = user.post("/api/v1/knowledge/search", json={"project_id": project["id"], "query": "server"})
    assert search.status_code == 200, search.text
    assert any(item["document_id"] == doc["id"] for item in search.json()["items"])
    workspace = user.post("/api/v1/knowledge/search", json={"query": "server"})
    assert workspace.status_code == 200, workspace.text
    assert any(item["document_id"] == doc["id"] for item in workspace.json()["items"])


def test_invalid_documents(user, project):
    url = f"/api/v1/projects/{project['id']}/documents"
    assert user.post(url, files={"file": ("bad.exe", b"MZ")}).status_code == 415
    assert user.post(url, files={"file": ("bad.pdf", b"not a pdf")}).status_code == 415
    broken = user.post(url, files={"file": ("broken.pdf", b"%PDF-broken")})
    assert broken.status_code == 201
    assert broken.json()["status"] == "failed"
    assert broken.json()["error"]


def test_isolation(make_user):
    a = make_user("a@example.com")
    b = make_user("b@example.com")
    project = create_project(a)
    pid = project["id"]
    doc = a.post(f"/api/v1/projects/{pid}/documents", files={"file": ("a.txt", b"Private requirements")}).json()
    for path in (
        f"/projects/{pid}",
        f"/projects/{pid}/documents",
        f"/documents/{doc['id']}",
        f"/documents/{doc['id']}/download",
        f"/projects/{pid}/proposals",
        f"/projects/{pid}/bom",
        f"/projects/{pid}/exports/csv",
    ):
        assert b.get("/api/v1" + path).status_code == 404, path
    assert b.delete(f"/api/v1/documents/{doc['id']}").status_code == 404
    assert b.post("/api/v1/knowledge/search", json={"project_id": pid, "query": "Private"}).status_code == 404
    assert b.get("/api/v1/projects").json()["total"] == 0
    assert b.get("/api/v1/admin/dashboard").status_code == 403


def test_admin_and_trial(make_user):
    admin = make_user("admin@example.com", admin=True)
    user = make_user()
    uid = user.get("/api/v1/auth/me").json()["id"]
    with session_scope() as db:
        trial = db.scalar(select(UserTrial).where(UserTrial.user_id == uid))
        trial.expires_at = utcnow() - timedelta(days=1)
    response = user.post("/api/v1/projects", json={"name": "Expired", "domain": "cloud"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "trial_expired"
    extended = admin.patch(f"/api/v1/admin/trials/{uid}", json={"extend_days": 7, "projects": 4})
    assert extended.status_code == 200, extended.text
    assert extended.json()["projects"]["limit"] == 4
    create_project(user)
    assert admin.get("/api/v1/admin/dashboard").json()["users"]["total"] == 2
    assert admin.patch(f"/api/v1/admin/users/{uid}", json={"status": "suspended"}).status_code == 200
    assert user.get("/api/v1/auth/me").status_code in (401, 403)
    assert admin.patch(f"/api/v1/admin/users/{uid}", json={"status": "active"}).status_code == 200
    assert admin.patch("/api/v1/admin/settings", json={"registration_enabled": False}).status_code == 200
    response = user.post(
        "/api/v1/auth/register",
        json={"email": "new@example.com", "password": PASSWORD, "full_name": "New"},
    )
    assert response.status_code == 403
    assert len(admin.get("/api/v1/admin/audit").json()["items"]) >= 4


def test_login_rate_limit(client):
    limit = get_settings().auth_rate_limit
    codes = [
        client.post("/api/v1/auth/login", json={"email": "none@example.com", "password": "wrong"}).status_code
        for _ in range(limit + 1)
    ]
    assert codes[-1] == 429


def test_password_reset(user):
    from app.services.auth import issue_token

    with session_scope() as db:
        row = db.scalar(select(User).where(User.email == "user@example.com"))
        token = issue_token(db, row, "reset_password", 30)
    response = user.post("/api/v1/auth/reset-password", json={"token": token, "password": "ChangedPassword123"})
    assert response.status_code == 200
    assert user.get("/api/v1/auth/me").status_code == 401
    assert user.post("/api/v1/auth/reset-password", json={"token": token, "password": "ChangedPassword123"}).status_code == 400
