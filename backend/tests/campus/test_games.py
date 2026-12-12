"""Campus games: asking, answering, playing This or That, and leaving no trace."""

from __future__ import annotations

from typing import Any

from redis.asyncio import Redis
from sqlalchemy import func, select

from app.db.enums import ActivityKind
from app.db.models import ActivityRun
from app.modules.activities.content import CONTENT
from app.modules.campus.games import GAME_SECONDS, INVITE_SECONDS, QUESTIONS, ROUNDS
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import Student, act_as, make_student, post_photo
from tests.conftest import TEST_REDIS_URL


async def _two(auth: AuthHarness) -> tuple[Student, Student, dict[str, Any]]:
    """An author with a post, and a player who sees it (signed in as the player)."""
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    player = await make_student(auth, name="Meera Joshi")
    return author, player, post


async def _invite(auth: AuthHarness, post_id: str, expect: int = 201) -> dict[str, Any]:
    response = await auth.client.post("/v1/campus/games/invites", json={"postId": post_id})
    assert response.status_code == expect, response.text
    body: dict[str, Any] = response.json()
    return body


async def _pick(auth: AuthHarness, game_id: str, round_: int, choice: int) -> dict[str, Any]:
    response = await auth.client.post(
        f"/v1/campus/games/{game_id}/picks", json={"round": round_, "choice": choice}
    )
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def _started(auth: AuthHarness) -> tuple[Student, Student, dict[str, Any]]:
    """A game the author accepted (signed in as the author)."""
    author, player, post = await _two(auth)
    sent = await _invite(auth, post["id"])
    act_as(auth, author)
    accepted = await auth.client.post(f"/v1/campus/games/invites/{sent['id']}/accept")
    assert accepted.status_code == 200, accepted.text
    return author, player, accepted.json()


async def test_an_invite_names_the_author_and_lasts_a_minute(auth: AuthHarness) -> None:
    _, _, post = await _two(auth)
    sent = await _invite(auth, post["id"])
    assert sent["to"]["name"] == "Ishaan Rao"
    redis = Redis.from_url(TEST_REDIS_URL)
    try:
        ttl = await redis.ttl(f"campus:invite:{sent['id']}")
    finally:
        await redis.aclose()
    assert 0 < ttl <= INVITE_SECONDS
    # One open invitation per pair.
    pending = await _invite(auth, post["id"], expect=409)
    assert pending["code"] == "invite_pending"


async def test_no_playing_yourself(auth: AuthHarness) -> None:
    await make_student(auth)
    post = await post_photo(auth)
    refused = await _invite(auth, post["id"], expect=422)
    assert refused["code"] == "cannot_play_yourself"


async def test_only_the_author_answers_and_only_once(auth: AuthHarness) -> None:
    author, _, post = await _two(auth)
    sent = await _invite(auth, post["id"])
    # The inviter can't accept their own invitation.
    assert (
        await auth.client.post(f"/v1/campus/games/invites/{sent['id']}/accept")
    ).status_code == 410
    act_as(auth, author)
    first = await auth.client.post(f"/v1/campus/games/invites/{sent['id']}/accept")
    assert first.status_code == 200
    assert first.json()["partner"]["name"] == "Meera Joshi"
    again = await auth.client.post(f"/v1/campus/games/invites/{sent['id']}/accept")
    assert again.status_code == 410


async def test_declining_sets_a_cooldown(auth: AuthHarness) -> None:
    author, player, post = await _two(auth)
    sent = await _invite(auth, post["id"])
    act_as(auth, author)
    declined = await auth.client.post(f"/v1/campus/games/invites/{sent['id']}/decline")
    assert declined.status_code == 204
    act_as(auth, player)
    again = await _invite(auth, post["id"], expect=409)
    assert again["code"] == "invite_cooldown"


async def test_a_withdrawn_invite_cannot_be_accepted(auth: AuthHarness) -> None:
    author, player, post = await _two(auth)
    sent = await _invite(auth, post["id"])
    assert (await auth.client.delete(f"/v1/campus/games/invites/{sent['id']}")).status_code == 204
    act_as(auth, author)
    assert (
        await auth.client.post(f"/v1/campus/games/invites/{sent['id']}/accept")
    ).status_code == 410
    # And it frees the pair for a new one.
    act_as(auth, player)
    await _invite(auth, post["id"])


async def test_a_blocked_author_cannot_be_asked(auth: AuthHarness) -> None:
    author, player, post = await _two(auth)
    act_as(auth, author)
    assert (
        await auth.client.post("/v1/blocks", json={"profileId": player.public_id})
    ).status_code == 204
    act_as(auth, player)
    await _invite(auth, post["id"], expect=404)


async def test_picks_stay_hidden_until_both_are_in(auth: AuthHarness) -> None:
    _, player, game = await _started(auth)
    assert game["status"] == "playing"
    assert game["round"] == 0
    assert len(game["questionIds"]) == ROUNDS
    assert set(game["questionIds"]) <= set(QUESTIONS)
    # Tiebreakers close a Duo's hand; a Campus game never deals one.
    tiebreakers = {c.id for c in CONTENT.choice_cards[ActivityKind.THIS_OR_THAT] if c.tiebreak}
    assert tiebreakers
    assert not tiebreakers & set(QUESTIONS)

    mine = await _pick(auth, game["id"], 0, 1)
    assert mine["myPick"] == 1
    assert mine["results"] == []
    # A pick is final: picking again changes nothing.
    assert (await _pick(auth, game["id"], 0, 0))["myPick"] == 1
    # The next round isn't open until this one is revealed.
    early = await auth.client.post(
        f"/v1/campus/games/{game['id']}/picks", json={"round": 1, "choice": 0}
    )
    assert early.status_code == 409

    act_as(auth, player)
    seen = (await auth.client.get(f"/v1/campus/games/{game['id']}")).json()
    assert seen["theyPicked"] is True
    assert seen["myPick"] is None
    assert seen["results"] == []  # their pick isn't shown before mine

    revealed = await _pick(auth, game["id"], 0, 0)
    assert revealed["round"] == 1
    assert revealed["results"] == [{"questionId": game["questionIds"][0], "mine": 0, "theirs": 1}]


async def test_a_full_game_finishes_and_frees_both(auth: AuthHarness) -> None:
    author, player, game = await _started(auth)
    for round_ in range(ROUNDS):
        act_as(auth, author)
        await _pick(auth, game["id"], round_, round_ % 2)
        act_as(auth, player)
        last = await _pick(auth, game["id"], round_, 0)
    assert last["status"] == "finished"
    assert len(last["results"]) == ROUNDS
    late = await auth.client.post(
        f"/v1/campus/games/{game['id']}/picks", json={"round": 0, "choice": 1}
    )
    assert late.status_code == 409

    redis = Redis.from_url(TEST_REDIS_URL)
    try:
        assert await redis.exists(f"campus:busy:{author.user_id}") == 0
        assert await redis.exists(f"campus:busy:{player.user_id}") == 0
        assert 0 < await redis.ttl(f"campus:game:{game['id']}") < GAME_SECONDS
    finally:
        await redis.aclose()
    # Nothing about it was written to the database.
    runs = await auth.db.scalar(select(func.count()).select_from(ActivityRun))
    assert runs == 0


async def test_leaving_ends_it_for_both(auth: AuthHarness) -> None:
    _, player, game = await _started(auth)
    assert (await auth.client.post(f"/v1/campus/games/{game['id']}/leave")).status_code == 204
    me = (await auth.client.get(f"/v1/campus/games/{game['id']}")).json()
    assert me["status"] == "left"
    assert me["leftBy"] == "me"
    act_as(auth, player)
    them = (await auth.client.get(f"/v1/campus/games/{game['id']}")).json()
    assert them["leftBy"] == "them"
    after = await auth.client.post(
        f"/v1/campus/games/{game['id']}/picks", json={"round": 0, "choice": 0}
    )
    assert after.status_code == 409


async def test_a_student_can_find_the_game_they_are_still_in(auth: AuthHarness) -> None:
    """Closing the app doesn't end a game. Both players can find their way back,
    and once it's over neither is told they're in it."""
    author, player, game = await _started(auth)

    for student in (author, player):
        act_as(auth, student)
        found = await auth.client.get("/v1/campus/games/current")
        assert found.status_code == 200, found.text
        assert found.json() == {"gameId": game["id"]}

    left = await auth.client.post(f"/v1/campus/games/{game['id']}/leave")
    assert left.status_code == 204, left.text
    for student in (author, player):
        act_as(auth, student)
        found = await auth.client.get("/v1/campus/games/current")
        assert found.json() == {"gameId": None}


async def test_one_game_at_a_time(auth: AuthHarness) -> None:
    author, _, _ = await _started(auth)
    # The author is playing, so nobody can ask them to another game.
    third = await make_student(auth)
    act_as(auth, author)
    another = await post_photo(auth)
    act_as(auth, third)
    busy = await _invite(auth, another["id"], expect=409)
    assert busy["code"] == "partner_busy"


async def test_a_stranger_cannot_see_the_game(auth: AuthHarness) -> None:
    _, _, game = await _started(auth)
    await make_student(auth)
    assert (await auth.client.get(f"/v1/campus/games/{game['id']}")).status_code == 404
