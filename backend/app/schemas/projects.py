from typing import Annotated

from pydantic import BaseModel, Field, field_validator

from app.agents.domains import get_domain
from app.schemas.auth import StrictModel

ShortText = Annotated[str, Field(min_length=1, max_length=2000)]


class ProjectFields(StrictModel):
    name: str = Field(min_length=1, max_length=200)
    customer_name: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=10000)
    domain: str = Field(default="infrastructure", min_length=1, max_length=80)
    additional_domains: list[str] = Field(default_factory=list, max_length=10)
    objectives: list[ShortText] = Field(default_factory=list, max_length=30)
    requirements_text: str = Field(default="", max_length=50000)
    constraints: list[ShortText] = Field(default_factory=list, max_length=30)
    currency: str = Field(default="SAR", pattern=r"^(SAR|USD|SAR,USD)$")

    @field_validator("domain")
    @classmethod
    def known_domain(cls, value: str) -> str:
        if not get_domain(value):
            raise ValueError("Unknown technology domain.")
        return value

    @field_validator("additional_domains")
    @classmethod
    def known_domains(cls, values: list[str]) -> list[str]:
        for value in values:
            if not get_domain(value):
                raise ValueError(f"Unknown technology domain: {value}")
        return list(dict.fromkeys(values))


class ProjectCreate(ProjectFields):
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=100)


class ProjectUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    customer_name: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=10000)
    domain: str | None = Field(default=None, min_length=1, max_length=80)
    additional_domains: list[str] | None = Field(default=None, max_length=10)
    objectives: list[ShortText] | None = Field(default=None, max_length=30)
    requirements_text: str | None = Field(default=None, max_length=50000)
    constraints: list[ShortText] | None = Field(default=None, max_length=30)
    currency: str | None = Field(default=None, pattern=r"^(SAR|USD|SAR,USD)$")

    @field_validator("domain")
    @classmethod
    def known_domain(cls, value: str | None) -> str | None:
        if value is not None and not get_domain(value):
            raise ValueError("Unknown technology domain.")
        return value

    @field_validator("additional_domains")
    @classmethod
    def known_domains(cls, values: list[str] | None) -> list[str] | None:
        if values is not None:
            for value in values:
                if not get_domain(value):
                    raise ValueError(f"Unknown technology domain: {value}")
            return list(dict.fromkeys(values))
        return values


class ProjectResponse(BaseModel):
    id: str
    owner_id: str
    organization_id: str
    name: str
    customer_name: str
    description: str
    domain: str
    additional_domains: list[str]
    objectives: list[str]
    requirements_text: str
    constraints: list[str]
    currency: str
    status: str
    archived_at: str | None
    created_at: str
    updated_at: str


class ProjectList(BaseModel):
    items: list[ProjectResponse]
    total: int
