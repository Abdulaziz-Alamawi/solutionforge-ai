from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def validate_password(value: str) -> str:
    if len(value) < 10:
        raise ValueError("Password must contain at least 10 characters.")
    if len(value) > 128:
        raise ValueError("Password must contain at most 128 characters.")
    if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
        raise ValueError("Password must contain at least one letter and one number.")
    return value


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    organization_name: str = Field(default="", max_length=200)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password(value)

    @field_validator("full_name", "organization_name")
    @classmethod
    def clean_names(cls, value: str) -> str:
        return value.strip()

    @field_validator("full_name")
    @classmethod
    def nonempty_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Full name is required.")
        return value


class SetupRequest(RegisterRequest):
    setup_token: str = Field(min_length=1, max_length=200)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class EmailRequest(StrictModel):
    email: EmailStr


class TokenRequest(StrictModel):
    token: str = Field(min_length=1, max_length=200)


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password(value)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password(value)


class ProfileUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    organization_name: str | None = Field(default=None, min_length=1, max_length=200)
    default_currency: Annotated[str, Field(pattern=r"^(SAR|USD|SAR,USD)$")] | None = None


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    status: str
    email_verified: bool
    organization_id: str
    organization_name: str
    preferences: dict


class AuthResponse(BaseModel):
    user: UserResponse | None = None
    message: str = ""


class MessageResponse(BaseModel):
    message: str
