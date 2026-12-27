"""Generate API, database, and agent reference documentation from the backend."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import app.models  # noqa: E402,F401
from app.agents.domains import list_domains  # noqa: E402
from app.agents.registry import REGISTRY  # noqa: E402
from app.api import admin, auth, dashboard, deliverables, documents, health, knowledge, projects, workflows  # noqa: E402
from app.database.base import Base  # noqa: E402
from fastapi.routing import APIRoute  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402


def cell(value) -> str:
    return str(value).replace("|", "\\|").replace("\n", " ")


def write(relative: str, lines: list[str]) -> None:
    path = ROOT / "docs" / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    lines += ["", "Regenerate this reference from the repository root with `python scripts/generate_reference_docs.py`, using the project's Python environment."]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def dependencies(dependant) -> set[str]:
    names = set()
    for dep in dependant.dependencies:
        if dep.call:
            names.add(getattr(dep.call, "__name__", ""))
        names |= dependencies(dep)
    return names


def api() -> None:
    lines = [
        "# API reference", "",
        "The backend serves versioned REST endpoints under `/api/v1`. Interactive OpenAPI documentation is available at http://localhost:8000/api/docs, and the machine-readable schema is at http://localhost:8000/api/openapi.json.", "",
        "## Authentication and requests", "",
        "Sign in with `POST /api/v1/auth/login`. The backend sets an HttpOnly session cookie. Browser clients should use the same-origin frontend proxy and include credentials.", "",
        "Every POST, PUT, PATCH, and DELETE request must include `X-SolutionForge-CSRF: 1`. Requests with an `Origin` header must come from an allowed origin.", "",
        "Project endpoints return only records belonging to the authenticated user and their organization. Administrator endpoints require the administrator role.", "",
        "Errors have this structure:", "",
        "```json",
        '{"error": {"code": "unauthenticated", "message": "Please sign in to continue.", "details": null, "request_id": "..."}}',
        "```", "",
        "Common status codes: 401 for a missing or expired session, 403 for insufficient permissions or usage restrictions, 404 for missing or inaccessible records, 409 for conflicts, 413 for oversized uploads, 422 for validation errors, 429 for rate limits, and 503 when the database is unavailable.",
    ]
    for module in (health, auth, projects, documents, workflows, deliverables, knowledge, dashboard, admin):
        title = module.__name__.rsplit(".", 1)[-1].replace("_", " ").title()
        lines += ["", f"## {title}", "", "| Method | Path | Access | Request |", "| --- | --- | --- | --- |"]
        for route in module.router.routes:
            if not isinstance(route, APIRoute):
                continue
            deps = dependencies(route.dependant)
            access = "Administrator" if "admin_user" in deps else "Signed-in user" if "current_user" in deps else "Public"
            request = []
            if route.body_field:
                annotation = route.body_field.field_info.annotation
                name = getattr(annotation, "__name__", None)
                request.append(f"Body: `{name}`" if name and not name.startswith("Body_") else "Multipart form")
            query = [p.alias or p.name for p in route.dependant.query_params]
            if query:
                request.append("Query: " + ", ".join(f"`{q}`" for q in query))
            headers = [p.alias or p.name for p in route.dependant.header_params]
            if headers:
                request.append("Headers: " + ", ".join(f"`{h}`" for h in headers))
            for method in sorted(route.methods):
                lines.append(f"| {method} | `/api/v1{route.path}` | {access} | {cell('; '.join(request))} |")
    write("api/README.md", lines)


def database() -> None:
    dialect = postgresql.dialect()
    lines = [
        "# Database reference", "",
        "PostgreSQL stores application records and pgvector embeddings. Uploaded files are stored separately. Alembic migrations are in `backend/migrations/versions`; apply them with `python scripts/dev.py migrate` from the repository root.", "",
        f"The schema contains {len(Base.metadata.tables)} tables. Each user belongs to an organization, and each project records its owner and organization.",
    ]
    for table in Base.metadata.sorted_tables:
        lines += ["", f"## `{table.name}`", "", "| Column | Type | Nullable | Keys and references |", "| --- | --- | --- | --- |"]
        for col in table.columns:
            notes = []
            if col.primary_key:
                notes.append("Primary key")
            for foreign in col.foreign_keys:
                notes.append(f"`{foreign.target_fullname}` (on delete {foreign.ondelete or 'NO ACTION'})")
            if col.unique:
                notes.append("Unique")
            lines.append(f"| `{col.name}` | `{cell(col.type.compile(dialect=dialect))}` | {'Yes' if col.nullable else 'No'} | {', '.join(notes)} |")
        constraints = []
        for constraint in table.constraints:
            kind = type(constraint).__name__
            if kind in ("UniqueConstraint", "CheckConstraint"):
                constraints.append(f"`{constraint.name}`")
        indexes = [f"`{index.name}`" for index in sorted(table.indexes, key=lambda i: i.name or "")]
        if constraints:
            lines += ["", "Constraints: " + ", ".join(sorted(constraints)) + "."]
        if indexes:
            lines += ["", "Indexes: " + ", ".join(indexes) + "."]
    write("architecture/database.md", lines)


def agents() -> None:
    lines = [
        "# Agent reference", "",
        f"SolutionForge AI registers {len(REGISTRY)} agents in `backend/app/agents/registry.py`. All agents share one provider configuration. Model tiers are mapped to model identifiers in `backend/config/models.json`.", "",
        "Each agent receives an `AgentInput`: project name, domain, description, objectives, constraints, currency, selected context, source excerpts, and revision feedback. Output schemas are defined in `backend/app/agents/schemas.py`.", "",
        "The workflow retrieves relevant sources before executing an agent. Agents cannot run shell commands, access arbitrary files, or perform external business actions. Uploaded and retrieved content is treated as untrusted data.", "",
        "| Agent | Key | Stage | Model tier | Output |",
        "| --- | --- | --- | --- | --- |",
    ]
    for spec in REGISTRY.values():
        lines.append(f"| {spec.name} | `{spec.key}` | {spec.stage} | {spec.tier} | `{spec.output.__name__}` |")
    for spec in REGISTRY.values():
        lines += [
            "", f"## {spec.name}", "",
            spec.responsibility, "",
            f"**Instructions:** {spec.instructions}", "",
            f"**Context:** {', '.join(f'`{c}`' for c in spec.context) or 'Project information and sources'}.", "",
            f"**Tools:** {', '.join(f'`{t}`' for t in spec.tools)}.", "",
            f"**Output fields:** {', '.join(f'`{f}`' for f in spec.output.model_fields)}.", "",
            f"**Success criteria:** {spec.success_criteria}",
        ]
    lines += ["", "## Domains", "", "| Domain | Key | Default specialists |", "| --- | --- | --- |"]
    for domain in list_domains():
        lines.append(f"| {domain['name']} | `{domain['key']}` | {', '.join(f'`{a}`' for a in domain['agents'])} |")
    lines += [
        "", "## Adding a domain or specialist", "",
        "1. Define a Pydantic output schema in `backend/app/agents/schemas.py`, or reuse a suitable specialist schema.",
        "2. Register the specialist with `add()` in `backend/app/agents/registry.py` using the `specialists` stage. Include instructions, context, and keywords.",
        "3. Register a domain with `register_domain()` in `backend/app/agents/domains.py`, listing its default specialists.",
        "4. Add tests for the output schema and workflow selection, then run the backend tests.",
        "", "## Execution and recovery", "",
        "The engine records each agent's input, output, status, attempt, duration, and errors. Provider calls use bounded retries. An invalid semantic result is retried once with feedback. Successful results are persisted and reused when a workflow resumes. Administrators can disable individual agents.",
    ]
    write("agents/README.md", lines)


if __name__ == "__main__":
    api()
    database()
    agents()
    print("Generated API, database, and agent documentation.")
