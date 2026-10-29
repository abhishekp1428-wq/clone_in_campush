"""Messages and feature uses are the plan's, and the server decides.

Free opens a conversation and then asks for a plan; Crush gets ten of each;
Crush+ is never counted. Campus and Confessions are free on every tier and must
never spend a thing.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import select

from app.db.models import QuotaPeriod
from app.modules.likes import admin
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import post_photo
from tests.duos.conftest import Pair, as_member, matched_pair


async def _grant(auth: AuthHarness, email: str, plan: str) -> None:
    await admin.grant(auth.db, email=email, plan_id=plan, days=7, note=None)
    await auth.db.commit()


async def _period_of(auth: AuthHarness, pair: Pair) -> QuotaPeriod | None:
    row: QuotaPeriod | None = await auth.db.scalar(
        select(QuotaPeriod).where(QuotaPeriod.user_id == pair.a.student.user_id)
    )
    return row


async def _say(auth: AuthHarness, duo_id: str, text: str) -> Any:
    return await auth.client.post(
        f"/v1/duos/{duo_id}/messages",
        json={"clientMessageId": uuid.uuid4().hex, "text": text},
    )


async def test_free_gets_one_message_then_the_chat_asks_for_a_plan(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)

    first = await _say(auth, pair.duo_id, "Hello there")
    assert first.status_code == 201, first.text

    second = await _say(auth, pair.duo_id, "And one more")
    assert second.status_code == 402, second.text
    body = second.json()
    assert body["code"] == "message_limit_reached"
    assert "Crush+" in body["detail"]


async def test_a_retry_of_the_same_message_does_not_spend_twice(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)
    sent = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/messages",
        json={"clientMessageId": "same-client-id", "text": "Only once"},
    )
    assert sent.status_code == 201, sent.text
    again = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/messages",
        json={"clientMessageId": "same-client-id", "text": "Only once"},
    )
    # The same client id resolves to the message already stored, and the
    # allowance is untouched: a dropped response must not cost the student.
    assert again.status_code == 200, again.text
    period = await _period_of(auth, pair)
    assert period is not None
    assert period.messages_used == 1


async def test_crush_gets_ten_messages(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)
    email = (await auth.client.get("/v1/me")).json()["email"]
    await _grant(auth, email, "crush_weekly")

    for n in range(10):
        sent = await _say(auth, pair.duo_id, f"Message {n}")
        assert sent.status_code == 201, sent.text
    refused = await _say(auth, pair.duo_id, "One too many")
    assert refused.status_code == 402
    assert refused.json()["code"] == "message_limit_reached"


async def test_crush_plus_is_never_counted(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)
    email = (await auth.client.get("/v1/me")).json()["email"]
    await _grant(auth, email, "crush_plus_monthly")

    for n in range(12):
        sent = await _say(auth, pair.duo_id, f"Message {n}")
        assert sent.status_code == 201, sent.text
    # Liking opened a period on the free plan before the grant; an unlimited
    # plan adds nothing to it.
    period = await _period_of(auth, pair)
    assert period is not None
    assert period.messages_used == 0


async def test_free_gets_one_go_at_an_activity(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)
    started = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/activity-runs", json={"kind": "this_or_that"}
    )
    assert started.status_code in (200, 201), started.text

    second = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/activity-runs", json={"kind": "would_you_rather"}
    )
    assert second.status_code == 402, second.text
    assert second.json()["code"] == "feature_limit_reached"
    assert "Campus and Confessions stay open" in second.json()["detail"]


async def test_campus_and_confessions_never_spend_an_allowance(auth: AuthHarness) -> None:
    """They are open to everyone on every tier, so nothing may be counted."""
    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)

    post = await post_photo(auth)
    assert post["id"]
    confession = await auth.client.post(
        "/v1/confessions", json={"text": "The library roof has the best view on campus."}
    )
    assert confession.status_code == 201, confession.text
    feed = await auth.client.get("/v1/campus/feed")
    assert feed.status_code == 200

    # Nothing above spent a message or a go at anything.
    period = await _period_of(auth, pair)
    assert period is not None  # from liking, when the pair matched
    assert (period.messages_used, period.feature_uses_used) == (0, 0)

    # And the one free message is still there to spend.
    assert (await _say(auth, pair.duo_id, "Still here")).status_code == 201


@pytest.mark.parametrize(("plan", "expected"), [("free", 1), ("crush_weekly", 10)])
async def test_the_message_allowance_follows_the_plan(
    auth: AuthHarness, plan: str, expected: int
) -> None:
    from app.modules.likes import allowances

    pair = await matched_pair(auth, plan=None)
    as_member(auth, pair.a)
    if plan != "free":
        await _grant(auth, (await auth.client.get("/v1/me")).json()["email"], plan)
    left = await allowances.remaining(auth.db, pair.a.student.user_id, "message")
    assert left == expected
