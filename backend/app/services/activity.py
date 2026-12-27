import logging

from sqlalchemy.orm import Session

from app.core.logging import redact
from app.database.session import session_scope
from app.models import ActivityLog, Notification, Project, SystemError, User

logger = logging.getLogger(__name__)


def log_activity(
    db: Session,
    user: User | None,
    action: str,
    message: str,
    project: Project | None = None,
    details: dict | None = None,
) -> None:
    db.add(
        ActivityLog(
            user_id=user.id if user else (project.owner_id if project else None),
            organization_id=user.organization_id if user else (project.organization_id if project else None),
            project_id=project.id if project else None,
            action=action,
            message=message[:1000],
            details=details or {},
        )
    )


def notify(
    db: Session,
    user_id: str,
    title: str,
    message: str,
    project_id: str | None = None,
    level: str = "info",
) -> None:
    db.add(Notification(user_id=user_id, project_id=project_id, title=title[:200], message=message, level=level))


def record_error(source: str, message: str, details: dict | None = None) -> None:
    safe = redact(message)[:4000]
    logger.error("%s: %s", source, safe)
    try:
        with session_scope() as db:
            db.add(SystemError(source=source[:100], message=safe, details=details or {}))
    except Exception:
        logger.exception("Could not persist system error")
