"""The Duo games' kinds can be stored (and nothing else can), and an invitation to one
lands in the games room."""

from __future__ import annotations

import re
import uuid

import pytest
from sqlalchemy import Enum, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import Base
from app.db.enums import ActivityKind, MomentKind
from app.db.models import ActivityRun, DuoMoment
from app.modules.activities import rules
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
WAVE2_KINDS = (
    "tic_tac_toe",
    "dots_and_boxes",
    "drop_four",
    "petals",
    "rough_sketch",
)
AFTER_DARK_KINDS = (
    "who_more_likely_after_dark",
    "never_have_i_ever_after_dark",
    "truth_or_dare",
    "egg_race",
    "swim_team",
)


async def test_after_dark_kinds_round_trip(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    match_id = uuid.UUID(pair.duo_id)
    for value in AFTER_DARK_KINDS:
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
    assert {kind.value for kind in runs} == set(AFTER_DARK_KINDS)
    assert {kind.value for kind in moments} == set(AFTER_DARK_KINDS)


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


async def test_wave2_kinds_round_trip(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    match_id = uuid.UUID(pair.duo_id)
    for value in WAVE2_KINDS:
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
    assert {kind.value for kind in runs} == set(WAVE2_KINDS)
    assert {kind.value for kind in moments} == set(WAVE2_KINDS)


@pytest.mark.parametrize("activity", WAVE2_KINDS)
async def test_invitation_to_a_wave2_game_is_in_games_room(
    auth: AuthHarness, activity: str
) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        sent = await invite(alice, pair.duo_id, "games", activity)
        assert sent.status_code == 201, sent.text
        elsewhere = await invite(alice, pair.duo_id, "music", activity)
    assert elsewhere.status_code == 422, elsewhere.text
    assert elsewhere.json()["code"] == "invitation_invalid"
    assert elsewhere.json()["fields"] == {"activity": "wrong_room"}


def test_wave2_kinds_join_no_round_collection() -> None:
    for value in WAVE2_KINDS:
        kind = ActivityKind(value)
        assert kind not in rules.SINGLE_ROUND
        assert kind not in rules.SEALED_ROUND_KINDS
        assert kind not in rules.CHOICE_KINDS
        assert kind not in rules.REVEAL_KINDS
        assert kind not in rules.WRITTEN_KINDS


@pytest.mark.parametrize("activity", NEW_KINDS)
async def test_invitation_to_new_game_is_in_games_room(auth: AuthHarness, activity: str) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        sent = await invite(alice, pair.duo_id, "games", activity)
        assert sent.status_code == 201, sent.text
        elsewhere = await invite(alice, pair.duo_id, "music", activity)
        assert elsewhere.status_code == 422, elsewhere.text


# Each column's CHECK, written out (a kind of a later wave, short enough for the column,
# so only the CHECK can refuse it).
UNKNOWN_KIND = (
    (
        "UPDATE activity_runs SET kind = 'carrom' WHERE id = :id",
        "ck_activity_runs_activity_kind",
    ),
    (
        "UPDATE duo_moments SET kind = 'carrom' WHERE id = :id",
        "ck_duo_moments_moment_kind",
    ),
    (
        "UPDATE duo_invitations SET activity = 'carrom' WHERE id = :id",
        "ck_duo_invitations_invitation_activity_kind",
    ),
)


async def test_the_database_refuses_a_kind_it_does_not_know(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    match_id = uuid.UUID(pair.duo_id)
    run = ActivityRun(
        match_id=match_id, kind=ActivityKind.BOOK_CRICKET, started_by_id=pair.a.student.user_id
    )
    moment = DuoMoment(match_id=match_id, kind=MomentKind.BOOK_CRICKET, source_key="test:check")
    auth.db.add_all([run, moment])
    await auth.db.flush()
    run_id, moment_id = run.id, moment.id
    await auth.db.commit()
    async with client_of(auth, pair.a) as alice:
        sent = await invite(alice, pair.duo_id, "games", "book_cricket")
    assert sent.status_code == 201, sent.text
    invitation_id = uuid.UUID(sent.json()["id"])

    for (statement, constraint), row_id in zip(
        UNKNOWN_KIND, (run_id, moment_id, invitation_id), strict=True
    ):
        with pytest.raises(IntegrityError, match=constraint):
            await auth.db.execute(text(statement), {"id": row_id})
        await auth.db.rollback()


# Every column that stores an activity or moment kind (a ``str_enum``), found in the models.
KIND_COLUMNS = {
    (table.fullname, column.name): column.type.enum_class
    for table in Base.metadata.tables.values()
    for column in table.columns
    if isinstance(column.type, Enum) and column.type.enum_class in (ActivityKind, MomentKind)
}

# The one-column CHECKs on a column, as the database has them now.
COLUMN_CHECKS = text(
    "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c"
    " JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]"
    " WHERE c.contype = 'c' AND cardinality(c.conkey) = 1"
    " AND c.conrelid = to_regclass(:table) AND a.attname = :column"
)


async def test_each_kind_check_in_the_database_allows_exactly_its_enum(
    db_session: AsyncSession,
) -> None:
    # ``alembic check`` compares types and defaults, never what a CHECK allows, so a
    # migration that leaves a kind out (or keeps one the enum dropped) is caught here.
    assert {
        ("activity_runs", "kind"),
        ("duo_moments", "kind"),
        ("duo_invitations", "activity"),
    } <= set(KIND_COLUMNS)
    for (table, column), kinds in KIND_COLUMNS.items():
        assert kinds is not None  # narrows `enum_class`'s Optional type for mypy
        checks = (await db_session.scalars(COLUMN_CHECKS, {"table": table, "column": column})).all()
        assert len(checks) == 1, (table, column, checks)
        allowed = {value.replace("''", "'") for value in re.findall(r"'((?:[^']|'')*)'", checks[0])}
        expected = {kind.value for kind in kinds}
        assert (expected - allowed, allowed - expected) == (set(), set()), f"{table}.{column}"


@pytest.mark.parametrize("value", [kind.value for kind in ActivityKind])
async def test_a_run_of_every_kind_can_be_stored(auth: AuthHarness, value: str) -> None:
    pair = await matched_pair(auth)
    match_id = uuid.UUID(pair.duo_id)
    auth.db.add(
        ActivityRun(
            match_id=match_id, kind=ActivityKind(value), started_by_id=pair.a.student.user_id
        )
    )
    await auth.db.commit()
    auth.db.expire_all()
    stored = await auth.db.scalar(select(ActivityRun.kind).where(ActivityRun.match_id == match_id))
    assert stored is ActivityKind(value)
