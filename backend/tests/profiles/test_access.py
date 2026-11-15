"""Who sees what: own profile, public profiles, private preferences, edits."""

from __future__ import annotations

import json
from typing import Any

import pytest
from sqlalchemy import update

from app.db.enums import UserStatus
from app.db.models import Block, User
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import act_as, make_student, other_campus_student
from tests.profiles.conftest import complete, new_email, verified_student

pytestmark = pytest.mark.integration

ME = "/v1/profile/me"
PRIVATE = "/v1/profile/me/private-preferences"
RED_FLAG_WORDS = ("flaky", "small_lies", "Disappearing for days")


async def _student_with_profile(auth: AuthHarness, username: str) -> dict[str, Any]:
    signed_in = await verified_student(auth)
    status, profile = await complete(auth, username=username)
    assert status == 201, profile
    return {"id": signed_in["user"]["id"], "profile": profile}


async def test_own_profile_before_and_after_onboarding(auth: AuthHarness) -> None:
    await verified_student(auth)
    missing = await auth.client.get(ME)
    assert (missing.status_code, missing.json()["code"]) == (404, "profile_not_found")
    await complete(auth, username="owner")
    own = (await auth.client.get(ME)).json()
    assert own["username"] == "owner"
    assert "birthDate" in own
    assert own["age"] >= 18


async def test_red_flags_only_through_private_preferences(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "keeper")

    own = await auth.client.get(ME)
    private = (await auth.client.get(PRIVATE)).json()
    assert private == {
        "redFlags": ["flaky", "small_lies"],
        "customRedFlag": "Disappearing for days without a word",
    }
    for word in RED_FLAG_WORDS:
        assert word not in own.text


async def test_public_profiles_hide_private_and_personal_fields(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "shown")
    auth.client.cookies.clear()
    await _student_with_profile(auth, "viewer")

    response = await auth.client.get("/v1/profiles/shown")
    assert response.status_code == 200
    public = response.json()
    assert public["username"] == "shown"
    assert public["verified"] is True
    assert set(public) == {
        "id", "username", "name", "age", "college", "city", "campusLocation",
        "intention", "customIntention", "interests", "vibes", "campusRhythm", "firstHangout",
        "prompts", "bio", "photos", "verified",
    }  # fmt: skip
    body = response.text
    for secret in (*RED_FLAG_WORDS, "birthDate", "email", "@example.edu", "identity"):
        assert secret not in body


async def test_blocked_students_cant_see_each_other(auth: AuthHarness) -> None:
    shown = await _student_with_profile(auth, "blocker")
    auth.client.cookies.clear()
    viewer = await _student_with_profile(auth, "blocked")
    auth.db.add(Block(blocker_id=shown["id"], blocked_id=viewer["id"]))
    await auth.db.commit()
    assert (await auth.client.get("/v1/profiles/blocker")).status_code == 404


async def test_another_campus_is_not_found_by_handle(auth: AuthHarness) -> None:
    """Campus Crush is one college at a time, and a handle is short enough to
    guess. Everywhere else a student is *shown* people, scoped to their campus;
    this is the one place they can name somebody, so it has to be scoped too.

    And it reads as not found, not as a refusal: a refusal would confirm the
    handle exists, which is how a campus you cannot see gets enumerated.
    """
    elsewhere = await other_campus_student(auth, username="faraway")
    mine = await make_student(auth, username="athome")

    assert (await auth.client.get("/v1/profiles/faraway")).status_code == 404

    # Both directions, and nothing about the campus itself is special: the
    # same student is perfectly visible to their own.
    act_as(auth, elsewhere)
    assert (await auth.client.get("/v1/profiles/athome")).status_code == 404
    assert (await auth.client.get("/v1/profiles/faraway")).status_code == 200

    act_as(auth, mine)
    assert (await auth.client.get("/v1/profiles/athome")).status_code == 200


async def test_suspended_and_unknown_profiles_are_not_found(auth: AuthHarness) -> None:
    shown = await _student_with_profile(auth, "gone")
    await auth.db.execute(
        update(User).where(User.id == shown["id"]).values(status=UserStatus.SUSPENDED)
    )
    await auth.db.commit()
    auth.client.cookies.clear()
    await _student_with_profile(auth, "looker")
    assert (await auth.client.get("/v1/profiles/gone")).status_code == 404
    assert (await auth.client.get("/v1/profiles/nobody")).status_code == 404


async def test_profiles_need_a_verified_student(auth: AuthHarness) -> None:
    assert (await auth.client.get("/v1/profiles/anyone")).status_code == 401
    await auth.sign_in(new_email())  # college verified, live check not done
    assert (await auth.client.get("/v1/profiles/anyone")).status_code == 403


# --- editing ----------------------------------------------------------------------------------


async def test_edit_profile_with_the_version_read(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "editor")
    own = (await auth.client.get(ME)).json()
    response = await auth.client.patch(
        ME,
        json={
            "version": own["version"],
            "bio": "New bio with enough characters to count.",
            "vibes": ["Chill"],
            "prompts": [
                {"question": "My ideal Sunday is…", "answer": "Sleeping in."},
                {"question": "I'm surprisingly good at…", "answer": "Chess."},
                {"question": "What I'm learning now", "answer": "Guitar, slowly."},
            ],
        },
    )
    assert response.status_code == 200, response.text
    edited = response.json()
    assert edited["version"] == own["version"] + 1
    assert edited["vibes"] == ["Chill"]
    assert len(edited["prompts"]) == 3
    assert edited["prompts"][2]["question"] == "What I'm learning now…"
    assert edited["name"] == own["name"]  # untouched fields stay


async def test_a_stale_edit_is_refused(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "racer")
    await auth.client.patch(ME, json={"version": 1, "bio": "First edit is long enough."})
    stale = await auth.client.patch(ME, json={"version": 1, "bio": "Second edit, stale."})
    assert stale.status_code == 409
    assert stale.json()["code"] == "profile_version_conflict"


async def test_edits_follow_the_same_rules(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "strict")
    response = await auth.client.patch(ME, json={"version": 1, "interests": ["Music"], "bio": "no"})
    assert response.status_code == 422
    assert {"interests", "bio"} <= set(response.json()["fields"])
    assert (await auth.client.get(ME)).json()["version"] == 1


async def test_the_college_cant_be_edited(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "loyal")
    response = await auth.client.patch(ME, json={"version": 1, "college": "Another College"})
    assert response.status_code == 422  # not an editable field


async def test_a_student_can_only_edit_their_own_profile(auth: AuthHarness) -> None:
    first = await _student_with_profile(auth, "first")
    auth.client.cookies.clear()
    await _student_with_profile(auth, "second")
    # There is no way to name another profile: /profile/me is always the caller's.
    response = await auth.client.patch(ME, json={"version": 1, "bio": "Changed by second."})
    assert response.status_code == 200
    auth.client.cookies.clear()
    assert first["profile"]["bio"] != "Changed by second."


async def test_usernames_can_be_changed_but_not_to_a_taken_one(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "taken")
    auth.client.cookies.clear()
    await _student_with_profile(auth, "mover")
    clash = await auth.client.patch(ME, json={"version": 1, "username": "TAKEN"})
    assert clash.status_code == 422
    assert clash.json()["fields"]["username"] == "That username is taken."
    moved = await auth.client.patch(ME, json={"version": 1, "username": "moved.on"})
    assert moved.json()["username"] == "moved.on"


async def test_private_preferences_can_be_replaced(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "private")
    response = await auth.client.put(
        PRIVATE, json={"redFlags": ["hot_and_cold"], "customRedFlag": ""}
    )
    assert response.json() == {"redFlags": ["hot_and_cold"], "customRedFlag": ""}
    bad = await auth.client.put(PRIVATE, json={"redFlags": [], "customRedFlag": ""})
    assert bad.status_code == 422


async def test_username_availability(auth: AuthHarness) -> None:
    await _student_with_profile(auth, "claimed")
    auth.client.cookies.clear()
    await verified_student(auth)
    response = await auth.client.post(
        "/v1/profile/usernames/availability",
        json={"usernames": ["claimed", "CLAIMED", "free.name", "admin", "x", "free.name"]},
    )
    assert response.json() == {"available": ["free.name"]}


def test_public_dto_has_no_private_fields() -> None:
    from app.modules.profiles.schemas import PublicProfileResponse

    fields = json.dumps(sorted(PublicProfileResponse.model_fields))
    for private in ("red_flag", "birth", "email", "identity", "self_description"):
        assert private not in fields
