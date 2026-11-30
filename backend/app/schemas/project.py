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


ProjectName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=150
    )
]


# region Project Create Schema

class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ProjectName
    website_url: HttpUrl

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

# endregion Project Create Schema


# region Project Update Schema

class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ProjectName | None = None
    is_active: bool | None = None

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
    tracking_key: UUID
    is_active: bool
    created_at: datetime

# endregion Project Response Schema