from sqlalchemy import and_, case, distinct, func, select

from app.models.event import Event
from app.models.page_view import PageView
from app.models.session import TrackingSession
from app.services.analytics_service import active_time_query, rows


FUNNELS = {
    "commerce": ("view_product", "add_to_cart", "begin_checkout", "purchase"),
    "contact": ("contact_cta_click", "contact_success"),
}


def entry_report(db, scoped, report, limit):
    sessions = scoped.with_only_columns(TrackingSession.id.label("session_id")).distinct().cte("eligible")
    converted = scoped.where(Event.event_type == "conversion").with_only_columns(
        TrackingSession.id.label("session_id"),
    ).distinct().cte("converted")
    first_entry = (
        select(
            PageView.session_id, PageView.page_path, Event.event_data,
            func.row_number().over(
                partition_by=PageView.session_id, order_by=(Event.occurred_at, Event.id),
            ).label("position"),
        )
        .join(Event, Event.page_view_id == PageView.id)
        .join(sessions, sessions.c.session_id == PageView.session_id)
        .where(Event.event_type == "page_view")
        .subquery()
    )
    query = (
        select()
        .select_from(sessions)
        .outerjoin(first_entry, and_(
            first_entry.c.session_id == sessions.c.session_id, first_entry.c.position == 1,
        ))
        .outerjoin(converted, converted.c.session_id == sessions.c.session_id)
    )
    if report == "landing":
        groups = [first_entry.c.page_path.label("path")]
    else:
        data = first_entry.c.event_data
        source = data["utm_source"].as_string()
        medium = data["utm_medium"].as_string()
        referrer = data["referrer_origin"].as_string()
        host = func.split_part(func.split_part(referrer, "://", 2), ":", 1)
        search = host.op("~")(r"(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|yandex\.[a-z.]+)$")
        social = host.op("~")(r"(^|\.)(facebook\.com|instagram\.com|linkedin\.com|t\.co|x\.com|reddit\.com|tiktok\.com)$")
        groups = [
            func.coalesce(source, referrer, "direct / unknown").label("source"),
            case(
                (medium.is_not(None), medium), (search, "search"), (social, "social"),
                (referrer.is_not(None), "referral"), else_="direct / unknown",
            ).label("medium"),
            data["utm_campaign"].as_string().label("campaign"),
        ]
    total = func.count(sessions.c.session_id)
    goals = func.count(converted.c.session_id)
    result = rows(db, query.with_only_columns(
        *groups, total.label("sessions"), goals.label("converted_sessions"),
    ).group_by(*groups).order_by(total.desc(), *groups).limit(limit))
    return [{**row, "conversion_rate": row["converted_sessions"] / row["sessions"]} for row in result]


def engagement(db, scoped, start, end):
    active = active_time_query(scoped, start, end)
    depths = (
        scoped.where(Event.event_type == "scroll")
        .with_only_columns(
            PageView.id, func.max(Event.event_data["max_scroll_percent"].as_float()).label("depth"),
        ).group_by(PageView.id).subquery()
    )
    return rows(db, select(
        select(func.avg(active.c.active_duration_ms)).scalar_subquery().label("avg_active_duration_ms"),
        select(func.count()).select_from(active).scalar_subquery().label("active_samples"),
        select(func.avg(depths.c.depth)).scalar_subquery().label("avg_scroll_percent"),
        select(func.count()).select_from(depths).scalar_subquery().label("scroll_samples"),
    ))[0]


def journeys(db, scoped, limit):
    views = scoped.where(Event.event_type == "page_view").with_only_columns(
        PageView.id, PageView.session_id,
        PageView.page_path, func.min(Event.occurred_at).label("occurred_at"),
    ).group_by(PageView.id).subquery()
    transitions = select(
        views.c.page_path.label("source"), views.c.session_id,
        func.lead(views.c.page_path).over(
            partition_by=views.c.session_id, order_by=(views.c.occurred_at, views.c.id),
        ).label("destination"),
    ).subquery()
    count = func.count()
    return rows(db, select(
        transitions.c.source, transitions.c.destination, count.label("transitions"),
        func.count(distinct(transitions.c.session_id)).label("sessions"),
    ).where(transitions.c.destination.is_not(None)).group_by(
        transitions.c.source, transitions.c.destination,
    ).order_by(count.desc(), transitions.c.source, transitions.c.destination).limit(limit))


def funnel(db, scoped, name):
    activity = scoped.where(Event.event_type == "conversion").with_only_columns(
        TrackingSession.id.label("session_id"), Event.occurred_at,
        Event.event_data["goal_name"].as_string().label("goal"),
    ).cte("conversions")
    counts = []
    previous = None
    for index, goal in enumerate(FUNNELS[name]):
        matching = select(
            activity.c.session_id, func.min(activity.c.occurred_at).label("reached_at"),
        ).where(activity.c.goal == goal)
        if previous is not None:
            matching = matching.join(previous, and_(
                previous.c.session_id == activity.c.session_id, activity.c.occurred_at > previous.c.reached_at,
            ))
        previous = matching.group_by(activity.c.session_id).cte(f"step_{index}")
        counts.append(select(func.count()).select_from(previous).scalar_subquery())
    values = db.execute(select(*counts)).one()
    return [
        {
            "goal": goal, "sessions": value,
            "drop_off": values[index - 1] - value if index else None,
            "completion_rate": value / values[0] if values[0] else None,
        }
        for index, (goal, value) in enumerate(zip(FUNNELS[name], values))
    ]
