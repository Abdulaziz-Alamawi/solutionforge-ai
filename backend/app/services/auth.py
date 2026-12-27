from datetime import timedelta

from fastapi import Request, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import hash_password, new_token, token_hash
from app.database.base import aware, utcnow
from app.models import AuthToken, Organization, OrganizationMember, User, UserSession
from app.services.activity import log_activity
from app.usage_management.trials import create_trial


def user_response(db: Session, user: User) -> dict:
    org = db.get(Organization, user.organization_id)
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "status": user.status,
        "email_verified": user.email_verified,
        "organization_id": user.organization_id,
        "organization_name": org.name if org else "",
        "preferences": user.preferences or {},
    }


def create_user(
    db: Session,
    email: str,
    password: str,
    full_name: str,
    organization_name: str = "",
    role: str = "user",
) -> User:
    email = email.strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise AppError(409, "email_exists", "An account with this email already exists.")
    pending = get_settings().require_email_verification and role != "admin"
    org = Organization(name=organization_name.strip() or f"{full_name.strip()}'s workspace")
    db.add(org)
    db.flush()
    user = User(
        email=email,
        full_name=full_name.strip(),
        password_hash=hash_password(password),
        role=role,
        status="pending" if pending else "active",
        email_verified=role == "admin",
        organization_id=org.id,
        preferences={},
    )
    db.add(user)
    db.flush()
    db.add(OrganizationMember(organization_id=org.id, user_id=user.id, role="owner"))
    create_trial(db, user, activate=not pending)
    log_activity(db, user, "user.registered", "Account created.")
    return user


def start_session(db: Session, user: User, request: Request, response: Response) -> None:
    s = get_settings()
    token = new_token()
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=token_hash(token),
            expires_at=utcnow() + timedelta(hours=s.session_hours),
            user_agent=request.headers.get("user-agent", "")[:300],
        )
    )
    user.last_login_at = utcnow()
    response.set_cookie(
        s.session_cookie_name,
        token,
        max_age=s.session_hours * 3600,
        httponly=True,
        secure=s.cookie_secure,
        samesite="lax",
        path="/",
    )


def revoke_sessions(db: Session, user_id: str) -> None:
    db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=utcnow())
    )


def issue_token(db: Session, user: User, purpose: str, minutes: int) -> str:
    db.execute(
        update(AuthToken)
        .where(AuthToken.user_id == user.id, AuthToken.purpose == purpose, AuthToken.used_at.is_(None))
        .values(used_at=utcnow())
    )
    token = new_token()
    db.add(
        AuthToken(
            user_id=user.id,
            purpose=purpose,
            token_hash=token_hash(token),
            expires_at=utcnow() + timedelta(minutes=minutes),
        )
    )
    return token


def consume_token(db: Session, token: str, purpose: str) -> User:
    row = db.scalar(
        select(AuthToken)
        .where(AuthToken.token_hash == token_hash(token), AuthToken.purpose == purpose)
        .with_for_update()
    )
    if not row or row.used_at or aware(row.expires_at) <= utcnow():
        raise AppError(400, "invalid_token", "This link is invalid or has expired.")
    row.used_at = utcnow()
    user = db.get(User, row.user_id)
    if not user:
        raise AppError(400, "invalid_token", "This link is invalid or has expired.")
    return user
