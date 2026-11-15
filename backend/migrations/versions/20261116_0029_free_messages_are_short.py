"""Free's one message is short, and carries no contact details.

Free gives one message, and at the app's full five hundred characters that is
not a conversation opener. It is one free delivery of a phone number: the
student writes their Instagram handle, the pair leave for WhatsApp, and the app
has given away the only thing it had to sell before anybody paid for it.

``plans.message_char_limit`` is how long one message may be, NULL meaning the
app's own maximum. Free gets eighty characters — enough to say something real
("hey! loved your campus post"), not enough to hand over an address book. Where
this is set, contact details are refused as well (``chat.contact``), because a
length limit alone stops nothing: ``9876543210`` is ten characters.

Paid plans stay NULL. Somebody who has bought the conversation is not read to
decide whether they may write "insta" to their own match.

Revision ID: c4e81b7a90d2
Revises: b7f29c4e1a35
Create Date: 2026-11-16 10:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4e81b7a90d2"
down_revision: str | None = "b7f29c4e1a35"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PLANS = sa.table("plans", sa.column("id", sa.String), sa.column("message_char_limit", sa.Integer))

#: Long enough for a real opening line, short enough that it cannot be a
#: profile of somebody's contacts.
FREE_MESSAGE_CHARS = 80


def upgrade() -> None:
    op.add_column("plans", sa.Column("message_char_limit", sa.Integer(), nullable=True))
    op.create_check_constraint(
        op.f("ck_plans_message_char_limit_positive"),
        "plans",
        "message_char_limit IS NULL OR message_char_limit > 0",
    )
    op.execute(
        PLANS.update()
        .where(PLANS.c.id == op.inline_literal("free"))
        .values(message_char_limit=FREE_MESSAGE_CHARS)
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_plans_message_char_limit_positive"), "plans", type_="check")
    op.drop_column("plans", "message_char_limit")
