from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import lock
from app.models import PlatformSetting


class PlatformConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    registration_enabled: bool = True
    ai_paused: bool = False
    trial_days: int = Field(default=14, ge=1, le=3650)
    trial_projects: int = Field(default=2, ge=0, le=10000)
    trial_analyses: int = Field(default=3, ge=0, le=10000)
    workflow_cost_limit_usd: float = Field(default=3, gt=0, le=10000)
    project_cost_limit_usd: float = Field(default=6, gt=0, le=10000)
    user_cost_limit_usd: float = Field(default=10, gt=0, le=100000)
    global_cost_limit_usd: float = Field(default=100, gt=0, le=1000000)
    global_daily_cost_limit_usd: float = Field(default=20, gt=0, le=1000000)
    user_token_limit: int = Field(default=2_000_000, ge=1)
    max_revisions: int = Field(default=2, ge=0, le=5)
    max_agent_executions: int = Field(default=60, ge=1, le=500)
    max_workflow_seconds: int = Field(default=1800, ge=10, le=86400)
    qa_min_score: float = Field(default=70, ge=0, le=100)


class PlatformConfigUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    registration_enabled: bool | None = None
    ai_paused: bool | None = None
    trial_days: int | None = Field(default=None, ge=1, le=3650)
    trial_projects: int | None = Field(default=None, ge=0, le=10000)
    trial_analyses: int | None = Field(default=None, ge=0, le=10000)
    workflow_cost_limit_usd: float | None = Field(default=None, gt=0, le=10000)
    project_cost_limit_usd: float | None = Field(default=None, gt=0, le=10000)
    user_cost_limit_usd: float | None = Field(default=None, gt=0, le=100000)
    global_cost_limit_usd: float | None = Field(default=None, gt=0, le=1000000)
    global_daily_cost_limit_usd: float | None = Field(default=None, gt=0, le=1000000)
    user_token_limit: int | None = Field(default=None, ge=1)
    max_revisions: int | None = Field(default=None, ge=0, le=5)
    max_agent_executions: int | None = Field(default=None, ge=1, le=500)
    max_workflow_seconds: int | None = Field(default=None, ge=10, le=86400)
    qa_min_score: float | None = Field(default=None, ge=0, le=100)


def defaults() -> dict[str, Any]:
    s = get_settings()
    result = PlatformConfig().model_dump()
    for key in result:
        if hasattr(s, key):
            result[key] = getattr(s, key)
    return result


def get_platform(db: Session) -> PlatformConfig:
    row = db.scalar(select(PlatformSetting).where(PlatformSetting.key == "platform"))
    data = defaults()
    if row:
        data.update(row.value)
    return PlatformConfig(**data)


def update_platform(db: Session, changes: dict[str, Any]) -> PlatformConfig:
    lock(db)
    row = db.scalar(select(PlatformSetting).where(PlatformSetting.key == "platform"))
    current = get_platform(db).model_dump()
    current.update({k: v for k, v in changes.items() if v is not None})
    validated = PlatformConfig(**current)
    if row:
        row.value = validated.model_dump()
    else:
        db.add(PlatformSetting(key="platform", value=validated.model_dump()))
    db.flush()
    return validated
