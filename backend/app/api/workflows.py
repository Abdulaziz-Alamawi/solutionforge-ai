from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.domains import get_domain
from app.agents.registry import REGISTRY
from app.api.deps import current_user, owned_child, owned_project
from app.api.projects import ensure_idle
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import check_rate
from app.database.base import new_id, utcnow
from app.database.session import get_db, lock
from app.models import (
    AgentDefinition,
    AgentExecution,
    ApprovalHistory,
    ApprovalRequest,
    Project,
    UploadedDocument,
    User,
    WorkflowRun,
)
from app.providers import get_provider
from app.providers.models import calculate_cost, choose_model
from app.schemas.auth import StrictModel
from app.services.activity import log_activity
from app.usage_management.budget import check_execution_allowed
from app.usage_management.platform import get_platform
from app.usage_management.trials import consume, require_quota, trial_status
from app.utils.serialize import serialize
from app.workflows.manager import manager
from app.workflows.state import WorkflowState

router = APIRouter(tags=["Workflows"])


class AnalyzeRequest(StrictModel):
    mode: Literal["full", "analysis"] = "full"
    idempotency_key: str = Field(min_length=8, max_length=100)


class ContinueRequest(StrictModel):
    idempotency_key: str = Field(min_length=8, max_length=100)


class ApprovalDecision(StrictModel):
    status: Literal["approved", "rejected", "requires_changes"]
    comment: str = Field(default="", max_length=4000)


def estimate(db: Session, project: Project) -> dict:
    domain = get_domain(project.domain)
    specialists = list(domain.agents) if domain else []
    keys = [
        "orchestrator", "rfp_analyst", "business_analyst", *specialists,
        "product_research", "solution_architect", "cost_estimation",
        "project_planning", "proposal_writer", "quality_assurance",
    ]
    docs = db.scalars(select(UploadedDocument).where(UploadedDocument.project_id == project.id)).all()
    chars = sum(int((d.metadata_json or {}).get("character_count", 0)) for d in docs)
    chars += len(project.requirements_text) + len(project.description)
    total_cost = 0.0
    total_tokens = 0
    for key in dict.fromkeys(keys):
        choice = choose_model(REGISTRY[key].tier, key)
        input_tokens = min(12000, 1500 + chars // 3)
        output_tokens = 1800
        total_tokens += input_tokens + output_tokens
        total_cost += float(calculate_cost(choice.price, input_tokens, output_tokens))
    cfg = get_platform(db)
    return {
        "estimated_agents": list(dict.fromkeys(keys)),
        "estimated_tokens": total_tokens,
        "estimated_cost_usd": round(total_cost, 4),
        "workflow_cost_limit_usd": cfg.workflow_cost_limit_usd,
        "max_revisions": cfg.max_revisions,
        "ai_configured": get_provider().available(),
        "note": "This is an estimate. Actual usage depends on document content, selected specialists, and revisions.",
    }


def check_budget(db: Session, user: User) -> None:
    status = trial_status(db, user)
    if status["cost"]["remaining"] <= 0:
        raise AppError(403, "budget_exceeded", "You have reached your AI spending limit.")
    if status["tokens"]["remaining"] <= 0:
        raise AppError(403, "token_limit", "You have reached your AI token limit.")
    from app.usage_management.budget import _sum

    cfg = get_platform(db)
    if float(_sum(db)) >= cfg.global_cost_limit_usd:
        raise AppError(403, "budget_exceeded", "The platform has reached its global AI spending limit.")
    day = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    from app.models import ModelUsageRecord

    if float(_sum(db, ModelUsageRecord.created_at >= day)) >= cfg.global_daily_cost_limit_usd:
        raise AppError(403, "budget_exceeded", "The platform has reached its daily AI spending limit.")


def workflow_summary(run: WorkflowRun) -> dict:
    return serialize(run, exclude={"state"})


@router.get("/projects/{project_id}/estimate")
def get_estimate(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    project = owned_project(db, user, project_id)
    return estimate(db, project)


@router.post("/projects/{project_id}/analyze", status_code=202)
def analyze(
    project_id: str,
    body: AnalyzeRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    lock(db)
    project = owned_project(db, user, project_id, writable=True)
    existing = db.scalar(
        select(WorkflowRun).where(
            WorkflowRun.user_id == user.id,
            WorkflowRun.idempotency_key == body.idempotency_key,
        )
    )
    if existing:
        if existing.project_id != project.id or existing.mode != body.mode:
            raise AppError(409, "idempotency_conflict", "This request identifier was already used for a different operation.")
        return workflow_summary(existing)
    check_rate("ai", user.id, get_settings().ai_rate_limit)
    require_quota(db, user, "analyses")
    check_execution_allowed(db, user)
    ensure_idle(db, project.id)
    get_provider().require_available()
    check_budget(db, user)
    docs = db.scalars(select(UploadedDocument).where(UploadedDocument.project_id == project.id)).all()
    readable = [d for d in docs if d.status in ("extracted", "partial")]
    if not readable and not project.requirements_text.strip():
        raise AppError(422, "no_project_content", "Upload a readable document or enter project requirements.")
    failed = [d.filename for d in docs if d.status == "failed"]
    if failed:
        raise AppError(
            422,
            "document_extraction_failed",
            "Remove or reprocess documents that failed extraction: " + ", ".join(failed),
        )
    # A previous interrupted or failed workflow cannot remain resumable after a new run.
    previous = db.scalars(
        select(WorkflowRun).where(
            WorkflowRun.project_id == project.id,
            WorkflowRun.status.in_(("failed", "interrupted")),
        )
    ).all()
    for old in previous:
        old.status = "superseded"

    state = WorkflowState(
        project_id=project.id,
        user_id=user.id,
        organization_id=user.organization_id,
        project_name=project.name,
        selected_domain=project.domain,
        additional_domains=project.additional_domains,
        description=project.description,
        currency=project.currency,
        uploaded_documents=[{"id": d.id, "filename": d.filename, "sha256": d.sha256} for d in readable],
        requirements_text=project.requirements_text,
        business_objectives=project.objectives,
        constraints=project.constraints,
        mode=body.mode,
    )
    run = WorkflowRun(
        id=new_id(),
        project_id=project.id,
        user_id=user.id,
        organization_id=user.organization_id,
        mode=body.mode,
        status="queued",
        idempotency_key=body.idempotency_key,
        state=state.model_dump(mode="json"),
    )
    db.add(run)
    db.flush()
    consume(db, user, "analyses", project.id, run.id)
    project.status = "queued"
    log_activity(db, user, "workflow.started", f"Started {'analysis' if body.mode == 'analysis' else 'solution workflow'} for {project.name}.", project)
    db.commit()
    manager.submit(run.id)
    return workflow_summary(run)


@router.post("/projects/{project_id}/continue", status_code=202)
def continue_case(
    project_id: str,
    body: ContinueRequest,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    lock(db)
    project = owned_project(db, user, project_id, writable=True)
    existing = db.scalar(
        select(WorkflowRun).where(
            WorkflowRun.user_id == user.id,
            WorkflowRun.idempotency_key == body.idempotency_key,
        )
    )
    if existing:
        if existing.project_id != project.id or existing.mode != "full":
            raise AppError(409, "idempotency_conflict", "This request identifier was already used for a different operation.")
        return workflow_summary(existing)
    check_rate("ai", user.id, get_settings().ai_rate_limit)
    check_execution_allowed(db, user)
    ensure_idle(db, project.id)
    get_provider().require_available()
    check_budget(db, user)
    previous = db.scalar(
        select(WorkflowRun)
        .where(WorkflowRun.project_id == project.id)
        .order_by(WorkflowRun.created_at.desc())
        .limit(1)
    )
    if not previous or previous.mode != "analysis" or previous.status != "completed":
        raise AppError(409, "analysis_required", "Analyze the customer RFP before continuing this case.")
    previous_state = WorkflowState.model_validate(previous.state)
    if "rfp_analyst" not in previous_state.agent_results:
        raise AppError(409, "analysis_required", "The RFP analysis has not produced requirements yet.")
    previous_failed = db.scalars(
        select(WorkflowRun).where(
            WorkflowRun.project_id == project.id,
            WorkflowRun.status.in_(("failed", "interrupted")),
        )
    ).all()
    for old in previous_failed:
        old.status = "superseded"

    state = previous_state.model_copy(deep=True)
    state.mode = "full"
    state.workflow_status = "queued"
    state.stage = "requirements_review"
    for task in ("initialization", "planning", "rfp_analyst", "business_analyst"):
        if task not in state.completed_tasks:
            state.completed_tasks.append(task)
    run = WorkflowRun(
        id=new_id(),
        project_id=project.id,
        user_id=user.id,
        organization_id=user.organization_id,
        mode="full",
        status="queued",
        stage="requirements_review",
        idempotency_key=body.idempotency_key,
        state=state.model_dump(mode="json"),
    )
    db.add(run)
    db.flush()
    approved = db.scalars(
        select(ApprovalRequest).where(
            ApprovalRequest.workflow_id == previous.id,
            ApprovalRequest.kind == "requirements",
            ApprovalRequest.status == "approved",
        )
    ).all()
    for item in approved:
        db.add(
            ApprovalRequest(
                project_id=project.id,
                workflow_id=run.id,
                kind=item.kind,
                title=item.title,
                description=item.description,
                status="approved",
                data=item.data,
            )
        )
    project.status = "queued"
    log_activity(db, user, "workflow.continued", f"Continued {project.name} from the analyzed RFP.", project)
    db.commit()
    manager.submit(run.id)
    return workflow_summary(run)


@router.get("/projects/{project_id}/workflows")
def project_workflows(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    rows = db.scalars(
        select(WorkflowRun).where(WorkflowRun.project_id == project_id).order_by(WorkflowRun.created_at.desc())
    ).all()
    return {"items": [workflow_summary(r) for r in rows]}


@router.get("/workflows/{workflow_id}")
def get_workflow(workflow_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    run = owned_child(db, WorkflowRun, user, workflow_id)
    state = run.state or {}
    return {
        **workflow_summary(run),
        "selected_agents": state.get("selected_agents", []),
        "agent_results": {k: v for k, v in state.get("agent_results", {}).items() if not k.startswith("rfp_batch:")},
        "research_limitations": state.get("research_limitations", []),
        "revision_history": state.get("revision_history", []),
        "validation_results": state.get("validation_results"),
    }


@router.get("/workflows/{workflow_id}/status")
def get_workflow_status(workflow_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return workflow_summary(owned_child(db, WorkflowRun, user, workflow_id))


@router.post("/workflows/{workflow_id}/resume", status_code=202)
def resume_workflow(workflow_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    lock(db)
    run = owned_child(db, WorkflowRun, user, workflow_id, writable=True)
    if run.status not in ("failed", "interrupted"):
        raise AppError(409, "invalid_workflow_state", "Only failed or interrupted workflows can be resumed.")
    if run.error_code in ("validation_failed", "approval_rejected", "approval_requires_changes"):
        raise AppError(
            409,
            "new_workflow_required",
            "This workflow stopped after a review or validation decision. Update the project and start a new analysis.",
        )
    check_rate("ai", user.id, get_settings().ai_rate_limit)
    check_execution_allowed(db, user)
    get_provider().require_available()
    ensure_idle(db, run.project_id)
    check_budget(db, user)
    run.status = "queued"
    run.error = None
    run.error_code = None
    run.cancel_requested = False
    run.completed_at = None
    db.commit()
    manager.submit(run.id)
    return workflow_summary(run)


@router.post("/workflows/{workflow_id}/cancel")
def cancel_workflow(workflow_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    lock(db)
    run = owned_child(db, WorkflowRun, user, workflow_id)
    if run.status not in ("queued", "running", "awaiting_approval", "interrupted"):
        raise AppError(409, "invalid_workflow_state", "This workflow is not active.")
    run.cancel_requested = True
    if run.status != "running":
        run.status = "cancelled"
        run.completed_at = utcnow()
        project = db.get(Project, run.project_id)
        project.status = "cancelled"
        for approval in db.scalars(
            select(ApprovalRequest).where(
                ApprovalRequest.workflow_id == run.id,
                ApprovalRequest.status == "pending_review",
            )
        ):
            approval.status = "superseded"
    log_activity(db, user, "workflow.cancel_requested", "Workflow cancellation requested.", db.get(Project, run.project_id))
    db.commit()
    return workflow_summary(run)


@router.get("/agents")
def agents(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    definitions = {d.key: d for d in db.scalars(select(AgentDefinition))}
    return {
        "items": [
            {
                "key": key,
                "name": spec.name,
                "responsibility": spec.responsibility,
                "stage": spec.stage,
                "tools": list(spec.tools),
                "success_criteria": spec.success_criteria,
                "enabled": definitions[key].enabled if key in definitions else True,
                "input_schema": spec.input.model_json_schema(),
                "output_schema": spec.output.model_json_schema(),
            }
            for key, spec in REGISTRY.items()
        ]
    }


@router.get("/projects/{project_id}/agents/activity")
def project_activity(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned_project(db, user, project_id)
    rows = db.scalars(
        select(AgentExecution)
        .where(AgentExecution.project_id == project_id)
        .order_by(AgentExecution.created_at.desc())
        .limit(200)
    ).all()
    return {"items": [execution_data(r) for r in rows]}


def execution_data(row: AgentExecution) -> dict:
    return {
        **serialize(row, exclude={"input_data"}),
        "agent_name": REGISTRY[row.agent].name if row.agent in REGISTRY else row.agent,
        "progress": 100 if row.status == "completed" else 0,
    }


@router.get("/activity/agents")
def all_activity(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    rows = db.execute(
        select(AgentExecution, Project.name)
        .join(Project, Project.id == AgentExecution.project_id)
        .where(Project.owner_id == user.id, Project.organization_id == user.organization_id)
        .order_by(AgentExecution.created_at.desc())
        .limit(200)
    ).all()
    return {"items": [{**execution_data(row), "project_name": name} for row, name in rows]}


@router.get("/approvals")
def approvals(
    project_id: str | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(ApprovalRequest, Project.name)
        .join(Project, Project.id == ApprovalRequest.project_id)
        .where(Project.owner_id == user.id, Project.organization_id == user.organization_id)
    )
    if project_id:
        owned_project(db, user, project_id)
        query = query.where(ApprovalRequest.project_id == project_id)
    rows = db.execute(query.order_by(ApprovalRequest.created_at.desc()).limit(200)).all()
    return {"items": [{**serialize(row), "project_name": name} for row, name in rows]}


@router.get("/approvals/{approval_id}")
def approval_detail(approval_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    approval = owned_child(db, ApprovalRequest, user, approval_id)
    history = db.scalars(
        select(ApprovalHistory)
        .where(ApprovalHistory.approval_id == approval.id)
        .order_by(ApprovalHistory.created_at)
    ).all()
    return {**serialize(approval), "history": [serialize(h) for h in history]}


@router.post("/approvals/{approval_id}")
def decide_approval(
    approval_id: str,
    body: ApprovalDecision,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    lock(db)
    approval = owned_child(db, ApprovalRequest, user, approval_id, writable=True)
    if approval.status != "pending_review":
        raise AppError(409, "approval_decided", "This approval request has already been decided.")
    run = db.get(WorkflowRun, approval.workflow_id) if approval.workflow_id else None
    if run and run.status != "awaiting_approval":
        raise AppError(409, "workflow_not_waiting", "The workflow is not waiting for a decision. Try again shortly.")
    if body.status == "approved":
        check_execution_allowed(db, user)
    previous = approval.status
    approval.status = body.status
    db.add(
        ApprovalHistory(
            project_id=approval.project_id,
            approval_id=approval.id,
            user_id=user.id,
            previous_status=previous,
            status=body.status,
            comment=body.comment,
        )
    )
    project = db.get(Project, approval.project_id)
    log_activity(db, user, "approval.decided", f"{approval.title}: {body.status.replace('_', ' ')}.", project)
    if run:
        if body.status == "approved":
            run.status = "queued"
        else:
            run.status = "failed"
            run.error_code = "approval_" + body.status
            run.error = (
                "The reviewer rejected this stage."
                if body.status == "rejected"
                else "The reviewer requested changes."
            ) + (f" {body.comment}" if body.comment else "")
            run.completed_at = utcnow()
            project.status = "requires_review"
    db.commit()
    if run and body.status == "approved":
        manager.submit(run.id)
    return serialize(approval)
