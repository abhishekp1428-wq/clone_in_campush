"""Bounds: the matches list comes in pages, like requests are rate limited, and
a student's old idempotency keys don't pile up."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.rate_limit import Limit
from app.db.models import IdempotencyKey, Like
from app.modules.likes import service
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import act_as, make_student
from tests.likes.conftest import like, likeable, liked


async def test_matches_come_a_page_at_a_time(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "MATCHES_PAGE", 2)
    student = await make_student(auth)
    targets = [await likeable(auth) for _ in range(3)]
    for target in targets:  # each of them liked the student first
        auth.db.add(Like(from_user_id=target.user_id, to_user_id=student.user_id))
    await auth.db.commit()
    for target in targets:
        assert (await liked(auth, target))["outcome"] == "matched"

    first = (await auth.client.get("/v1/matches")).json()
    assert len(first["items"]) == 2
    assert first["nextCursor"]
    second = (await auth.client.get("/v1/matches", params={"cursor": first["nextCursor"]})).json()
    assert len(second["items"]) == 1
    assert second["nextCursor"] is None
    shown = [item["card"]["profile"]["id"] for item in first["items"] + second["items"]]
    assert shown == [target.public_id for target in reversed(targets)]  # newest first, once each

    # A cursor is the student's own: tampered or someone else's is refused.
    cursor = first["nextCursor"]
    tampered = cursor[:10] + ("A" if cursor[10] != "A" else "B") + cursor[11:]
    refused = await auth.client.get("/v1/matches", params={"cursor": tampered})
    assert (refused.status_code, refused.json()["code"]) == (400, "cursor_invalid")
    await make_student(auth)
    foreign = await auth.client.get("/v1/matches", params={"cursor": cursor})
    assert (foreign.status_code, foreign.json()["code"]) == (400, "cursor_invalid")
    act_as(auth, student)
    assert (await auth.client.get("/v1/matches")).status_code == 200


async def test_like_requests_are_rate_limited(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    # An hour's window, so the test can't straddle two windows.
    monkeypatch.setattr(service, "LIKE_LIMIT", Limit("likes", max_hits=3, window_seconds=3600))
    await make_student(auth)
    target = await likeable(auth)
    statuses = [(await like(auth, target)).status_code for _ in range(4)]
    assert statuses == [200, 200, 200, 429]
    refused = await like(auth, target)
    assert refused.json()["code"] == "rate_limited"
    assert int(refused.headers["Retry-After"]) > 0


async def test_a_students_expired_keys_are_cleared_by_their_next_like(auth: AuthHarness) -> None:
    student = await make_student(auth)
    auth.db.add(
        IdempotencyKey(
            user_id=student.user_id,
            scope=service.IDEMPOTENCY_SCOPE,
            key="yesterdays-key",
            request_hash="0" * 64,
            response_status=200,
            response_body={},
            expires_at=datetime.now(UTC) - timedelta(minutes=1),
        )
    )
    await auth.db.commit()
    await liked(auth, await likeable(auth), key="todays-key-1")
    auth.db.expire_all()
    keys = (
        await auth.db.scalars(
            select(IdempotencyKey.key).where(IdempotencyKey.user_id == student.user_id)
        )
    ).all()
    assert keys == ["todays-key-1"]
