"""A Duo's name (proposed by one member, accepted by the other), its leaderboard
switches, the weekly leaderboard, and reports about a Duo's name."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.core.errors import AppError
from app.modules.duos import board, names
from tests.activities.conftest import answered, move, start
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.discovery.conftest import act_as
from tests.duos.conftest import Pair, matched_pair, new_member

pytestmark = pytest.mark.integration


def test_a_name_is_tidied_and_folded_for_comparing() -> None:
    assert names.clean_name("  Night   Owls ") == ("Night Owls", "night owls")
    assert names.clean_name("Café Crew")[1] == "cafe crew"
    for bad, reason in (("ab", "length"), ("x" * 25, "length"), ("no_way", "characters")):
        with pytest.raises(AppError) as refused:
            names.clean_name(bad)
        assert refused.value.fields == {"name": reason}


@pytest.mark.parametrize("name", ["F.u.c.k Off", "Sh1t Show", "chutiya gang", "big ass duo"])
def test_offensive_names_are_refused_however_spelled(name: str) -> None:
    assert names.offensive(name)


@pytest.mark.parametrize("name", ["Class Act", "Essex Pair", "Grapes", "Hello Kitty"])
def test_ordinary_words_that_hide_a_bad_one_are_fine(name: str) -> None:
    assert not names.offensive(name)


def test_the_week_starts_monday_midnight_india_time() -> None:
    sunday_night = datetime(2026, 12, 13, 18, 29, tzinfo=UTC)  # 23:59 Sunday in India
    start, end = board.week_of(sunday_night)
    assert start == datetime(2026, 12, 6, 18, 30, tzinfo=UTC)
    assert end - start == timedelta(days=7)
    assert board.week_of(sunday_night + timedelta(minutes=1))[0] == end


def test_together_points_cap_each_day_and_reward_days_in_a_row() -> None:
    monday = datetime(2026, 12, 7).date()
    days = {"duo": {monday: 14, monday + timedelta(days=1): 1, monday + timedelta(days=3): 2}}
    # 10 (capped) + 1 + 2, and one day that follows a day played.
    assert board._together(days) == {"duo": 10 + 1 + 2 + board.STREAK_BONUS}


async def _named(auth: AuthHarness, pair: Pair, name: str) -> None:
    async with client_of(auth, pair.a) as a, client_of(auth, pair.b) as b:
        proposed = await a.put(f"/v1/duos/{pair.duo_id}/name", json={"name": name})
        assert proposed.status_code == 200, proposed.text
        accepted = await b.post(f"/v1/duos/{pair.duo_id}/name/accept")
        assert accepted.status_code == 200, accepted.text


async def _ttt_game(auth: AuthHarness, pair: Pair) -> None:
    async with client_of(auth, pair.a) as a, client_of(auth, pair.b) as b:
        run = await start(a, pair.duo_id, "tic_tac_toe")
        for n, (client, cell) in enumerate([(a, 0), (b, 3), (a, 1), (b, 4), (a, 2)], start=1):
            await answered(client, pair.duo_id, run["id"], f"m{n}", move(cell))


async def _board(client: httpx.AsyncClient, duo_id: str, kind: str = "together") -> dict[str, Any]:
    response = await client.get(f"/v1/duos/{duo_id}/board", params={"board": kind})
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def test_a_name_is_the_duos_only_once_the_other_accepts(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    url = f"/v1/duos/{pair.duo_id}"
    async with client_of(auth, pair.a) as a, client_of(auth, pair.b) as b:
        proposed = (await a.put(f"{url}/name", json={"name": "Night Owls"})).json()
        assert proposed["name"] is None
        assert proposed["proposal"]["by"] == "me"
        theirs = (await b.get(url)).json()["name"]
        assert theirs["proposal"]["name"] == "Night Owls"
        assert theirs["proposal"]["by"] == "them"
        assert (await a.post(f"{url}/name/accept")).status_code == 409  # not your own
        accepted = (await b.post(f"{url}/name/accept")).json()
        assert accepted["name"] == "Night Owls"
        assert accepted["proposal"] is None

        # A counter-proposal replaces the waiting one; declining clears it.
        await a.put(f"{url}/name", json={"name": "Day Owls"})
        await b.put(f"{url}/name", json={"name": "Owls Forever"})
        assert (await a.get(url)).json()["name"]["proposal"] == {
            "name": "Owls Forever",
            "by": "them",
            "at": (await a.get(url)).json()["name"]["proposal"]["at"],
        }
        declined = (await a.post(f"{url}/name/decline")).json()
        assert declined["name"] == "Night Owls"
        assert declined["proposal"] is None
        assert (await a.post(f"{url}/name/decline")).status_code == 404


async def test_a_name_is_unique_on_the_campus_until_its_duo_ends(auth: AuthHarness) -> None:
    first, second = await matched_pair(auth), await matched_pair(auth)
    await _named(auth, first, "Chai Club")
    async with client_of(auth, second.a) as a:
        taken = await a.put(f"/v1/duos/{second.duo_id}/name", json={"name": "chai  CLUB"})
        assert taken.status_code == 409
        assert taken.json()["code"] == "name_taken"
    async with client_of(auth, first.a) as a:
        assert (await a.post(f"/v1/matches/{first.duo_id}/unmatch")).status_code == 204
    async with client_of(auth, second.a) as a:
        freed = await a.put(f"/v1/duos/{second.duo_id}/name", json={"name": "Chai Club"})
        assert freed.status_code == 200, freed.text


async def test_the_board_shows_named_duos_and_names_only_when_both_agree(
    auth: AuthHarness,
) -> None:
    named, unnamed = await matched_pair(auth), await matched_pair(auth)
    await _named(auth, named, "Pixel Pair")
    await _ttt_game(auth, named)
    await _ttt_game(auth, unnamed)

    async with client_of(auth, named.a) as a, client_of(auth, named.b) as b:
        seen = await _board(a, named.duo_id)
        assert [e["name"] for e in seen["entries"]] == ["Pixel Pair"]
        assert seen["entries"][0]["people"] is None
        assert seen["entries"][0]["you"] is True
        assert seen["you"] == {"rank": 1, "score": 1, "onBoard": True, "missing": None}

        await a.put(f"/v1/duos/{named.duo_id}/board", json={"showName": True})
        assert (await _board(a, named.duo_id))["entries"][0]["people"] is None
        await b.put(f"/v1/duos/{named.duo_id}/board", json={"showName": True})
        assert len((await _board(a, named.duo_id))["entries"][0]["people"]) == 2

        hidden = await b.put(f"/v1/duos/{named.duo_id}/board", json={"hidden": True})
        assert hidden.json()["board"]["hiddenMine"] is True
        off = await _board(a, named.duo_id)
        assert off["entries"] == []
        assert off["you"]["onBoard"] is False
        assert off["you"]["missing"] == "hidden"
        assert off["you"]["score"] == 1

    async with client_of(auth, unnamed.a) as a:
        mine = await _board(a, unnamed.duo_id)
        assert mine["you"]["missing"] == "name"
        assert mine["you"]["score"] == 1


async def test_three_reports_take_a_duo_name_down(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    await _named(auth, pair, "Odd Name")
    for _ in range(names.REPORTS_TO_REMOVE):
        reporter = await new_member(auth)
        act_as(auth, reporter.student)
        sent = await auth.client.post(
            "/v1/reports",
            json={"subjectType": "duo_name", "subjectId": pair.duo_id, "reason": "inappropriate"},
        )
        assert sent.status_code == 204, sent.text
    async with client_of(auth, pair.a) as a:
        assert (await a.get(f"/v1/duos/{pair.duo_id}")).json()["name"]["name"] is None


@pytest.mark.parametrize(
    ("name", "title"),
    [
        ("98765 43210", "Phone numbers can't go in a Duo name on Free."),
        ("insta rahul99", "Other apps can't go in a Duo name on Free."),
    ],
)
async def test_a_free_members_name_cant_carry_contact_details(
    auth: AuthHarness, name: str, title: str
) -> None:
    """A proposal reaches the other member, the way a message does."""
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as a:
        refused = await a.put(f"/v1/duos/{pair.duo_id}/name", json={"name": name})
    assert refused.status_code == 422, refused.text
    assert refused.json()["code"] == "contact_details_refused"
    assert (refused.json()["title"], refused.json()["detail"]) == (
        title,
        "Pick a name without them.",
    )


async def test_a_paid_members_name_is_not_read(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)  # Crush+, the harness default
    async with client_of(auth, pair.a) as a:
        proposed = await a.put(f"/v1/duos/{pair.duo_id}/name", json={"name": "98765 43210"})
    assert proposed.status_code == 200, proposed.text
