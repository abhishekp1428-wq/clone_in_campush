"""A written game answer holds the Free plan's shape the way a Free message does
(spec 5.10): Our Questions and Campus Memories reach the other member as words, so a
Free student's answer can't carry a phone number or a handle. The same check as chat
(``chat.contact``), the same refusal, and a paid plan's words are not read."""

from __future__ import annotations

import pytest

from app.modules.chat.contact import REFUSALS, contact_details_in
from tests.activities.conftest import send_answer, start, text
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair

WRITTEN = ("our_questions", "campus_memory")
REFUSED = (
    "call me on 9876543210",
    "my number is 98765 43210",
    "im @rahul_99 on there",
    "find me on snapchat",
    "instagram.com/rahul",
)
ACCEPTED = (
    "I slept 9 hours",
    "im in room 204",
    "the fest on 16/11/2026",
    "i snapped a photo",
)


@pytest.mark.parametrize("kind", WRITTEN)
@pytest.mark.parametrize("words", REFUSED)
async def test_a_free_students_contact_details_are_refused(
    auth: AuthHarness, kind: str, words: str
) -> None:
    found = contact_details_in(words)
    assert found is not None
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind)
        refused = await send_answer(alice, pair.duo_id, run["id"], "answer", text(words))
        assert refused.status_code == 422, refused.text
        body = refused.json()
        assert body["code"] == "contact_details_refused"
        assert body["title"] == REFUSALS[found]
        assert body["fields"] == {"text": "contact_details"}
        # Refused, not sealed: the answer is still theirs to write.
        again = await send_answer(alice, pair.duo_id, run["id"], "answer", text("Chai first."))
        assert again.status_code == 201, again.text


@pytest.mark.parametrize("kind", WRITTEN)
@pytest.mark.parametrize("words", ACCEPTED)
async def test_ordinary_words_with_numbers_are_accepted_as_chat_accepts_them(
    auth: AuthHarness, kind: str, words: str
) -> None:
    assert contact_details_in(words) is None
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind)
        sent = await send_answer(alice, pair.duo_id, run["id"], "answer", text(words))
        assert sent.status_code == 201, sent.text
        assert sent.json()["mine"] == words


@pytest.mark.parametrize("kind", WRITTEN)
async def test_a_paid_plans_answer_is_not_read(auth: AuthHarness, kind: str) -> None:
    pair = await matched_pair(auth)  # Crush+, the harness default
    words = "my insta is @rahul_99, call 9876543210 anytime"
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind)
        sent = await send_answer(alice, pair.duo_id, run["id"], "answer", text(words))
        assert sent.status_code == 201, sent.text
