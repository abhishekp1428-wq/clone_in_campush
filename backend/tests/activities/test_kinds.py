"""The Duo games' kinds can be stored, and an invitation to one lands in the games room."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.db.enums import ActivityKind, MomentKind
from app.db.models import ActivityRun, DuoMoment
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair
from tests.rooms.conftest import invite

NEW_KINDS = (
    "who_more_likely",
    "never_have_i_ever",
    "stone_paper_scissors",
    "name_place_animal_thing",
    "book_cricket",
)


async def test_new_kinds_round_trip(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    match_id = uuid.UUID(pair.duo_id)
    for value in NEW_KINDS:
        auth.db.add(
            ActivityRun(
                match_id=match_id, kind=ActivityKind(value), started_by_id=pair.a.student.user_id
            )
        )
        auth.db.add(
            DuoMoment(match_id=match_id, kind=MomentKind(value), source_key=f"test:{value}")
        )
    await auth.db.commit()
    auth.db.expire_all()
    runs = (
        await auth.db.scalars(select(ActivityRun.kind).where(ActivityRun.match_id == match_id))
    ).all()
    moments = (
        await auth.db.scalars(select(DuoMoment.kind).where(DuoMoment.match_id == match_id))
    ).all()
    assert {kind.value for kind in runs} == set(NEW_KINDS)
    assert {kind.value for kind in moments} == set(NEW_KINDS)


@pytest.mark.parametrize("activity", NEW_KINDS)
async def test_invitation_to_new_game_is_in_games_room(auth: AuthHarness, activity: str) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        sent = await invite(alice, pair.duo_id, "games", activity)
        assert sent.status_code == 201, sent.text
        elsewhere = await invite(alice, pair.duo_id, "music", activity)
        assert elsewhere.status_code == 422, elsewhere.text
