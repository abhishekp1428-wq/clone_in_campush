"""Who's More Likely and Never Have I Ever: sealed rounds that reveal when both are in."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select

from app.db.models import DuoMoment
from tests.activities.conftest import answered, run_of, send_answer, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair


def point(at: str) -> dict[str, Any]:
    return {"type": "point", "at": at}


def have(value: bool) -> dict[str, Any]:
    return {"type": "have", "have": value}


async def _moments(auth: AuthHarness, run_id: str) -> int:
    count = await auth.db.scalar(
        select(func.count()).select_from(DuoMoment).where(DuoMoment.run_id == run_id)
    )
    return int(count or 0)


async def test_likely_rounds_seal_then_reveal_from_each_side(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "who_more_likely")
        assert run["kind"] == "who_more_likely"
        key = run["questionIds"][0]
        await answered(alice, pair.duo_id, run["id"], key, point("them"))
        await answered(bob, pair.duo_id, run["id"], key, point("me"))
        mine = await run_of(alice, pair.duo_id, run["id"])
        theirs = await run_of(bob, pair.duo_id, run["id"])
    assert mine["rounds"] == [{"questionId": key, "mine": "them", "theirs": "them"}]
    assert theirs["rounds"] == [{"questionId": key, "mine": "me", "theirs": "me"}]
    assert mine["sealed"] == []
    assert mine["partnerAnswered"] == []


async def test_likely_hides_partner_pick_until_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "who_more_likely")
        key = run["questionIds"][0]
        await answered(alice, pair.duo_id, run["id"], key, point("me"))
        seen_by_alice = await run_of(alice, pair.duo_id, run["id"])
        seen_by_bob = await run_of(bob, pair.duo_id, run["id"])
    assert seen_by_alice["rounds"] == []
    assert seen_by_alice["sealed"] == [{"questionId": key, "mine": "me"}]
    assert seen_by_alice["status"] == "waitingForPartner"
    assert seen_by_bob["rounds"] == []
    assert seen_by_bob["sealed"] == []
    assert seen_by_bob["partnerAnswered"] == [key]


async def test_never_completes_after_last_round_and_keeps_moment(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, "never_have_i_ever")
        assert len(run["questionIds"]) == 6
        for index, key in enumerate(run["questionIds"]):
            await answered(alice, pair.duo_id, run["id"], key, have(index % 2 == 0))
            await answered(bob, pair.duo_id, run["id"], key, have(False))
        done = await run_of(alice, pair.duo_id, run["id"])
    assert done["status"] == "completed"
    assert done["rounds"][0] == {
        "questionId": run["questionIds"][0],
        "mine": True,
        "theirs": False,
    }
    assert done["moment"] is not None
    assert await _moments(auth, run["id"]) == 1


async def test_point_answer_refused_for_never(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "never_have_i_ever")
        response = await send_answer(
            alice, pair.duo_id, run["id"], run["questionIds"][0], point("me")
        )
    assert response.status_code == 422
    assert response.json()["code"] == "answer_invalid"
