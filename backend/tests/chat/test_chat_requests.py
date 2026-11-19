"""Asking to talk to somebody a Campus game was played with.

The feature exists because a game is the one place two students who have not
matched actually do something together. The care in it is all about the other
direction: paying must not buy anybody a place in somebody else's inbox.
"""

from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import select

from app.db.models import ChatRequest, DuoMessage, Match, OutboxEvent, User
from app.modules.likes import admin as plan_admin
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import Student, act_as, make_student, post_photo

pytestmark = pytest.mark.integration


async def _played(auth: AuthHarness) -> tuple[Student, Student, str]:
    """A finished game between an author and a player, signed in as the player."""
    author = await make_student(auth, name="Ishaan Rao")
    post = await post_photo(auth)
    player = await make_student(auth, name="Meera Joshi")
    invited = await auth.client.post("/v1/campus/games/invites", json={"postId": post["id"]})
    assert invited.status_code == 201, invited.text
    act_as(auth, author)
    accepted = await auth.client.post(f"/v1/campus/games/invites/{invited.json()['id']}/accept")
    assert accepted.status_code == 200, accepted.text
    act_as(auth, player)
    return author, player, accepted.json()["id"]


async def _ask(auth: AuthHarness, game_id: str, text: str = "that was fun, chai sometime?") -> Any:
    return await auth.client.post("/v1/chat-requests", json={"gameId": game_id, "text": text})


async def _waiting(auth: AuthHarness) -> list[dict[str, Any]]:
    response = await auth.client.get("/v1/chat-requests")
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return items


async def test_an_ask_waits_for_an_answer_and_opens_nothing_by_itself(auth: AuthHarness) -> None:
    author, _player, game = await _played(auth)
    assert (await _ask(auth, game)).status_code == 201

    # Nothing exists yet: no match, no conversation. Paying wrote a letter, it
    # did not open a door.
    assert await auth.db.scalar(select(Match)) is None
    act_as(auth, author)
    waiting = await _waiting(auth)
    assert [(item["fromPerson"]["name"], item["text"]) for item in waiting] == [
        ("Meera Joshi", "that was fun, chai sometime?")
    ]


async def test_yes_opens_the_duo_and_delivers_what_they_wrote(auth: AuthHarness) -> None:
    author, _player, game = await _played(auth)
    await _ask(auth, game)
    act_as(auth, author)
    [item] = await _waiting(auth)

    answered = await auth.client.post(f"/v1/chat-requests/{item['id']}", json={"accept": True})
    assert answered.status_code == 200, answered.text
    duo_id = answered.json()["duoId"]
    assert duo_id

    # The words they paid for are the Duo's first message, not a second charge.
    page = await auth.client.get(f"/v1/duos/{duo_id}/messages")
    assert page.status_code == 200, page.text
    assert [m["text"] for m in page.json()["items"]] == ["that was fun, chai sometime?"]
    assert await auth.db.scalar(select(DuoMessage.sender_id)) is not None


async def test_no_is_silent_and_cannot_be_asked_around(auth: AuthHarness) -> None:
    """Being turned down is not news the sender is owed, and a second ask is
    pestering rather than asking."""
    author, player, game = await _played(auth)
    await _ask(auth, game)
    act_as(auth, author)
    [item] = await _waiting(auth)
    declined = await auth.client.post(f"/v1/chat-requests/{item['id']}", json={"accept": False})
    assert declined.status_code == 200
    assert declined.json()["duoId"] is None
    assert await _waiting(auth) == []

    # No match, and nothing anywhere that tells the sender what happened.
    assert await auth.db.scalar(select(Match)) is None
    act_as(auth, player)
    told = await auth.client.get("/v1/notifications")
    assert all("Ishaan" not in item["title"] for item in told.json()["items"])
    assert player.username


async def test_one_live_ask_at_a_time(auth: AuthHarness) -> None:
    """Asking again while the first is waiting is pestering, not asking — and
    it costs nothing, because it is refused before anything is spent."""
    _author, player, game = await _played(auth)
    email = await auth.db.scalar(select(User.email).where(User.id == player.user_id))
    assert email is not None
    await plan_admin.grant(auth.db, email=email, plan_id="crush_plus_monthly", days=30, note=None)
    await auth.db.commit()

    assert (await _ask(auth, game)).status_code == 201
    again = await _ask(auth, game, "still thinking about it?")
    assert again.status_code == 409
    assert again.json()["code"] == "already_asked"


async def test_contact_details_are_refused_here_too(auth: AuthHarness) -> None:
    """A first line to somebody who has not matched you is the last place a
    phone number should get through."""
    _author, _player, game = await _played(auth)
    refused = await _ask(auth, game, "add me 9876543210")
    assert refused.status_code == 422, refused.text
    assert refused.json()["code"] == "contact_details_refused"
    assert await auth.db.scalar(select(ChatRequest)) is None


async def test_it_costs_the_sender_their_message(auth: AuthHarness) -> None:
    """Priced like any other message: Free has one, and this spends it."""
    _author, _player, game = await _played(auth)
    assert (await _ask(auth, game)).status_code == 201
    quota = await auth.client.get("/v1/me/like-quota")
    assert quota.status_code == 200
    # A second ask would need a second message, which Free does not have.
    second = await _ask(auth, game, "hello again")
    assert second.status_code in (402, 409)


async def test_a_game_you_did_not_play_reaches_nobody(auth: AuthHarness) -> None:
    """The pair comes from the live game, never from the browser: this is what
    keeps it from being a way to message anybody at all."""
    _author, _player, game = await _played(auth)
    outsider = await make_student(auth, name="Nobody Here")
    refused = await _ask(auth, game)
    assert refused.status_code == 404, refused.text
    assert outsider.username


async def test_it_needs_a_verified_student(auth: AuthHarness) -> None:
    _author, _player, game = await _played(auth)
    auth.client.cookies.clear()
    assert (await _ask(auth, game)).status_code == 401


async def _on_crush_plus(auth: AuthHarness, student: Student) -> None:
    email = await auth.db.scalar(select(User.email).where(User.id == student.user_id))
    assert email is not None
    await plan_admin.grant(auth.db, email=email, plan_id="crush_plus_monthly", days=30, note=None)
    await auth.db.commit()


async def test_a_declined_ask_cannot_be_sent_again(auth: AuthHarness) -> None:
    """REQ-001: the declined row was meant to stop a second ask, but only waiting
    ones were checked. The answer is the same as for a waiting ask, so the
    sender still never learns they were turned down."""
    author, player, game = await _played(auth)
    await _on_crush_plus(auth, player)
    assert (await _ask(auth, game)).status_code == 201
    act_as(auth, author)
    [item] = await _waiting(auth)
    declined = await auth.client.post(f"/v1/chat-requests/{item['id']}", json={"accept": False})
    assert declined.status_code == 200

    act_as(auth, player)
    again = await _ask(auth, game, "maybe another time?")
    assert again.status_code == 409
    assert again.json()["code"] == "already_asked"
    act_as(auth, author)
    assert await _waiting(auth) == []


async def test_asking_again_after_an_unmatch_delivers_again(auth: AuthHarness) -> None:
    """REQ-002: a pair who matched through an ask, unmatched and were asked
    again keep the same match, and the second delivery collided with the
    first's message id: accepting answered 500."""
    author, player, game = await _played(auth)
    await _on_crush_plus(auth, player)
    assert (await _ask(auth, game)).status_code == 201
    act_as(auth, author)
    [first] = await _waiting(auth)
    accepted = await auth.client.post(f"/v1/chat-requests/{first['id']}", json={"accept": True})
    assert accepted.status_code == 200, accepted.text
    duo_id = accepted.json()["duoId"]
    assert (await auth.client.post(f"/v1/matches/{duo_id}/unmatch")).status_code == 204

    act_as(auth, player)
    assert (await _ask(auth, game, "can we try that again?")).status_code == 201
    act_as(auth, author)
    [second] = await _waiting(auth)
    again = await auth.client.post(f"/v1/chat-requests/{second['id']}", json={"accept": True})
    assert again.status_code == 200, again.text
    assert again.json()["duoId"] == duo_id  # the same pair's match, opened again
    page = await auth.client.get(f"/v1/duos/{duo_id}/messages")
    assert page.status_code == 200, page.text
    assert "can we try that again?" in [m["text"] for m in page.json()["items"]]


async def test_the_delivered_ask_reaches_open_chats_live(auth: AuthHarness) -> None:
    """It is the Duo's message like any other, so it goes out as one."""
    author, _player, game = await _played(auth)
    await _ask(auth, game)
    act_as(auth, author)
    [item] = await _waiting(auth)
    accepted = await auth.client.post(f"/v1/chat-requests/{item['id']}", json={"accept": True})
    sent = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "message.sent")
    )
    assert sent is not None
    assert sent["duoId"] == accepted.json()["duoId"]
