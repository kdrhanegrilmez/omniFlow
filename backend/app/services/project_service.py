from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import distinct, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.event import Event
from app.models.page_view import PageView
from app.models.project import Project
from app.models.session import TrackingSession
from app.models.visitor import Visitor
from app.schemas.project import ProjectCreate, ProjectUpdate
from app.services.origins import is_loopback, normalize_origin


# region Create Project

def create_project(
    db: Session,
    data: ProjectCreate
) -> Project:

    website_url = normalize_origin(data.website_url)
    project = Project(
        name=data.name,
        website_url=website_url,
        allowed_origins=[origin for origin in data.allowed_origins if origin != website_url],
        # Local dev sites can be screenshotted for heatmaps; anything else needs an explicit opt-in.
        preview_enabled=is_loopback(website_url) if data.preview_enabled is None else data.preview_enabled,
    )

    try:
        db.add(project)
        db.commit()
        db.refresh(project)

    except SQLAlchemyError:
        db.rollback()
        raise

    return project

# endregion Create Project


# region Get All Projects

def get_projects(db: Session, project_ids=None) -> list[Project]:

    statement = select(Project).order_by(
        Project.created_at.desc()
    )
    if project_ids is not None:
        statement = statement.where(Project.id.in_(project_ids))

    return list(db.scalars(statement).all())

# endregion Get All Projects


# region Get Project By ID

def get_project(
    db: Session,
    project_id: UUID
) -> Project | None:

    return db.get(Project, project_id)

# endregion Get Project By ID


# region Update Project

def update_project(
    db: Session,
    project: Project,
    data: ProjectUpdate
) -> Project:

    update_data = data.model_dump(exclude_unset=True)

    if "allowed_origins" in update_data:
        update_data["allowed_origins"] = [
            origin for origin in update_data["allowed_origins"] if origin != project.website_url
        ]

    for field, value in update_data.items():
        setattr(project, field, value)

    try:
        db.commit()
        db.refresh(project)

    except SQLAlchemyError:
        db.rollback()
        raise

    return project

# endregion Update Project



# region Connection Status

def connection_status(db: Session, project_id: UUID) -> dict:
    """Whether the site is sending events right now, for the setup screen."""
    scoped = (
        select(Event)
        .join(PageView, Event.page_view_id == PageView.id)
        .join(TrackingSession, PageView.session_id == TrackingSession.id)
        .join(Visitor, TrackingSession.visitor_id == Visitor.id)
        .where(Visitor.project_id == project_id)
    )
    latest = db.execute(
        scoped.with_only_columns(Event.received_at, Event.event_type, PageView.page_path)
        .order_by(Event.received_at.desc()).limit(1)
    ).first()
    since = datetime.now(timezone.utc) - timedelta(minutes=5)
    events, visitors = db.execute(
        scoped.where(Event.received_at >= since)
        .with_only_columns(func.count(), func.count(distinct(Visitor.id)))
    ).one()
    return {
        "connected": events > 0,
        "last_event_at": latest.received_at if latest else None,
        "last_event_type": latest.event_type if latest else None,
        "last_page_path": latest.page_path if latest else None,
        "events_last_5_minutes": events,
        "visitors_last_5_minutes": visitors,
    }

# endregion Connection Status
