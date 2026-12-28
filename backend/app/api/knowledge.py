from fastapi import APIRouter, Depends, Response
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user, owned_project
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import check_rate
from app.database.session import get_db
from app.exports.render import load_export, render_csv, render_docx, render_pdf, render_xlsx
from app.models import User
from app.providers import get_ai, get_provider
from app.retrieval.service import evaluate_retrieval, retrieve, scope_user
from app.schemas.auth import StrictModel
from app.usage_management.budget import UsageContext

router = APIRouter(tags=["Knowledge and exports"])


class SearchRequest(StrictModel):
    project_id: str | None = None
    query: str = Field(min_length=1, max_length=2000)
    source_types: list[str] = Field(default_factory=list, max_length=10)
    document_id: str | None = None
    limit: int = Field(default=10, ge=1, le=50)
    semantic: bool = False
    relevant_chunk_ids: list[str] = Field(default_factory=list, max_length=100)


@router.post("/knowledge/search")
def search(body: SearchRequest, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    project = owned_project(db, user, body.project_id) if body.project_id else None
    vector = None
    model = None
    if body.semantic:
        check_rate("ai", user.id, get_settings().ai_rate_limit)
        get_provider().require_available()
        vectors, model = get_ai().embeddings(
            UsageContext(user.id, user.organization_id, project.id if project else None, None, "retrieval"),
            [body.query],
        )
        vector = vectors[0]
    results = retrieve(
        db, project, body.query,
        limit=body.limit,
        source_types=body.source_types or None,
        document_id=body.document_id,
        query_vector=vector,
        embedding_model=model,
        matching_only=not body.semantic,
        scope=None if project else scope_user(user),
    )
    response = {"items": results, "mode": "hybrid" if body.semantic else "keyword"}
    if body.relevant_chunk_ids:
        response["evaluation"] = evaluate_retrieval(
            [r["chunk_id"] for r in results], set(body.relevant_chunk_ids), k=min(5, body.limit)
        )
    return response


def _index_counts(db: Session, base) -> dict:
    from sqlalchemy import func

    total = db.scalar(select(func.count()).select_from(base)) or 0
    embedded = db.scalar(
        select(func.count()).select_from(base).where(base.c.embedding_model.is_not(None))
    ) or 0
    return {"chunks": total, "embedded": embedded}


@router.post("/knowledge/index")
def index_workspace(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    check_rate("ai", user.id, get_settings().ai_rate_limit)
    get_provider().require_available()
    from app.retrieval.service import embed_workspace

    count = embed_workspace(UsageContext(user.id, user.organization_id, None, None, "retrieval"))
    return {"indexed": count}


@router.post("/knowledge/index/{project_id}")
def index_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    project = owned_project(db, user, project_id, writable=True)
    check_rate("ai", user.id, get_settings().ai_rate_limit)
    get_provider().require_available()
    from app.retrieval.service import embed_project

    count = embed_project(UsageContext(user.id, user.organization_id, project.id, None, "retrieval"))
    return {"indexed": count}


@router.get("/knowledge/status")
def workspace_index_status(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    from app.retrieval.service import scope_user as user_scope

    return _index_counts(db, user_scope(user).subquery())


@router.get("/knowledge/status/{project_id}")
def index_status(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    from app.retrieval.service import scope_query

    project = owned_project(db, user, project_id)
    return _index_counts(db, scope_query(project).subquery())


@router.get("/projects/{project_id}/exports/{format}")
def export_project(
    project_id: str,
    format: str,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    project = owned_project(db, user, project_id)
    formats = {
        "pdf": (render_pdf, "application/pdf"),
        "docx": (render_docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        "xlsx": (render_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        "csv": (render_csv, "text/csv; charset=utf-8"),
    }
    if format not in formats:
        raise AppError(404, "unsupported_export", "Choose PDF, DOCX, XLSX, or CSV.")
    data = load_export(db, project, require_proposal=format in ("pdf", "docx"))
    renderer, media = formats[format]
    content = renderer(data)
    from app.services.activity import log_activity

    log_activity(db, user, "project.exported", f"Exported {format.upper()} for {project.name}.", project)
    db.commit()
    return Response(
        content=content,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="solutionforge-{project.id[:8]}.{format}"'},
    )
