"""Add is_private column to repositories for public + private repo tracking.

Revision ID: 0002_private_repo_flag
Revises: 0001_initial_schema
Create Date: 2026-11-26
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002_private_repo_flag"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("repositories")}
    if "is_private" not in cols:
        op.add_column(
            "repositories",
            sa.Column("is_private", sa.Boolean(), nullable=False, server_default=sa.false()),
        )


def downgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("repositories")}
    if "is_private" in cols:
        with op.batch_alter_table("repositories") as batch_op:
            batch_op.drop_column("is_private")
