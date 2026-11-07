"""The conversation, live: messages, reactions, read receipts, typing, removals."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.enums import ModerationActionKind
from app.db.models import ModerationCase
from app.infra.storage import ObjectStorage
from app.modules.moderation.actions import Operator, act_on_case
from app.modules.realtime import gateway
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of, sent
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed


async def test_a_message_reaches_both_as_each_sees_it(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
    ):
        message = await sent(alice, pair.duo_id, "Chai at 5?")
        await deliver(auth)
        mine = await alice_live.next("message:new")
        theirs = await bob_live.next("message:new")
        assert mine["duoId"] == theirs["duoId"] == pair.duo_id
        assert mine["message"] == {**message}  # the sender's copy is what the API returned
        assert theirs["message"]["from"] == "them"
        assert theirs["message"]["text"] == "Chai at 5?"
        assert theirs["message"]["clientMessageId"] is None


async def test_reactions_and_reads_arrive_live(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        message = await sent(alice, pair.duo_id, "Look!")
        await bob.put(
            f"/v1/duos/{pair.duo_id}/messages/{message['id']}/reaction", json={"emoji": "✨"}
        )
        await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 1})
        await deliver(auth)
        reaction = await alice_live.next("message:reaction")
        assert reaction == {**reaction, "messageId": message["id"], "emoji": "✨", "from": "them"}
        read = await alice_live.next("message:read")
        assert read == {**read, "duoId": pair.duo_id, "upToSeq": 1}

        # With receipts off (either side), reading isn't told.
        await bob.patch("/v1/me/settings", json={"readReceipts": False})
        await sent(alice, pair.duo_id, "Hello?")
        await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 2})
        await deliver(auth)
        await alice_live.silent("message:read")


async def test_stopping_reaches_the_other_member_and_typing_can_start_again(
    auth: AuthHarness,
) -> None:
    """The dots go when the typing does, not several seconds later."""
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        for socket in (alice, bob):
            await socket.send(type="duo:join", duoId=pair.duo_id)
            await socket.next("duo:joined")
        await bob.silent("typing")

        await alice.send(type="typing:stop", duoId=pair.duo_id)  # never said it started
        await bob.silent("typing:stop")

        await alice.send(type="typing", duoId=pair.duo_id)
        await bob.next("typing")
        await alice.send(type="typing:stop", duoId=pair.duo_id)
        assert (await bob.next("typing:stop"))["duoId"] == pair.duo_id

        # Inside the limit, because stopping reset it.
        await alice.send(type="typing", duoId=pair.duo_id)
        await bob.next("typing")


async def test_a_reaction_during_a_film_reaches_the_other_member(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await alice.send(type="movie:reaction", duoId=pair.duo_id, emoji="😂")  # not joined
        for socket in (alice, bob):
            await socket.send(type="duo:join", duoId=pair.duo_id)
            await socket.next("duo:joined")
        await bob.silent("movie:reaction")

        await alice.send(type="movie:reaction", duoId=pair.duo_id, emoji="😮")
        heard = await bob.next("movie:reaction")
        assert (heard["duoId"], heard["emoji"]) == (pair.duo_id, "😮")
        await alice.silent("movie:reaction")  # never back to the one who reacted


async def test_typing_reaches_the_other_member_now_and_then(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice,
        ready(auth.app, pair.b.student.cookies) as bob,
    ):
        await alice.send(type="typing", duoId=pair.duo_id)  # not joined yet: ignored
        for socket in (alice, bob):
            await socket.send(type="duo:join", duoId=pair.duo_id)
            await socket.next("duo:joined")
        await bob.silent("typing")
        await alice.send(type="typing", duoId=pair.duo_id)
        assert (await bob.next("typing"))["duoId"] == pair.duo_id
        await alice.send(type="typing", duoId=pair.duo_id)  # again at once: dropped
        await bob.silent("typing")
        await alice.silent("typing")  # never back to the one typing
        monkeypatch.setattr(gateway, "TYPING_EVERY_SECONDS", 0.0)
        await alice.send(type="typing", duoId=pair.duo_id)
        await bob.next("typing")


async def test_a_removed_message_leaves_both_screens(auth: AuthHarness) -> None:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    async with (
        ready(auth.app, pair.a.student.cookies) as alice_live,
        client_of(auth, pair.a) as alice,
        client_of(auth, pair.b) as bob,
    ):
        rude = await sent(alice, pair.duo_id, "something rude")
        await bob.post(
            "/v1/reports",
            json={"subjectType": "message", "subjectId": rude["id"], "reason": "harassment"},
        )
        case_id = await auth.db.scalar(select(ModerationCase.id))
        assert case_id is not None
        await act_on_case(
            auth.db,
            ObjectStorage(auth.app.state.settings),
            case_id=case_id,
            action=ModerationActionKind.REMOVE_CONTENT,
            reason="Harassment.",
            operator=Operator(label="test operator"),
            content_ref=f"message:{rude['id']}",
        )
        await deliver(auth)
        removed = await alice_live.next("message:removed")
        assert removed["messageId"] == rude["id"]
