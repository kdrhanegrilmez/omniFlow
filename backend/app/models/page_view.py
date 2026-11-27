import uuid
from datetime import datetime

from sqlalchemy import (
    ForeignKey,
    String,
    DateTime,
    BigInteger,
    Float,
    CheckConstraint,
    func
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class PageView(Base):
    __tablename__ = "page_views"

    __table_args__ = (
        CheckConstraint(
            "active_duration_ms >= 0",
            name="ck_page_views_duration"
        ),
        CheckConstraint(
            "max_scroll_percent BETWEEN 0 AND 100",
            name="ck_page_views_scroll"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    page_path: Mapped[str] = mapped_column(
        String(2048),
        nullable=False
    )

    entered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    exited_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    active_duration_ms: Mapped[int] = mapped_column(
        BigInteger,
        server_default="0",
        nullable=False
    )

    max_scroll_percent: Mapped[float] = mapped_column(
        Float,
        server_default="0",
        nullable=False
    )