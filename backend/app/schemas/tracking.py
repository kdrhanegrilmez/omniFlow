
from uuid import UUID
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    AwareDatetime,
    field_validator,
    model_validator
)


# region Page View Data

class PageViewData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    viewport_width: int = Field(gt=0, le=100000)
    viewport_height: int = Field(gt=0, le=100000)

    page_width: int = Field(gt=0, le=1000000)
    page_height: int = Field(gt=0, le=1000000)

# endregion Page View Data


CampaignTag = Annotated[str, Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")]


class PageEntryData(PageViewData):
    referrer_origin: str | None = Field(default=None, max_length=253)
    utm_source: CampaignTag | None = None
    utm_medium: CampaignTag | None = None
    utm_campaign: CampaignTag | None = None

    @field_validator("referrer_origin")
    @classmethod
    def validate_origin(cls, value):
        if value is None:
            return None
        origin = urlsplit(value)
        if (
            origin.scheme not in {"http", "https"} or not origin.hostname
            or origin.username or origin.password or origin.netloc.lower() != origin.netloc
            or any(character.isspace() or character in "?#\\" for character in value)
            or origin.path or origin.query or origin.fragment or origin.port == 0
        ):
            raise ValueError("Referrer must be an HTTP origin")
        return value


# region Click Data

class ClickData(PageViewData):

    page_x: float = Field(
        ge=0,
        allow_inf_nan=False
    )

    page_y: float = Field(
        ge=0,
        allow_inf_nan=False
    )

    scroll_x: float = Field(
        default=0,
        ge=0,
        allow_inf_nan=False
    )

    scroll_y: float = Field(
        default=0,
        ge=0,
        allow_inf_nan=False
    )

# endregion Click Data


class ScrollData(PageViewData):
    scroll_y: float = Field(ge=0, le=1000000)
    max_scroll_percent: float = Field(ge=0, le=100)


class RageData(ClickData):
    click_count: int = Field(ge=3, le=20)
    window_ms: int = Field(ge=0, le=1000)


class EngagementData(PageViewData):
    active_duration_ms: int = Field(ge=0, le=604800000)
    max_scroll_percent: float = Field(ge=0, le=100)


def validate_page_path(value: str) -> str:
    if (
        not value.startswith("/")
        or value.startswith("//")
        or any(character in value for character in ("?", "#", "\\"))
        or any(ord(character) < 32 or ord(character) == 127 for character in value)
    ):
        raise ValueError("Invalid page path")
    return value


class ClickTargetData(ClickData):
    target_path: str | None = Field(default=None, max_length=2048)

    @field_validator("target_path")
    @classmethod
    def validate_target_path(cls, value):
        return validate_page_path(value) if value is not None else None


# region Base Tracking Event

class BaseTrackingEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tracking_key: UUID
    visitor_id: UUID
    session_id: UUID
    page_view_id: UUID
    event_id: UUID

    page_path: str = Field(
        min_length=1,
        max_length=2048
    )

    occurred_at: AwareDatetime

    @field_validator("page_path")
    @classmethod
    def validate_page_path(cls, value: str) -> str:
        return validate_page_path(value)

# endregion Base Tracking Event


# region Page View Event

class PageViewEvent(BaseTrackingEvent):

    event_type: Literal["page_view"]
    event_data: PageEntryData

# endregion Page View Event


# region Click Event

class ClickEvent(BaseTrackingEvent):

    event_type: Literal["click"]
    event_data: ClickTargetData

# endregion Click Event


# region Tracking Event

class MouseMoveEvent(BaseTrackingEvent):
    event_type: Literal["mouse_move"]
    event_data: ClickData


class ScrollEvent(BaseTrackingEvent):
    event_type: Literal["scroll"]
    event_data: ScrollData


class RageEvent(BaseTrackingEvent):
    event_type: Literal["rage_click"]
    event_data: RageData


class EngagementEvent(BaseTrackingEvent):
    event_type: Literal["engagement", "page_exit"]
    event_data: EngagementData


GoalName = Literal["view_product", "add_to_cart", "begin_checkout", "purchase", "contact_cta_click", "contact_success"]


class ConversionData(PageViewData):
    goal_name: GoalName


class ConversionEvent(BaseTrackingEvent):
    event_type: Literal["conversion"]
    event_data: ConversionData


TrackingEvent = Annotated[
    PageViewEvent | ClickEvent | MouseMoveEvent | ScrollEvent | RageEvent | EngagementEvent | ConversionEvent,
    Field(discriminator="event_type")
]

# endregion Tracking Event


class TrackingBatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    events: list[TrackingEvent] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def check_project(self):
        if len({event.tracking_key for event in self.events}) != 1:
            raise ValueError("Batch events must belong to one project")
        return self
