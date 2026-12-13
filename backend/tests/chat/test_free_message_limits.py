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
from tests.chat.conftest import client_of, page, send, sent, texts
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


KEYCAPS = "".join(f"{digit}\ufe0f\u20e3" for digit in "9876543210")


@pytest.mark.parametrize(
    "text",
    [
        # Read as one number, whatever invisible or combining character is between.
        f"call {KEYCAPS}",
        "98765\u200d43210",  # zero-width joiner
        "98765\u200c43210",  # zero-width non-joiner
        "98765\u034f43210",  # combining grapheme joiner
        "98765\ufe0f43210",  # variation selectors
        "98765\ufe0043210",
        "98765\u180b43210",  # Mongolian free variation selector
        "98765\u17b443210",  # Khmer inherent vowel
        "".join(f"{digit}\u0301" for digit in "9876543210"),  # a mark on each digit
        "".join(f"{digit}\u0332" for digit in "9876543210"),
        # Whatever separates its halves.
        "call 98765, 43210",
        "call 98765/43210",
        "98765\u201343210",  # en dash
        "98765\u201443210",  # em dash
        "98765\u201043210",
        "98765\u201143210",
        "98765\u221243210",  # minus sign
        "98765\uff0d43210",  # full-width hyphen
        "98765\u00b743210",
        "98765\u202243210",
        "98765|43210",
        "98765*43210",
        "98765'43210",
        "98765\U0001f52543210",  # an emoji between
        # Ten digits in one text are a number, even with words between.
        "98765 then 43210",
        "98765:43210",
        # A part of it written as a time or a year is still a part of it.
        "9, 9:29, 583699",
        "98, 7:65, 43210",
        "98, 2022, 1234",
        "98765, 6:30, 43210",
        "call 98 76, 2005, 543210",
    ],
)
def test_a_number_is_read_as_its_reader_would(text: str) -> None:
    assert contact_details_in(text) == "number"


@pytest.mark.parametrize(
    ("text", "found"),
    [
        ("find me \uff20rahul_99", "handle"),  # a full-width @
        ("\ufe6brahul_99", "handle"),
        ("@ rahul_99", "handle"),
        ("ig: rahul_99", "platform"),
        ("rahul_99 on ig", "platform"),
        ("in\u200dsta rahul", "platform"),
        ("t\uff0eme/rahul", "link"),  # a full-width dot
    ],
)
def test_a_handle_app_or_link_is_read_as_its_reader_would(text: str, found: str) -> None:
    assert contact_details_in(text) == found


#: What a student writes about themselves: numbers everywhere, none of them a phone's.
BIOS = [
    "Class of 2027 \u2022 5'11 \u2022 20 yo",
    "CSE '27 | 19 | 5'8 | Gwalior",
    "Batch 2023-2027, 5'10, chai over coffee",
    "2nd year, 19, 5'6, hostel 3",
    "Born 14 Feb 2005, batch of 2023",
    "14/02/2005 | Aquarius | Batch 2027",
    "6'1, 21, gym at 6:30, class at 9:00",
    "JEE 2022 survivor. 2 backlogs, 0 regrets. 10/10 maggi.",
    "Find me @ the canteen",
    "Meet me @ library after 5",
    "Awake at 2am, asleep at 10:30 class",
    "CGPA 8.45, IELTS 7.5, 2 cats",
    "Top 3: Interstellar (2014), Dangal (2016), 3 Idiots (2009)",
    "Snap judgements are usually wrong",
    "400m in 58.2 s, 10k in 52:14",
    "Reader: 1984, Catch-22, Fahrenheit 451",
    "Chai, long walks, terrible puns.",
    "20 | CSE | 5'9 | Delhi -> Gwalior",
    "Cricket: 142 runs in 2024, 6 wickets",
    "\u092e\u0948\u0902 20 \u0938\u093e\u0932 \u0915\u0940 \u0939\u0942\u0901, "  # Hindi
    "\u092c\u0948\u091a 2027",
]


@pytest.mark.parametrize("text", BIOS)
def test_an_ordinary_bio_is_not_a_contact_detail(text: str) -> None:
    assert contact_details_in(text) is None


@pytest.mark.parametrize(
    ("text", "found"),
    [
        ("Discord mods stay away", "platform"),
        ("I don't have insta, talk to me here", "platform"),
        # A space after the @ is a handle only when the name reads as one.
        ("find me @ rahul99", "handle"),
        ("find me @ rahul_k", "handle"),
        ("find me @  rahul_99", "handle"),
        # "snap" is the app when it reads as one, and a word otherwise.
        ("snap me", "platform"),
        ("Snap: rahul", "platform"),
        ("snap - rahul", "platform"),
        ("add me on snap", "platform"),
        ("my snap rahul_99", "platform"),
        ("snap rahul99", "platform"),
        ("my snap is rahul_99", "platform"),
        ("my snap is rahul", "platform"),
        ("snap id rahul99", "platform"),
        ("Snap ID: rahul", "platform"),
    ],
)
def test_an_app_or_a_handle_is_still_one(text: str, found: str) -> None:
    assert contact_details_in(text) == found


@pytest.mark.parametrize(
    "text",
    [
        "Snap judgements are usually wrong",
        "a snap decision, then a snapshot",
        "it was a snap to learn",
        "@ the canteen, @ 5pm",
    ],
)
def test_a_word_that_is_also_an_apps_name_is_a_word(text: str) -> None:
    assert contact_details_in(text) is None


@pytest.mark.parametrize(
    "text",
    [
        "98765\n43210",
        "Ring me on 98765\nMy ideal Sunday is\u2026\n43210 is my lucky number",
        "987\nabc\n654\nxyz\n3210",
        "9876\nabc\n543210",
        "919876543210",
    ],
)
def test_several_fields_read_as_one_still_hold_a_number(text: str) -> None:
    assert contact_details_in(text, across_fields=True) == "number"


@pytest.mark.parametrize(
    "text",
    [
        # Small numbers from different fields don't add up to a mobile's ten digits.
        "rahul_k07\nHostel 4\nClass of 2027 \u2022 5'11 \u2022 20 yo\nBatch 2023-2027, room 204",
        "Hostel 4\nroom 987\nCGPA 8.45, 2 cats, 10/10 maggi",
        # The ten digits have to start where a written number starts.
        "id 19876\nabc\n543210",
        "hostel 12\n98 \u2022 76 \u2022 54 \u2022 32",
    ],
)
def test_several_fields_read_as_one_dont_add_up_small_numbers(text: str) -> None:
    assert contact_details_in(text, across_fields=True) is None


def test_an_app_name_in_a_link_is_still_a_link_where_apps_are_allowed() -> None:
    assert contact_details_in("instagram\uff0ecom", platforms=False) == "link"


@pytest.mark.parametrize(
    "text",
    [
        "see you 16/11/2026",
        "meet at 6:30",
        "class 10:30-11:30 then lab",
        "scored 3-2, then 4-1",
        "\u20b9500 for 2 plates",
        "1,50,000 fees",
        "room 204, 305 and 410",
        "2nd year, 4th sem, 21 yrs",
        "@ 5pm at the canteen",
        # Hindi, with a digit.
        "\u092e\u0948\u0902 3 \u092c\u091c\u0947 \u0906\u090a\u0901\u0917\u093e",
        "big plans for the weekend",
        "the fest on 16/11/2026",
        # A time, year or date on its own, or a range of them, is not part of a number.
        "meet at 7:45, room 204",
        "class of 2027, 5'11",
        "room 987, batch 2023-2027",
        "class 9:30-10:30 then lab, class 10:30-11:30 then lab",
        "room 987, see you 16/11/2026",
    ],
)
def test_everyday_numbers_and_words_are_still_fine(text: str) -> None:
    assert contact_details_in(text) is None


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


async def deliver(client: httpx.AsyncClient, duo_id: str, up_to: int) -> None:
    delivered = await client.post(f"/v1/duos/{duo_id}/messages/delivered", json={"upToSeq": up_to})
    assert delivered.status_code == 200, delivered.text


async def test_on_free_a_message_can_be_changed_only_until_its_seen(auth: AuthHarness) -> None:
    """Otherwise one Free message is an open channel: edited again and again, a piece of
    a number at a time. Until they've seen it, the other member only sees checked words."""
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        message = await sent(alice, pair.duo_id, "hi")
        changed = await edit(alice, pair.duo_id, message["id"], "hi there")
        assert changed.status_code == 200, changed.text
        # Delivered is the second tick; with receipts on, "Seen" is what closes it.
        await deliver(bob, pair.duo_id, 1)
        still = await edit(alice, pair.duo_id, message["id"], "hi there again")
        assert still.status_code == 200, still.text
        read = await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 1})
        assert read.status_code == 200, read.text
        refused = await edit(alice, pair.duo_id, message["id"], "hi again")
        assert refused.status_code == 409, refused.text
        assert refused.json()["code"] == "message_edit_closed"
        assert refused.json()["title"] == "It's been seen, so it can't be changed now."
        assert await texts(bob, pair.duo_id) == ["hi there again"]


@pytest.mark.parametrize("who", ["sender", "partner"])
async def test_with_receipts_off_the_edit_window_follows_delivery_not_the_read(
    auth: AuthHarness, who: str
) -> None:
    """Read receipts are off for one of them, so the sender can't be told about a read:
    the window closes at what they can already see, the second tick."""
    pair = await matched_pair(auth, plan=None)
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        quiet = alice if who == "sender" else bob
        turned = await quiet.patch("/v1/me/settings", json={"readReceipts": False})
        assert turned.status_code == 200, turned.text
        message = await sent(alice, pair.duo_id, "hi")
        read = await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 1})
        assert read.status_code == 200, read.text
        # Read, and nothing the sender can see says so: the edit goes through.
        unseen = await edit(alice, pair.duo_id, message["id"], "hi there")
        assert unseen.status_code == 200, unseen.text
        assert (await page(alice, pair.duo_id))["partnerReadUpTo"] is None
        await deliver(bob, pair.duo_id, 1)
        refused = await edit(alice, pair.duo_id, message["id"], "hi again")
        assert refused.status_code == 409, refused.text
        assert refused.json()["code"] == "message_edit_closed"
        assert refused.json()["title"] == "It's been delivered, so it can't be changed now."
        assert (await page(alice, pair.duo_id))["partnerDeliveredUpTo"] == 1


async def test_a_paid_message_can_be_changed_after_its_read(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)  # Crush+, the harness default
    async with client_of(auth, pair.a) as alice, client_of(auth, pair.b) as bob:
        message = await sent(alice, pair.duo_id, "hi")
        await bob.post(f"/v1/duos/{pair.duo_id}/messages/read", json={"upToSeq": 1})
        changed = await edit(alice, pair.duo_id, message["id"], "hi again")
        assert changed.status_code == 200, changed.text
