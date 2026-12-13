"""The limits every app connection carries (``db.database``): a statement can't run
for ever, a transaction can't sit open, a lock isn't waited on for long, and
running into one is a 503 to retry, never a 500."""

from __future__ import annotations

import time

import pytest
from sqlalchemy import select, text

from app.db.database import allow_long_statements
from app.db.models import User
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import make_student

pytestmark = pytest.mark.integration


async def test_every_connection_carries_the_limits_and_housekeeping_lifts_one(
    auth: AuthHarness,
) -> None:
    async with auth.app.state.db.session() as db:
        shown = {
            name: await db.scalar(text(f"SHOW {name}"))
            for name in ("statement_timeout", "idle_in_transaction_session_timeout", "lock_timeout")
        }
        assert shown == {
            "statement_timeout": "15s",
            "idle_in_transaction_session_timeout": "30s",
            "lock_timeout": "5s",
        }
        await allow_long_statements(db)
        assert await db.scalar(text("SHOW statement_timeout")) == "5min"
        await db.commit()
        assert await db.scalar(text("SHOW statement_timeout")) == "15s"  # that transaction only


async def test_a_lock_held_too_long_is_a_503_to_retry(auth: AuthHarness) -> None:
    student = await make_student(auth)
    # Someone else holds the student's row (checking in locks it too).
    await auth.db.execute(select(User).where(User.id == student.user_id).with_for_update())
    started = time.monotonic()
    response = await auth.client.post("/v1/me/check-in")
    waited = time.monotonic() - started
    await auth.db.rollback()
    assert response.status_code == 503, response.text
    assert response.json()["code"] == "server_busy"
    assert response.headers["retry-after"] == "2"
    assert 4 < waited < 15
    assert (await auth.client.post("/v1/me/check-in")).status_code == 200
