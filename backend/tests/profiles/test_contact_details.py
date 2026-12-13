"""A profile is public to the whole campus, so on every plan its words carry no phone
number, handle, link or other app (``chat.contact``). Each field is read, and then the
whole profile as one text, in the order it reads on screen (and the other way round):
half a number in the bio and half in a prompt is a number. Only what is new is
checked: what's already on a profile stays, and doesn't stop another answer changing."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import update

from app.db.models import Profile, ProfilePrompt, ProfileSelection
from tests.auth.conftest import AuthHarness
from tests.profiles.conftest import complete, verified_student

pytestmark = pytest.mark.integration

ME = "/v1/profile/me"
NUMBER = "Phone numbers can't go in your profile."
HANDLE = "Usernames can't go in your profile."
APP = "Other apps can't go in your profile."
LINK = "Links can't go in your profile."
EDITABLE = (
    "name", "username", "program", "year", "semester", "graduationYear", "city",
    "campusLocation", "intention", "customIntention", "interests", "vibes", "campusRhythm",
    "firstHangout", "bio",
)  # fmt: skip


async def test_every_field_another_student_reads_is_checked_on_joining(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, body = await complete(
        auth,
        name="Aarushi 98765 43210",
        username="a9876543210",
        city="Insta Nagar",
        campusLocation="call 9876543210",
        intention="custom",
        customIntention="Find me, @rahul_99",
        interests=["Music", "Coffee", "insta rahul99"],
        vibes=["t.me/rahul"],
        campusRhythm=["snap me"],
        firstHangout=["98765 43210"],
        # Over the question and its answer, it's still one number.
        prompts=[{"question": "Call me on 98765", "answer": "43210, any time"}],
        bio="Tea, trees and www.rahul.example",
    )
    assert status == 422, body
    assert body["code"] == "profile_invalid"
    assert body["fields"] == {
        "name": NUMBER,
        "username": NUMBER,
        "city": APP,
        "campusLocation": NUMBER,
        "customIntention": HANDLE,
        "interests": APP,
        "vibes": LINK,
        "campusRhythm": APP,
        "firstHangout": NUMBER,
        "prompts.0": NUMBER,
        "bio": LINK,
    }


async def test_answers_only_the_student_reads_are_not(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, body = await complete(
        auth,
        program="Telegram studies",
        year="Insta year",
        identity="self-describe",
        selfDescription="Me on insta",
        customRedFlag="Asking for my insta",
    )
    assert status == 201, body


async def _with_old_details(auth: AuthHarness) -> dict[str, Any]:
    """A profile from before the check, with a number or app in each kind of answer, as
    the app would send it back from Edit profile."""
    signed_in = await verified_student(auth)
    status, profile = await complete(auth, intention="custom", customIntention="Chai")
    assert status == 201, profile
    me = uuid.UUID(signed_in["user"]["id"])
    await auth.db.execute(
        update(Profile)
        .where(Profile.user_id == me)
        .values(bio="Call me on 9876543210", intent_custom="Find me, @rahul_99")
    )
    await auth.db.execute(
        update(ProfileSelection)
        .where(ProfileSelection.user_id == me, ProfileSelection.value == "Chess club")
        .values(value="insta rahul99")
    )
    await auth.db.execute(
        update(ProfilePrompt)
        .where(ProfilePrompt.user_id == me, ProfilePrompt.position == 1)
        .values(answer="Ring 98765 43210")
    )
    await auth.db.commit()
    return await _form(auth)


async def _form(auth: AuthHarness) -> dict[str, Any]:
    """The profile as Edit profile sends it back."""
    own: dict[str, Any] = (await auth.client.get(ME)).json()
    return {
        "version": own["version"],
        **{field: own[field] for field in EDITABLE},
        "prompts": [{"question": p["question"], "answer": p["answer"]} for p in own["prompts"]],
    }


async def _saved_profile(auth: AuthHarness, **values: Any) -> tuple[uuid.UUID, dict[str, Any]]:
    """A finished profile, with ``values`` written straight into it, as an older one."""
    signed_in = await verified_student(auth)
    status, profile = await complete(auth)
    assert status == 201, profile
    me = uuid.UUID(signed_in["user"]["id"])
    await auth.db.execute(update(Profile).where(Profile.user_id == me).values(**values))
    await auth.db.commit()
    return me, await _form(auth)


async def test_what_was_already_there_doesnt_stop_another_change(auth: AuthHarness) -> None:
    form = await _with_old_details(auth)
    changed = {
        **form,
        "city": "Bhopal",
        "interests": [*form["interests"], "Kite flying"],
        "prompts": [*form["prompts"], {"question": "Ask me about", "answer": "Old maps."}],
    }
    response = await auth.client.patch(ME, json=changed)
    assert response.status_code == 200, response.text
    own = response.json()
    assert own["city"] == "Bhopal"
    assert own["bio"] == "Call me on 9876543210"  # kept as it was
    assert "insta rahul99" in own["interests"]
    assert own["prompts"][0]["answer"] == "Ring 98765 43210"


async def test_new_words_are_checked_beside_old_ones(auth: AuthHarness) -> None:
    form = await _with_old_details(auth)
    response = await auth.client.patch(
        ME,
        json={
            **form,
            "bio": "New number: 9123456780",
            "customIntention": "Find me, @rahul_100",
            "interests": [*form["interests"], "snap rahul99"],
            "prompts": [form["prompts"][0], {"question": "Ask me on", "answer": "telegram"}],
        },
    )
    assert response.status_code == 422, response.text
    assert response.json()["fields"] == {
        "bio": NUMBER,
        "customIntention": HANDLE,
        "interests": APP,
        "prompts.1": APP,
    }
    assert (await auth.client.get(ME)).json()["bio"] == "Call me on 9876543210"


async def test_an_ordinary_profile_full_of_numbers_is_welcome(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, body = await complete(
        auth,
        name="Rahul K",
        username="rahul_k07",
        campusLocation="Hostel 4",
        bio="Class of 2027 \u2022 5'11 \u2022 20 yo",
        prompts=[
            {
                "question": "My ideal Sunday is\u2026",
                "answer": "Batch 2023-2027, room 204, 6:30 gym.",
            },
            {"question": "Find me at", "answer": "Meet me @ the canteen, chai on me."},
        ],
    )
    assert status == 201, body


@pytest.mark.parametrize("username", ["its.me", "not.me", "ajay.in", "x.gg", "its.insta"])
async def test_a_username_is_read_only_for_numbers(auth: AuthHarness, username: str) -> None:
    """A username can't hold an @, a slash or a space, and its dot joins a name, not a
    site: ``ajay.in`` is a student, not a link. Alone and with the rest of the profile."""
    await verified_student(auth)
    status, body = await complete(auth, username=username, bio="Tea, trees and chess.")
    assert status == 201, body
    assert (await auth.client.get(ME)).json()["username"] == username
    form = await _form(auth)
    changed = await auth.client.patch(ME, json={**form, "city": "Bhopal"})
    assert changed.status_code == 200, changed.text


async def test_a_number_in_a_username_still_counts_beside_the_bio(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, body = await complete(auth, username="ajay.98765", bio="Ring me on 43210")
    assert status == 422, body
    assert body["code"] == "profile_invalid"
    assert set(body["fields"].values()) == {NUMBER}


async def test_a_number_split_over_two_fields_is_one_number(auth: AuthHarness) -> None:
    """The bio and the prompt below it read in a row. The message lands on the field
    that completes the number, which is the one the reader reaches second."""
    await verified_student(auth)
    status, body = await complete(
        auth,
        username="aarushi_a",
        bio="Ring me on 98765",
        prompts=[
            {"question": "My ideal Sunday is\u2026", "answer": "43210 is my lucky number."},
            {"question": "I'm surprisingly good at\u2026", "answer": "Remembering birthdays."},
        ],
    )
    assert status == 422, body
    assert body["fields"] == {"prompts.0": NUMBER}


async def test_a_number_split_the_other_way_round_is_still_one_number(auth: AuthHarness) -> None:
    """Interests are shown after the bio, but a card shows them before it."""
    await verified_student(auth)
    status, body = await complete(
        auth,
        username="aarushi_a",
        interests=["Music", "Coffee", "Books", "98765"],
        bio="Ring me on 43210",
    )
    assert status == 422, body
    assert body["fields"] == {"bio": NUMBER}


async def test_what_is_saved_and_what_is_new_are_read_together(auth: AuthHarness) -> None:
    _, form = await _saved_profile(auth, bio="Ring me on 98765")
    response = await auth.client.patch(
        ME,
        json={
            **form,
            "prompts": [*form["prompts"], {"question": "Ask me about", "answer": "43210 times."}],
        },
    )
    assert response.status_code == 422, response.text
    assert response.json()["fields"] == {"prompts.2": NUMBER}
    assert (await _form(auth))["prompts"] == form["prompts"]


async def test_two_new_halves_are_read_together_beside_an_old_number(auth: AuthHarness) -> None:
    """A number the profile already holds doesn't make room for another."""
    _, form = await _saved_profile(auth, bio="Call me on 9876543210")
    response = await auth.client.patch(
        ME,
        json={
            **form,
            "city": "Bhopal",
            "interests": [*form["interests"], "99999"],
            "prompts": [*form["prompts"], {"question": "Ask me about", "answer": "88888 times."}],
        },
    )
    assert response.status_code == 422, response.text
    assert response.json()["fields"] == {"interests": NUMBER}


async def test_a_number_the_profile_holds_over_two_fields_doesnt_stop_another_change(
    auth: AuthHarness,
) -> None:
    me, _ = await _saved_profile(auth, bio="Ring me on 98765")
    await auth.db.execute(
        update(ProfilePrompt)
        .where(ProfilePrompt.user_id == me, ProfilePrompt.position == 1)
        .values(answer="43210 is my lucky number.")
    )
    await auth.db.commit()
    response = await auth.client.patch(ME, json={**await _form(auth), "city": "Bhopal"})
    assert response.status_code == 200, response.text
    assert response.json()["city"] == "Bhopal"
