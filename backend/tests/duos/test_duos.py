"""The Duo on the server (DU1 to DU3): who can reach it, its lifecycle, and each
member's own state."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.rate_limit import Limit
from app.db.enums import MatchEndReason, MatchStatus, ModerationActionKind
from app.db.models import DuoMember, Match, OutboxEvent
from app.modules.duos import service as duo_service
from app.modules.moderation.actions import Operator, act_on_account
from tests.auth.conftest import AuthHarness
from tests.duos.conftest import (
    as_member,
    get_duo,
    like,
    match_ids,
    matched_pair,
    new_member,
)

OPERATOR = Operator(label="test operator")


async def _match(auth: AuthHarness, duo_id: str) -> Match:
    auth.db.expire_all()
    match = await auth.db.get(Match, uuid.UUID(duo_id))
    assert match is not None
    return match


async def _events(auth: AuthHarness, topic: str) -> list[dict[str, object]]:
    rows = await auth.db.scalars(
        select(OutboxEvent.payload).where(OutboxEvent.topic == topic).order_by(OutboxEvent.id)
    )
    return list(rows.all())


async def test_a_match_opens_a_duo_for_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    for viewer, partner in ((pair.a, pair.b), (pair.b, pair.a)):
        as_member(auth, viewer)
        response = await get_duo(auth, pair.duo_id)
        assert response.status_code == 200, response.text
        duo = response.json()
        assert duo["id"] == pair.duo_id
        assert duo["version"] == 1
        assert duo["partner"]["profile"]["id"] == partner.student.public_id
        assert duo["me"] == {"lastSeenAt": None, "momentsSeenAt": None, "muted": False}
        assert "email" not in str(duo)
        assert "redFlags" not in str(duo)
    members = (
        await auth.db.scalars(
            select(DuoMember.user_id).where(DuoMember.match_id == uuid.UUID(pair.duo_id))
        )
    ).all()
    assert set(members) == {pair.a.student.user_id, pair.b.student.user_id}
    # The other person hears about it (Phase 12 delivers it live): ids only.
    assert await _events(auth, "match.created") == [
        {
            "duoId": pair.duo_id,
            "members": sorted([str(pair.a.student.user_id), str(pair.b.student.user_id)]),
            "likedBy": str(pair.b.student.user_id),
        }
    ]


async def test_only_its_two_members_can_reach_a_duo(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    outsider = await new_member(auth)
    as_member(auth, outsider)
    for path, method, body in (
        (f"/v1/duos/{pair.duo_id}", "GET", None),
        (f"/v1/duos/{pair.duo_id}/seen", "POST", {"duo": True}),
        (f"/v1/duos/{pair.duo_id}/member-settings", "PATCH", {"muted": True}),
    ):
        response = await auth.client.request(method, path, json=body)
        assert response.status_code == 404, (path, response.text)
        assert response.json()["code"] == "duo_not_found"
    assert (await get_duo(auth, str(uuid.uuid4()))).status_code == 404
    auth.client.cookies.clear()
    assert (await get_duo(auth, pair.duo_id)).status_code == 401


async def test_seen_and_mute_are_each_members_own_and_the_servers(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    before = datetime.now(UTC)
    seen = await auth.client.post(f"/v1/duos/{pair.duo_id}/seen", json={"duo": True})
    assert seen.status_code == 200, seen.text
    stamped = datetime.fromisoformat(seen.json()["lastSeenAt"])
    assert before - timedelta(seconds=1) <= stamped <= datetime.now(UTC) + timedelta(seconds=1)
    assert seen.json()["momentsSeenAt"] is None
    # The device's clock plays no part, and something must have been seen.
    for body in ({}, {"duo": False}, {"lastSeenAt": "2030-01-01T00:00:00Z"}):
        response = await auth.client.post(f"/v1/duos/{pair.duo_id}/seen", json=body)
        assert response.status_code == 422, body

    muted = await auth.client.patch(f"/v1/duos/{pair.duo_id}/member-settings", json={"muted": True})
    assert muted.status_code == 200
    assert muted.json()["muted"] is True
    listed = (await auth.client.get("/v1/matches")).json()["items"]
    assert listed[0]["me"]["muted"] is True
    assert listed[0]["version"] == 1
    assert (await get_duo(auth, pair.duo_id)).json()["version"] == 1  # own state isn't shared

    as_member(auth, pair.b)
    theirs = (await get_duo(auth, pair.duo_id)).json()["me"]
    assert theirs == {"lastSeenAt": None, "momentsSeenAt": None, "muted": False}


async def test_seen_and_mute_are_rate_limited(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    monkeypatch.setattr(duo_service, "SEEN_LIMIT", Limit("duo-seen", 1, 60))
    monkeypatch.setattr(duo_service, "SETTINGS_LIMIT", Limit("duo-settings", 1, 60))
    for path, method, body in (
        (f"/v1/duos/{pair.duo_id}/seen", "POST", {"duo": True}),
        (f"/v1/duos/{pair.duo_id}/member-settings", "PATCH", {"muted": True}),
    ):
        assert (await auth.client.request(method, path, json=body)).status_code == 200
        limited = await auth.client.request(method, path, json=body)
        assert limited.status_code == 429, path


async def test_unmatching_ends_the_duo_for_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    response = await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")
    assert response.status_code == 204
    for member in (pair.a, pair.b):
        as_member(auth, member)
        ended = await get_duo(auth, pair.duo_id)
        assert ended.status_code == 410
        assert ended.json()["code"] == "duo_ended"
        seen = await auth.client.post(f"/v1/duos/{pair.duo_id}/seen", json={"duo": True})
        assert seen.status_code == 410
        assert pair.duo_id not in await match_ids(auth)
    match = await _match(auth, pair.duo_id)
    assert match.status is MatchStatus.ENDED
    assert match.end_reason is MatchEndReason.UNMATCHED
    assert match.ended_by_id == pair.a.student.user_id
    assert match.version == 2
    assert await _events(auth, "duo.ended") == [
        {
            "duoId": pair.duo_id,
            "members": sorted([str(pair.a.student.user_id), str(pair.b.student.user_id)]),
        }
    ]
    as_member(auth, pair.a)  # again: nothing changes, no second event
    assert (await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")).status_code == 204
    assert len(await _events(auth, "duo.ended")) == 1


async def test_a_block_ends_the_duo_and_tells_nobody_why(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.b)
    blocked = await auth.client.post("/v1/blocks", json={"profileId": pair.a.student.public_id})
    assert blocked.status_code == 204
    as_member(auth, pair.a)
    ended = await get_duo(auth, pair.duo_id)
    assert ended.status_code == 410
    assert "block" not in ended.text.lower()
    match = await _match(auth, pair.duo_id)
    assert match.end_reason is MatchEndReason.BLOCKED
    assert match.ended_by_id == pair.b.student.user_id


async def test_blocks_work_both_ways_across_every_endpoint(auth: AuthHarness) -> None:
    for blocker_is_a in (True, False):
        pair = await matched_pair(auth)
        blocker, blocked = (pair.a, pair.b) if blocker_is_a else (pair.b, pair.a)
        as_member(auth, blocker)
        response = await auth.client.post(
            "/v1/blocks", json={"profileId": blocked.student.public_id}
        )
        assert response.status_code == 204
        for viewer, other in ((blocker, blocked), (blocked, blocker)):
            as_member(auth, viewer)
            profile = await auth.client.get(f"/v1/discovery/profiles/{other.student.public_id}")
            assert profile.status_code == 404
            feed = (await auth.client.get("/v1/discovery/feed")).json()["items"]
            assert other.student.public_id not in [item["profile"]["id"] for item in feed]
            liked = await auth.client.post(
                "/v1/likes",
                json={"profileId": other.student.public_id},
                headers={"Idempotency-Key": uuid.uuid4().hex},
            )
            assert liked.status_code == 404
            received = (await auth.client.get("/v1/likes/received")).json()["items"]
            assert other.student.public_id not in [item["profile"]["id"] for item in received]
            assert pair.duo_id not in await match_ids(auth)
            assert (await get_duo(auth, pair.duo_id)).status_code == 410


async def test_a_suspended_partner_disappears_until_restored(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await act_on_account(
        auth.db,
        email=pair.a.email,
        action=ModerationActionKind.SUSPEND,
        reason="Reported repeatedly; looking into it.",
        operator=OPERATOR,
    )
    as_member(auth, pair.a)
    assert (await auth.client.get("/v1/me")).status_code == 401  # signed out everywhere
    as_member(auth, pair.b)
    assert (await get_duo(auth, pair.duo_id)).status_code == 404
    assert pair.duo_id not in await match_ids(auth)
    assert (await _match(auth, pair.duo_id)).status is MatchStatus.ACTIVE  # hidden, not ended

    await act_on_account(
        auth.db,
        email=pair.a.email,
        action=ModerationActionKind.RESTORE,
        reason="Reports were not upheld.",
        operator=OPERATOR,
    )
    assert (await get_duo(auth, pair.duo_id)).status_code == 200
    assert pair.duo_id in await match_ids(auth)
    as_member(auth, pair.a)
    assert (await auth.client.get("/v1/me")).status_code == 401  # old sessions stay ended
    auth.client.cookies.clear()
    await auth.sign_in(pair.a.email)
    assert (await get_duo(auth, pair.duo_id)).status_code == 200


async def test_a_ban_ends_their_duos(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await act_on_account(
        auth.db,
        email=pair.a.email,
        action=ModerationActionKind.BAN,
        reason="Harassment, confirmed.",
        operator=OPERATOR,
    )
    as_member(auth, pair.b)
    assert (await get_duo(auth, pair.duo_id)).status_code == 410
    assert (await _match(auth, pair.duo_id)).end_reason is MatchEndReason.BANNED
    auth.client.cookies.clear()
    start = await auth.client.post("/v1/auth/email/start", json={"email": pair.a.email})
    assert start.status_code == 200
    verify = await auth.client.post(
        "/v1/auth/email/verify",
        json={
            "challengeId": start.json()["challengeId"],
            "code": auth.mail.last_code(pair.a.email),
        },
    )
    assert verify.status_code == 403
    assert verify.json()["code"] == "account_banned"


async def test_matching_again_after_an_unblock_starts_the_duo_afresh(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    await auth.client.patch(f"/v1/duos/{pair.duo_id}/member-settings", json={"muted": True})
    await auth.client.post("/v1/blocks", json={"profileId": pair.b.student.public_id})
    await auth.client.delete(f"/v1/blocks/{pair.b.student.public_id}")
    # A's likes of B were forgotten with the unblock; B's like of A still stands.
    result = await like(auth, pair.b.student)
    assert result["outcome"] == "matched"
    assert result["matchId"] == pair.duo_id
    duo = (await get_duo(auth, pair.duo_id)).json()
    assert duo["version"] == 3  # started, ended, started again
    assert duo["me"]["muted"] is False
    assert len(await _events(auth, "match.created")) == 2
