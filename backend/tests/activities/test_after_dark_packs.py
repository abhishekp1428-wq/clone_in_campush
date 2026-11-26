"""The two After Dark packs: Who's More Likely and Never Have I Ever, played exactly
like the public packs, with their cards drawn from the server-only deck and
carried in the run view (the app has no copy of them)."""

from __future__ import annotations

from typing import Any

import pytest

from app.modules.activities.content import PRIVATE
from tests.activities.conftest import answered, run_of, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

LIKELY = "who_more_likely_after_dark"
NEVER = "never_have_i_ever_after_dark"
CARDS = {
    LIKELY: {card.id: card.prompt for card in PRIVATE.likely_after_dark},
    NEVER: {card.id: card.prompt for card in PRIVATE.never_after_dark},
}


def answer_for(kind: str, index: int) -> dict[str, Any]:
    if kind == LIKELY:
        return {"type": "point", "at": "me" if index % 2 else "them"}
    return {"type": "have", "have": index % 2 == 0}


@pytest.mark.parametrize("kind", [LIKELY, NEVER])
async def test_a_pack_run_uses_the_private_cards(auth: AuthHarness, kind: str) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind)
    assert run["kind"] == kind
    assert len(run["questionIds"]) == 6
    assert set(run["questionIds"]) <= set(CARDS[kind])


@pytest.mark.parametrize("kind", [LIKELY, NEVER])
async def test_the_view_carries_the_prompts_of_this_run_only(
    auth: AuthHarness, kind: str
) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, kind)
        for client in (alice, bob):
            shown = await run_of(client, pair.duo_id, run["id"])
            assert shown["prompts"] == [
                {"id": key, "prompt": CARDS[kind][key]} for key in run["questionIds"]
            ]
        listed = (await alice.get(f"/v1/duos/{pair.duo_id}/activity-runs")).json()["items"]
    assert [item["prompts"] for item in listed if item["id"] == run["id"]] == [run["prompts"]]


async def test_the_public_packs_carry_no_prompts(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        for kind in ("who_more_likely", "never_have_i_ever"):
            assert (await start(alice, pair.duo_id, kind))["prompts"] == []


@pytest.mark.parametrize("kind", [LIKELY, NEVER])
async def test_rounds_seal_and_reveal_like_the_public_pack(auth: AuthHarness, kind: str) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        run = await start(alice, pair.duo_id, kind)
        first = run["questionIds"][0]
        await answered(alice, pair.duo_id, run["id"], first, answer_for(kind, 0))
        sealed = await run_of(bob, pair.duo_id, run["id"])
        assert sealed["rounds"] == []
        assert sealed["sealed"] == []
        assert sealed["partnerAnswered"] == [first]
        for index, key in enumerate(run["questionIds"]):
            if index:
                await answered(alice, pair.duo_id, run["id"], key, answer_for(kind, index))
            await answered(bob, pair.duo_id, run["id"], key, answer_for(kind, index + 1))
        done = await run_of(alice, pair.duo_id, run["id"])
    assert done["status"] == "completed"
    assert len(done["rounds"]) == 6
    assert done["moment"] is not None


@pytest.mark.parametrize("kind", [LIKELY, NEVER])
async def test_unplayed_cards_come_first(auth: AuthHarness, kind: str) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        played: set[str] = set()
        for _game in range(2):
            run = await start(alice, pair.duo_id, kind)
            assert not played & set(run["questionIds"])
            played |= set(run["questionIds"])
            for index, key in enumerate(run["questionIds"]):
                await answered(alice, pair.duo_id, run["id"], key, answer_for(kind, index))
                await answered(bob, pair.duo_id, run["id"], key, answer_for(kind, index))
    assert len(played) == 12
