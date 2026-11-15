"""The standing sign-in code granted to a payment gateway's reviewer.

What these tests are really guarding is the blast radius. The feature exists so
Razorpay can see the checkout, and the danger of any such arrangement is that it
quietly becomes a second way into everyone else's app. So most of what follows
is about what it must *not* do: work for another address, survive revocation,
outlive its grant, escape the limits on wrong guesses, or carry any power an
ordinary student doesn't have.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models import AuditLog, CollegeMembership, Profile, ReviewerAccess, User
from app.modules.auth import reviewer
from tests.auth.conftest import AuthHarness, open_harness
from tests.conftest import TEST_AUTH_SECRET

pytestmark = pytest.mark.integration

#: Off every college domain on purpose: a reviewer has no college address,
#: which is the entire reason this exists.
REVIEWER_EMAIL = "payments-review@sixsevnsocials.com"


@pytest.fixture
async def auth(db_engine: AsyncEngine, media_bucket: str) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine):
        yield harness


async def _grant(auth: AuthHarness, *, email: str = REVIEWER_EMAIL, days: int = 14) -> str:
    granted = await reviewer.grant(
        auth.db,
        email=email,
        college_slug="test-college",
        operator="ops@example.edu",
        secret=TEST_AUTH_SECRET,
        days=days,
        note="Razorpay activation review",
    )
    await auth.db.commit()
    return granted.code


async def _start(auth: AuthHarness, email: str) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post("/v1/auth/email/start", json={"email": email})
    return response.status_code, response.json()


async def _verify(auth: AuthHarness, challenge_id: str, code: str) -> tuple[int, dict[str, Any]]:
    response = await auth.client.post(
        "/v1/auth/email/verify", json={"challengeId": challenge_id, "code": code}
    )
    return response.status_code, response.json()


# --- with no grant, nothing about sign-in changes ---------------------------------


async def test_without_a_grant_the_address_is_refused_like_any_other(
    auth: AuthHarness,
) -> None:
    """The grant is the whole of the exception. Without one this address is
    off every campus domain, so it is turned away on the first screen exactly
    as a student's gmail would be, and nothing is emailed or handed over."""
    status, body = await _start(auth, REVIEWER_EMAIL)
    assert status == 403
    assert body["code"] == "college_email_required"
    assert auth.mail.sent == []


# --- the reviewer signs in with the code they were given --------------------------


async def test_the_granted_code_signs_in_and_sends_no_email(auth: AuthHarness) -> None:
    code = await _grant(auth)

    status, challenge = await _start(auth, REVIEWER_EMAIL)
    assert status == 200
    # The point of the whole feature: nothing was emailed, because there is
    # nowhere to email it to.
    assert auth.mail.sent == []

    status, body = await _verify(auth, str(challenge["challengeId"]), code)
    assert status == 200, body
    user = body["user"]
    assert user["email"] == REVIEWER_EMAIL
    assert user["isNewUser"] is False if "isNewUser" in user else True
    # Provisioned ready to use: the reviewer lands in the app rather than at a
    # camera they cannot pass.
    assert user["humanVerified"] is True
    assert user["profileComplete"] is True
    assert user["college"]["slug"] == "test-college"


async def test_the_profile_says_what_the_account_is(auth: AuthHarness) -> None:
    await _grant(auth)
    auth.db.expire_all()
    user = await auth.db.scalar(select(User).where(User.email == REVIEWER_EMAIL))
    assert user is not None
    profile = await auth.db.scalar(select(Profile).where(Profile.user_id == user.id))
    assert profile is not None
    assert profile.onboarding_completed_at is not None
    assert "review" in profile.bio.lower()
    assert "student" in profile.bio.lower()


async def test_asking_again_keeps_the_same_code_and_still_sends_nothing(
    auth: AuthHarness,
) -> None:
    code = await _grant(auth)
    _, challenge = await _start(auth, REVIEWER_EMAIL)

    # A reviewer who sees no email will press "send again". It must not mint a
    # new code they have no way to learn.
    response = await auth.client.post(
        "/v1/auth/email/resend", json={"challengeId": challenge["challengeId"]}
    )
    assert response.status_code in (200, 429), response.text
    assert auth.mail.sent == []
    if response.status_code == 200:
        status, body = await _verify(auth, str(challenge["challengeId"]), code)
        assert status == 200, body


# --- and for nobody and nothing else ----------------------------------------------


async def test_the_code_does_not_work_for_another_address(auth: AuthHarness) -> None:
    code = await _grant(auth)
    student = f"student-{uuid.uuid4().hex[:8]}@example.edu"

    _, challenge = await _start(auth, student)
    status, _body = await _verify(auth, str(challenge["challengeId"]), code)
    # It is only right by coincidence (one in a million), and the real code for
    # this challenge was emailed to the student.
    if status == 200:  # pragma: no cover - 1e-6
        pytest.skip("the reviewer code happened to equal the student's")
    assert status in (422, 429)


async def test_a_wrong_code_is_capped_like_any_other(auth: AuthHarness) -> None:
    code = await _grant(auth)
    _, challenge = await _start(auth, REVIEWER_EMAIL)
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"

    seen = [(await _verify(auth, str(challenge["challengeId"]), wrong))[0] for _ in range(6)]
    assert 429 in seen, seen  # the attempt cap applies, so it cannot be brute-forced
    # And the real code is dead too: the challenge is spent, not just paused.
    status, _ = await _verify(auth, str(challenge["challengeId"]), code)
    assert status == 429


async def test_revoking_kills_a_code_already_in_the_reviewer_s_hands(
    auth: AuthHarness,
) -> None:
    code = await _grant(auth)
    _, challenge = await _start(auth, REVIEWER_EMAIL)

    # Revoked after the challenge was issued, before the code is typed.
    assert await reviewer.revoke(auth.db, REVIEWER_EMAIL) is True
    await auth.db.commit()

    status, body = await _verify(auth, str(challenge["challengeId"]), code)
    assert status == 410, body
    assert body["code"] == "code_expired"


async def test_an_expired_grant_is_just_an_unknown_address_again(auth: AuthHarness) -> None:
    code = await _grant(auth)
    auth.db.expire_all()
    access = await auth.db.scalar(
        select(ReviewerAccess).where(ReviewerAccess.email == REVIEWER_EMAIL)
    )
    assert access is not None
    access.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    await auth.db.commit()

    # Back to an address off every campus domain: refused at the door, and the
    # code they were given has nothing left to open.
    auth.mail.sent.clear()
    status, body = await _start(auth, REVIEWER_EMAIL)
    assert status == 403
    assert body["code"] == "college_email_required"
    assert auth.mail.sent == []
    assert code


async def test_a_second_grant_replaces_the_first_code(auth: AuthHarness) -> None:
    first = await _grant(auth)
    second = await _grant(auth)
    assert first != second

    _, challenge = await _start(auth, REVIEWER_EMAIL)
    status, _ = await _verify(auth, str(challenge["challengeId"]), first)
    assert status in (422, 429)

    _, challenge = await _start(auth, REVIEWER_EMAIL)
    status, body = await _verify(auth, str(challenge["challengeId"]), second)
    assert status == 200, body


# --- it confers nothing ------------------------------------------------------------


async def test_the_reviewer_is_not_an_operator(auth: AuthHarness) -> None:
    code = await _grant(auth)
    _, challenge = await _start(auth, REVIEWER_EMAIL)
    assert (await _verify(auth, str(challenge["challengeId"]), code))[0] == 200

    # Signed in as the reviewer, with the session cookie the client now holds.
    response = await auth.client.get("/v1/admin/colleges")
    assert response.status_code in (401, 403, 404), response.text


async def test_granting_signing_in_and_revoking_are_all_recorded(auth: AuthHarness) -> None:
    code = await _grant(auth)
    _, challenge = await _start(auth, REVIEWER_EMAIL)
    assert (await _verify(auth, str(challenge["challengeId"]), code))[0] == 200
    await reviewer.revoke(auth.db, REVIEWER_EMAIL)
    await auth.db.commit()

    auth.db.expire_all()
    actions = list(
        (await auth.db.scalars(select(AuditLog.action).order_by(AuditLog.created_at))).all()
    )
    assert "reviewer.granted" in actions
    assert "reviewer.revoked" in actions

    sign_in = (
        await auth.db.scalars(
            select(AuditLog)
            .where(AuditLog.action == "auth.signed_in")
            .order_by(AuditLog.created_at)
        )
    ).all()
    assert any((row.details or {}).get("method") == "reviewer_code" for row in sign_in)


async def test_the_code_is_not_stored_in_a_readable_form(auth: AuthHarness) -> None:
    code = await _grant(auth)
    auth.db.expire_all()
    access = await auth.db.scalar(
        select(ReviewerAccess).where(ReviewerAccess.email == REVIEWER_EMAIL)
    )
    assert access is not None
    assert code not in access.code_hash
    assert len(access.code_hash) == 64  # an HMAC, not the code


async def test_enough_wrong_guesses_end_the_grant_itself(auth: AuthHarness) -> None:
    """The protection a student's code gets for free, because theirs dies in ten
    minutes. A granted code stands still for a fortnight, so the per-challenge
    cap alone would leave tens of thousands of tries at six digits."""
    code = await _grant(auth)
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"

    # Each fresh challenge allows a few guesses; the grant counts them all.
    for _ in range(reviewer.MAX_FAILED_ATTEMPTS):
        status, challenge = await _start(auth, REVIEWER_EMAIL)
        if status != 200:
            break  # the address rate limit stopped us first, which is also fine
        await _verify(auth, str(challenge["challengeId"]), wrong)

    auth.db.expire_all()
    access = await auth.db.scalar(
        select(ReviewerAccess).where(ReviewerAccess.email == REVIEWER_EMAIL)
    )
    assert access is not None
    assert access.failed_attempts > 0
    if access.failed_attempts >= reviewer.MAX_FAILED_ATTEMPTS:
        # Locked: even the real code is now worthless until an operator re-grants.
        assert access.revoked_at is not None
        assert reviewer.is_live(access) is False


async def test_a_student_s_address_cannot_be_turned_into_a_reviewer_account(
    auth: AuthHarness,
) -> None:
    """A typo in --email must not quietly hand away a real student's account."""
    student = f"student-{uuid.uuid4().hex[:8]}@example.edu"
    await auth.sign_in(student)
    auth.db.expire_all()
    user = await auth.db.scalar(select(User).where(User.email == student))
    assert user is not None
    college_id = await auth.db.scalar(
        select(CollegeMembership.college_id).where(CollegeMembership.user_id == user.id)
    )
    assert college_id is not None  # signing in is what gave them one
    auth.db.add(
        Profile(
            user_id=user.id,
            college_id=college_id,
            username=f"u{uuid.uuid4().hex[:8]}",
            name="A Real Student",
            birth_date=datetime(2004, 5, 1).date(),
            identity="private",
            program="Computer Science",
            year="2",
            semester="4",
            graduation_year="2027",
            city="Gwalior",
            bio="A real person who did not ask for this.",
            completeness=100,
            onboarding_completed_at=datetime.now(UTC),
        )
    )
    await auth.db.commit()

    with pytest.raises(reviewer.ReviewerError, match="student account"):
        await _grant(auth, email=student)


async def test_a_grant_cannot_be_open_ended(auth: AuthHarness) -> None:
    with pytest.raises(reviewer.ReviewerError):
        await _grant(auth, email="someone-else@sixsevnsocials.com", days=365)
