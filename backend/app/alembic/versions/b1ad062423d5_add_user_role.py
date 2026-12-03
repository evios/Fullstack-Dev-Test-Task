"""add user role

Revision ID: b1ad062423d5
Revises: fe56fa70289e
Create Date: 2026-12-03 11:54:24.140776

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b1ad062423d5'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "user",
        sa.Column(
            "role",
            sa.String(length=7),
            nullable=False,
            server_default=sa.text("'member'"),
        ),
    )
    op.execute(
        """
        UPDATE "user"
        SET role = 'admin'
        WHERE is_superuser IS TRUE
        """
    )
    op.create_check_constraint(
        "ck_user_role",
        "user",
        "role IN ('admin', 'manager', 'member')",
    )


def downgrade():
    op.drop_constraint("ck_user_role", "user", type_="check")
    op.drop_column("user", "role")
