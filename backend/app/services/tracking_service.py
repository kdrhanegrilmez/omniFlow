from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.project import Project
from app.services.origins import origin_allowed
from app.models.visitor import Visitor
from app.models.session import TrackingSession
from app.models.page_view import PageView
from app.models.event import Event

from app.schemas.tracking import TrackingEvent


# region Tracking Error

class TrackingError(Exception):

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail

        super().__init__(detail)

# endregion Tracking Error


# region Insert Helper

def insert_if_missing(
    db: Session,
    model,
    **values
) -> bool:

    statement = (
        insert(model)
        .values(**values)
        .on_conflict_do_nothing(
            index_elements=["id"]
        )
        .returning(model.id)
    )

    result = db.execute(statement).scalar_one_or_none()

    return result is not None

# endregion Insert Helper


# region Project Validation

def validate_project(
    db: Session,
    data: TrackingEvent,
    origin: str
) -> Project:

    statement = select(Project).where(
        Project.tracking_key == data.tracking_key
    ).with_for_update()

    project = db.scalars(statement).first()

    if project is None:
        raise TrackingError(
            403,
            "Invalid tracking key"
        )

    if not project.is_active:
        raise TrackingError(
            403,
            "Project is inactive"
        )

    if not origin_allowed(project, origin):
        raise TrackingError(
            403,
            "Origin is not allowed"
        )

    return project

# endregion Project Validation


# region Get or Create Visitor

def get_or_create_visitor(
    db: Session,
    project: Project,
    data: TrackingEvent
) -> Visitor:

    insert_if_missing(
        db,
        Visitor,
        id=data.visitor_id,
        project_id=project.id,
        first_seen_at=data.occurred_at,
        last_seen_at=data.occurred_at
    )

    visitor = db.get(
        Visitor,
        data.visitor_id,
        with_for_update=True
    )

    if visitor is None or visitor.project_id != project.id:
        raise TrackingError(
            409,
            "Visitor does not belong to this project"
        )

    return visitor

# endregion Get or Create Visitor


# region Get or Create Session

def get_or_create_session(
    db: Session,
    visitor: Visitor,
    data: TrackingEvent
) -> TrackingSession:

    insert_if_missing(
        db,
        TrackingSession,
        id=data.session_id,
        visitor_id=visitor.id,
        started_at=data.occurred_at,
        last_activity_at=data.occurred_at
    )

    session = db.get(
        TrackingSession,
        data.session_id
    )

    if session is None or session.visitor_id != visitor.id:
        raise TrackingError(
            409,
            "Session does not belong to this visitor"
        )

    return session

# endregion Get or Create Session


# region Get or Create Page View

def get_or_create_page_view(
    db: Session,
    session: TrackingSession,
    data: TrackingEvent
) -> PageView:

    insert_if_missing(
        db,
        PageView,
        id=data.page_view_id,
        session_id=session.id,
        page_path=data.page_path,
        entered_at=data.occurred_at
    )

    page_view = db.get(
        PageView,
        data.page_view_id
    )

    if (
        page_view is None
        or page_view.session_id != session.id
        or page_view.page_path != data.page_path
    ):
        raise TrackingError(
            409,
            "Invalid page view ownership or path"
        )

    return page_view

# endregion Get or Create Page View


# region Collect Event

def collect_event(
    db: Session,
    data: TrackingEvent,
    origin: str
) -> dict:
    with db.begin():
        return store_event(db, validate_project(db, data, origin), data)


def collect_batch(db: Session, events: list[TrackingEvent], origin: str) -> dict:
    with db.begin():
        project = validate_project(db, events[0], origin)
        results = [store_event(db, project, event) for event in events]
    accepted = sum(result["status"] == "accepted" for result in results)
    return {"accepted": accepted, "duplicate": len(results) - accepted, "results": results}


def store_event(db: Session, project: Project, data: TrackingEvent) -> dict:
    visitor = get_or_create_visitor(db, project, data)
    session = get_or_create_session(db, visitor, data)
    page_view = get_or_create_page_view(db, session, data)
    event_data = data.event_data.model_dump(mode="json", exclude_none=True)
    created = insert_if_missing(
        db, Event, id=data.event_id, page_view_id=page_view.id,
        event_type=data.event_type, event_data=event_data, occurred_at=data.occurred_at,
    )
    if not created:
        existing = db.get(Event, data.event_id)
        if (
            existing is None
            or existing.page_view_id != page_view.id
            or existing.event_type != data.event_type
            or existing.event_data != event_data
            or existing.occurred_at != data.occurred_at
        ):
            raise TrackingError(409, "Event ID conflict")
        return {"status": "duplicate", "event_id": data.event_id}

    now = datetime.now(timezone.utc)
    if not now - timedelta(days=7) <= data.occurred_at <= now + timedelta(minutes=5):
        raise TrackingError(422, "Event timestamp is outside the accepted window")

    visitor.first_seen_at = min(visitor.first_seen_at, data.occurred_at)
    visitor.last_seen_at = max(visitor.last_seen_at, data.occurred_at)
    session.started_at = min(session.started_at, data.occurred_at)
    page_view.entered_at = min(page_view.entered_at, data.occurred_at)
    if data.event_type not in {"engagement", "page_exit"}:
        session.last_activity_at = max(session.last_activity_at, data.occurred_at)
    if session.device_type is None:
        width = data.event_data.viewport_width
        session.device_type = "mobile" if width < 768 else "tablet" if width < 1024 else "desktop"
    if "max_scroll_percent" in event_data:
        page_view.max_scroll_percent = max(page_view.max_scroll_percent, event_data["max_scroll_percent"])
    if "active_duration_ms" in event_data:
        page_view.active_duration_ms = max(page_view.active_duration_ms, event_data["active_duration_ms"])
    if data.event_type == "page_exit":
        page_view.exited_at = max(page_view.exited_at or data.occurred_at, data.occurred_at)

    db.flush()
    return {"status": "accepted", "event_id": data.event_id}

# endregion Collect Event
