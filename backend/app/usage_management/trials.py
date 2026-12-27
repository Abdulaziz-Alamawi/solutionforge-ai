from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.database.base import aware, utcnow
from app.models import ModelUsageRecord, UsageQuota, UsageRecord, User, UserTrial
from app.usage_management.platform import get_platform


def create_trial(db: Session, user: User, activate: bool) -> UserTrial:
    cfg = get_platform(db)
    trial = UserTrial(user_id=user.id, status="pending")
    db.add(trial)
    for kind, limit in (
        ("projects", cfg.trial_projects),
        ("analyses", cfg.trial_analyses),
        ("cost_usd", cfg.user_cost_limit_usd),
        ("tokens", cfg.user_token_limit),
    ):
        db.add(UsageQuota(user_id=user.id, kind=kind, limit=Decimal(str(limit))))
    if activate:
        activate_trial(db, trial)
    db.flush()
    return trial


def activate_trial(db: Session, trial: UserTrial) -> None:
    if trial.started_at is None:
        now = utcnow()
        trial.started_at = now
        trial.expires_at = now + timedelta(days=get_platform(db).trial_days)
        trial.status = "active"


def quotas(db: Session, user_id: str) -> dict[str, Decimal]:
    return {
        q.kind: Decimal(q.limit)
        for q in db.scalars(select(UsageQuota).where(UsageQuota.user_id == user_id))
    }


def used(db: Session, user_id: str, kind: str) -> int:
    return int(
        db.scalar(
            select(func.coalesce(func.sum(UsageRecord.quantity), 0)).where(
                UsageRecord.user_id == user_id, UsageRecord.kind == kind
            )
        )
        or 0
    )


def trial_status(db: Session, user: User) -> dict:
    trial = db.scalar(select(UserTrial).where(UserTrial.user_id == user.id))
    limits = quotas(db, user.id)
    projects = used(db, user.id, "projects")
    analyses = used(db, user.id, "analyses")
    cost, tokens = db.execute(
        select(
            func.coalesce(func.sum(ModelUsageRecord.estimated_cost_usd), 0),
            func.coalesce(
                func.sum(
                    ModelUsageRecord.input_tokens
                    + ModelUsageRecord.output_tokens
                    + ModelUsageRecord.reserved_tokens
                ),
                0,
            ),
        ).where(ModelUsageRecord.user_id == user.id)
    ).one()
    status = "missing"
    if trial:
        status = trial.status
        if trial.expires_at and aware(trial.expires_at) <= utcnow():
            status = "expired"
    project_limit = int(limits.get("projects", 0))
    analysis_limit = int(limits.get("analyses", 0))
    restrictions: list[str] = []
    if user.status != "active":
        restrictions.append("Your account is not active.")
    if status == "expired":
        restrictions.append("Your free trial has expired. Contact an administrator to extend it.")
    elif status != "active":
        restrictions.append("Activate your account to start your free trial.")
    if projects >= project_limit:
        restrictions.append(f"You have used all {project_limit} projects included in your trial.")
    if analyses >= analysis_limit:
        restrictions.append(f"You have used all {analysis_limit} RFP analyses included in your trial.")
    if Decimal(cost) >= limits.get("cost_usd", Decimal(0)):
        restrictions.append("You have reached your AI spending limit.")
    if int(tokens) >= limits.get("tokens", Decimal(0)):
        restrictions.append("You have reached your AI token limit.")
    cfg = get_platform(db)
    if cfg.ai_paused:
        restrictions.append("AI processing is temporarily paused by the administrator.")
    return {
        "plan": "trial",
        "status": status,
        "started_at": trial.started_at.isoformat() if trial and trial.started_at else None,
        "expires_at": trial.expires_at.isoformat() if trial and trial.expires_at else None,
        "projects": {"used": projects, "limit": project_limit, "remaining": max(0, project_limit - projects)},
        "analyses": {"used": analyses, "limit": analysis_limit, "remaining": max(0, analysis_limit - analyses)},
        "cost": {
            "used": float(cost),
            "limit": float(limits.get("cost_usd", 0)),
            "remaining": max(0.0, float(limits.get("cost_usd", 0) - Decimal(cost))),
        },
        "tokens": {
            "used": int(tokens),
            "limit": int(limits.get("tokens", 0)),
            "remaining": max(0, int(limits.get("tokens", 0)) - int(tokens)),
        },
        "restrictions": restrictions,
    }


def require_active_trial(db: Session, user: User) -> None:
    if user.status != "active":
        raise AppError(403, "account_inactive", "Your account is not active. Contact an administrator.")
    trial = db.scalar(select(UserTrial).where(UserTrial.user_id == user.id))
    if not trial or trial.status == "pending" or not trial.started_at:
        raise AppError(403, "trial_inactive", "Activate your account to start your free trial.")
    if trial.expires_at and aware(trial.expires_at) <= utcnow():
        raise AppError(
            403,
            "trial_expired",
            "Your free trial has expired. Contact an administrator to extend it.",
        )


def require_quota(db: Session, user: User, kind: str) -> None:
    require_active_trial(db, user)
    limit = int(quotas(db, user.id).get(kind, 0))
    count = used(db, user.id, kind)
    if count >= limit:
        label = "projects" if kind == "projects" else "RFP analyses"
        raise AppError(
            403,
            f"{kind}_limit_reached",
            f"Your trial limit of {limit} {label} has been reached. Contact an administrator to increase it.",
        )


def consume(db: Session, user: User, kind: str, project_id: str, reference_id: str) -> None:
    db.add(
        UsageRecord(
            user_id=user.id,
            organization_id=user.organization_id,
            project_id=project_id,
            kind=kind,
            reference_id=reference_id,
            quantity=1,
        )
    )
