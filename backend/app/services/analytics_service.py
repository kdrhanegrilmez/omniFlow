from datetime import timedelta, timezone

from sqlalchemy import Integer, and_, case, cast, distinct, func, select

from app.models.event import Event
from app.models.page_view import PageView
from app.models.session import TrackingSession
from app.models.visitor import Visitor


def event_query(project_id, start, end, page_path=None, device=None, clock=Event.occurred_at):
    query = (
        select()
        .select_from(Event)
        .join(PageView, PageView.id == Event.page_view_id)
        .join(TrackingSession, TrackingSession.id == PageView.session_id)
        .join(Visitor, Visitor.id == TrackingSession.visitor_id)
        .where(Visitor.project_id == project_id, clock >= start, clock < end)
    )
    if page_path is not None:
        query = query.where(PageView.page_path == page_path)
    if device is not None:
        query = query.where(func.coalesce(TrackingSession.device_type, "unknown") == device)
    return query


def report_query(project_id, filters, start=None, end=None):
    return event_query(
        project_id, start or filters.start, end or filters.end, filters.page_path, filters.device,
    )


def rows(db, query):
    return [dict(row) for row in db.execute(query).mappings()]


def counts(start, end):
    return (
        func.count(distinct(Visitor.id)).label("visitors"),
        func.count(distinct(TrackingSession.id)).label("sessions"),
        func.count(distinct(PageView.id)).filter(and_(
            Event.event_type == "page_view", PageView.entered_at >= start, PageView.entered_at < end,
        )).label("page_views"),
        func.count().filter(Event.event_type == "click").label("clicks"),
        func.count().filter(Event.event_type == "rage_click").label("rage_clicks"),
    )


def active_time_query(query, start, end):
    measured = (
        select(1).select_from(Event)
        .where(Event.page_view_id == PageView.id, Event.event_type.in_(("engagement", "page_exit")))
        .correlate(PageView).exists()
    )
    return query.with_only_columns(
        PageView.id, PageView.entered_at, PageView.active_duration_ms,
    ).where(
        Event.event_type == "page_view", PageView.entered_at >= start, PageView.entered_at < end,
        measured,
    ).distinct().subquery()


def period(db, query, start, end, zone):
    metrics = rows(db, query.with_only_columns(*counts(start, end)))[0]
    measured = active_time_query(query, start, end)
    metrics["avg_active_duration_ms"] = db.scalar(select(func.avg(measured.c.active_duration_ms)))
    day = func.date(func.timezone(zone.key, Event.occurred_at))
    daily = rows(db, query.with_only_columns(day.label("date"), *counts(start, end)).group_by(day))
    measured_day = func.date(func.timezone(zone.key, measured.c.entered_at))
    daily_active = dict(db.execute(
        select(measured_day, func.avg(measured.c.active_duration_ms)).group_by(measured_day)
    ).all())
    by_date = {row["date"]: row for row in daily}
    date = start.astimezone(zone).date()
    series = []
    last_date = (end.astimezone(timezone.utc) - timedelta(microseconds=1)).astimezone(zone).date()
    while date <= last_date:
        point = by_date.get(date, dict.fromkeys(("visitors", "sessions", "page_views", "clicks", "rage_clicks"), 0))
        series.append({**point, "date": date.isoformat(), "avg_active_duration_ms": daily_active.get(date)})
        date += timedelta(days=1)
    return metrics, series


def overview(db, project_id, filters):
    start, end, zone = filters.start, filters.end, filters.zone
    local_start, local_end = start.astimezone(zone), end.astimezone(zone)
    previous_start = (local_start - (local_end - local_start)).astimezone(timezone.utc)
    if previous_start >= start:
        previous_start = start.astimezone(timezone.utc) - (end - start)
    metrics, series = period(db, report_query(project_id, filters), start, end, zone)
    previous, previous_series = period(
        db, report_query(project_id, filters, previous_start, start), previous_start, start, zone,
    )
    changes = {
        key: round((float(value) - float(previous[key])) * 100 / float(previous[key]), 1)
        if value is not None and previous[key] else None
        for key, value in metrics.items()
    }
    return {
        "project_id": project_id, "range": {"from": start, "to": end, "timezone": zone.key},
        "metrics": metrics, "previous_metrics": previous, "changes": changes,
        "series": series, "previous_series": previous_series,
        "data_status": "ok" if metrics["visitors"] else "no_data",
    }


def pages(db, query, start, end, limit):
    return rows(db, query.with_only_columns(
        PageView.page_path.label("path"), *counts(start, end)
    ).group_by(PageView.page_path).order_by(
        *[column.desc() for column in counts(start, end)[2:4]], PageView.page_path,
    ).limit(limit))


def events(db, query, event_type, limit, offset):
    if event_type:
        query = query.where(Event.event_type == event_type)
    totals = rows(db, query.with_only_columns(
        Event.event_type.label("type"), func.count().label("count"),
    ).group_by(Event.event_type).order_by(func.count().desc(), Event.event_type))
    items = event_items(db, query, limit, offset)
    return {"totals": totals, "items": items, "total": sum(row["count"] for row in totals)}


def event_items(db, query, limit, offset=0):
    return rows(db, query.with_only_columns(
        Event.id, Event.event_type.label("type"), PageView.page_path.label("path"), Event.occurred_at,
        Event.event_data["goal_name"].as_string().label("goal"),
    ).order_by(Event.occurred_at.desc(), Event.id).offset(offset).limit(limit))


def behavior(db, query, limit):
    rage = Event.event_type == "rage_click"
    [summary] = rows(db, query.with_only_columns(
        func.count().filter(rage).label("episodes"),
        func.count(distinct(TrackingSession.id)).filter(rage).label("affected_sessions"),
        func.count(distinct(TrackingSession.id)).label("sessions"),
    ))
    top = rows(db, query.where(rage).with_only_columns(
        PageView.page_path.label("path"), func.count().label("episodes"),
        func.count(distinct(TrackingSession.id)).label("affected_sessions"),
    ).group_by(PageView.page_path).order_by(func.count().desc(), PageView.page_path).limit(limit))
    return {**summary, "top_paths": top, "rate": (
        summary["affected_sessions"] / summary["sessions"] if summary["sessions"] else None
    )}


def realtime(db, project_id, now):
    start = now - timedelta(minutes=30)
    query = event_query(project_id, start, now, clock=Event.received_at)
    users = db.scalar(query.with_only_columns(func.count(distinct(Visitor.id))))
    # Anchor all 30 one-minute buckets to the rolling window's start.
    minute = cast(func.floor(func.extract("epoch", Event.received_at - start) / 60), Integer)
    samples = dict(db.execute(query.with_only_columns(minute, func.count()).group_by(minute)).all())
    top = rows(db, query.with_only_columns(
        PageView.page_path.label("path"), func.count(distinct(Visitor.id)).label("visitors"),
    ).group_by(PageView.page_path).order_by(func.count(distinct(Visitor.id)).desc(), PageView.page_path).limit(8))
    return {
        "users": users, "updated_at": now, "top_pages": top,
        "series": [
            {"minute": start + timedelta(minutes=index), "events": samples.get(index, 0)}
            for index in range(30)
        ],
    }


def devices(db, query):
    device = func.coalesce(TrackingSession.device_type, "unknown")
    sessions = func.count(distinct(TrackingSession.id))
    return rows(db, query.with_only_columns(
        device.label("device"), sessions.label("sessions"),
    ).group_by(device).order_by(sessions.desc(), device))


def audience(db, query, start, end):
    [summary] = rows(db, query.with_only_columns(
        func.count(distinct(Visitor.id)).label("visitors"),
        func.count(distinct(case((
            and_(Visitor.first_seen_at >= start, Visitor.first_seen_at < end), Visitor.id,
        )))).label("new_visitors"),
    ))
    return {**summary, "returning_visitors": summary["visitors"] - summary["new_visitors"]}
