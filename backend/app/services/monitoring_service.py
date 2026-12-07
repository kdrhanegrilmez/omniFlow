from datetime import timedelta

from sqlalchemy import String, case, cast, distinct, func, select
from sqlalchemy.orm import aliased

from app.models.event import Event
from app.models.page_view import PageView
from app.models.session import TrackingSession
from app.models.visitor import Visitor
from app.services.analytics_service import rows


MONITORED_TYPES = ("page_view", "click", "rage_click", "conversion")


def visitors(db, query, search, limit):
    latest = func.max(Event.occurred_at)
    if search:
        query = query.where(cast(Visitor.id, String).startswith(search.lower()))
    return rows(db, query.with_only_columns(
        Visitor.id.label("id"), latest.label("last_seen_at"),
        func.count().filter(Event.event_type == "click").label("clicks"),
        func.count(distinct(TrackingSession.id)).label("sessions"),
    ).group_by(Visitor.id).order_by(latest.desc(), Visitor.id).limit(limit))


def activity(db, query, visitor_id, event_type, limit):
    query = query.where(Event.event_type.in_(MONITORED_TYPES))
    if visitor_id is not None:
        query = query.where(Visitor.id == visitor_id)
    if event_type:
        query = query.where(Event.event_type == event_type)

    next_view, next_event = aliased(PageView), aliased(Event)
    next_path = (
        select(next_view.page_path)
        .select_from(next_view)
        .join(next_event, next_event.page_view_id == next_view.id)
        .where(
            next_view.session_id == TrackingSession.id,
            next_event.event_type == "page_view", next_view.page_path != PageView.page_path,
            next_event.occurred_at >= Event.occurred_at,
            next_event.occurred_at <= Event.occurred_at + timedelta(seconds=3),
        )
        .order_by(next_event.occurred_at, next_event.id)
        .limit(1)
        .correlate(TrackingSession, PageView, Event)
        .scalar_subquery()
    )
    details = Event.event_data
    return rows(db, query.with_only_columns(
        Event.id, Event.event_type.label("type"), Event.occurred_at,
        Visitor.id.label("visitor_id"), TrackingSession.id.label("session_id"),
        PageView.page_path.label("path"),
        details["target_path"].as_string().label("target_path"),
        case((Event.event_type == "click", next_path)).label("next_path"),
        details["goal_name"].as_string().label("goal"),
        details["page_x"].as_float().label("page_x"), details["page_y"].as_float().label("page_y"),
        *[details[key].as_integer().label(key) for key in (
            "page_width", "page_height", "viewport_width", "viewport_height",
        )],
    ).order_by(Event.occurred_at.desc(), Event.received_at.desc(), Event.id).limit(limit))
