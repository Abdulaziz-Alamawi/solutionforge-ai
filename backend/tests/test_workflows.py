import secrets

import pytest

from app.providers import set_provider
from app.workflows.manager import manager
from tests.conftest import create_project
from tests.fake_ai import FakeAI


@pytest.fixture
def ai():
    fake = FakeAI()
    set_provider(fake)
    return fake


def start(user, project, mode="full"):
    response = user.post(
        f"/api/v1/projects/{project['id']}/analyze",
        json={"mode": mode, "idempotency_key": secrets.token_hex(12)},
    )
    assert response.status_code == 202, response.text
    wid = response.json()["id"]
    manager.execute(wid)
    return wid


def workflow(user, wid):
    response = user.get(f"/api/v1/workflows/{wid}")
    assert response.status_code == 200, response.text
    return response.json()


def approve_all(user, wid):
    for _ in range(10):
        run = workflow(user, wid)
        if run["status"] != "awaiting_approval":
            return run
        approvals = user.get("/api/v1/approvals", params={"project_id": run["project_id"]}).json()["items"]
        pending = [a for a in approvals if a["status"] == "pending_review"]
        assert pending, run
        response = user.post(f"/api/v1/approvals/{pending[0]['id']}", json={"status": "approved", "comment": "Reviewed"})
        assert response.status_code == 200, response.text
        manager.execute(wid)
    raise AssertionError("Too many approval stages")


@pytest.mark.parametrize(
    "domain,text,expected",
    [
        ("infrastructure", "The customer requires 3 servers.\nThe solution must provide high availability.", {"infrastructure"}),
        ("storage", "The customer requires 100 TB storage.\nThe backup solution must retain data for 30 days.", {"storage"}),
        ("ai", "The customer requires GPU servers for machine learning.", {"ai", "infrastructure", "storage", "networking"}),
        ("enterprise_apps", "The ERP system must support finance and inventory.", {"enterprise_apps"}),
    ],
)
def test_complete_workflow(user, ai, domain, text, expected):
    project = create_project(user, domain=domain, description="", requirements_text=text)
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    selected = {a["agent"] for a in run["selected_agents"]}
    assert expected <= selected
    assert user.get(f"/api/v1/projects/{project['id']}").json()["status"] == "completed"
    assert run["validation_results"]["passed"]
    for fmt in ("pdf", "docx", "xlsx", "csv"):
        response = user.get(f"/api/v1/projects/{project['id']}/exports/{fmt}")
        assert response.status_code == 200, response.text
        assert response.content


def test_analysis_only(user, project, ai):
    wid = start(user, project, "analysis")
    run = workflow(user, wid)
    assert run["status"] == "completed", run
    assert set(run["agent_results"]) == {"orchestrator", "rfp_analyst", "business_analyst"}


def test_continue_reuses_analyzed_rfp(user, project, ai):
    start(user, project, "analysis")
    before = [call[0] for call in ai.calls].count("RFPOutput")
    response = user.post(
        f"/api/v1/projects/{project['id']}/continue",
        json={"idempotency_key": secrets.token_hex(12)},
    )
    assert response.status_code == 202, response.text
    wid = response.json()["id"]
    manager.execute(wid)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    assert [call[0] for call in ai.calls].count("RFPOutput") == before
    assert user.get("/api/v1/trial/status").json()["analyses"]["used"] == 1


def test_continue_requires_completed_analysis(user, project, ai):
    response = user.post(
        f"/api/v1/projects/{project['id']}/continue",
        json={"idempotency_key": secrets.token_hex(12)},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "analysis_required"


def test_proposal_send_without_email_keeps_download(user, project, ai, monkeypatch):
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    monkeypatch.setattr("app.api.deliverables.mail_configured", lambda: False)
    status = user.get(f"/api/v1/projects/{project['id']}/proposals/send-status")
    assert status.status_code == 200, status.text
    assert status.json()["email_configured"] is False
    assert status.json()["download_available"] is True
    response = user.post(
        f"/api/v1/projects/{project['id']}/proposals/send",
        json={"to": "customer@example.com", "message": "Please review the attached proposal."},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["sent"] is False
    assert body["email_configured"] is False
    assert body["download_available"] is True
    pdf = user.get(f"/api/v1/projects/{project['id']}/exports/pdf")
    assert pdf.status_code == 200, pdf.text
    assert pdf.content.startswith(b"%PDF")


def test_chosen_products_update_bom(user, project, ai):
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    products = user.get(f"/api/v1/projects/{project['id']}/products").json()["items"]
    assert products
    chosen = products[0]["id"]
    response = user.put(
        f"/api/v1/projects/{project['id']}/products/selection",
        json={"product_ids": [chosen]},
    )
    assert response.status_code == 200, response.text
    selected = [item for item in response.json()["items"] if item["selected"]]
    assert [item["id"] for item in selected] == [chosen]
    bom = user.get(f"/api/v1/projects/{project['id']}/bom").json()["items"]
    assert any(item["product"] == products[0]["product_name"] for item in bom)


def test_proposal_customer_details_are_saved(user, project, ai):
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    current = user.get(f"/api/v1/projects/{project['id']}/proposals").json()
    response = user.put(
        f"/api/v1/projects/{project['id']}/proposals",
        json={
            "title": current["proposal"]["title"],
            "sections": current["current"]["sections"],
            "settings": {
                "include_diagrams": True,
                "prepared_by": "Solutions team",
                "customer_name": "Northwind Hospital",
                "customer_contact": "Amina Saleh",
                "customer_email": "amina@example.com",
                "customer_phone": "+966500000000",
            },
            "base_version": current["proposal"]["current_version"],
            "change_note": "Updated customer details before printing",
        },
    )
    assert response.status_code == 200, response.text
    saved = user.get(f"/api/v1/projects/{project['id']}/proposals").json()
    assert saved["current"]["settings"]["customer_name"] == "Northwind Hospital"
    assert saved["current"]["settings"]["customer_contact"] == "Amina Saleh"
    assert user.get(f"/api/v1/projects/{project['id']}").json()["customer_name"] == "Northwind Hospital"


def test_proposal_uses_eleven_english_sections(user, project, ai):
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    sections = user.get(f"/api/v1/projects/{project['id']}/proposals").json()["current"]["sections"]
    assert [section["title"] for section in sections] == [
        "Cover",
        "Executive Summary",
        "Requirements Understanding",
        "Technical Solution",
        "Architecture",
        "Product Specifications",
        "Bill of Materials",
        "Commercial Proposal",
        "Implementation Plan",
        "Warranty and Support",
        "Terms",
    ]


def test_discount_and_vat_are_saved_with_the_project(user, project, ai):
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    bom = user.get(f"/api/v1/projects/{project['id']}/bom").json()
    allowed = {
        "category", "vendor", "product", "description", "technical_specifications", "quantity",
        "unit", "unit_price", "currency", "price_source", "price_status", "cost_type",
        "expense_type", "recurrence", "is_implementation", "optional", "assumptions", "notes", "sku",
    }
    items = [{key: item[key] for key in allowed} for item in bom["items"]]
    assert items and items[0]["sku"] == "SRV-3"
    items[0]["sku"] = "SKU-100"
    response = user.put(
        f"/api/v1/projects/{project['id']}/bom",
        json={"items": items, "discount_percent": 10, "vat_percent": 15},
    )
    assert response.status_code == 200, response.text
    saved_bom = user.get(f"/api/v1/projects/{project['id']}/bom").json()
    saved = saved_bom["summary"]
    assert saved_bom["items"][0]["sku"] == "SKU-100"
    assert saved["discount_percent"] == 10
    assert saved["vat_percent"] == 15
    assert saved["grand_total"] is not None or saved["totals"]["first_year"] is None


def test_earlier_edit_keeps_later_stage_results(user, project, ai):
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    architecture = user.get(f"/api/v1/projects/{project['id']}/architecture").json()
    products = user.get(f"/api/v1/projects/{project['id']}/products").json()
    bom = user.get(f"/api/v1/projects/{project['id']}/bom").json()
    proposal = user.get(f"/api/v1/projects/{project['id']}/proposals").json()
    requirements = user.get(f"/api/v1/projects/{project['id']}/requirements").json()["items"]
    assert requirements
    edited = user.patch(
        f"/api/v1/projects/{project['id']}/requirements/{requirements[0]['id']}",
        json={
            "description": requirements[0]["description"] + " Reviewed.",
            "priority": requirements[0]["priority"],
        },
    )
    assert edited.status_code == 200, edited.text
    assert user.get(f"/api/v1/projects/{project['id']}/architecture").json()["architecture"]["id"] == architecture["architecture"]["id"]
    assert len(user.get(f"/api/v1/projects/{project['id']}/products").json()["items"]) == len(products["items"])
    assert len(user.get(f"/api/v1/projects/{project['id']}/bom").json()["items"]) == len(bom["items"])
    kept = user.get(f"/api/v1/projects/{project['id']}/proposals").json()
    assert kept["proposal"]["id"] == proposal["proposal"]["id"]
    assert kept["current"]["sections"]
    assert kept["proposal"]["status"] == "outdated"


def test_failure_and_resume(user, project, ai):
    ai.fail_agents.add("ArchitectureOutput")
    wid = start(user, project)
    run = workflow(user, wid)
    assert run["status"] == "failed"
    assert run["error_code"] == "test_failure"
    before = [c[0] for c in ai.calls].count("RFPOutput")
    ai.fail_agents.clear()
    response = user.post(f"/api/v1/workflows/{wid}/resume")
    assert response.status_code == 202, response.text
    manager.execute(wid)
    run = approve_all(user, wid)
    assert run["status"] == "completed", run
    assert [c[0] for c in ai.calls].count("RFPOutput") == before


def test_quality_failure_blocks_completion(user, project, ai):
    ai.fail_qa = True
    wid = start(user, project)
    run = approve_all(user, wid)
    assert run["status"] == "failed", run
    assert run["error_code"] == "validation_failed"
    assert len(run["revision_history"]) == 2
    assert user.get(f"/api/v1/projects/{project['id']}").json()["status"] != "completed"


def test_missing_credentials(user, project):
    response = user.post(
        f"/api/v1/projects/{project['id']}/analyze",
        json={"mode": "full", "idempotency_key": secrets.token_hex(12)},
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "missing_ai_credentials"
    assert user.get("/api/v1/trial/status").json()["analyses"]["used"] == 0
