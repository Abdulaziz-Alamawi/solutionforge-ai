from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.agents.domains import list_domains
from app.api.deps import current_user, owned_project
from app.core.errors import AppError
from app.database.base import new_id, utcnow
from app.database.session import get_db, lock
from app.models import Project, ProjectMember, User, WorkflowRun
from app.schemas.projects import ProjectCreate, ProjectList, ProjectResponse, ProjectUpdate
from app.services.activity import log_activity
from app.usage_management.trials import consume, require_active_trial, require_quota
from app.utils.serialize import serialize

router = APIRouter(tags=["Projects"])
ACTIVE_WORKFLOWS = ("queued", "running", "awaiting_approval")


def project_response(project: Project) -> dict:
    return {key: value for key, value in serialize(project).items() if key in ProjectResponse.model_fields}


@router.get("/domains")
def domains(user: User = Depends(current_user)) -> dict:
    return {"items": list_domains()}


@router.post("/projects", response_model=ProjectResponse, status_code=201)
def create_project(body: ProjectCreate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock(db)
    if body.idempotency_key:
        existing = db.scalar(
            select(Project).where(
                Project.owner_id == user.id,
                Project.organization_id == user.organization_id,
                Project.idempotency_key == body.idempotency_key,
            )
        )
        if existing:
            return project_response(existing)
    require_quota(db, user, "projects")
    data = body.model_dump()
    project = Project(id=new_id(), owner_id=user.id, organization_id=user.organization_id, **data)
    db.add(project)
    db.flush()
    db.add(ProjectMember(project_id=project.id, user_id=user.id, role="owner"))
    consume(db, user, "projects", project.id, project.id)
    log_activity(db, user, "project.created", f"Created project {project.name}.", project)
    db.commit()
    return project_response(project)


@router.get("/projects", response_model=ProjectList)
def list_projects(
    archived: bool = False,
    search: str = Query(default="", max_length=200),
    domain: str = Query(default="", max_length=80),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = select(Project).where(Project.owner_id == user.id, Project.organization_id == user.organization_id)
    query = query.where(Project.archived_at.is_not(None) if archived else Project.archived_at.is_(None))
    if search:
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        query = query.where(
            or_(Project.name.ilike(pattern, escape="\\"), Project.customer_name.ilike(pattern, escape="\\"))
        )
    if domain:
        query = query.where(Project.domain == domain)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(Project.updated_at.desc()).limit(limit).offset(offset)).all()
    return {"items": [project_response(p) for p in rows], "total": total}


@router.get("/projects/{project_id}", response_model=ProjectResponse)
def get_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return project_response(owned_project(db, user, project_id))


@router.patch("/projects/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: str,
    body: ProjectUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    lock(db)
    project = owned_project(db, user, project_id, writable=True)
    require_active_trial(db, user)
    ensure_idle(db, project.id)
    changes = body.model_dump(exclude_unset=True)
    if any(value is None for value in changes.values()):
        raise AppError(422, "invalid_input", "Project fields cannot be null.")
    for key, value in changes.items():
        setattr(project, key, value)
    if "currency" in changes:
        refresh_project_currency(db, project)
    if changes and project.status != "draft":
        from app.services.revisions import invalidate_project

        invalidate_project(db, project, "Project information changed.")
    log_activity(db, user, "project.updated", f"Updated project {project.name}.", project)
    db.commit()
    return project_response(project)


def refresh_project_currency(db: Session, project: Project) -> None:
    """Recount stored prices in the project's accepted currencies without calling an AI provider."""
    run = db.scalar(
        select(WorkflowRun).where(WorkflowRun.project_id == project.id).order_by(WorkflowRun.created_at.desc())
    )
    if not run or not run.state:
        return
    from app.evaluation.rules import validate_deliverables
    from app.models import QAEvaluation
    from app.usage_management.platform import get_platform
    from app.workflows.persistence import save_bom
    from app.workflows.state import WorkflowState

    state = WorkflowState.model_validate(run.state)
    state.currency = project.currency
    if state.bom:
        calculated = save_bom(db, project.id, state.bom, project.currency, run.id)
        state.cost_estimates = calculated["summary"]
    if state.validation_results is not None or state.bom:
        validation = validate_deliverables(state, get_platform(db).qa_min_score)
        state.validation_results = validation
        recorded = db.scalar(
            select(QAEvaluation)
            .where(
                QAEvaluation.project_id == project.id,
                QAEvaluation.workflow_id == run.id,
                QAEvaluation.kind == "validation",
                QAEvaluation.dimension == "final_validation",
            )
            .order_by(QAEvaluation.created_at.desc())
        )
        if recorded:
            recorded.findings = validation["issues"]
            recorded.passed = validation["passed"]
            recorded.score = round(100 * sum(check["passed"] for check in validation["checks"]) / len(validation["checks"]), 2)
            recorded.severity = "none" if validation["passed"] else "critical"
            recorded.recommended_correction = "" if validation["passed"] else "Correct the validation issues."
            recorded.evidence = ["Recounted after the project currency changed. No new AI analysis was run."]
    run.state = state.model_dump(mode="json")


def ensure_idle(db: Session, project_id: str) -> None:
    active = db.scalar(
        select(WorkflowRun.id).where(
            WorkflowRun.project_id == project_id, WorkflowRun.status.in_(ACTIVE_WORKFLOWS)
        )
    )
    if active:
        raise AppError(
            409,
            "workflow_active",
            "This project has an active workflow. Finish or cancel it before making this change.",
        )


@router.post("/projects/{project_id}/archive", response_model=ProjectResponse)
def archive_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock(db)
    project = owned_project(db, user, project_id)
    ensure_idle(db, project.id)
    if not project.archived_at:
        project.archived_at = utcnow()
        log_activity(db, user, "project.archived", f"Archived project {project.name}.", project)
    db.commit()
    return project_response(project)


@router.post("/projects/{project_id}/restore", response_model=ProjectResponse)
def restore_project(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock(db)
    project = owned_project(db, user, project_id)
    require_active_trial(db, user)
    if project.archived_at:
        project.archived_at = None
        log_activity(db, user, "project.restored", f"Restored project {project.name}.", project)
    db.commit()
    return project_response(project)
