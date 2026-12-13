"""The conversation inside a Duo (MS1 to MS4)."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import select, update

from app.db.enums import ModerationActionKind, ReportSubject
from app.db.models import DuoMessage, ModerationCase, OutboxEvent
from app.infra.storage import ObjectStorage
from app.modules.moderation.actions import Operator, act_on_case
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of, page, send, sent, texts
from tests.duos.conftest import as_member, like, matched_pair, new_member

OPERATOR = Operator(label="test operator")


async def test_messages_arrive_in_order_as_each_side_sees_them(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        first = await sent(alice, pair.duo_id, "  Hey! Chai later?  ")
        assert first["text"] == "Hey! Chai later?"  # trimmed
        assert first["seq"] == 1
        assert first["from"] == "me"
        assert first["clientMessageId"] is not None
        await sent(bob, pair.duo_id, "Yes! 5pm?")
        seen_by_bob = (await page(bob, pair.duo_id))["items"]
        assert [(m["seq"], m["from"], m["text"]) for m in seen_by_bob] == [
            (1, "them", "Hey! Chai later?"),
            (2, "me", "Yes! 5pm?"),
        ]
        assert seen_by_bob[0]["clientMessageId"] is None  # only the sender's own


async def test_a_retry_never_duplicates_a_message(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        client_id = uuid.uuid4().hex
        first = await send(alice, pair.duo_id, "Only once", client_id)
        again = await send(alice, pair.duo_id, "Only once", client_id)
        assert first.status_code == 201
        assert again.status_code == 200  # the first message, again
        assert again.json()["id"] == first.json()["id"]
        other = await send(alice, pair.duo_id, "Something else", client_id)
        assert other.status_code == 422
        assert other.json()["code"] == "client_message_id_reused"
        assert await texts(alice, pair.duo_id) == ["Only once"]


async def test_sends_at_the_same_moment_get_distinct_ordered_seqs(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        replies = await asyncio.gather(
            *(sent(alice, pair.duo_id, f"a{n}") for n in range(8)),
            *(sent(bob, pair.duo_id, f"b{n}") for n in range(8)),
        )
        assert sorted(reply["seq"] for reply in replies) == list(range(1, 17))
        listed = (await page(alice, pair.duo_id))["items"]
        assert [m["seq"] for m in listed] == list(range(1, 17))


async def test_text_is_checked(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        for text, code in (
            ("   ", "message_empty"),
            ("x" * 501, "message_too_long"),
            ("hi\x00there", "message_invalid"),
        ):
            response = await send(alice, pair.duo_id, text)
            assert response.status_code == 422
            assert response.json()["code"] == code
        assert (await send(alice, pair.duo_id, "x" * 500)).status_code == 201
        assert (await send(alice, pair.duo_id, "two\nlines")).status_code == 201
        bad_id = await alice.post(
            f"/v1/duos/{pair.duo_id}/messages", json={"clientMessageId": "a b", "text": "hi"}
        )
        assert bad_id.status_code == 422


async def test_messages_are_encrypted_at_rest(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        await sent(alice, pair.duo_id, "a secret about the hostel")
    stored = await auth.db.scalar(select(DuoMessage))
    assert stored is not None
    assert b"secret" not in stored.body
    assert b"hostel" not in stored.body


async def test_pages_go_back_and_forward(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        for n in range(1, 6):
            await sent(alice, pair.duo_id, f"m{n}")
        newest = await page(alice, pair.duo_id, limit=2)
        assert [m["text"] for m in newest["items"]] == ["m4", "m5"]
        assert newest["hasOlder"] is True
        older = await page(alice, pair.duo_id, before=4, limit=2)
        assert [m["text"] for m in older["items"]] == ["m2", "m3"]
        assert older["hasOlder"] is True
        missed = await page(alice, pair.duo_id, after=3)
        assert [m["text"] for m in missed["items"]] == ["m4", "m5"]


async def test_reading_and_receipts_go_both_ways_or_not_at_all(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        for n in range(3):
            await sent(alice, pair.duo_id, f"m{n}")
        matches = (await bob.get("/v1/matches")).json()["items"]
        conversation = matches[0]["conversation"]
        assert conversation["unread"] == 3
        assert conversation["lastSeq"] == 3
        assert conversation["last"] == {**conversation["last"], "from": "them", "text": "m2"}

        read = await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 2})
        assert read.json() == {"upToSeq": 2}
        back = await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 1})
        assert back.json() == {"upToSeq": 2}  # never backwards
        beyond = await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 99})
        assert beyond.json() == {"upToSeq": 3}  # not past the last message
        assert (await page(alice, pair.duo_id))["partnerReadUpTo"] == 3
        assert (await bob.get("/v1/matches")).json()["items"][0]["conversation"]["unread"] == 0

        # Alice turns receipts off: neither of them sees the other's any more.
        # The settings payload carries the rest of a student's preferences too
        # (appearance, incognito, notifications), so this reads the one field.
        turned = await alice.patch("/v1/me/settings", json={"readReceipts": False})
        assert turned.json()["readReceipts"] is False
        assert (await page(alice, pair.duo_id))["partnerReadUpTo"] is None
        assert (await page(bob, pair.duo_id))["partnerReadUpTo"] is None
        assert (await bob.get("/v1/me/settings")).json()["readReceipts"] is True


async def test_one_reaction_per_person_per_message(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        message = await sent(alice, pair.duo_id, "Look at this sunset")
        url = f"/v1/duos/{pair.duo_id}/messages/{message['id']}/reaction"
        assert (await bob.put(url, json={"emoji": "❤️"})).status_code == 200
        replaced = await bob.put(url, json={"emoji": "😂"})
        assert replaced.json()["reactions"] == [{"emoji": "😂", "from": "me"}]
        seen = (await page(alice, pair.duo_id))["items"][0]["reactions"]
        assert seen == [{"emoji": "😂", "from": "them"}]
        cleared = await bob.put(url, json={"emoji": None})
        assert cleared.json()["reactions"] == []
        assert (await bob.put(url, json={"emoji": "🙂"})).status_code == 422
        missing = f"/v1/duos/{pair.duo_id}/messages/{uuid.uuid4()}/reaction"
        assert (await bob.put(missing, json={"emoji": "❤️"})).status_code == 404


async def test_only_members_of_an_open_duo_can_chat(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    outsider = await new_member(auth)
    async with client_of(auth, outsider) as other:
        assert (await send(other, pair.duo_id, "hi")).status_code == 404
        assert (await other.get(f"/v1/duos/{pair.duo_id}/messages")).status_code == 404
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        await sent(alice, pair.duo_id, "before")
        blocked = await bob.post("/v1/blocks", json={"profileId": pair.a.student.public_id})
        assert blocked.status_code == 204
        for client in (alice, bob):
            refused = await send(client, pair.duo_id, "after")
            assert refused.status_code == 410
            assert (await client.get(f"/v1/duos/{pair.duo_id}/messages")).status_code == 410


async def test_a_reported_message_disappears_for_the_reporter_only(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        rude = await sent(alice, pair.duo_id, "something rude")
        await sent(alice, pair.duo_id, "something fine")
        body = {"subjectType": "message", "subjectId": rude["id"], "reason": "harassment"}
        assert (await bob.post("/v1/reports", json=body)).status_code == 204
        assert await texts(bob, pair.duo_id) == ["something fine"]
        assert await texts(alice, pair.duo_id) == ["something rude", "something fine"]
        own = {"subjectType": "message", "subjectId": rude["id"], "reason": "other"}
        assert (await alice.post("/v1/reports", json=own)).status_code == 422  # not yourself
    case = await auth.db.scalar(select(ModerationCase))
    assert case is not None
    assert case.subject_type is ReportSubject.MESSAGE
    assert case.subject_user_id == pair.a.student.user_id


async def test_a_moderator_can_remove_a_message_for_both(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        rude = await sent(alice, pair.duo_id, "something rude")
        body = {"subjectType": "message", "subjectId": rude["id"], "reason": "harassment"}
        await bob.post("/v1/reports", json=body)
        case_id = await auth.db.scalar(select(ModerationCase.id))
        assert case_id is not None
        await act_on_case(
            auth.db,
            ObjectStorage(auth.app.state.settings),
            case_id=case_id,
            action=ModerationActionKind.REMOVE_CONTENT,
            reason="Harassment in a message.",
            operator=OPERATOR,
            content_ref=f"message:{rude['id']}",
        )
        assert await texts(alice, pair.duo_id) == []
        assert await texts(bob, pair.duo_id) == []
    removed = await auth.db.scalar(
        select(OutboxEvent.payload).where(OutboxEvent.topic == "message.removed")
    )
    assert removed == {"duoId": pair.duo_id, "messageId": rude["id"]}


async def test_the_matches_list_shows_each_duos_last_message_that_person_can_see(
    auth: AuthHarness,
) -> None:
    pair, quiet = await matched_pair(auth), await new_member(auth)
    as_member(auth, quiet)
    await like(auth, pair.b.student)
    as_member(auth, pair.b)
    assert (await like(auth, quiet.student))["outcome"] == "matched"

    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        url = f"/v1/duos/{pair.duo_id}/messages"
        first = await sent(alice, pair.duo_id, "first")
        second = await sent(bob, pair.duo_id, "second")
        third = await sent(alice, pair.duo_id, "third")

        async def last(client: httpx.AsyncClient) -> dict[str, Any]:
            items = (await client.get("/v1/matches")).json()["items"]
            return {item["matchId"]: item["conversation"]["last"] for item in items}

        seen = await last(bob)
        assert len(seen) == 2
        assert {duo_id: said and said["text"] for duo_id, said in seen.items()} == {
            pair.duo_id: "third",
            next(duo_id for duo_id in seen if duo_id != pair.duo_id): None,
        }

        # Reported by Bob: gone for him only.
        body = {"subjectType": "message", "subjectId": third["id"], "reason": "harassment"}
        assert (await bob.post("/v1/reports", json=body)).status_code == 204
        assert (await last(bob))[pair.duo_id]["text"] == "second"
        assert (await last(alice))[pair.duo_id]["text"] == "third"

        # Deleted for Bob: gone for him only.
        assert (await bob.delete(f"{url}/{second['id']}/for-me")).status_code == 204
        assert (await last(bob))[pair.duo_id]["text"] == "first"
        assert (await last(alice))[pair.duo_id]["text"] == "third"

        # Removed by a moderator: gone for both.
        taken_down = [uuid.UUID(first["id"]), uuid.UUID(third["id"])]
        await auth.db.execute(
            update(DuoMessage)
            .where(DuoMessage.id.in_(taken_down))
            .values(removed_at=datetime.now(UTC))
        )
        await auth.db.commit()
        assert (await last(bob))[pair.duo_id] is None
        assert (await last(alice))[pair.duo_id]["text"] == "second"


async def test_nothing_about_messages_goes_into_the_outbox(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    async with client_of(auth, pair.a) as alice:
        await sent(alice, pair.duo_id, "the words stay private")
    payloads = (
        await auth.db.scalars(
            select(OutboxEvent.payload).where(OutboxEvent.topic == "message.sent")
        )
    ).all()
    assert len(payloads) == 1
    assert "private" not in str(payloads)
