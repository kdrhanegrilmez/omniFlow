"""Index website origins for browser preflight lookups.

Revision ID: c8f9339c2117
Revises: 7b14c2b314a0
"""
from alembic import op


revision = "c8f9339c2117"
down_revision = "7b14c2b314a0"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index("ix_projects_website_url", "projects", ["website_url"])


def downgrade():
    op.drop_index("ix_projects_website_url", table_name="projects")
