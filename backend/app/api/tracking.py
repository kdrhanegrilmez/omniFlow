from fastapi import (
    APIRouter,
    Depends,
    Header,
    HTTPException,
    status,
)

from sqlalchemy.orm import Session

from app.database import get_db

from app.schemas.tracking import TrackingEvent, TrackingBatch

from app.services.tracking_service import (
    collect_event,
    collect_batch,
    TrackingError
)


# region Router Configuration

router = APIRouter(
    prefix="/api/track",
    tags=["Tracking"]
)

# endregion Router Configuration


# region Collect Tracking Event

@router.post(
    "/events",
    status_code=status.HTTP_200_OK
)
def track_event(
    data: TrackingEvent,
    origin: str | None = Header(default=None),
    db: Session = Depends(get_db)
):

    if origin is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Origin header is required"
        )

    try:
        return collect_event(
            db=db,
            data=data,
            origin=origin
        )

    except TrackingError as error:
        raise HTTPException(
            status_code=error.status_code,
            detail=error.detail
        ) from error

# endregion Collect Tracking Event


@router.post("/batch")
def track_batch(
    data: TrackingBatch,
    origin: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    if origin is None:
        raise HTTPException(403, "Origin header is required")
    try:
        return collect_batch(db, data.events, origin)
    except TrackingError as error:
        raise HTTPException(error.status_code, error.detail) from error
