"""allow a project to accept SAR, USD, or both

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "projects",
        "currency",
        existing_type=sa.String(length=3),
        type_=sa.String(length=16),
        existing_nullable=False,
    )


def downgrade() -> None:
    op.alter_column(
        "projects",
        "currency",
        existing_type=sa.String(length=16),
        type_=sa.String(length=3),
        existing_nullable=False,
    )
