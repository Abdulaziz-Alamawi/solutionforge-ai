import shutil
from datetime import UTC, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.deps import admin_user
from app.core.config import get_settings
from app.core.errors import AppError, not_found
from app.database.base import aware, utcnow
from app.database.session import get_db, lock
from app.models import (
    ActivityLog,
    AdministratorAuditLog,
    AgentDefinition,
    ModelUsageRecord,
    Project,
    SystemError,
    UsageQuota,
    User,
    UserTrial,
    WorkflowRun,
)
from app.schemas.auth import StrictModel
from app.services.auth import revoke_sessions
from app.usage_management.platform import PlatformConfigUpdate, get_platform, update_platform
from app.usage_management.trials import activate_trial, trial_status
from app.utils.serialize import serialize

router = APIRouter(prefix="/admin", tags=["Administration"])


def audit(db: Session, admin: User, action: str, target_type: str, target_id: str, details: dict) -> None:
    db.add(
        AdministratorAuditLog(
            admin_id=admin.id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=details,
        )
    )


def count(db: Session, model, *conditions) -> int:
    return int(db.scalar(select(func.count()).select_from(model).where(*conditions)) or 0)


def admin_user_data(db: Session, user: User) -> dict:
    return {
        **serialize(user, exclude={"preferences"}),
        "trial": trial_status(db, user),
    }


@router.get("/dashboard")
def dashboard(admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    now = utcnow()
    trials = db.scalars(select(UserTrial)).all()
    active_trials = sum(t.status == "active" and t.expires_at is not None and aware(t.expires_at) > now for t in trials)
    expired_trials = sum(t.expires_at is not None and aware(t.expires_at) <= now for t in trials)
    calls, tokens, cost = db.execute(
        select(
            func.count(ModelUsageRecord.id),
            func.coalesce(func.sum(ModelUsageRecord.input_tokens + ModelUsageRecord.output_tokens), 0),
            func.coalesce(func.sum(ModelUsageRecord.estimated_cost_usd), 0),
        )
    ).one()
    recent = db.scalars(select(User).order_by(User.created_at.desc()).limit(10)).all()
    failed = db.scalars(
        select(WorkflowRun).where(WorkflowRun.status == "failed").order_by(WorkflowRun.created_at.desc()).limit(20)
    ).all()
    errors = db.scalars(select(SystemError).order_by(SystemError.created_at.desc()).limit(20)).all()
    activity = db.scalars(select(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(30)).all()
    return {
        "users": {
            "total": count(db, User),
            "active": count(db, User, User.status == "active"),
            "suspended": count(db, User, User.status == "suspended"),
            "trial": active_trials,
            "expired_trials": expired_trials,
        },
        "projects": {
            "total": count(db, Project),
            "active": count(db, Project, Project.archived_at.is_(None), Project.status != "completed"),
            "completed": count(db, Project, Project.status == "completed"),
        },
        "analyses": count(db, WorkflowRun),
        "ai": {"calls": calls, "tokens": int(tokens), "estimated_cost_usd": float(cost)},
        "failed_workflows": [
            {
                "id": w.id,
                "user_id": w.user_id,
                "stage": w.stage,
                "error_code": w.error_code,
                "created_at": w.created_at.isoformat(),
            }
            for w in failed
        ],
        "recent_registrations": [
            {"id": u.id, "email": u.email, "full_name": u.full_name, "created_at": u.created_at.isoformat()}
            for u in recent
        ],
        "system_errors": [serialize(e) for e in errors],
        "activity": [
            {"id": a.id, "user_id": a.user_id, "action": a.action, "created_at": a.created_at.isoformat()}
            for a in activity
        ],
        "settings": get_platform(db).model_dump(),
    }


@router.get("/users")
def users(
    search: str = Query(default="", max_length=200),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> dict:
    query = select(User)
    if search:
        query = query.where(User.email.ilike("%" + search.replace("%", "").replace("_", "") + "%"))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.order_by(User.created_at.desc()).limit(limit).offset(offset)).all()
    return {"items": [admin_user_data(db, u) for u in rows], "total": total}


@router.get("/users/{user_id}")
def user_detail(user_id: str, admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    user = db.get(User, user_id)
    if not user:
        raise not_found("User")
    return admin_user_data(db, user)


class UserStatusUpdate(StrictModel):
    status: str = Field(pattern=r"^(active|suspended)$")


@router.patch("/users/{user_id}")
def update_user(
    user_id: str,
    body: UserStatusUpdate,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> dict:
    lock(db)
    user = db.get(User, user_id)
    if not user:
        raise not_found("User")
    if user.id == admin.id and body.status == "suspended":
        raise AppError(409, "self_suspension", "You cannot suspend your own administrator account.")
    previous = user.status
    user.status = body.status
    if body.status == "suspended":
        revoke_sessions(db, user.id)
        for run in db.scalars(
            select(WorkflowRun).where(
                WorkflowRun.user_id == user.id,
                WorkflowRun.status.in_(("queued", "running", "awaiting_approval")),
            )
        ):
            run.cancel_requested = True
            if run.status != "running":
                run.status = "cancelled"
                run.completed_at = utcnow()
                project = db.get(Project, run.project_id)
                if project:
                    project.status = "cancelled"
    else:
        trial = db.scalar(select(UserTrial).where(UserTrial.user_id == user.id))
        if trial:
            activate_trial(db, trial)
    audit(db, admin, "user." + body.status, "user", user.id, {"previous": previous, "status": body.status})
    db.commit()
    return admin_user_data(db, user)


class TrialUpdate(StrictModel):
    extend_days: int | None = Field(default=None, ge=1, le=3650)
    projects: int | None = Field(default=None, ge=0, le=10000)
    analyses: int | None = Field(default=None, ge=0, le=10000)
    cost_usd: float | None = Field(default=None, ge=0, le=100000)
    tokens: int | None = Field(default=None, ge=0, le=1000000000)
    expire_now: bool = False


@router.get("/trials")
def trials(admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    rows = db.scalars(select(User).order_by(User.created_at.desc()).limit(200)).all()
    return {"items": [{"user_id": u.id, "email": u.email, **trial_status(db, u)} for u in rows]}


@router.patch("/trials/{user_id}")
def update_trial(
    user_id: str,
    body: TrialUpdate,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> dict:
    lock(db)
    user = db.get(User, user_id)
    trial = db.scalar(select(UserTrial).where(UserTrial.user_id == user_id))
    if not user or not trial:
        raise not_found("User trial")
    if body.extend_days and body.expire_now:
        raise AppError(422, "invalid_input", "Choose either extending or expiring the trial.")
    now = utcnow()
    if body.extend_days:
        if trial.started_at is None:
            trial.started_at = now
        base = max(aware(trial.expires_at), now) if trial.expires_at else now
        trial.expires_at = base + timedelta(days=body.extend_days)
        trial.status = "active"
    if body.expire_now:
        trial.expires_at = now
        trial.status = "expired"
    for kind in ("projects", "analyses", "cost_usd", "tokens"):
        value = getattr(body, kind)
        if value is not None:
            quota = db.scalar(select(UsageQuota).where(UsageQuota.user_id == user.id, UsageQuota.kind == kind))
            if quota:
                quota.limit = Decimal(str(value))
            else:
                db.add(UsageQuota(user_id=user.id, kind=kind, limit=Decimal(str(value))))
    audit(db, admin, "trial.updated", "user", user.id, body.model_dump(exclude_none=True))
    db.commit()
    return trial_status(db, user)


@router.get("/usage")
def usage(admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    rows = db.execute(
        select(
            User.id,
            User.email,
            func.count(ModelUsageRecord.id),
            func.coalesce(func.sum(ModelUsageRecord.input_tokens), 0),
            func.coalesce(func.sum(ModelUsageRecord.output_tokens), 0),
            func.coalesce(func.sum(ModelUsageRecord.estimated_cost_usd), 0),
        )
        .outerjoin(ModelUsageRecord, ModelUsageRecord.user_id == User.id)
        .group_by(User.id, User.email)
        .order_by(User.email)
    ).all()
    daily = []
    start = utcnow().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=13)
    records = db.scalars(select(ModelUsageRecord).where(ModelUsageRecord.created_at >= start)).all()
    for offset in range(14):
        day = start + timedelta(days=offset)
        selected = [r for r in records if aware(r.created_at).astimezone(UTC).date() == day.date()]
        daily.append(
            {
                "date": day.date().isoformat(),
                "calls": len(selected),
                "estimated_cost_usd": float(sum((r.estimated_cost_usd for r in selected), Decimal(0))),
            }
        )
    return {
        "items": [
            {
                "user_id": uid,
                "email": email,
                "calls": calls,
                "input_tokens": int(inp),
                "output_tokens": int(out),
                "estimated_cost_usd": float(cost),
            }
            for uid, email, calls, inp, out, cost in rows
        ],
        "daily": daily,
    }


@router.get("/settings")
def settings(admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    return get_platform(db).model_dump()


@router.patch("/settings")
def change_settings(
    body: PlatformConfigUpdate,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> dict:
    changes = body.model_dump(exclude_none=True)
    result = update_platform(db, changes)
    audit(db, admin, "settings.updated", "platform", "platform", changes)
    db.commit()
    return result.model_dump()


class AgentToggle(StrictModel):
    enabled: bool


@router.patch("/agents/{key}")
def toggle_agent(
    key: str,
    body: AgentToggle,
    admin: User = Depends(admin_user),
    db: Session = Depends(get_db),
) -> dict:
    from app.agents.registry import REGISTRY

    if key not in REGISTRY:
        raise not_found("Agent")
    if REGISTRY[key].stage not in ("specialists", "research"):
        raise AppError(409, "required_agent", "Core workflow agents cannot be disabled.")
    row = db.scalar(select(AgentDefinition).where(AgentDefinition.key == key))
    if not row:
        row = AgentDefinition(key=key, name=REGISTRY[key].name, responsibility=REGISTRY[key].responsibility)
        db.add(row)
    row.enabled = body.enabled
    audit(db, admin, "agent.updated", "agent", key, {"enabled": body.enabled})
    db.commit()
    return {"key": key, "enabled": body.enabled}


@router.get("/audit")
def audit_logs(admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    rows = db.scalars(
        select(AdministratorAuditLog).order_by(AdministratorAuditLog.created_at.desc()).limit(100)
    ).all()
    return {"items": [serialize(r) for r in rows]}


@router.get("/system/health")
def system_health(admin: User = Depends(admin_user), db: Session = Depends(get_db)) -> dict:
    from app.document_processing.extraction import ocr_available
    from app.research.providers import get_search_provider
    from app.services.mail import mail_configured

    s = get_settings()
    db.execute(text("SELECT 1"))
    vector = False
    if db.get_bind().dialect.name == "postgresql":
        vector = bool(db.execute(text("SELECT 1 FROM pg_extension WHERE extname='vector'")).scalar())
    storage_ok = True
    if s.storage_backend == "local":
        try:
            s.files_dir.mkdir(parents=True, exist_ok=True)
            shutil.disk_usage(s.files_dir)
        except OSError:
            storage_ok = False
    return {
        "status": "ok" if storage_ok else "degraded",
        "database": "connected",
        "pgvector": vector,
        "storage": {"backend": s.storage_backend, "available": storage_ok},
        "ai_configured": bool(s.openai_api_key.get_secret_value()),
        "research_configured": get_search_provider() is not None,
        "ocr_available": ocr_available(),
        "email_configured": mail_configured(),
        "running_workflows": count(db, WorkflowRun, WorkflowRun.status == "running"),
        "queued_workflows": count(db, WorkflowRun, WorkflowRun.status == "queued"),
    }
