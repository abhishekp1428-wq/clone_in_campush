"""A profile is public to the whole campus, so on every plan its words carry no phone
number, handle, link or other app (``chat.contact``). Only words that are new are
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
    own: dict[str, Any] = (await auth.client.get(ME)).json()
    return {
        "version": own["version"],
        **{field: own[field] for field in EDITABLE},
        "prompts": [{"question": p["question"], "answer": p["answer"]} for p in own["prompts"]],
    }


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
