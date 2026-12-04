"""Invitations to a room: one pending per room, answered by the invited member,
seen, expired by the housekeeping job."""

from __future__ import annotations

import asyncio
import re
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import select, text, update

from app.db.enums import ActivityKind, InvitationStatus
from app.db.models import DuoInvitation, OutboxEvent
from app.modules.rooms.invitations import ACTIVITY_ROOM
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair, new_member
from tests.rooms.conftest import invite, rooms_of

CONFIG = Path(__file__).resolve().parents[3] / "frontend" / "src" / "config" / "activities.ts"


def test_each_activitys_room_is_the_apps() -> None:
    source = CONFIG.read_text(encoding="utf-8")
    rooms = dict(re.findall(r'kind: "([a-z_]+)",\s*room: "([a-z]+)"', source))
    assert rooms == {kind.value: room.value for kind, room in ACTIVITY_ROOM.items()}
    assert set(ACTIVITY_ROOM) == set(ActivityKind)


async def test_an_activity_with_no_room_is_refused_cleanly(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A kind left out of the map is in no room, so it's in the wrong one: a 422, not a 500.
    monkeypatch.delitem(ACTIVITY_ROOM, ActivityKind.BOOK_CRICKET)
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        sent = await invite(alice, pair.duo_id, "games", "book_cricket")
        assert (sent.status_code, sent.json()["code"]) == (422, "invitation_invalid")
        assert sent.json()["fields"] == {"activity": "wrong_room"}
        assert (await rooms_of(alice, pair.duo_id))["invitations"] == []


async def test_an_invitation_is_sent_seen_and_answered(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        sent = await invite(alice, pair.duo_id, "music", "song_swap")
        assert sent.status_code == 201, sent.text
        invitation = sent.json()
        assert invitation == {
            **invitation,
            "from": "me",
            "room": "music",
            "activity": "song_swap",
            "status": "sent",
        }
        theirs = (await rooms_of(bob, pair.duo_id))["invitations"][0]
        assert (theirs["from"], theirs["status"]) == ("them", "pending")
        seen = await bob.post(f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/seen")
        assert seen.status_code == 200
        assert (await rooms_of(alice, pair.duo_id))["invitations"][0]["status"] == "pending"
        mine = await alice.post(
            f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/response", json={"accept": True}
        )
        assert (mine.status_code, mine.json()["code"]) == (409, "own_invitation")
        joined = await bob.post(
            f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/response", json={"accept": True}
        )
        assert joined.json()["status"] == "accepted"
        again = await bob.post(
            f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/response", json={"accept": True}
        )
        assert again.status_code == 200
        changed = await bob.post(
            f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/response",
            json={"accept": False},
        )
        assert changed.json()["code"] == "invitation_answered"
        assert (await rooms_of(alice, pair.duo_id))["invitations"][0]["status"] == "accepted"


async def test_one_pending_invitation_per_room(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = (await invite(alice, pair.duo_id, "games")).json()
        repeat = await invite(alice, pair.duo_id, "games", "this_or_that")
        assert repeat.status_code == 200
        assert repeat.json()["id"] == first["id"]
        crossing = await invite(bob, pair.duo_id, "games")
        assert (crossing.status_code, crossing.json()["code"]) == (409, "invitation_waiting")
        other_room = await invite(bob, pair.duo_id, "movie")
        assert other_room.status_code == 201
        wrong = await invite(alice, pair.duo_id, "movie", "this_or_that")
        assert wrong.status_code == 422
    count = await auth.db.scalar(select(DuoInvitation.id).where(DuoInvitation.room == "games"))
    assert count is not None


async def test_invitations_expire_and_both_are_told(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        invitation = (await invite(alice, pair.duo_id, "questions")).json()
        await auth.db.execute(
            update(DuoInvitation)
            .where(DuoInvitation.id == invitation["id"])
            .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        await auth.db.commit()
        # Before the job runs, it already reads as expired, and can't be answered.
        assert (await rooms_of(bob, pair.duo_id))["invitations"][0]["status"] == "expired"
        late = await bob.post(
            f"/v1/duos/{pair.duo_id}/invitations/{invitation['id']}/response", json={"accept": True}
        )
        assert (late.status_code, late.json()["code"]) == (410, "invitation_expired")
        # A new invitation to the room can go out.
        assert (await invite(alice, pair.duo_id, "questions")).status_code == 201

    other = (await invite_from_new_pair(auth))["id"]
    await auth.db.execute(
        update(DuoInvitation)
        .where(DuoInvitation.id == other)
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    await auth.db.commit()
    changed = await auth.app.state.housekeeper.run_all_once()
    assert changed["expire_invitations"] == 1
    stored = await auth.db.scalar(
        select(DuoInvitation.status)
        .where(DuoInvitation.id == other)
        .execution_options(populate_existing=True)
    )
    assert stored is not None
    assert stored.value == "expired"
    events = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "invitation.changed")
        )
    ).all()
    assert {"duoId": events[-1]["duoId"], "invitationId": other, "change": "updated"} == events[-1]
    # Running again changes nothing, for this job and every other registered one.
    assert await auth.app.state.housekeeper.run_all_once() == {
        "expire_invitations": 0,
        "expire_campus_posts": 0,
        "prune_sessions": 0,
        "prune_admin_sessions": 0,
        "prune_sign_in_codes": 0,
        "prune_notifications": 0,
        "retire_expired_cards": 0,
        "erase_deleted_accounts": 0,
        "end_idle_games": 0,
        "reconcile_payments": 0,
    }


async def invite_from_new_pair(auth: AuthHarness) -> dict[str, str]:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        response = await invite(alice, pair.duo_id, "campus")
    body: dict[str, str] = response.json()
    return body


async def test_only_members_of_an_open_duo_can_invite(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    outsider = await new_member(auth)
    async with client_of(auth, outsider) as stranger:
        assert (await invite(stranger, pair.duo_id, "music")).status_code == 404
        assert (await stranger.get(f"/v1/duos/{pair.duo_id}/rooms")).status_code == 404
    async with client_of(auth, pair.b) as bob:
        await bob.post("/v1/blocks", json={"profileId": pair.a.student.public_id})
    async with client_of(auth, pair.a) as alice:
        assert (await invite(alice, pair.duo_id, "music")).status_code == 410


async def test_reinvite_to_another_game_replaces_own_pending(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = (await invite(alice, pair.duo_id, "games", "this_or_that")).json()
        again = await invite(alice, pair.duo_id, "games", "would_you_rather")
        assert again.status_code == 200
        body = again.json()
        assert body["id"] == first["id"]
        assert body["activity"] == "would_you_rather"
        assert body["createdAt"] > first["createdAt"]
        assert body["expiresAt"] > first["expiresAt"]
        shown = (await rooms_of(bob, pair.duo_id))["invitations"]
        assert [(i["id"], i["activity"]) for i in shown] == [(first["id"], "would_you_rather")]
        crossing = await invite(bob, pair.duo_id, "games", "book_cricket")
        assert (crossing.status_code, crossing.json()["code"]) == (409, "invitation_waiting")
    changes = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "invitation.changed")
        )
    ).all()
    assert [c["change"] for c in changes if c["invitationId"] == first["id"]] == ["new", "updated"]


async def _waiting_for_locks(auth: AuthHarness, count: int) -> None:
    """Returns once ``count`` sessions on the test database wait for a lock."""
    deadline = time.monotonic() + 10
    async with auth.app.state.db.session() as watcher:
        while True:
            waiting = await watcher.scalar(
                text(
                    "SELECT count(*) FROM pg_stat_activity "
                    "WHERE datname = current_database() AND wait_event_type = 'Lock'"
                )
            )
            await watcher.rollback()  # pg_stat_activity is read once per transaction
            if (waiting or 0) >= count:
                return
            assert time.monotonic() < deadline, f"{waiting} of {count} waiting for a lock"
            await asyncio.sleep(0.05)


async def test_moving_an_invitation_never_rewrites_one_just_joined(auth: AuthHarness) -> None:
    """Bob taps Join on Book Cricket just as Alice moves her invitation to Stone Paper
    Scissors. The row is held while Bob's Join and then Alice's move queue for it, so
    Bob's lands first: what he joined stays Book Cricket, and Alice's move becomes a
    new invitation instead of rewriting the accepted one."""
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        sent = (await invite(alice, pair.duo_id, "games", "book_cricket")).json()
        async with auth.app.state.db.session() as holder:
            await holder.execute(
                text("SELECT id FROM duo_invitations WHERE id = :id FOR UPDATE"),
                {"id": sent["id"]},
            )
            joining = asyncio.create_task(
                bob.post(
                    f"/v1/duos/{pair.duo_id}/invitations/{sent['id']}/response",
                    json={"accept": True},
                )
            )
            await _waiting_for_locks(auth, 1)
            moving = asyncio.create_task(
                invite(alice, pair.duo_id, "games", "stone_paper_scissors")
            )
            await _waiting_for_locks(auth, 2)
            await holder.rollback()
        joined, moved = await joining, await moving
    assert joined.status_code == 200, joined.text
    assert (joined.json()["status"], joined.json()["activity"]) == ("accepted", "book_cricket")
    auth.db.expire_all()
    row = await auth.db.get(DuoInvitation, uuid.UUID(sent["id"]))
    assert row is not None
    assert (row.status, row.activity) == (InvitationStatus.ACCEPTED, ActivityKind.BOOK_CRICKET)
    assert moved.status_code == 201, moved.text
    assert moved.json()["id"] != sent["id"]
    assert moved.json()["activity"] == "stone_paper_scissors"
