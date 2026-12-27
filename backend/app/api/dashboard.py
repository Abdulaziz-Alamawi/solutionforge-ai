from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.api.projects import project_response
from app.core.errors import not_found
from app.database.session import get_db
from app.models import (
    ActivityLog,
    AgentExecution,
    ApprovalRequest,
    ModelUsageRecord,
    Notification,
    Project,
    Proposal,
    QAEvaluation,
    UsageRecord,
    User,
    WorkflowRun,
)
from app.usage_management.trials import trial_status
from app.utils.serialize import serialize

router = APIRouter(tags=["Dashboard and usage"])


@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    owned = (Project.owner_id == user.id, Project.organization_id == user.organization_id)
    projects = db.scalars(select(Project).where(*owned).order_by(Project.updated_at.desc())).all()
    active = [p for p in projects if not p.archived_at]
    ids = [p.id for p in active]
    pending = db.scalar(
        select(func.count()).select_from(ApprovalRequest).where(
            ApprovalRequest.project_id.in_(ids), ApprovalRequest.status == "pending_review"
        )
    ) or 0
    activity = db.scalars(
        select(ActivityLog)
        .where(ActivityLog.user_id == user.id, ActivityLog.organization_id == user.organization_id)
        .order_by(ActivityLog.created_at.desc())
        .limit(12)
    ).all()
    executions = db.execute(
        select(AgentExecution, Project.name)
        .join(Project, Project.id == AgentExecution.project_id)
        .where(*owned)
        .order_by(AgentExecution.created_at.desc())
        .limit(10)
    ).all()
    proposals = db.execute(
        select(Proposal, Project.name)
        .join(Project, Project.id == Proposal.project_id)
        .where(*owned, Project.archived_at.is_(None))
        .order_by(Proposal.updated_at.desc())
        .limit(8)
    ).all()
    workflows = db.scalars(
        select(WorkflowRun)
        .where(WorkflowRun.user_id == user.id, WorkflowRun.organization_id == user.organization_id)
        .order_by(WorkflowRun.created_at.desc())
        .limit(10)
    ).all()
    return {
        "projects": {
            "total": len(projects),
            "active": sum(p.status != "completed" for p in active),
            "completed": sum(p.status == "completed" for p in active),
            "archived": len(projects) - len(active),
        },
        "pending_reviews": pending,
        "recent_projects": [project_response(p) for p in active[:6]],
        "recent_activity": [serialize(a) for a in activity],
        "agent_executions": [
            {**serialize(e, exclude={"input_data", "output_data"}), "project_name": name}
            for e, name in executions
        ],
        "recent_deliverables": [{**serialize(p), "project_name": name} for p, name in proposals],
        "workflows": [serialize(w, exclude={"state"}) for w in workflows],
        "trial": trial_status(db, user),
    }


@router.get("/trial/status")
def trial(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return trial_status(db, user)


@router.get("/usage/me")
def usage(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    from app.usage_management.platform import get_platform

    cfg = get_platform(db)
    by_project = db.execute(
        select(
            ModelUsageRecord.project_id,
            func.sum(ModelUsageRecord.input_tokens + ModelUsageRecord.output_tokens),
            func.sum(ModelUsageRecord.estimated_cost_usd),
            func.count(ModelUsageRecord.id),
        )
        .where(ModelUsageRecord.user_id == user.id, ModelUsageRecord.organization_id == user.organization_id)
        .group_by(ModelUsageRecord.project_id)
    ).all()
    names = {
        p.id: p.name
        for p in db.scalars(select(Project).where(Project.owner_id == user.id, Project.organization_id == user.organization_id))
    }
    return {
        "trial": trial_status(db, user),
        "limits": {
            "workflow_cost_limit_usd": cfg.workflow_cost_limit_usd,
            "project_cost_limit_usd": cfg.project_cost_limit_usd,
            "max_agent_executions": cfg.max_agent_executions,
            "max_workflow_seconds": cfg.max_workflow_seconds,
        },
        "by_project": [
            {
                "project_id": pid,
                "project_name": names.get(pid, "Unavailable project"),
                "tokens": int(tokens or 0),
                "estimated_cost_usd": float(cost or 0),
                "calls": calls,
            }
            for pid, tokens, cost, calls in by_project
        ],
        "notice": "Costs are estimates calculated by SolutionForge AI. Actual charges are determined by the AI provider's billing.",
    }


@router.get("/usage/history")
def usage_history(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict:
    model_rows = db.scalars(
        select(ModelUsageRecord)
        .where(ModelUsageRecord.user_id == user.id, ModelUsageRecord.organization_id == user.organization_id)
        .order_by(ModelUsageRecord.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    quota_rows = db.scalars(
        select(UsageRecord)
        .where(UsageRecord.user_id == user.id, UsageRecord.organization_id == user.organization_id)
        .order_by(UsageRecord.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {"items": [serialize(r) for r in model_rows], "quota_events": [serialize(r) for r in quota_rows]}


@router.get("/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    rows = db.scalars(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
    ).all()
    unread = db.scalar(
        select(func.count()).select_from(Notification).where(
            Notification.user_id == user.id, Notification.read.is_(False)
        )
    ) or 0
    return {"items": [serialize(n) for n in rows], "unread": unread}


@router.post("/notifications/read-all")
def read_all(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    db.execute(update(Notification).where(Notification.user_id == user.id).values(read=True))
    db.commit()
    return {"message": "Notifications marked as read."}


@router.post("/notifications/{notification_id}/read")
def read_notification(notification_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    row = db.scalar(select(Notification).where(Notification.id == notification_id, Notification.user_id == user.id))
    if not row:
        raise not_found("Notification")
    row.read = True
    db.commit()
    return serialize(row)


@router.get("/projects/{project_id}/activity")
def project_activity(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    from app.api.deps import owned_project

    owned_project(db, user, project_id)
    rows = db.scalars(
        select(ActivityLog)
        .where(ActivityLog.project_id == project_id, ActivityLog.organization_id == user.organization_id)
        .order_by(ActivityLog.created_at.desc())
        .limit(200)
    ).all()
    return {"items": [serialize(r) for r in rows]}


@router.get("/projects/{project_id}/evaluations")
def evaluations(project_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    from app.api.deps import owned_project

    owned_project(db, user, project_id)
    rows = db.scalars(
        select(QAEvaluation)
        .where(QAEvaluation.project_id == project_id)
        .order_by(QAEvaluation.created_at.desc())
        .limit(300)
    ).all()
    return {"items": [serialize(r) for r in rows]}

