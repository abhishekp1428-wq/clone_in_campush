"""Proving which student: the card, the operator's answer, and what is kept.

The photograph holds a name and a roll number, so the rule that matters most
here is that it exists only until a decision is made.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import select

from app.core.config import AppEnv
from app.db.enums import IdCheckStatus, MediaStatus
from app.db.models import IdCardCheck, MediaAsset, User
from tests.auth.conftest import AuthHarness
from tests.campus.conftest import campus_photo
from tests.conftest import make_settings
from tests.profiles.conftest import verified_student


async def _card(auth: AuthHarness, kind: str = "college_id") -> Any:
    asset_id = await campus_photo(auth, purpose="id_card")
    return await auth.client.post(
        "/v1/verification/id-card", json={"kind": kind, "mediaAssetId": asset_id}
    )


async def test_a_card_is_sent_and_answered_and_the_photo_does_not_outlive_it(
    auth: AuthHarness,
) -> None:
    await verified_student(auth)
    before = await auth.client.get("/v1/verification/id-card")
    assert before.json()["status"] == "none"

    sent = await _card(auth)
    assert sent.status_code == 200, sent.text
    # Local development answers for itself: a queue nobody works would block
    # every sign-up on a developer's machine.
    assert sent.json()["status"] == "approved"

    check = await auth.db.scalar(select(IdCardCheck).execution_options(populate_existing=True))
    assert check is not None
    assert check.status is IdCheckStatus.APPROVED
    # The decision survives; the image does not.
    assert check.media_asset_id is None
    asset = await auth.db.scalar(select(MediaAsset).where(MediaAsset.purpose == "id_card"))
    assert asset is not None
    assert asset.status is MediaStatus.DELETED
    assert asset.purged_at is not None


async def test_the_student_is_never_handed_the_photo_back(auth: AuthHarness) -> None:
    await verified_student(auth)
    await _card(auth)
    shown = (await auth.client.get("/v1/verification/id-card")).json()
    assert set(shown) == {"status", "kind", "reason", "submittedAt", "decidedAt"}
    assert "mediaAssetId" not in shown
    assert "photoUrl" not in shown


async def test_only_one_card_waits_at_a_time(auth: AuthHarness) -> None:
    # Without auto-approval the first one stays pending, as in production.
    async for harness in _manual_review(auth):
        await verified_student(harness)
        first = await _card(harness)
        assert first.json()["status"] == "pending"
        again = await _card(harness)
        assert again.status_code == 409
        assert again.json()["code"] == "id_check_pending"


async def _manual_review(auth: AuthHarness) -> Any:
    """The same harness with an operator doing the checking."""
    auth.app.state.settings = make_settings(id_check_auto_approve=False)
    yield auth


async def test_a_refusal_says_what_to_fix_and_lets_them_try_again(auth: AuthHarness) -> None:
    async for harness in _manual_review(auth):
        await verified_student(harness)
        await _card(harness)
        check = await harness.db.scalar(
            select(IdCardCheck).execution_options(populate_existing=True)
        )
        assert check is not None

        from app.modules.idcheck import service as idcheck

        await idcheck.decide(
            harness.db,
            harness.app.state.media_storage,
            check.id,
            approve=False,
            reason="The photo is too blurry to read.",
            admin_id=None,
        )
        shown = (await harness.client.get("/v1/verification/id-card")).json()
        assert shown["status"] == "rejected"
        assert shown["reason"] == "The photo is too blurry to read."

        # Refused is not final: they can send another.
        again = await _card(harness)
        assert again.status_code == 200, again.text


async def test_approving_a_card_is_what_gives_a_college_to_a_student_without_one(
    auth: AuthHarness,
) -> None:
    """The point of the whole path: someone whose college hasn't issued them an
    address yet gets in because a person looked at their card and said yes."""
    async for harness in _manual_review(auth):
        from app.modules.idcheck import service as idcheck

        email = f"first-year-{uuid.uuid4().hex[:8]}@gmail.com"
        await harness.sign_in(email)
        user = await harness.db.scalar(select(User).where(User.email == email))
        assert user is not None
        # Signed in, and shut out: no address proved a college.
        assert (await harness.client.get("/v1/me/college")).status_code == 403

        # The live check is a separate gate; this path is about the college.
        user.human_verified_at = datetime.now(UTC)
        await harness.db.commit()
        await _card(harness)
        check = await harness.db.scalar(
            select(IdCardCheck).execution_options(populate_existing=True)
        )
        assert check is not None

        await idcheck.decide(
            harness.db,
            harness.app.state.media_storage,
            check.id,
            approve=True,
            reason="",
            admin_id=None,
            college_slug="test-college",
        )

        mine = await harness.client.get("/v1/me/college")
        assert mine.status_code == 200, mine.text
        assert mine.json()["college"]["slug"] == "test-college"


async def test_approving_without_naming_a_college_is_refused(auth: AuthHarness) -> None:
    """An operator must say which college, or the approval would grant nothing
    and the student would stay shut out with no sign of why."""
    async for harness in _manual_review(auth):
        from app.core.errors import AppError
        from app.modules.idcheck import service as idcheck

        email = f"first-year-{uuid.uuid4().hex[:8]}@gmail.com"
        await harness.sign_in(email)
        user = await harness.db.scalar(select(User).where(User.email == email))
        assert user is not None
        # The live check is a separate gate; this path is about the college.
        user.human_verified_at = datetime.now(UTC)
        await harness.db.commit()
        await _card(harness)
        check = await harness.db.scalar(
            select(IdCardCheck).execution_options(populate_existing=True)
        )
        assert check is not None

        with pytest.raises(AppError) as refused:
            await idcheck.decide(
                harness.db,
                harness.app.state.media_storage,
                check.id,
                approve=True,
                reason="",
                admin_id=None,
            )
        assert refused.value.code == "college_required"


async def test_a_refusal_needs_a_reason(auth: AuthHarness) -> None:
    async for harness in _manual_review(auth):
        await verified_student(harness)
        await _card(harness)
        check = await harness.db.scalar(
            select(IdCardCheck).execution_options(populate_existing=True)
        )
        assert check is not None

        from app.core.errors import AppError
        from app.modules.idcheck import service as idcheck

        with pytest.raises(AppError) as refused:
            await idcheck.decide(
                harness.db,
                harness.app.state.media_storage,
                check.id,
                approve=False,
                reason="   ",
                admin_id=None,
            )
        assert refused.value.code == "reason_required"


async def test_auto_approval_is_refused_outside_local_and_test() -> None:
    """A queue that answers itself must never run where real students are."""
    from pydantic import ValidationError

    from tests.conftest import deployed_overrides

    # deployed_overrides already turns it off, so override it back on.
    deployed = {**deployed_overrides(env="production"), "id_check_auto_approve": True}
    with pytest.raises(ValidationError, match="only for local and test"):
        make_settings(**deployed)


async def test_a_photo_meant_for_something_else_is_not_a_card(auth: AuthHarness) -> None:
    await verified_student(auth)
    other = await campus_photo(auth, purpose="campus_post")
    refused = await auth.client.post(
        "/v1/verification/id-card", json={"kind": "college_id", "mediaAssetId": other}
    )
    assert refused.status_code == 422
    assert refused.json()["code"] == "photo_not_found"


async def test_the_environment_defaults_are_sane() -> None:
    assert make_settings().app_env is AppEnv.TEST
    assert make_settings().id_check_auto_approve is True
