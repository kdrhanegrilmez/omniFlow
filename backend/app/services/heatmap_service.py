from sqlalchemy import Float, Integer, cast, distinct, func, select

from app.models.event import Event
from app.models.page_view import PageView
from app.services.analytics_service import rows


LAYOUT_FIELDS = ("viewport_width", "viewport_height", "page_width", "page_height")
KINDS = {"click": "click", "mouse": "mouse_move", "scroll": "scroll", "rage": "rage_click"}
GRID = 50


def dimensions():
    return [Event.event_data[field].as_integer() for field in LAYOUT_FIELDS]


def layouts(db, query, kind):
    dims = dimensions()
    count = func.count()
    return rows(db, query.where(
        Event.event_type == KINDS[kind], *[dim > 0 for dim in dims],
    ).with_only_columns(
        PageView.page_path.label("path"),
        *[dim.label(key) for dim, key in zip(dims, LAYOUT_FIELDS)],
        count.label("events"),
    ).group_by(PageView.page_path, *dims).order_by(count.desc(), PageView.page_path, *dims).limit(250))


def heatmap(db, query, kind, layout):
    query = query.where(
        Event.event_type == KINDS[kind],
        *[column == value for column, value in zip(dimensions(), layout)],
    )
    if kind != "scroll":
        x, y = (Event.event_data[key].as_float() for key in ("page_x", "page_y"))
        query = query.where(x.between(0, layout[2]), y.between(0, layout[3]))
    samples = rows(db, query.with_only_columns(
        func.count().label("events"), func.count(distinct(PageView.id)).label("page_views"),
    ))[0]
    if kind == "scroll":
        depths = query.with_only_columns(
            func.max(Event.event_data["max_scroll_percent"].as_float()).label("depth")
        ).group_by(PageView.id).subquery()
        thresholds = list(range(0, 101, 10))
        totals = db.execute(select(*[
            func.count().filter(depths.c.depth >= threshold) for threshold in thresholds
        ])).one()
        curve = [
            {"depth": depth, "count": count, "percent": round(100 * count / samples["page_views"], 1)}
            for depth, count in zip(thresholds, totals)
        ] if samples["page_views"] else []
        return {"samples": samples, "curve": curve}

    cell_x = func.least(GRID - 1, cast(func.floor(cast(x, Float) * GRID / layout[2]), Integer))
    cell_y = func.least(GRID - 1, cast(func.floor(cast(y, Float) * GRID / layout[3]), Integer))
    grid = rows(db, query.with_only_columns(
        cell_x.label("x"), cell_y.label("y"), func.count().label("count"),
    ).group_by(cell_x, cell_y).order_by(func.count().desc(), cell_x, cell_y))
    for point in grid:
        point["x"] = (point["x"] + 0.5) / GRID
        point["y"] = (point["y"] + 0.5) / GRID
    return {"samples": samples, "points": grid, "grid": GRID}
