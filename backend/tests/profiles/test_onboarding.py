"""Onboarding on the server: progress, resume, every rule, completion."""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import func, select, text

from app.db.models import AuditLog, Profile, ProfilePrompt, ProfileSelection
from app.modules.profiles.rules import today_on_campus
from tests.auth.conftest import AuthHarness
from tests.profiles.conftest import complete, new_email, valid_answers, verified_student

pytestmark = pytest.mark.integration

ONBOARDING = "/v1/profile/onboarding"


def draft(step: int = 3, **data: Any) -> dict[str, Any]:
    return {"phase": "question", "stepIndex": step, "data": {"name": "Aarushi", **data}}


# --- who can onboard ------------------------------------------------------------------------


async def test_onboarding_needs_a_session(auth: AuthHarness) -> None:
    assert (await auth.client.get(ONBOARDING)).status_code == 401


async def test_onboarding_needs_the_live_check(auth: AuthHarness) -> None:
    await auth.sign_in(new_email())
    response = await auth.client.get(ONBOARDING)
    assert response.status_code == 403
    assert response.json()["code"] == "human_verification_required"
    status, _ = await complete(auth)
    assert status == 403


# --- progress and resume ---------------------------------------------------------------------


async def test_a_new_student_starts_at_the_intro(auth: AuthHarness) -> None:
    await verified_student(auth)
    state = (await auth.client.get(ONBOARDING)).json()
    assert state["phase"] == "intro"
    assert state["stepIndex"] == 0
    assert state["completed"] is False


async def test_progress_is_stored_encrypted(auth: AuthHarness) -> None:
    await verified_student(auth)
    saved = draft(
        step=9,
        dobDay="17",
        dobMonth="05",
        dobYear="2004",
        redFlags=["flaky"],
        customRedFlag="Ghosting after a first date",
        prompt1={"q": "My ideal Sunday is…", "a": "Chai"},
    )
    response = await auth.client.put(ONBOARDING, json=saved)
    assert response.status_code == 204

    raw = (
        await auth.db.execute(text("SELECT data_encrypted FROM private.onboarding_drafts"))
    ).scalar_one()
    for plaintext in (b"Ghosting", b"Aarushi", b"2004", b"flaky"):
        assert plaintext not in raw


async def test_the_owner_gets_their_progress_back(auth: AuthHarness) -> None:
    email = new_email()
    await verified_student(auth, email)
    await auth.client.put(ONBOARDING, json=draft(step=5, city="Gwalior", interests=["Music"]))

    auth.client.cookies.clear()
    await auth.sign_in(email)  # the same student on another device
    state = (await auth.client.get(ONBOARDING)).json()
    assert state["phase"] == "question"
    assert state["stepIndex"] == 5
    assert state["data"]["city"] == "Gwalior"
    assert state["data"]["interests"] == ["Music"]
    assert state["updatedAt"] is not None


async def test_the_latest_save_wins(auth: AuthHarness) -> None:
    await verified_student(auth)
    await auth.client.put(ONBOARDING, json=draft(step=2, name="First"))
    await auth.client.put(ONBOARDING, json=draft(step=4, name="Second"))
    state = (await auth.client.get(ONBOARDING)).json()
    assert (state["stepIndex"], state["data"]["name"]) == (4, "Second")


async def test_unreadable_draft_recovers_without_crashing_or_deleting(auth: AuthHarness) -> None:
    await verified_student(auth)
    await auth.client.put(ONBOARDING, json=draft(step=4, name="Aarushi"))
    await auth.db.execute(
        text("UPDATE private.onboarding_drafts SET data_encrypted = :blob"),
        {"blob": b"k0:unreadable-rotated-ciphertext"},
    )
    await auth.db.commit()

    response = await auth.client.get(ONBOARDING)
    assert response.status_code == 200
    state = response.json()
    assert state["phase"] == "intro"
    assert state["stepIndex"] == 0
    assert state["completed"] is False
    assert state["updatedAt"] is None
    # The unreadable row stays intact in storage until the student saves new progress.
    assert await auth.db.scalar(text("SELECT count(*) FROM private.onboarding_drafts")) == 1


@pytest.mark.parametrize(
    "body",
    [
        {"phase": "question", "stepIndex": 16, "data": {}},
        {"phase": "celebration", "stepIndex": 1, "data": {}},
        {"phase": "question", "stepIndex": 1, "data": {"interests": ["x"] * 21}},
        {"phase": "question", "stepIndex": 1, "data": {"bio": "x" * 601}},
        {"phase": "question", "stepIndex": 1, "data": {"college": "Anywhere"}},
        {"phase": "question", "stepIndex": 1, "data": {"photos": ["local-photo:1"]}},
    ],
    ids=["step", "phase", "list-size", "text-size", "college-is-not-an-answer", "no-photos-yet"],
)
async def test_progress_is_bounded(auth: AuthHarness, body: dict[str, Any]) -> None:
    await verified_student(auth)
    response = await auth.client.put(ONBOARDING, json=body)
    assert response.status_code == 422


# --- completing --------------------------------------------------------------------------------


async def test_completing_creates_the_profile(auth: AuthHarness) -> None:
    await verified_student(auth)
    await auth.client.put(ONBOARDING, json=draft())
    status, profile = await complete(auth)

    assert status == 201
    assert profile["name"] == "Aarushi Sharma"
    assert profile["age"] == 20
    assert profile["college"]["slug"] == "test-college"  # the verified college, never an answer
    assert profile["interests"] == ["Music", "Coffee", "Books", "Chess club"]
    assert profile["prompts"][0] == {
        "question": "My ideal Sunday is…",
        "answer": "Chai, a long walk, no plans.",
        "isCustom": False,
    }
    assert profile["version"] == 1
    assert "redFlags" not in profile
    assert "customRedFlag" not in profile
    assert 70 <= profile["completeness"] <= 100

    custom = await auth.db.scalar(
        select(ProfileSelection).where(ProfileSelection.value == "Chess club")
    )
    assert custom is not None
    assert custom.is_custom is True
    assert await auth.db.scalar(select(func.count()).select_from(ProfilePrompt)) == 2
    assert await auth.db.scalar(select(AuditLog).where(AuditLog.action == "profile.created"))
    # The draft is gone, and onboarding reports completion.
    assert await auth.db.scalar(text("SELECT count(*) FROM private.onboarding_drafts")) == 0
    assert (await auth.client.get(ONBOARDING)).json()["completed"] is True


async def test_completing_twice_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    assert (await complete(auth))[0] == 201
    status, body = await complete(auth)
    assert (status, body["code"]) == (409, "onboarding_already_completed")
    saving = await auth.client.put(ONBOARDING, json=draft())
    assert saving.status_code == 409
    assert await auth.db.scalar(select(func.count()).select_from(Profile)) == 1


async def test_a_taken_username_is_refused(auth: AuthHarness) -> None:
    await verified_student(auth)
    await complete(auth, username="aarushi")
    auth.client.cookies.clear()
    await verified_student(auth)
    status, body = await complete(auth, username="Aarushi")
    assert status == 422
    assert body["fields"]["username"] == "That username is taken."


async def test_custom_answers_are_tidied(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, profile = await complete(
        auth,
        name="  Aarushi   Sharma ",
        program="  biotechnology ",
        year="Dual degree, 5th year",
        intention="custom",
        customIntention="  Someone to   take things slow  ",
        prompts=[
            {"question": "The song on repeat this week is", "answer": "Kesariya, again."},
            {"question": "I'll always make time for…", "answer": "Long walks."},
        ],
    )
    assert status == 201
    assert profile["name"] == "Aarushi Sharma"
    assert profile["program"] == "biotechnology"
    assert profile["intention"] == "custom"
    assert profile["customIntention"] == "Someone to take things slow"
    assert profile["prompts"][0]["question"] == "The song on repeat this week is…"
    assert profile["prompts"][0]["isCustom"] is True


# --- every rule ---------------------------------------------------------------------------------


def _birth(years: int, days: int = 0) -> str:
    today = today_on_campus()
    try:
        born = today.replace(year=today.year - years)
    except ValueError:  # 29 February
        born = today.replace(year=today.year - years, day=28)
    return (born + timedelta(days=days)).isoformat()


def _on_the_day(years: int, days: int = 0) -> Callable[[], str]:
    """A birth date worked out when the test runs, not when it is collected.

    The ages that matter here are the ones a day either side of eighteen, and
    pytest builds its parameter list at import. A suite long enough to cross
    midnight — this one takes twenty minutes — then checks "turns 18
    tomorrow" against a server for which it is already today, and the server is
    right to let them in.
    """
    return lambda: _birth(years, days)


def _resolved(overrides: dict[str, Any]) -> dict[str, Any]:
    return {key: value() if callable(value) else value for key, value in overrides.items()}


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"name": "A"}, "name"),
        ({"name": "A" * 41}, "name"),
        ({"name": "Aarushi <script>"}, "name"),
        ({"username": "ab"}, "username"),
        ({"username": "9lives"}, "username"),
        ({"username": "a..b"}, "username"),
        ({"username": "ends_"}, "username"),
        ({"username": "admin"}, "username"),
        ({"birthDate": _on_the_day(18, days=1)}, "birthDate"),  # 18 tomorrow
        ({"birthDate": _on_the_day(101)}, "birthDate"),
        ({"birthDate": lambda: (today_on_campus() + timedelta(days=1)).isoformat()}, "birthDate"),
        ({"identity": "self-describe", "selfDescription": ""}, "selfDescription"),
        ({"identity": "self-describe", "selfDescription": "x" * 41}, "selfDescription"),
        ({"program": ""}, "program"),
        ({"program": "x" * 31}, "program"),
        ({"semester": "Semester 11"}, "semester"),
        ({"semester": "Term 3"}, "semester"),
        ({"graduationYear": "1999"}, "graduationYear"),
        ({"graduationYear": str(today_on_campus().year + 20)}, "graduationYear"),
        ({"city": "G"}, "city"),
        ({"city": "Gwalior 474005"}, "city"),
        ({"campusLocation": "x" * 31}, "campusLocation"),
        ({"intention": "custom", "customIntention": ""}, "customIntention"),
        ({"intention": "custom", "customIntention": "x" * 101}, "customIntention"),
        ({"interests": ["Music", "Coffee"]}, "interests"),
        ({"interests": [f"Hobby {i}" for i in range(9)]}, "interests"),
        ({"interests": ["Music", "Coffee", "x" * 31]}, "interests"),
        ({"vibes": []}, "vibes"),
        ({"vibes": ["Calm", "Curious", "Funny", "Chill"]}, "vibes"),
        (
            {"campusRhythm": ["Library regular", "Hostel chill", "Always exploring", "Labs"]},
            "campusRhythm",
        ),
        ({"firstHangout": ["Campus walk", "Food hunt", "Canteen date"]}, "firstHangout"),
        ({"redFlags": [], "customRedFlag": ""}, "redFlags"),
        (
            {
                "redFlags": [
                    "flaky",
                    "small_lies",
                    "hot_and_cold",
                    "too_controlling",
                    "rushes_everything",
                ]
            },
            "redFlags",
        ),
        ({"redFlags": ["not_a_red_flag"]}, "redFlags"),
        ({"customRedFlag": "x" * 101}, "customRedFlag"),
        # Onboarding asks for one prompt, so none at all is the rule to enforce.
        ({"prompts": []}, "prompts"),
        (
            {
                "prompts": [
                    {"question": "My ideal Sunday is…", "answer": "Chai"},
                    {"question": "My ideal Sunday is…", "answer": "Walks"},
                ]
            },
            "prompts.1",
        ),
        (
            {
                "prompts": [
                    {"question": "My ideal Sunday is…", "answer": "no"},
                    {"question": "I'll always make time for…", "answer": "Walks"},
                ]
            },
            "prompts.0",
        ),
        (
            {
                "prompts": [
                    {"question": "x" * 71, "answer": "Long enough"},
                    {"question": "I'll always make time for…", "answer": "Walks"},
                ]
            },
            "prompts.0",
        ),
        ({"bio": "Hi you"}, "bio"),  # 6 characters
        ({"bio": "x" * 181}, "bio"),
    ],
)
async def test_every_rule_is_enforced_by_the_server(
    auth: AuthHarness, overrides: dict[str, Any], field: str
) -> None:
    await verified_student(auth)
    status, body = await complete(auth, **_resolved(overrides))
    assert status == 422, body
    assert body["code"] in {"profile_invalid", "validation_failed"}
    if body["code"] == "profile_invalid":
        assert field in body["fields"], body["fields"]
    assert await auth.db.scalar(select(func.count()).select_from(Profile)) == 0


@pytest.mark.parametrize(
    "overrides",
    [
        {"birthDate": _on_the_day(18)},  # 18 today
        {"birthDate": _on_the_day(100)},
        {"name": "Al"},
        {"username": "abc"},
        {"username": "a" * 20},
        {"interests": ["Music", "Coffee", "Books"]},
        {"interests": ["Music", "Coffee", "Books", "Art", "Food", "Anime", "Dance", "Design"]},
        {"vibes": ["Calm", "Curious", "Funny"]},
        {"firstHangout": ["Campus walk", "Food hunt"]},
        {"redFlags": ["flaky"], "customRedFlag": ""},
        {"redFlags": [], "customRedFlag": "Only my own words"},
        {
            "redFlags": ["flaky", "small_lies", "hot_and_cold", "too_controlling"],
            "customRedFlag": "x" * 100,
        },
        {"bio": "Hi there"},  # 8
        {"bio": "x" * 180},
        {"campusLocation": ""},
        {"identity": "self-describe", "selfDescription": "Genderfluid"},
        {"identity": "private"},
    ],
)
async def test_boundary_values_are_accepted(auth: AuthHarness, overrides: dict[str, Any]) -> None:
    await verified_student(auth)
    status, body = await complete(auth, **_resolved(overrides))
    assert status == 201, body


async def test_all_problems_are_reported_together(auth: AuthHarness) -> None:
    await verified_student(auth)
    status, body = await complete(auth, name="A", bio="short", vibes=[])
    assert status == 422
    assert {"name", "bio", "vibes"} <= set(body["fields"])


def test_answers_shape_matches_the_app() -> None:
    assert set(valid_answers()) == {
        "name", "username", "birthDate", "identity", "selfDescription", "program", "year",
        "semester", "graduationYear", "city", "campusLocation", "intention", "customIntention",
        "interests", "vibes", "campusRhythm", "firstHangout", "redFlags", "customRedFlag",
        "prompts", "bio",
    }  # fmt: skip
