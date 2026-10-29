"""Editing a message, taking it back, hiding it, and the two ticks."""

from __future__ import annotations

import uuid
from typing import Any

from tests.auth.conftest import AuthHarness
from tests.chat.conftest import page, send, sent
from tests.duos.conftest import Pair, as_member, matched_pair


async def _say(auth: AuthHarness, pair: Pair, text: str) -> dict[str, Any]:
    return await sent(auth.client, pair.duo_id, text)


async def test_the_sender_can_change_the_words(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Meet at 6")

    edited = await auth.client.patch(
        f"/v1/duos/{pair.duo_id}/messages/{message['id']}", json={"text": "Meet at 7"}
    )
    assert edited.status_code == 200, edited.text
    body = edited.json()
    assert body["text"] == "Meet at 7"
    assert body["editedAt"] is not None

    # The other person sees the new words, marked as edited.
    as_member(auth, pair.b)
    theirs = (await page(auth.client, pair.duo_id))["items"][-1]
    assert theirs["text"] == "Meet at 7"
    assert theirs["editedAt"] is not None


async def test_only_the_sender_may_edit_or_delete(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Mine to change")

    as_member(auth, pair.b)
    edited = await auth.client.patch(
        f"/v1/duos/{pair.duo_id}/messages/{message['id']}", json={"text": "Not yours"}
    )
    assert edited.status_code == 403
    assert edited.json()["code"] == "not_your_message"

    removed = await auth.client.delete(f"/v1/duos/{pair.duo_id}/messages/{message['id']}")
    assert removed.status_code == 403


async def test_delete_for_everyone_leaves_a_trace_without_the_words(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Something regrettable")

    removed = await auth.client.delete(f"/v1/duos/{pair.duo_id}/messages/{message['id']}")
    assert removed.status_code == 200, removed.text
    assert removed.json()["deleted"] is True
    assert removed.json()["text"] == ""

    # Both sides see that something was removed, and neither sees the words —
    # not even the sender.
    for member in (pair.a, pair.b):
        as_member(auth, member)
        shown = (await page(auth.client, pair.duo_id))["items"][-1]
        assert shown["id"] == message["id"]
        assert shown["deleted"] is True
        assert shown["text"] == ""

    # And it cannot be edited back into existence.
    as_member(auth, pair.a)
    again = await auth.client.patch(
        f"/v1/duos/{pair.duo_id}/messages/{message['id']}", json={"text": "Actually…"}
    )
    assert again.status_code == 410


async def test_delete_for_me_leaves_the_other_person_untouched(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Only I will lose this")

    hidden = await auth.client.delete(f"/v1/duos/{pair.duo_id}/messages/{message['id']}/for-me")
    assert hidden.status_code == 204
    assert [m["id"] for m in (await page(auth.client, pair.duo_id))["items"]] == []

    as_member(auth, pair.b)
    theirs = (await page(auth.client, pair.duo_id))["items"]
    assert [m["text"] for m in theirs] == ["Only I will lose this"]


async def test_either_side_can_hide_a_message_they_received(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "You can hide this")

    as_member(auth, pair.b)
    hidden = await auth.client.delete(f"/v1/duos/{pair.duo_id}/messages/{message['id']}/for-me")
    assert hidden.status_code == 204
    assert (await page(auth.client, pair.duo_id))["items"] == []

    as_member(auth, pair.a)
    assert len((await page(auth.client, pair.duo_id))["items"]) == 1


async def test_one_tick_until_their_device_has_it_then_two(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Did this arrive?")
    first = await page(auth.client, pair.duo_id)
    # One tick: the server has it, their device has not said it does.
    assert first["partnerDeliveredUpTo"] == 0

    as_member(auth, pair.b)
    delivered = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/messages/delivered", json={"upToSeq": message["seq"]}
    )
    assert delivered.status_code == 200, delivered.text
    assert delivered.json()["upToSeq"] == message["seq"]

    as_member(auth, pair.a)
    second = await page(auth.client, pair.duo_id)
    assert second["partnerDeliveredUpTo"] == message["seq"]
    # Delivered is not read: the sender must not be told they saw it.
    assert second["partnerReadUpTo"] == 0
    assert second["partnerReadAt"] is None


async def test_delivery_only_moves_forward(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    await _say(auth, pair, "One")
    second = await _say(auth, pair, "Two")

    as_member(auth, pair.b)
    await auth.client.post(
        f"/v1/duos/{pair.duo_id}/messages/delivered", json={"upToSeq": second["seq"]}
    )
    back = await auth.client.post(f"/v1/duos/{pair.duo_id}/messages/delivered", json={"upToSeq": 1})
    assert back.json()["upToSeq"] == second["seq"]


async def test_reading_records_when_so_the_app_can_say_seen_at(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Seen yet?")

    as_member(auth, pair.b)
    read = await auth.client.post(
        f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": message["seq"]}
    )
    assert read.status_code == 200

    as_member(auth, pair.a)
    shown = await page(auth.client, pair.duo_id)
    assert shown["partnerReadUpTo"] == message["seq"]
    assert shown["partnerReadAt"] is not None


async def test_a_message_that_was_never_sent_cannot_be_edited(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    missing = await auth.client.patch(
        f"/v1/duos/{pair.duo_id}/messages/{uuid.uuid4()}", json={"text": "Hello"}
    )
    assert missing.status_code == 404


async def test_an_edit_with_nothing_in_it_is_refused(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    message = await _say(auth, pair, "Say something")
    empty = await auth.client.patch(
        f"/v1/duos/{pair.duo_id}/messages/{message['id']}", json={"text": "   "}
    )
    assert empty.status_code == 422
    assert empty.json()["code"] == "message_empty"
    # Unchanged.
    assert (await send(auth.client, pair.duo_id, "still here")).status_code == 201
