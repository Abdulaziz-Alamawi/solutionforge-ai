from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.core.errors import AppError
from app.database.base import utcnow
from app.database.session import lock, session_scope
from app.models import ModelUsageRecord, Notification, Project, User, WorkflowRun
from app.providers.models import ModelChoice, calculate_cost
from app.usage_management.platform import get_platform
from app.usage_management.trials import quotas, require_active_trial


@dataclass(frozen=True)
class UsageContext:
    user_id: str
    organization_id: str
    project_id: str | None = None
    workflow_id: str | None = None
    agent: str = ""


def estimate_tokens(text: str) -> int:
    # UTF-8 byte length is a conservative upper estimate for most tokenizers.
    return max(1, (len(text.encode("utf-8")) + 2) // 3)


def _sum(db, *conditions) -> Decimal:
    return Decimal(
        db.scalar(select(func.coalesce(func.sum(ModelUsageRecord.estimated_cost_usd), 0)).where(*conditions)) or 0
    )


def check_execution_allowed(db, user: User) -> None:
    require_active_trial(db, user)
    if get_platform(db).ai_paused:
        raise AppError(503, "ai_paused", "AI processing is temporarily paused by the administrator.")


def reserve(ctx: UsageContext, choice: ModelChoice, input_tokens: int, operation: str = "generation") -> str:
    output_tokens = 0 if operation == "embedding" else choice.max_output_tokens
    cost = calculate_cost(choice.price, input_tokens, output_tokens)
    with session_scope() as db:
        lock(db)
        user = db.get(User, ctx.user_id)
        if not user or user.organization_id != ctx.organization_id:
            raise AppError(403, "forbidden", "The user cannot perform this operation.")
        check_execution_allowed(db, user)
        if ctx.project_id:
            project = db.get(Project, ctx.project_id)
            if not project or project.owner_id != user.id or project.organization_id != user.organization_id:
                raise AppError(404, "not_found", "Project was not found.")
        if ctx.workflow_id:
            workflow = db.get(WorkflowRun, ctx.workflow_id)
            if not workflow or workflow.user_id != user.id:
                raise AppError(404, "not_found", "Workflow was not found.")
            if workflow.cancel_requested:
                raise AppError(409, "workflow_cancelled", "The workflow was cancelled.")
        cfg = get_platform(db)
        limits = quotas(db, user.id)
        day = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
        checks = [
            ("user", _sum(db, ModelUsageRecord.user_id == user.id), limits.get("cost_usd", Decimal(0))),
            ("global", _sum(db), Decimal(str(cfg.global_cost_limit_usd))),
            (
                "global daily",
                _sum(db, ModelUsageRecord.created_at >= day),
                Decimal(str(cfg.global_daily_cost_limit_usd)),
            ),
        ]
        if ctx.workflow_id:
            checks.append(
                (
                    "workflow",
                    _sum(db, ModelUsageRecord.workflow_id == ctx.workflow_id),
                    Decimal(str(cfg.workflow_cost_limit_usd)),
                )
            )
        if ctx.project_id:
            checks.append(
                (
                    "project",
                    _sum(db, ModelUsageRecord.project_id == ctx.project_id),
                    Decimal(str(cfg.project_cost_limit_usd)),
                )
            )
        for name, used, limit in checks:
            if used + cost > limit:
                raise AppError(
                    403,
                    "budget_exceeded",
                    f"This AI request would exceed the {name} spending limit of ${limit:.2f}. "
                    "Contact an administrator if the limit needs to be changed.",
                )
        tokens = int(
            db.scalar(
                select(
                    func.coalesce(
                        func.sum(
                            ModelUsageRecord.input_tokens
                            + ModelUsageRecord.output_tokens
                            + ModelUsageRecord.reserved_tokens
                        ),
                        0,
                    )
                ).where(ModelUsageRecord.user_id == user.id)
            )
            or 0
        )
        token_limit = int(limits.get("tokens", 0))
        if tokens + input_tokens + output_tokens > token_limit:
            raise AppError(403, "token_limit", "This AI request would exceed your AI token limit.")
        row = ModelUsageRecord(
            user_id=ctx.user_id,
            organization_id=ctx.organization_id,
            project_id=ctx.project_id,
            workflow_id=ctx.workflow_id,
            agent=ctx.agent,
            provider="openai",
            model=choice.model,
            operation=operation,
            status="reserved",
            reserved_tokens=input_tokens + output_tokens,
            estimated_cost_usd=cost,
        )
        db.add(row)
        db.flush()
        return row.id


def settle(
    reservation_id: str,
    choice: ModelChoice,
    *,
    input_tokens: int,
    output_tokens: int = 0,
    cached_tokens: int = 0,
    duration_ms: int = 0,
    status: str = "completed",
    error: str | None = None,
    retain_reservation: bool = False,
) -> None:
    with session_scope() as db:
        lock(db)
        row = db.get(ModelUsageRecord, reservation_id)
        if not row:
            return
        row.status = status
        row.duration_ms = duration_ms
        row.error = error
        if not retain_reservation:
            row.input_tokens = input_tokens
            row.output_tokens = output_tokens
            row.reserved_tokens = 0
            row.estimated_cost_usd = calculate_cost(choice.price, input_tokens, output_tokens, cached_tokens)
        limit = quotas(db, row.user_id).get("cost_usd", Decimal(0))
        used = _sum(db, ModelUsageRecord.user_id == row.user_id)
        if limit > 0 and used >= limit * Decimal("0.8"):
            recent = db.scalar(
                select(Notification.id).where(
                    Notification.user_id == row.user_id,
                    Notification.title == "AI usage approaching limit",
                    Notification.created_at >= utcnow() - timedelta(days=1),
                )
            )
            if not recent:
                db.add(
                    Notification(
                        user_id=row.user_id,
                        project_id=row.project_id,
                        title="AI usage approaching limit",
                        message=f"Estimated AI usage is ${used:.2f} of your ${limit:.2f} limit.",
                        level="warning",
                    )
                )
