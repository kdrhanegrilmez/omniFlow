"""Allow extra origins per project and store page preview permission.

Revision ID: d41a7e5c9b20
Revises: c8f9339c2117
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "d41a7e5c9b20"
down_revision = "c8f9339c2117"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("projects", sa.Column(
        "allowed_origins", postgresql.ARRAY(sa.String(2048)), server_default="{}", nullable=False,
    ))
    op.add_column("projects", sa.Column(
        "preview_enabled", sa.Boolean(), server_default=sa.false(), nullable=False,
    ))
    # Local development sites were previewed through OMNIFLOW_PREVIEW_ORIGINS; keep them working.
    op.execute(
        "UPDATE projects SET preview_enabled = true "
        "WHERE website_url ~ '^https?://(localhost|127\\.0\\.0\\.1)(:[0-9]+)?$'"
    )
    op.create_index(
        "ix_projects_allowed_origins", "projects", ["allowed_origins"], postgresql_using="gin",
    )


def downgrade():
    op.drop_index("ix_projects_allowed_origins", table_name="projects")
    op.drop_column("projects", "preview_enabled")
    op.drop_column("projects", "allowed_origins")
