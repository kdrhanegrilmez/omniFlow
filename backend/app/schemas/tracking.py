from uuid import UUID
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    AwareDatetime,
    field_validator
)



#region Page View Data

class PageViewData(BaseModel):
    model_config = ConfigDict(extra="forbid")
    viewport_width: int = Field(gt=0, le=100000)
    viewport_height: int = Field(gt=0, le=100000)

    page_width: int = Field(gt=0, le=1000000)
    page_height: int = Field(gt=0, le=1000000)

# endregion Page View Data

#region Click Data
class ClickData(BaseModel):

    page_x: float = Field(ge=0, allow_inf_nan=False)
    page_y: float = Field(ge=0, allow_inf_nan=False)

    scroll_x: float =Field(
        default=0,
        ge=0,
        allow_inf_nan=False
    )

    scroll_y: float = Field(default=0, ge=0, allow_inf_nan=False)

#endregion Click Data



#region Base Tracking Event

class BaseTrackingEvent(BaseModel):
    model_config =  ConfigDict(extra="forbid")

    tracking_key: UUID
    visitor_id: UUID
    session_id: UUID
    page_view: UUID
    event_id: UUID

    page_path: str = Field(
        min_length=1,
        max_length=2048,
    )

    occurred_at: AwareDatetime


    @field_validator("page_path")
    @classmethod
    def validate_page_path(clscls, value:str):

        if(
            not value.startswith("/")
            or value.startswith("//")
            or  "?" in value
            or "#" in value

        ):
            raise ValueError("Invalid page path")


#endregion Base Tracking event


#region Page View Event

class PageViewEvent(BaseTrackingEvent):

    event_type: Literal["page_view"]
    event_data: PageViewData

#endregion Page View Event


#region Click Event
class ClickEvent(BaseTrackingEvent):
    event_type: Literal["click"]
    event_data: ClickData

#ENDREGİON Click Event

#region Tracking Event

TrackingEvent = Annotated[
    PageViewEvent | ClickEvent,
    Field(discriminator="event_type")
]

# endregion Tracking Event
