"""Replace user.is_superuser with user.role

Revision ID: b7c1e4a2d9f3
Revises: fe56fa70289e
Create Date: 2026-11-30 16:00:00.000000

Existing superusers become admins and everyone else becomes a member, so no
user gains or loses privileges. The whole migration runs in one transaction.
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b7c1e4a2d9f3'
down_revision = 'fe56fa70289e'
branch_labels = None
depends_on = None


def upgrade():
    # Constant server default: no table rewrite on PostgreSQL 11+.
    op.add_column(
        'user',
        sa.Column(
            'role', sa.String(length=20), nullable=False, server_default='member'
        ),
    )
    op.execute('UPDATE "user" SET role = \'admin\' WHERE is_superuser')
    op.create_check_constraint(
        'ck_user_role', 'user', "role IN ('admin', 'manager', 'member')"
    )
    op.drop_column('user', 'is_superuser')


def downgrade():
    # Managers have no equivalent in the old model and are downgraded to
    # regular users (never escalated to superuser).
    op.add_column(
        'user',
        sa.Column(
            'is_superuser', sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )
    op.execute('UPDATE "user" SET is_superuser = true WHERE role = \'admin\'')
    op.alter_column('user', 'is_superuser', server_default=None)
    op.drop_constraint('ck_user_role', 'user', type_='check')
    op.drop_column('user', 'role')
