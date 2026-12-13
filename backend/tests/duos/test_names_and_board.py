"""A Duo's name (proposed by one member, accepted by the other), its leaderboard
switches, the weekly leaderboard, and reports about a Duo's name."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.core.errors import AppError
from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun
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


async def _played(
    auth: AuthHarness,
    pair: Pair,
    on: datetime,
    games: int = 1,
    kind: ActivityKind = ActivityKind.TIC_TAC_TOE,
    outcome: dict[str, Any] | None = None,
) -> None:
    """Finished games, written straight to the database (playing each takes a dozen calls)."""
    for _ in range(games):
        auth.db.add(
            ActivityRun(
                match_id=uuid.UUID(pair.duo_id),
                kind=kind,
                status=ActivityRunStatus.COMPLETED,
                started_by_id=pair.a.student.user_id,
                outcome=outcome,
                completed_at=on,
            )
        )
    await auth.db.commit()


async def test_together_points_cap_each_day_and_reward_days_in_a_row(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    start, end = board.week_of(datetime(2026, 12, 9, 6, 30, tzinfo=UTC))
    noon = start + timedelta(hours=12)
    await _played(auth, pair, noon, games=14)
    await _played(auth, pair, noon + timedelta(days=1))
    await _played(auth, pair, noon + timedelta(days=3), games=2)
    await _played(auth, pair, noon + timedelta(days=3), outcome={"ended": True})  # not finished
    await _played(auth, pair, start - timedelta(minutes=1))  # last week
    score = await board._score_of(auth.db, "together", uuid.UUID(pair.duo_id), start, end)
    # 10 (capped) + 1 + 2, and one day that follows a day played.
    assert score == 10 + 1 + 2 + board.STREAK_BONUS


async def test_a_scoring_board_counts_the_best_single_game(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    start, end = board.week_of(datetime(2026, 12, 9, 6, 30, tzinfo=UTC))
    on, duo = start + timedelta(hours=12), uuid.UUID(pair.duo_id)
    a, b = str(pair.a.student.user_id), str(pair.b.student.user_id)
    quiz = ActivityKind.QUIZ_BATTLE
    await _played(auth, pair, on, kind=quiz, outcome={"score": {a: 3, b: 4}})
    await _played(auth, pair, on, kind=quiz, outcome={"score": {a: 1, b: 1}})
    await _played(auth, pair, on, kind=quiz, outcome={"score": 40})  # not a score
    await _played(auth, pair, on, kind=quiz, outcome={"score": {a: 9}})  # one side only
    assert await board._score_of(auth.db, "quiz_battle", duo, start, end) == 7
    swim = ActivityKind.SWIM_TEAM
    await _played(auth, pair, on, kind=swim, outcome={"distance": 1234.9})
    await _played(auth, pair, on, kind=swim, outcome={"distance": "far"})
    assert await board._score_of(auth.db, "swim_team", duo, start, end) == 1234
    assert await board._score_of(auth.db, "word_battle", duo, start, end) == 0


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


async def test_equal_scores_share_a_place_and_a_duo_below_the_top_knows_its_own(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, second, third = [await matched_pair(auth) for _ in range(3)]
    now = datetime.now(UTC)
    for pair, name, games in (
        (first, "Chai Club", 2),
        (second, "Hostel Six", 1),
        (third, "Lab Rats", 1),
    ):
        await _named(auth, pair, name)
        await _played(auth, pair, now, games=games)
    tied = sorted([second.duo_id, third.duo_id])

    async with client_of(auth, third.a) as client:
        seen = await _board(client, third.duo_id)
        assert [(e["duoId"], e["rank"], e["score"]) for e in seen["entries"]] == [
            (first.duo_id, 1, 2),
            (tied[0], 2, 1),
            (tied[1], 2, 1),
        ]
        assert seen["you"] == {"rank": 2, "score": 1, "onBoard": True, "missing": None}

        # Only the top is kept: a Duo below it still learns where it stands.
        await auth.app.state.redis.client.flushdb()
        monkeypatch.setattr(board, "SHOWN", 1)
        monkeypatch.setattr(board, "SPARE", 0)
        below = await _board(client, third.duo_id)
        assert [e["duoId"] for e in below["entries"]] == [first.duo_id]
        assert below["you"] == {"rank": 2, "score": 1, "onBoard": True, "missing": None}


async def test_one_request_ranks_the_campus_while_the_rest_see_the_last_ranking(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    await _named(auth, pair, "Canteen Crew")
    await _played(auth, pair, datetime.now(UTC))
    redis = auth.app.state.redis.client
    async with client_of(auth, pair.a) as client:
        assert (await _board(client, pair.duo_id))["entries"][0]["score"] == 1
        await _played(auth, pair, datetime.now(UTC))
        assert (await _board(client, pair.duo_id))["entries"][0]["score"] == 1  # a minute old

        # This week's (its date is the later one; last week's is kept too).
        fresh = max([key async for key in redis.scan_iter("board:*:together:*:fresh")])
        await redis.delete(fresh)
        ranking = fresh.decode().removesuffix(":fresh") + ":ranking"
        await redis.set(ranking, 1)  # another request is working it out
        assert (await _board(client, pair.duo_id))["entries"][0]["score"] == 1

        await redis.delete(ranking)
        assert (await _board(client, pair.duo_id))["entries"][0]["score"] == 2
        assert await redis.exists(fresh)


async def test_hiding_a_duo_ranks_the_board_again_at_once_and_names_are_never_kept(
    auth: AuthHarness,
) -> None:
    ahead, behind = await matched_pair(auth), await matched_pair(auth)
    now = datetime.now(UTC)
    await _named(auth, ahead, "Fest Kings")
    await _named(auth, behind, "Night Owls")
    await _played(auth, ahead, now, games=3)
    await _played(auth, behind, now)
    async with client_of(auth, behind.a) as client:
        for member in (behind.a, behind.b):
            async with client_of(auth, member) as each:
                await each.put(f"/v1/duos/{behind.duo_id}/board", json={"showName": True})
        seen = await _board(client, behind.duo_id)
        assert [e["rank"] for e in seen["entries"]] == [1, 2]
        assert seen["entries"][1]["people"] is not None

        redis = auth.app.state.redis.client
        kept = b"".join([await redis.get(key) async for key in redis.scan_iter("board:*[0-9]")])
        assert kept
        for word in ("Fest Kings", "Night Owls", *seen["entries"][1]["people"]):
            assert word.encode() not in kept

        async with client_of(auth, ahead.b) as other:
            hidden = await other.put(f"/v1/duos/{ahead.duo_id}/board", json={"hidden": True})
            assert hidden.status_code == 200, hidden.text
        again = await _board(client, behind.duo_id)
        assert [(e["duoId"], e["rank"]) for e in again["entries"]] == [(behind.duo_id, 1)]
        assert again["you"]["rank"] == 1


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


@pytest.mark.parametrize("plan", [None, "crush_plus_monthly"], ids=["free", "paid"])
@pytest.mark.parametrize(
    ("name", "title"),
    [
        ("98765 43210", "Phone numbers can't go in a Duo name."),
        ("insta rahul99", "Other apps can't go in a Duo name."),
    ],
)
async def test_a_name_cant_carry_contact_details_on_any_plan(
    auth: AuthHarness, plan: str | None, name: str, title: str
) -> None:
    """The weekly board shows a name to the whole campus, so every plan is read."""
    pair = await matched_pair(auth, plan=plan)
    async with client_of(auth, pair.a) as a:
        refused = await a.put(f"/v1/duos/{pair.duo_id}/name", json={"name": name})
    assert refused.status_code == 422, refused.text
    assert refused.json()["code"] == "contact_details_refused"
    assert (refused.json()["title"], refused.json()["detail"]) == (
        title,
        "Pick a name without them.",
    )
