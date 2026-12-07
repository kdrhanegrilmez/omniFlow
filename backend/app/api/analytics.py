import csv
from datetime import datetime, timedelta, timezone
from io import StringIO
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy.orm import Session
from app.api.admin_access import require_project_access

from app.database import get_db
from app.models.event import Event
from app.models.project import Project
from app.schemas.tracking import validate_page_path
from app.services import analytics_service as analytics
from app.services import advanced_analytics as advanced
from app.services import monitoring_service as monitoring


class DateFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: AwareDatetime = Field(alias="from")
    end: AwareDatetime = Field(alias="to")
    timezone: str = Field(default="Europe/Istanbul", max_length=64)
    page_path: str | None = Field(default=None, max_length=2048)
    device: Literal["mobile", "tablet", "desktop", "unknown"] | None = None

    @field_validator("page_path")
    @classmethod
    def path(cls, value):
        return validate_page_path(value) if value is not None else None

    @property
    def zone(self):
        return ZoneInfo(self.timezone)

    @model_validator(mode="after")
    def range_is_valid(self):
        if not timedelta(0) < self.end - self.start <= timedelta(days=90, hours=1):
            raise ValueError("Date range must be positive and at most 90 days")
        try:
            self.zone
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise ValueError("Unknown timezone") from error
        return self


class ReportFilters(DateFilters):
    limit: int = Field(default=25, ge=1, le=100)


EventType = Literal[
    "page_view", "click", "mouse_move", "scroll", "rage_click", "engagement", "page_exit", "conversion",
]


class EventFilters(ReportFilters):
    offset: int = Field(default=0, ge=0, le=10000)
    event_type: EventType | None = None


class MonitoringFilters(ReportFilters):
    visitor_id: UUID | None = None
    event_type: Literal["page_view", "click", "rage_click", "conversion"] | None = None


class VisitorFilters(ReportFilters):
    search: str | None = Field(default=None, min_length=3, max_length=36, pattern=r"^[a-fA-F0-9-]+$")


class ExportFilters(DateFilters):
    limit: int = Field(default=1000, ge=1, le=1000)
    event_type: EventType | None = None


class FunnelFilters(DateFilters):
    funnel: Literal["commerce", "contact"] = "commerce"


DB = Annotated[Session, Depends(get_db)]
Dates = Annotated[DateFilters, Query()]
Reports = Annotated[ReportFilters, Query()]
EventQuery = Annotated[EventFilters, Query()]

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


def require_project(project_id: Annotated[UUID, Depends(require_project_access)], db: DB):
    if db.get(Project, project_id) is None:
        raise HTTPException(404, "Proje bulunamadı.")
    return project_id


ProjectID = Annotated[UUID, Depends(require_project)]


@router.get("/{project_id}/overview")
def overview(project_id: ProjectID, filters: Dates, db: DB):
    return analytics.overview(db, project_id, filters)


@router.get("/{project_id}/realtime")
def realtime(project_id: ProjectID, db: DB):
    return analytics.realtime(db, project_id, datetime.now(timezone.utc))


@router.get("/{project_id}/pages")
def pages(project_id: ProjectID, filters: Reports, db: DB):
    return analytics.pages(db, analytics.report_query(project_id, filters), filters.start, filters.end, filters.limit)


@router.get("/{project_id}/events")
def events(project_id: ProjectID, filters: EventQuery, db: DB):
    return analytics.events(
        db, analytics.report_query(project_id, filters), filters.event_type, filters.limit, filters.offset,
    )


@router.get("/{project_id}/monitoring")
def live_activity(project_id: ProjectID, filters: Annotated[MonitoringFilters, Query()], db: DB):
    return monitoring.activity(
        db, analytics.report_query(project_id, filters), filters.visitor_id, filters.event_type, filters.limit,
    )


@router.get("/{project_id}/monitoring/visitors")
def monitored_visitors(project_id: ProjectID, filters: Annotated[VisitorFilters, Query()], db: DB):
    return monitoring.visitors(db, analytics.report_query(project_id, filters), filters.search, filters.limit)


@router.get("/{project_id}/behavior")
def behavior(project_id: ProjectID, filters: Reports, db: DB):
    return analytics.behavior(db, analytics.report_query(project_id, filters), filters.limit)


@router.get("/{project_id}/devices")
def devices(project_id: ProjectID, filters: Dates, db: DB):
    return analytics.devices(db, analytics.report_query(project_id, filters))


@router.get("/{project_id}/audience")
def audience(project_id: ProjectID, filters: Dates, db: DB):
    return analytics.audience(db, analytics.report_query(project_id, filters), filters.start, filters.end)


@router.get("/{project_id}/engagement")
def engagement(project_id: ProjectID, filters: Dates, db: DB):
    return advanced.engagement(db, analytics.report_query(project_id, filters), filters.start, filters.end)


@router.get("/{project_id}/acquisition")
def acquisition(project_id: ProjectID, filters: Reports, db: DB):
    return advanced.entry_report(db, analytics.report_query(project_id, filters), "acquisition", filters.limit)


@router.get("/{project_id}/landing-pages")
def landing_pages(project_id: ProjectID, filters: Reports, db: DB):
    return advanced.entry_report(db, analytics.report_query(project_id, filters), "landing", filters.limit)


@router.get("/{project_id}/journeys")
def journeys(project_id: ProjectID, filters: Reports, db: DB):
    return advanced.journeys(db, analytics.report_query(project_id, filters), filters.limit)


@router.get("/{project_id}/funnels")
def funnels(project_id: ProjectID, filters: Annotated[FunnelFilters, Query()], db: DB):
    return advanced.funnel(db, analytics.report_query(project_id, filters), filters.funnel)


def csv_value(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


@router.get("/{project_id}/export", response_class=Response)
def export(project_id: ProjectID, filters: Annotated[ExportFilters, Query()], db: DB):
    query = analytics.report_query(project_id, filters)
    if filters.event_type:
        query = query.where(Event.event_type == filters.event_type)
    records = analytics.event_items(db, query, filters.limit)
    output = StringIO(newline="")
    writer = csv.writer(output)
    fields = ("id", "type", "path", "occurred_at", "goal")
    writer.writerow(fields)
    for row in records:
        writer.writerow([csv_value(row[field]) for field in fields])
    return Response(output.getvalue(), media_type="text/csv", headers={
        "Content-Disposition": "attachment; filename=omniflow-events.csv",
    })
