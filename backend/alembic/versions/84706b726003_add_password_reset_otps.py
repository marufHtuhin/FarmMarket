"""add password_reset_otps (6-digit reset codes, SHA-256 hash only)

Revision ID: 84706b726003
Revises: f07c52b75221
Create Date: 2026-12-01

Forgot-password moved from a reset link to a 6-digit OTP: the code is
emailed, verified via /auth/verify-reset-otp, and exchanged for a
single-use PasswordResetToken (the existing table — unchanged). Only the
SHA-256 hash of the code is stored, mirroring password_reset_tokens.

Additive only: no column/table is dropped or altered in a destructive way.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '84706b726003'
down_revision: Union[str, Sequence[str], None] = 'f07c52b75221'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('password_reset_otps',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('code_hash', sa.String(length=64), nullable=False),
    sa.Column('expires_at', sa.DateTime(), nullable=False),
    sa.Column('attempts', sa.Integer(), nullable=False),
    sa.Column('verified', sa.Boolean(), nullable=False),
    sa.Column('used', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_password_reset_otps_code_hash'), 'password_reset_otps', ['code_hash'], unique=False)
    op.create_index(op.f('ix_password_reset_otps_user_id'), 'password_reset_otps', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_password_reset_otps_user_id'), table_name='password_reset_otps')
    op.drop_index(op.f('ix_password_reset_otps_code_hash'), table_name='password_reset_otps')
    op.drop_table('password_reset_otps')
