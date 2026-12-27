from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, JSONType, Record, fk


class Organization(Record, Base):
    __tablename__ = "organizations"
    name: Mapped[str] = mapped_column(String(200))
    plan: Mapped[str] = mapped_column(String(40), default="trial")


class User(Record, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    password_hash: Mapped[str] = mapped_column(String(500))
    role: Mapped[str] = mapped_column(String(20), default="user", index=True)
    status: Mapped[str] = mapped_column(String(30), default="active", index=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    organization_id: Mapped[str] = fk("organizations.id")
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    preferences: Mapped[dict] = mapped_column(JSONType, default=dict)


class OrganizationMember(Record, Base):
    __tablename__ = "organization_members"
    __table_args__ = (UniqueConstraint("organization_id", "user_id"),)
    organization_id: Mapped[str] = fk("organizations.id")
    user_id: Mapped[str] = fk("users.id")
    role: Mapped[str] = mapped_column(String(20), default="owner")


class UserSession(Record, Base):
    __tablename__ = "sessions"
    user_id: Mapped[str] = fk("users.id")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    user_agent: Mapped[str] = mapped_column(String(300), default="")


class AuthToken(Record, Base):
    __tablename__ = "auth_tokens"
    user_id: Mapped[str] = fk("users.id")
    purpose: Mapped[str] = mapped_column(String(30))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class UserTrial(Record, Base):
    __tablename__ = "user_trials"
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)


class UsageQuota(Record, Base):
    __tablename__ = "usage_quotas"
    __table_args__ = (UniqueConstraint("user_id", "kind"),)
    user_id: Mapped[str] = fk("users.id")
    kind: Mapped[str] = mapped_column(String(40))
    limit: Mapped[Decimal] = mapped_column(Numeric(18, 6))


class UsageRecord(Record, Base):
    __tablename__ = "usage_records"
    user_id: Mapped[str] = fk("users.id")
    organization_id: Mapped[str] = fk("organizations.id")
    project_id: Mapped[str | None] = fk("projects.id", nullable=True, ondelete="SET NULL")
    kind: Mapped[str] = mapped_column(String(40), index=True)
    reference_id: Mapped[str] = mapped_column(String(36))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    __table_args__ = (UniqueConstraint("kind", "reference_id"),)


class ModelUsageRecord(Record, Base):
    __tablename__ = "model_usage_records"
    user_id: Mapped[str] = fk("users.id")
    organization_id: Mapped[str] = fk("organizations.id")
    project_id: Mapped[str | None] = fk("projects.id", nullable=True, ondelete="SET NULL")
    workflow_id: Mapped[str | None] = fk("workflow_runs.id", nullable=True, ondelete="SET NULL")
    agent: Mapped[str] = mapped_column(String(80), default="")
    provider: Mapped[str] = mapped_column(String(40))
    model: Mapped[str] = mapped_column(String(120))
    operation: Mapped[str] = mapped_column(String(30), default="generation")
    status: Mapped[str] = mapped_column(String(20), default="reserved", index=True)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    reserved_tokens: Mapped[int] = mapped_column(Integer, default=0)
    estimated_cost_usd: Mapped[Decimal] = mapped_column(Numeric(18, 8), default=Decimal("0"))
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)


class PlatformSetting(Record, Base):
    __tablename__ = "platform_settings"
    key: Mapped[str] = mapped_column(String(100), unique=True)
    value: Mapped[dict] = mapped_column(JSONType, default=dict)


class AdministratorAuditLog(Record, Base):
    __tablename__ = "administrator_audit_logs"
    admin_id: Mapped[str | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    action: Mapped[str] = mapped_column(String(100), index=True)
    target_type: Mapped[str] = mapped_column(String(60))
    target_id: Mapped[str] = mapped_column(String(100), default="")
    details: Mapped[dict] = mapped_column(JSONType, default=dict)


class ActivityLog(Record, Base):
    __tablename__ = "activity_logs"
    user_id: Mapped[str | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    organization_id: Mapped[str | None] = fk("organizations.id", nullable=True, ondelete="SET NULL")
    project_id: Mapped[str | None] = fk("projects.id", nullable=True, ondelete="SET NULL")
    action: Mapped[str] = mapped_column(String(100), index=True)
    message: Mapped[str] = mapped_column(String(1000))
    details: Mapped[dict] = mapped_column(JSONType, default=dict)


class Notification(Record, Base):
    __tablename__ = "notifications"
    user_id: Mapped[str] = fk("users.id")
    project_id: Mapped[str | None] = fk("projects.id", nullable=True, ondelete="CASCADE")
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    level: Mapped[str] = mapped_column(String(20), default="info")
    read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)


class SystemError(Record, Base):
    __tablename__ = "system_errors"
    source: Mapped[str] = mapped_column(String(100))
    message: Mapped[str] = mapped_column(Text)
    details: Mapped[dict] = mapped_column(JSONType, default=dict)


class RateLimitBucket(Record, Base):
    __tablename__ = "rate_limit_buckets"
    key: Mapped[str] = mapped_column(String(200), unique=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    count: Mapped[int] = mapped_column(Integer, default=0)
