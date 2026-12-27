from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError, not_found
from app.core.rate_limit import check_rate
from app.core.security import token_hash
from app.database.base import aware, utcnow
from app.database.session import get_db
from app.models import OrganizationMember, Project, User, UserSession


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    s = get_settings()
    token = request.cookies.get(s.session_cookie_name)
    if not token:
        raise AppError(401, "unauthenticated", "Please sign in to continue.")
    session = db.scalar(select(UserSession).where(UserSession.token_hash == token_hash(token)))
    if not session or session.revoked_at or aware(session.expires_at) <= utcnow():
        raise AppError(401, "session_expired", "Your session has expired. Please sign in again.")
    user = db.get(User, session.user_id)
    if not user or user.status != "active":
        raise AppError(403, "account_inactive", "Your account is not active. Contact an administrator.")
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.user_id == user.id,
            OrganizationMember.organization_id == user.organization_id,
        )
    )
    if not member:
        raise AppError(403, "organization_access_denied", "You do not have access to this organization.")
    check_rate("api", user.id, s.api_rate_limit)
    request.state.session_id = session.id
    return user


def admin_user(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise AppError(403, "forbidden", "Administrator access is required.")
    return user


def owned_project(db: Session, user: User, project_id: str, writable: bool = False) -> Project:
    project = db.scalar(
        select(Project).where(
            Project.id == project_id,
            Project.owner_id == user.id,
            Project.organization_id == user.organization_id,
        )
    )
    if not project:
        raise not_found("Project")
    if writable and project.archived_at:
        raise AppError(409, "project_archived", "Restore this archived project before changing it.")
    return project


def owned_child(db: Session, model, user: User, object_id: str, writable: bool = False):
    obj = db.get(model, object_id)
    if obj is None:
        raise not_found()
    owned_project(db, user, obj.project_id, writable=writable)
    return obj
