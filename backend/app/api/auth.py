from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import client_ip, current_user
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import check_rate
from app.core.security import constant_equals, hash_password, token_hash, verify_password
from app.database.base import utcnow
from app.database.session import get_db, lock
from app.models import Organization, User, UserSession, UserTrial
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    EmailRequest,
    LoginRequest,
    MessageResponse,
    ProfileUpdate,
    RegisterRequest,
    ResetPasswordRequest,
    SetupRequest,
    TokenRequest,
    UserResponse,
)
from app.services import auth as service
from app.services.activity import log_activity
from app.services.mail import mail_configured, send_mail
from app.usage_management.platform import get_platform
from app.usage_management.trials import activate_trial

router = APIRouter(prefix="/auth", tags=["Authentication"])


def auth_limit(request: Request) -> None:
    check_rate("auth", client_ip(request), get_settings().auth_rate_limit, 60)


def send_verification(db: Session, user: User) -> None:
    token = service.issue_token(db, user, "verify_email", 60 * 24)
    db.commit()
    url = f"{get_settings().frontend_url.rstrip('/')}/verify-email#token={token}"
    send_mail(user.email, "Verify your SolutionForge AI account", f"Verify your email address:\n\n{url}\n")


@router.get("/config")
def public_config(db: Session = Depends(get_db)) -> dict:
    admin_exists = db.scalar(select(User.id).where(User.role == "admin").limit(1)) is not None
    return {
        "registration_enabled": get_platform(db).registration_enabled,
        "setup_required": not admin_exists,
        "email_delivery_configured": mail_configured(),
        "require_email_verification": get_settings().require_email_verification,
    }


@router.post("/setup", response_model=AuthResponse, status_code=201)
def setup_owner(body: SetupRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    auth_limit(request)
    lock(db, "owner-setup")
    if db.scalar(select(User.id).where(User.role == "admin").limit(1)):
        raise AppError(409, "setup_complete", "The initial administrator has already been created.")
    path = get_settings().data_dir / "setup-token"
    expected = get_settings().initial_setup_token.get_secret_value()
    if not expected:
        expected = path.read_text(encoding="utf-8").strip() if path.exists() else ""
    if not expected or not constant_equals(expected, body.setup_token.strip()):
        raise AppError(403, "invalid_setup_token", "The setup token is invalid.")
    user = service.create_user(
        db, body.email, body.password, body.full_name, body.organization_name, role="admin"
    )
    service.start_session(db, user, request, response)
    db.commit()
    path.unlink(missing_ok=True)
    return {"user": service.user_response(db, user), "message": "Administrator account created."}


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(body: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    auth_limit(request)
    lock(db, "registration")
    if not get_platform(db).registration_enabled:
        raise AppError(403, "registration_disabled", "New registrations are currently disabled.")
    if get_settings().require_email_verification and not mail_configured():
        raise AppError(
            503,
            "email_unavailable",
            "Email verification is required, but email delivery is not configured. Contact the administrator.",
        )
    user = service.create_user(db, body.email, body.password, body.full_name, body.organization_name)
    if user.status == "pending":
        send_verification(db, user)
        return {"user": None, "message": "Check your email to verify your account."}
    service.start_session(db, user, request, response)
    db.commit()
    return {"user": service.user_response(db, user), "message": "Account created."}


@router.post("/login", response_model=AuthResponse)
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    auth_limit(request)
    email = body.email.lower()
    check_rate("login-account", email, get_settings().auth_rate_limit, 300)
    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(body.password, user.password_hash if user else None) or user is None:
        raise AppError(401, "invalid_credentials", "Email or password is incorrect.")
    if user.status == "pending":
        raise AppError(403, "verification_required", "Verify your email address before signing in.")
    if user.status != "active":
        raise AppError(403, "account_inactive", "Your account is suspended. Contact an administrator.")
    service.start_session(db, user, request, response)
    log_activity(db, user, "user.login", "Signed in.")
    db.commit()
    return {"user": service.user_response(db, user), "message": "Signed in."}


@router.post("/logout", response_model=MessageResponse)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    token = request.cookies.get(s.session_cookie_name)
    if token:
        session = db.scalar(select(UserSession).where(UserSession.token_hash == token_hash(token)))
        if session and not session.revoked_at:
            session.revoked_at = utcnow()
            db.commit()
    response.delete_cookie(s.session_cookie_name, path="/", secure=s.cookie_secure, httponly=True, samesite="lax")
    return {"message": "Signed out."}


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return service.user_response(db, user)


@router.patch("/me", response_model=UserResponse)
def update_me(body: ProfileUpdate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.full_name is not None:
        user.full_name = body.full_name
    if body.organization_name is not None:
        org = db.get(Organization, user.organization_id)
        if org:
            org.name = body.organization_name
    if body.default_currency is not None:
        user.preferences = {**(user.preferences or {}), "default_currency": body.default_currency}
    db.commit()
    return service.user_response(db, user)


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    auth_limit(request)
    if not verify_password(body.current_password, user.password_hash):
        raise AppError(400, "invalid_credentials", "Current password is incorrect.")
    user.password_hash = hash_password(body.new_password)
    service.revoke_sessions(db, user.id)
    service.start_session(db, user, request, response)
    log_activity(db, user, "user.password_changed", "Password changed.")
    db.commit()
    return {"message": "Password changed. Other sessions have been signed out."}


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(body: EmailRequest, request: Request, db: Session = Depends(get_db)):
    auth_limit(request)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user and user.status == "active" and mail_configured():
        token = service.issue_token(db, user, "reset_password", 30)
        db.commit()
        url = f"{get_settings().frontend_url.rstrip('/')}/reset-password#token={token}"
        send_mail(
            user.email,
            "Reset your SolutionForge AI password",
            f"Reset your password within 30 minutes:\n\n{url}\n\nIgnore this message if you did not request a reset.",
        )
    return {
        "message": "If the account exists and email delivery is configured, a password reset link will be sent. "
        "If you do not receive one, contact the administrator."
    }


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(body: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    auth_limit(request)
    user = service.consume_token(db, body.token, "reset_password")
    user.password_hash = hash_password(body.password)
    service.revoke_sessions(db, user.id)
    log_activity(db, user, "user.password_reset", "Password reset.")
    db.commit()
    return {"message": "Password reset. You can now sign in."}


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(body: TokenRequest, request: Request, db: Session = Depends(get_db)):
    auth_limit(request)
    user = service.consume_token(db, body.token, "verify_email")
    user.email_verified = True
    if user.status == "pending":
        user.status = "active"
        trial = db.scalar(select(UserTrial).where(UserTrial.user_id == user.id))
        if trial:
            activate_trial(db, trial)
    db.commit()
    return {"message": "Email verified. You can now sign in."}


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(body: EmailRequest, request: Request, db: Session = Depends(get_db)):
    auth_limit(request)
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user and user.status == "pending" and mail_configured():
        send_verification(db, user)
    return {"message": "If verification is pending, a new email will be sent when email delivery is configured."}
