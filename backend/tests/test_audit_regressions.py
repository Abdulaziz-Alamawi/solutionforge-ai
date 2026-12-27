import io
import json

import httpx2
import openai
import pytest
from docx import Document
from docx.oxml import parse_xml
from pydantic import SecretStr

from app.agents.schemas import OrchestratorOutput
from app.core.config import get_settings
from app.providers import set_provider
from app.providers.base import ProviderError
from app.providers.models import choose_model
from app.providers.openai_provider import OpenAIProvider
from app.retrieval.chunking import split_text
from tests.conftest import create_project
from tests.fake_ai import FakeAI
from tests.test_workflows import start, workflow

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def control(text: str, inline: bool = False):
    content = f"<w:r><w:t>{text}</w:t></w:r>"
    if not inline:
        content = f"<w:p>{content}</w:p>"
    return parse_xml(f"<w:sdt {W}><w:sdtContent>{content}</w:sdtContent></w:sdt>")


def test_docx_content_controls_and_nested_tables(user, project):
    doc = Document()
    doc.add_paragraph("Introduction.")
    doc.element.body.insert(1, control("The system must encrypt all stored data."))
    paragraph = doc.add_paragraph("Inline: ")
    paragraph._p.append(control("The system must support single sign-on.", inline=True))
    table = doc.add_table(rows=1, cols=1)
    cell = table.cell(0, 0)
    cell.paragraphs[0].text = "Network"
    cell._tc.append(control("The network must use redundant links."))
    nested = cell.add_table(rows=1, cols=1)
    nested.cell(0, 0).text = "The switches must support 10 Gbps."
    header = doc.sections[0].header
    header._element.append(control("Customer reference ABC"))
    buffer = io.BytesIO()
    doc.save(buffer)

    response = user.post(
        f"/api/v1/projects/{project['id']}/documents",
        files={"file": ("controlled.docx", buffer.getvalue())},
    )
    assert response.status_code == 201, response.text
    detail = user.get(f"/api/v1/documents/{response.json()['id']}").json()
    assert detail["status"] == "extracted"
    text = "\n".join(page["content"] for page in detail["pages"])
    for expected in (
        "Introduction.",
        "The system must encrypt all stored data.",
        "The system must support single sign-on.",
        "The network must use redundant links.",
        "The switches must support 10 Gbps.",
        "Customer reference ABC",
    ):
        assert text.count(expected) == 1, (expected, text)


def test_keyword_search_returns_only_matches(user, project):
    pid = project["id"]
    for name, content in (
        ("servers.txt", "The customer requires redundant servers."),
        ("network.txt", "The network requires fiber connections."),
    ):
        response = user.post(f"/api/v1/projects/{pid}/documents", files={"file": (name, content.encode())})
        assert response.status_code == 201

    def search(query):
        response = user.post("/api/v1/knowledge/search", json={"project_id": pid, "query": query, "limit": 1})
        assert response.status_code == 200, response.text
        return response.json()["items"]

    assert [item["title"] for item in search("fiber")] == ["network.txt"]
    assert search("nonexistentterm") == []
    assert search("the") == []


@pytest.mark.parametrize("count", [12, 90])
def test_overlapping_chunks_do_not_duplicate_requirements(user, count):
    fake = FakeAI()
    set_provider(fake)
    project = create_project(user, description="", requirements_text="", objectives=[])
    lines = [
        f"Requirement {i}: The system must support feature {i}. " + "Additional details apply. " * 12
        for i in range(count)
    ]
    response = user.post(
        f"/api/v1/projects/{project['id']}/documents",
        files={"file": ("long.txt", "\n".join(line.strip() for line in lines).encode())},
    )
    assert response.status_code == 201, response.text
    wid = start(user, project, "analysis")
    run = workflow(user, wid)
    assert run["status"] == "completed", run
    requirements = user.get(f"/api/v1/projects/{project['id']}/requirements").json()["items"]
    assert [r["description"] for r in requirements] == [line.strip() for line in lines]
    assert [r["code"] for r in requirements] == [f"R-{i + 1:03d}" for i in range(count)]
    if count == 90:
        assert len([c for c in fake.calls if c[0] == "RFPOutput"]) > 1


def test_chunking_preserves_content_and_word_boundaries():
    text = " ".join(f"word{i}" for i in range(1000))
    chunks = split_text(text, size=300, overlap=50)
    assert len(chunks) > 1
    assert all(len(chunk) <= 300 for chunk in chunks)
    words = set(text.split())
    assert all(word in words for chunk in chunks for word in chunk.split())
    assert {word for chunk in chunks for word in chunk.split()} == words
    unbroken = "x" * 1000
    assert "".join(split_text(unbroken, size=300, overlap=0)) == unbroken


def test_openai_sdk_requests_and_errors(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "openai_api_key", SecretStr("test-only-key"))
    requests = []
    state = {"error": False}

    def handle(request):
        body = json.loads(request.content)
        requests.append((request.url.path, body))
        assert request.headers["authorization"] == "Bearer test-only-key"
        if state["error"]:
            return httpx2.Response(401, json={"error": {"message": "Invalid key", "type": "invalid_request_error"}})
        if request.url.path == "/v1/embeddings":
            return httpx2.Response(200, json={
                "object": "list",
                "model": body["model"],
                "data": [
                    {"object": "embedding", "index": i, "embedding": [1.0] + [0.0] * (body["dimensions"] - 1)}
                    for i in reversed(range(len(body["input"])))
                ],
                "usage": {"prompt_tokens": 4, "total_tokens": 4},
            })
        return httpx2.Response(200, json={
            "id": "resp_test",
            "object": "response",
            "created_at": 1,
            "status": "completed",
            "model": body["model"],
            "output": [{
                "id": "msg_test",
                "type": "message",
                "role": "assistant",
                "status": "completed",
                "content": [{
                    "type": "output_text",
                    "text": json.dumps({"objective": "Design", "selected_agents": [], "additional_analysis": []}),
                    "annotations": [],
                }],
            }],
            "usage": {
                "input_tokens": 10,
                "output_tokens": 5,
                "total_tokens": 15,
                "input_tokens_details": {"cached_tokens": 2},
                "output_tokens_details": {"reasoning_tokens": 0},
            },
        })

    class LocalProvider(OpenAIProvider):
        def _client(self):
            self.require_available()
            return openai.OpenAI(
                api_key="test-only-key",
                base_url="https://openai-test.invalid/v1",
                max_retries=0,
                http_client=httpx2.Client(transport=httpx2.MockTransport(handle)),
            )

    provider = LocalProvider()
    generation = provider.generate(choose_model("fast"), "System instructions", "Project data", OrchestratorOutput)
    assert json.loads(generation.text)["objective"] == "Design"
    assert (generation.input_tokens, generation.output_tokens, generation.cached_tokens) == (10, 5, 2)
    path, body = requests[0]
    assert path == "/v1/responses"
    assert body["store"] is False
    assert body["instructions"] == "System instructions"
    assert body["text"]["format"]["strict"] is True

    embeddings = provider.embed(choose_model("embedding"), ["first", "second"])
    assert len(embeddings.vectors) == 2
    assert len(embeddings.vectors[0]) == 1536
    assert embeddings.input_tokens == 4

    state["error"] = True
    with pytest.raises(ProviderError) as error:
        provider.generate(choose_model("fast"), "System", "Data", OrchestratorOutput)
    assert error.value.code == "invalid_ai_credentials"
