"""add a SKU column to bill of materials items

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("bom_items", sa.Column("sku", sa.String(length=120), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("bom_items", "sku")
