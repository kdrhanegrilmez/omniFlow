from datetime import datetime
from uuid import UUID
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    StringConstraints,
    HttpUrl,
    field_validator,
    model_validator
)

from app.services.origins import normalize_origin, project_origins


ProjectName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=150
    )
]


def clean_origins(values: list[str]) -> list[str]:
    origins = list(dict.fromkeys(normalize_origin(value) for value in values))
    if len(origins) > 10:
        raise ValueError("At most 10 extra origins are allowed")
    return origins


# region Project Create Schema

class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ProjectName
    website_url: HttpUrl
    allowed_origins: list[str] = []
    preview_enabled: bool | None = None

    @field_validator("website_url")
    @classmethod
    def validate_website_url(cls, value: HttpUrl):
        if (
            value.username
            or value.password
            or value.query is not None
            or value.fragment is not None
            or value.path not in ("", "/", None)
            or len(str(value)) > 2048
        ):
            raise ValueError(
                "Website URL must be a valid origin"
            )

        return value

    @field_validator("allowed_origins")
    @classmethod
    def validate_allowed_origins(cls, value: list[str]):
        return clean_origins(value)

# endregion Project Create Schema


# region Project Update Schema

class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ProjectName | None = None
    is_active: bool | None = None
    allowed_origins: list[str] | None = None
    preview_enabled: bool | None = None

    @field_validator("allowed_origins")
    @classmethod
    def validate_allowed_origins(cls, value: list[str] | None):
        return None if value is None else clean_origins(value)

    @model_validator(mode="after")
    def validate_update(self):
        if not self.model_fields_set:
            raise ValueError("No fields provided")

        for field in self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")

        return self

# endregion Project Update Schema


# region Project Response Schema

class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    website_url: str
    allowed_origins: list[str]
    origins: list[str]
    preview_enabled: bool
    tracking_key: UUID
    is_active: bool
    created_at: datetime

    @model_validator(mode="before")
    @classmethod
    def collect_origins(cls, value):
        if not isinstance(value, dict):
            value = {
                field: getattr(value, field) for field in (
                    "id", "name", "website_url", "allowed_origins", "preview_enabled",
                    "tracking_key", "is_active", "created_at",
                )
            } | {"origins": project_origins(value)}
        return value

# endregion Project Response Schema


# region Project Status Schema

class ProjectStatus(BaseModel):
    connected: bool
    last_event_at: datetime | None
    last_event_type: str | None
    last_page_path: str | None
    events_last_5_minutes: int
    visitors_last_5_minutes: int

# endregion Project Status Schema