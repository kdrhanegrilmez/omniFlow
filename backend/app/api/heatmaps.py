from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import Field

from app.api.analytics import DB, DateFilters, ProjectID
from app.services.analytics_service import report_query
from app.services.heatmap_service import heatmap, layouts

router = APIRouter(prefix="/api/heatmaps", tags=["Heatmaps"])


class LayoutFilters(DateFilters):
    kind: Literal["click", "mouse", "scroll", "rage"] = "click"


class HeatmapFilters(LayoutFilters):
    page_path: str = Field(min_length=1, max_length=2048)
    viewport_width: int = Field(gt=0, le=100000)
    viewport_height: int = Field(gt=0, le=100000)
    page_width: int = Field(gt=0, le=1000000)
    page_height: int = Field(gt=0, le=1000000)


@router.get("/{project_id}/pages")
def list_layouts(project_id: ProjectID, filters: Annotated[LayoutFilters, Query()], db: DB):
    return layouts(db, report_query(project_id, filters), filters.kind)


@router.get("/{project_id}/data")
def get_heatmap(project_id: ProjectID, filters: Annotated[HeatmapFilters, Query()], db: DB):
    layout = (filters.viewport_width, filters.viewport_height, filters.page_width, filters.page_height)
    return heatmap(db, report_query(project_id, filters), filters.kind, layout)
