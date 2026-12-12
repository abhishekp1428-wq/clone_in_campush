"""Free's one message is an opener, not a free delivery of a phone number.

Free gives one message. At the app's full length that message is the only thing
a student needs in order to leave: write the Instagram handle, move the pair to
WhatsApp, and the app has given away what it had to sell before anybody paid
for it.

Two halves, and both are needed. A length limit alone stops nothing, because
``9876543210`` is ten characters. A contact guard alone leaves the paragraph.
Neither is applied to a plan that has bought the conversation.
"""

from __future__ import annotations

import httpx
import pytest

from app.core.errors import AppError
from app.modules.chat.contact import contact_details_in, refuse_contact_details
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of, send, sent, texts
from tests.duos.conftest import matched_pair

pytestmark = pytest.mark.integration


async def edit(
    client: httpx.AsyncClient, duo_id: str, message_id: str, text: str
) -> httpx.Response:
    return await client.patch(f"/v1/duos/{duo_id}/messages/{message_id}", json={"text": text})


async def test_a_free_student_may_say_hello(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        sent = await send(alice, pair.duo_id, "hey! loved your campus post")
        assert sent.status_code == 201, sent.text


@pytest.mark.parametrize(
    "text",
    [
        "call me on 9876543210",
        "my number is 98765 43210",
        "9876-543-210 is me",
        "im @rahul_99 on there",
        "find me on snapchat",
        "instagram.com/rahul",
    ],
)
async def test_contact_details_are_refused_on_free(auth: AuthHarness, text: str) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        refused = await send(alice, pair.duo_id, text)
        assert refused.status_code == 422, refused.text
        assert refused.json()["code"] == "contact_details_refused"
        # Refused before the allowance is spent, so the one message is still
        # theirs: being told no must not also cost them their only hello.
        assert (await send(alice, pair.duo_id, "hey there")).status_code == 201


@pytest.mark.parametrize(
    ("text", "title"),
    [
        ("9876543210", "Phone numbers can't go in a free message."),
        ("@rahul_99", "Usernames can't go in a free message."),
        ("find me on snapchat", "Other apps can't go in a free message."),
        ("www.rahul.example", "Links can't go in a free message."),
    ],
)
def test_a_refusal_says_what_and_what_to_do_instead(text: str, title: str) -> None:
    with pytest.raises(AppError) as refused:
        refuse_contact_details(text, "message")
    assert refused.value.title == title
    assert refused.value.detail == "Say hello here — you can swap details once you're talking."


async def test_a_paragraph_is_refused_on_free(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        refused = await send(alice, pair.duo_id, "hello there friend " * 10)
        assert refused.status_code == 422, refused.text
        assert refused.json()["code"] == "message_too_long_for_plan"
        assert "80" in refused.json()["title"]


@pytest.mark.parametrize(
    "text",
    [
        "see you 16/11/2026",
        "meet at 6:30",
        "im in room 204",
        "i snapped a photo",
        "instant noodles after?",
    ],
)
async def test_ordinary_words_are_not_mistaken_for_contact_details(
    auth: AuthHarness, text: str
) -> None:
    """Dates, times, room numbers and words that merely contain a platform's
    name are what a first message is actually made of."""
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        sent = await send(alice, pair.duo_id, text)
        assert sent.status_code == 201, sent.text


async def test_a_paid_plan_is_not_read_at_all(auth: AuthHarness) -> None:
    """They bought the conversation. Deciding whether they may write "insta"
    to their own match is hostile and beside the point."""
    pair = await matched_pair(auth)  # Crush+, the harness default
    async with client_of(auth, pair.a) as alice:
        sent = await send(alice, pair.duo_id, "my insta is @rahul_99, call 9876543210 anytime")
        assert sent.status_code == 201, sent.text


@pytest.mark.parametrize(
    "text",
    [
        "batch of 2022-2026, so many memories",
        "we met in 2023 2024",
        "school (2019 - 2021) was louder",
        "best day: 14.02.2025",
        "i was born 12 03 2004",
        "fest on 05-03-2026, come",
    ],
)
def test_two_years_or_a_full_date_is_not_a_phone_number(text: str) -> None:
    assert contact_details_in(text) is None


@pytest.mark.parametrize(
    "text",
    [
        # A real number beside years or a date, either side, and after a comma.
        "2022-2026 98765 43210",
        "9876543210 2022-2026",
        "2022-2026, 9876543210",
        "14.02.2025 9876543210",
        "98765 43210 14.02.2025",
        # Part of one, joined to them: the digits are one number, not a date.
        "98 14.02.2025",
        "+91 2023 2024",
        "12 03 2004 98765",
        # Eight digits that are neither two years nor a day that exists.
        "20222026",
        "2022-3026",
        "32.13.2025",
        "98.76.5432",
    ],
)
def test_a_number_cant_hide_beside_or_inside_years_and_dates(text: str) -> None:
    assert contact_details_in(text) == "number"


# --- an edit is held to the same plan ---------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("call me on 9876543210", "contact_details_refused"),
        ("hello there friend " * 10, "message_too_long_for_plan"),
    ],
)
async def test_an_edit_cant_say_what_a_free_message_cant(
    auth: AuthHarness, text: str, code: str
) -> None:
    """Otherwise "hi" is sent and then edited into the phone number."""
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        message = await sent(alice, pair.duo_id, "hi")
        refused = await edit(alice, pair.duo_id, message["id"], text)
        assert refused.status_code == 422, refused.text
        assert refused.json()["code"] == code
        assert await texts(alice, pair.duo_id) == ["hi"]


async def test_an_ordinary_edit_is_accepted_on_free(auth: AuthHarness) -> None:
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice:
        message = await sent(alice, pair.duo_id, "hi")
        edited = await edit(alice, pair.duo_id, message["id"], "hi, loved your campus post")
        assert edited.status_code == 200, edited.text
        assert edited.json()["text"] == "hi, loved your campus post"


async def test_a_paid_plans_edit_is_not_read(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)  # Crush+, the harness default
    words = "my insta is @rahul_99, call 9876543210 anytime. " * 3
    async with client_of(auth, pair.a) as alice:
        message = await sent(alice, pair.duo_id, "hi")
        edited = await edit(alice, pair.duo_id, message["id"], words)
        assert edited.status_code == 200, edited.text
        assert edited.json()["text"] == words.strip()
