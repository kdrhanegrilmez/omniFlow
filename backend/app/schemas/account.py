from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator


Username = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, min_length=3, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")]
Password = Annotated[str, Field(min_length=12, max_length=128)]
Projects = Annotated[list[UUID], Field(max_length=250)]


class AccountInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Login(AccountInput):
    username: Username
    password: str = Field(min_length=1, max_length=128)


class Setup(AccountInput):
    code: str = Field(min_length=1, max_length=256)
    password: Password


class ChangePassword(AccountInput):
    current_password: str = Field(min_length=1, max_length=128)
    password: Password


class CreateAccount(AccountInput):
    username: Username
    password: Password
    project_ids: Projects = Field(default_factory=list)

    @field_validator("username")
    @classmethod
    def reserved_username(cls, value):
        if value == "admin":
            raise ValueError("admin kullanıcı adı ayrılmıştır")
        return value


class UpdateAccount(AccountInput):
    project_ids: Projects | None = None
    is_active: bool | None = None
    password: Password | None = None

    @model_validator(mode="after")
    def validate_fields(self):
        if not self.model_fields_set or any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("En az bir geçerli güncelleme gerekli")
        return self


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    username: str
    role: Literal["admin", "owner"]
    is_active: bool
    must_change_password: bool
