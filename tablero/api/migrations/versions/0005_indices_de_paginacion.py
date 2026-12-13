"""índices para paginar las columnas

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-13 18:00:00.000000

"""
from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0005'
down_revision: str | Sequence[str] | None = '0004'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('task', schema=None) as batch_op:
        batch_op.create_index('ix_task_column_position', ['column', 'position', 'id'], unique=False)
        batch_op.create_index(
            'ix_task_assignee_column_position', ['assignee', 'column', 'position', 'id'], unique=False
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('task', schema=None) as batch_op:
        batch_op.drop_index('ix_task_assignee_column_position')
        batch_op.drop_index('ix_task_column_position')
