"""The Duo's shared moments, read back as their own timeline (Phase 16).

A moment was written whenever an activity finished or both of them reacted to a
song or a film, but nothing ever read those rows: the runs come back with the
Duo and a room only carries the reaction for whatever is playing now, so a song
loved weeks ago was kept and then unreachable. These tests cover reading them
back, who may, and that one activity leaves exactly one moment.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import func, select

from app.db.enums import MomentKind
from app.db.models import DuoMoment
from app.modules.duos import moments
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.duos.conftest import Pair, as_member, matched_pair, new_member

pytestmark = pytest.mark.integration


async def _keep(harness: AuthHarness, duo_id: str, kind: MomentKind, source: str) -> DuoMoment:
    """A moment as an activity or a room would leave it, in its own transaction."""
    moment = await moments.keep(harness.db, uuid.UUID(duo_id), kind, source)
    await harness.db.commit()
    return moment


async def _page(harness: AuthHarness, duo_id: str, **params: Any) -> dict[str, Any]:
    response = await harness.client.get(f"/v1/duos/{duo_id}/moments", params=params)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def test_a_new_duo_has_no_moments_yet(auth: AuthHarness) -> None:  # noqa: F811
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    assert await _page(auth, pair.duo_id) == {
        "items": [],
        "nextBefore": None,
        "nextBeforeId": None,
    }


async def test_both_members_read_the_same_history(auth: AuthHarness) -> None:  # noqa: F811
    pair = await matched_pair(auth)
    await _keep(auth, pair.duo_id, MomentKind.SONG_LOVED, "song:trk-midnight-drive")
    await _keep(auth, pair.duo_id, MomentKind.MOVIE_NIGHT, "scene:mov-lab-four")

    for member in (pair.a, pair.b):
        as_member(auth, member)
        page = await _page(auth, pair.duo_id)
        # Newest first.
        assert [item["kind"] for item in page["items"]] == ["movie_night", "song_loved"]
        assert [item["sourceKey"] for item in page["items"]] == [
            "scene:mov-lab-four",
            "song:trk-midnight-drive",
        ]
        assert page["nextBefore"] is None


async def test_a_song_loved_long_ago_is_still_reachable(auth: AuthHarness) -> None:  # noqa: F811
    """The point of the timeline: it does not depend on what is playing now."""
    pair = await matched_pair(auth)
    kept = await _keep(auth, pair.duo_id, MomentKind.SONG_LOVED, "song:trk-long-forgotten")

    as_member(auth, pair.a)
    page = await _page(auth, pair.duo_id)
    assert [item["id"] for item in page["items"]] == [str(kept.id)]


async def test_one_source_leaves_one_moment(auth: AuthHarness) -> None:  # noqa: F811
    """Re-reacting, or a retried request, must not duplicate the memory."""
    pair = await matched_pair(auth)
    first = await _keep(auth, pair.duo_id, MomentKind.SONG_LOVED, "song:trk-same")
    again = await _keep(auth, pair.duo_id, MomentKind.SONG_LOVED, "song:trk-same")
    assert first.id == again.id

    stored = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.match_id == first.match_id)
    )
    assert stored == 1

    as_member(auth, pair.a)
    assert len((await _page(auth, pair.duo_id))["items"]) == 1


async def test_the_timeline_pages_oldest_last(auth: AuthHarness) -> None:  # noqa: F811
    pair = await matched_pair(auth)
    for index in range(5):
        await _keep(auth, pair.duo_id, MomentKind.SONG_LOVED, f"song:trk-{index}")

    as_member(auth, pair.a)
    first = await _page(auth, pair.duo_id, limit=2)
    assert len(first["items"]) == 2
    assert first["nextBefore"] is not None

    second = await _page(
        auth,
        pair.duo_id,
        limit=2,
        before=first["nextBefore"],
        beforeId=first["nextBeforeId"],
    )
    assert len(second["items"]) == 2
    # No moment appears on two pages.
    assert not {item["id"] for item in first["items"]} & {item["id"] for item in second["items"]}

    last = await _page(
        auth,
        pair.duo_id,
        limit=2,
        before=second["nextBefore"],
        beforeId=second["nextBeforeId"],
    )
    assert len(last["items"]) == 1
    assert last["nextBefore"] is None
    assert last["nextBeforeId"] is None


# --- who may read them -------------------------------------------------------------------------


async def test_a_moment_is_private_to_the_duo(auth: AuthHarness) -> None:  # noqa: F811
    pair = await matched_pair(auth)
    await _keep(auth, pair.duo_id, MomentKind.SONG_LOVED, "song:trk-ours")

    outsider = await new_member(auth)
    as_member(auth, outsider)
    response = await auth.client.get(f"/v1/duos/{pair.duo_id}/moments")
    assert response.status_code == 404
    assert response.json()["code"] == "duo_not_found"


async def test_reading_moments_needs_a_session(auth: AuthHarness) -> None:  # noqa: F811
    pair = await matched_pair(auth)
    auth.client.cookies.clear()
    response = await auth.client.get(f"/v1/duos/{pair.duo_id}/moments")
    assert response.status_code == 401


async def test_an_unknown_duo_is_not_found(auth: AuthHarness) -> None:  # noqa: F811
    pair: Pair = await matched_pair(auth)
    as_member(auth, pair.a)
    response = await auth.client.get(f"/v1/duos/{uuid.uuid4()}/moments")
    assert response.status_code == 404


async def test_moments_in_the_same_instant_are_not_skipped(auth: AuthHarness) -> None:  # noqa: F811
    """Two activities can finish in the same microsecond.

    The cursor is the (created_at, id) pair for exactly this case: comparing on
    the timestamp alone drops whichever of them falls on the far side of a page
    boundary, which is a memory silently disappearing from the wall.
    """
    pair = await matched_pair(auth)
    same = datetime.now(UTC)
    for index in range(4):
        await moments.keep(
            auth.db,
            uuid.UUID(pair.duo_id),
            MomentKind.SONG_LOVED,
            f"song:trk-tied-{index}",
            now=same,
        )
    await auth.db.commit()

    as_member(auth, pair.a)
    seen: list[str] = []
    page = await _page(auth, pair.duo_id, limit=2)
    while True:
        seen.extend(item["id"] for item in page["items"])
        if page["nextBefore"] is None:
            break
        page = await _page(
            auth,
            pair.duo_id,
            limit=2,
            before=page["nextBefore"],
            beforeId=page["nextBeforeId"],
        )

    # All four, each exactly once, even though they share a timestamp.
    assert len(seen) == 4
    assert len(set(seen)) == 4
