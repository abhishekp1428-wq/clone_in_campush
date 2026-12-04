"""Profile tests: students who are signed in, college-verified and human-verified."""

from __future__ import annotations

import base64
import io
import random
import uuid
from datetime import UTC, date, datetime
from typing import Any

from PIL import Image
from sqlalchemy import update

from app.db.models import User
from app.modules.profiles.rules import today_on_campus
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)
from tests.media.helpers import ensure_profile_photos


def new_email() -> str:
    """A student address in the college's pattern (``25mc1ab2``: batch, branch,
    entry semester, initials, serial), so the card check can match a roll number."""
    pick = random.Random(uuid.uuid4().int)
    letters = "abcdefghijklmnopqrstuvwxyz"
    return (
        f"{pick.randint(10, 99)}{pick.choice(letters)}{pick.choice(letters)}"
        f"{pick.randint(1, 8)}{pick.choice(letters)}{pick.choice(letters)}"
        f"{pick.randint(1, 999)}@example.edu"
    )


def card_photo() -> str:
    """A photo the local card reader accepts (it reads nothing; any picture will do)."""
    out = io.BytesIO()
    Image.new("RGB", (800, 520), "white").save(out, "JPEG")
    return base64.b64encode(out.getvalue()).decode("ascii")


async def pass_card_check(harness: AuthHarness, user_id: str) -> None:
    """Marks the card check passed, straight in the database. The check itself
    (and the bonus swaps it gives) is tested in ``tests/verification/test_id_card``;
    everywhere else a student simply has it done, as every real one will."""
    await harness.db.execute(
        update(User).where(User.id == uuid.UUID(user_id)).values(id_verified_at=datetime.now(UTC))
    )
    await harness.db.commit()


async def verified_student(harness: AuthHarness, email: str | None = None) -> dict[str, Any]:
    """Signs a new student in and passes the (local) live check through the API.

    In a fresh browser: signing in over another student's cookie ends that
    student's session, so a test keeping someone else's cookies to act as them
    later must not have this sign in on top of them.
    """
    harness.client.cookies.clear()
    signed_in = await harness.sign_in(email or new_email())
    session = (await harness.client.post("/v1/verification/liveness/sessions")).json()
    decision = (
        await harness.client.post(f"/v1/verification/liveness/sessions/{session['id']}/result")
    ).json()
    assert decision["humanVerified"] is True
    await pass_card_check(harness, signed_in["user"]["id"])
    signed_in["user"]["idVerified"] = True
    signed_in["user"]["humanVerified"] = True
    return signed_in


def birth_date_for_age(age: int) -> str:
    """A birth date that makes someone exactly ``age`` today, on the campus calendar."""
    today = today_on_campus()
    return date(today.year - age, today.month, min(today.day, 28)).isoformat()


def valid_answers(**overrides: Any) -> dict[str, Any]:
    answers: dict[str, Any] = {
        "name": "Aarushi Sharma",
        "username": f"aarushi{uuid.uuid4().hex[:6]}",
        "birthDate": birth_date_for_age(20),
        "identity": "woman",
        "selfDescription": "",
        "program": "Computer Science",
        "year": "2nd year",
        "semester": "Semester 3",
        "graduationYear": str(today_on_campus().year + 2),
        "city": "Gwalior",
        "campusLocation": "Hostel",
        "intention": "slow_burn",
        "customIntention": "",
        "interests": ["Music", "Coffee", "Books", "Chess club"],
        "vibes": ["Calm", "Curious"],
        "campusRhythm": ["Library regular"],
        "firstHangout": ["Campus walk"],
        "redFlags": ["flaky", "small_lies"],
        "customRedFlag": "Disappearing for days without a word",
        "prompts": [
            {"question": "My ideal Sunday is…", "answer": "Chai, a long walk, no plans."},
            {"question": "I'm surprisingly good at…", "answer": "Remembering birthdays."},
        ],
        "bio": "Tea, trees and terrible puns. Ask me about my playlist.",
    }
    answers.update(overrides)
    return answers


async def complete(
    harness: AuthHarness, *, photos: int = 2, **overrides: Any
) -> tuple[int, dict[str, Any]]:
    """Completes onboarding, first making sure the profile has ``photos`` photos
    (uploaded and processed for real, as the app does)."""
    await ensure_profile_photos(harness, photos)
    response = await harness.client.post(
        "/v1/profile/onboarding/complete", json=valid_answers(**overrides)
    )
    return response.status_code, response.json()
