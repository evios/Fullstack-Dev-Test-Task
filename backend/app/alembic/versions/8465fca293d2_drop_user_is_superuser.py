"""drop user is_superuser

Revision ID: 8465fca293d2
Revises: b1ad062423d5
Create Date: 2026-12-03 14:14:08.893007

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '8465fca293d2'
down_revision = 'b1ad062423d5'
branch_labels = None
depends_on = None


def upgrade():
    op.drop_column("user", "is_superuser")


def downgrade():
    op.add_column("user", sa.Column("is_superuser", sa.Boolean(), nullable=True))
    op.execute(
        """
        UPDATE "user"
        SET is_superuser = (role = 'admin')
        """
    )
    op.alter_column("user", "is_superuser", nullable=False)
