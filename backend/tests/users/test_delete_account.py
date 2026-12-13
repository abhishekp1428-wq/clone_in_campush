"""Deleting an account: hidden at once and held for 30 days with everything in
it; signing in again before then restores it exactly; after that it is erased
(payment records stay, unnamed) and the address can join afresh."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update
from sqlalchemy.exc import OperationalError

from app.core.errors import AppError
from app.db.enums import PaymentProvider, PaymentStatus, UserStatus
from app.db.models import (
    DeletedAccount,
    DuoMessage,
    Like,
    Match,
    MediaAsset,
    Profile,
    StudentRecord,
    User,
    UserSession,
)
from app.db.models.payments import PaymentOrder
from app.modules.auth.users import find_or_create_user
from app.modules.media.service import stored_keys
from app.modules.moderation.policy import can_interact
from app.modules.users import deletion
from app.modules.users.deletion import HELD_FOR, erase_held
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of, sent
from tests.discovery.conftest import Student, act_as, like_directly, make_student, match_directly
from tests.duos.conftest import as_member, like, matched_pair, new_member


async def _delete(auth: AuthHarness, confirm: str = "DELETE") -> httpx.Response:
    return await auth.client.post("/v1/me/delete", json={"confirm": confirm})


async def _count(auth: AuthHarness, model: type, *where: Any) -> int:
    return int(await auth.db.scalar(select(func.count()).select_from(model).where(*where)) or 0)


async def _email(auth: AuthHarness) -> str:
    email: str = (await auth.client.get("/v1/me")).json()["email"]
    return email


async def _thirty_days_pass(auth: AuthHarness, user_id: uuid.UUID) -> int:
    await auth.db.execute(
        update(User)
        .where(User.id == user_id)
        .values(deleted_at=datetime.now(UTC) - HELD_FOR - timedelta(minutes=1))
    )
    await auth.db.commit()
    return await erase_held(
        auth.db,
        auth.app.state.media_storage,
        auth.app.state.settings.auth_secret.get_secret_value(),
    )


async def _paid_order(auth: AuthHarness, student: Student) -> uuid.UUID:
    order = PaymentOrder(
        user_id=student.user_id,
        plan_id="crush_weekly",
        provider=PaymentProvider.RAZORPAY,
        status=PaymentStatus.ACTIVE,
        amount_paise=4900,
        currency="INR",
        razorpay_order_id=f"order_{uuid.uuid4().hex[:14]}",
        razorpay_payment_id=f"pay_{uuid.uuid4().hex[:14]}",
    )
    auth.db.add(order)
    await auth.db.commit()
    return order.id


async def test_it_needs_the_word(auth: AuthHarness) -> None:
    student = await make_student(auth)
    refused = await _delete(auth, confirm="yes")
    assert refused.status_code == 422
    assert refused.json()["code"] == "confirmation_required"
    user = await auth.db.get(User, student.user_id)
    assert user is not None
    assert user.status is UserStatus.ACTIVE


async def test_deleting_hides_them_at_once_and_keeps_everything(auth: AuthHarness) -> None:
    other = await make_student(auth)
    student = await make_student(auth)
    await match_directly(auth, student, other)
    act_as(auth, student)
    photos = await _count(auth, MediaAsset, MediaAsset.owner_id == student.user_id)
    assert photos > 0

    assert (await _delete(auth, confirm="delete")).status_code == 204
    # Signed out here and everywhere.
    assert (await auth.client.get("/v1/me")).status_code == 401
    assert (
        await _count(
            auth,
            UserSession,
            UserSession.user_id == student.user_id,
            UserSession.revoked_at.is_(None),
        )
        == 0
    )
    # Gone for everyone else...
    assert not await can_interact(auth.db, other.user_id, student.user_id)
    act_as(auth, other)
    duos = (await auth.client.get("/v1/matches")).json()["items"]
    [held] = duos
    assert held["partnerDeleted"] is True
    assert held["card"] is None
    # ...but nothing of theirs is lost yet.
    auth.db.expire_all()
    user = await auth.db.get(User, student.user_id)
    assert user is not None
    assert user.status is UserStatus.DELETED
    assert await _count(auth, Profile, Profile.user_id == student.user_id) == 1
    assert await _count(auth, MediaAsset, MediaAsset.owner_id == student.user_id) == photos
    assert user.id_verified_at is not None


async def test_signing_in_within_thirty_days_brings_it_all_back(auth: AuthHarness) -> None:
    other = await make_student(auth)
    student = await make_student(auth)
    await match_directly(auth, student, other)
    act_as(auth, student)
    email = await _email(auth)
    await _delete(auth)

    auth.client.cookies.clear()
    back = await auth.sign_in(email)
    assert back["isNewUser"] is False
    assert uuid.UUID(back["user"]["id"]) == student.user_id
    assert back["user"]["humanVerified"] is True
    assert back["user"]["idVerified"] is True
    assert back["user"]["profileComplete"] is True
    assert (await auth.client.get("/v1/me")).status_code == 200

    act_as(auth, other)
    [duo] = (await auth.client.get("/v1/matches")).json()["items"]
    assert duo["partnerDeleted"] is False
    assert duo["card"] is not None
    assert await can_interact(auth.db, other.user_id, student.user_id)


async def test_after_thirty_days_everything_of_theirs_is_erased(auth: AuthHarness) -> None:
    other = await make_student(auth)
    student = await make_student(auth)
    await like_directly(auth, student, other)
    await like_directly(auth, other, student)
    act_as(auth, student)
    order_id = await _paid_order(auth, student)
    owned = select(MediaAsset).where(MediaAsset.owner_id == student.user_id)
    keys = [k for a in (await auth.db.scalars(owned)).all() for k in stored_keys(a) if k]
    storage = auth.app.state.media_storage
    assert keys
    await _delete(auth)
    # Not before its time.
    assert await erase_held(auth.db, storage, "x" * 40) == 0

    assert await _thirty_days_pass(auth, student.user_id) == 1
    assert await _count(auth, User, User.id == student.user_id) == 0
    assert await _count(auth, Profile, Profile.user_id == student.user_id) == 0
    assert await _count(auth, MediaAsset, MediaAsset.owner_id == student.user_id) == 0
    assert await _count(auth, Like, Like.from_user_id == student.user_id) == 0
    assert await _count(auth, Like, Like.to_user_id == student.user_id) == 0
    assert await _count(auth, StudentRecord, StudentRecord.user_id == student.user_id) == 0
    assert await _count(auth, User, User.id == other.user_id) == 1
    for key in keys:
        assert await storage.read(key, 10_000_000) is None, key
    kept = await auth.db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.id == order_id)
        .execution_options(populate_existing=True)
    )
    assert kept is not None
    assert kept.user_id is None
    assert kept.amount_paise == 4900


async def test_each_duo_goes_whole_and_a_stopped_erase_carries_on(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The account's Duos go one transaction at a time, then the account. A run
    that stops part way leaves every Duo whole (or gone), the rest still showing a
    deleted account, and the next run finishes the job."""
    pair, third = await matched_pair(auth), await new_member(auth)
    as_member(auth, third)
    await like(auth, pair.a.student)
    as_member(auth, pair.a)
    second_duo = (await like(auth, third.student))["matchId"]
    duos = {pair.duo_id: pair.b, second_duo: third}
    for duo_id, partner in duos.items():
        async with client_of(auth, pair.a) as leaving, client_of(auth, partner) as staying:
            await sent(leaving, duo_id, "hello")
            await sent(staying, duo_id, "hi")
    as_member(auth, pair.a)
    pictured = select(Profile.has_ready_photo).where(Profile.user_id == pair.a.student.user_id)
    assert await auth.db.scalar(pictured) is True
    assert (await _delete(auth)).status_code == 204

    real_erase_duo = deletion.erase_duo
    erased: list[uuid.UUID] = []

    async def stops_after_one(db: Any, duo_id: uuid.UUID) -> None:
        if erased:
            raise OperationalError("DELETE FROM matches", {}, Exception("connection lost"))
        await real_erase_duo(db, duo_id)
        erased.append(duo_id)

    monkeypatch.setattr(deletion, "erase_duo", stops_after_one)
    assert await _thirty_days_pass(auth, pair.a.student.user_id) == 0  # postponed
    [gone] = erased
    kept = next(duo_id for duo_id in duos if uuid.UUID(duo_id) != gone)
    assert await _count(auth, Match, Match.id == gone) == 0
    assert await _count(auth, DuoMessage, DuoMessage.match_id == gone) == 0
    assert await _count(auth, DuoMessage, DuoMessage.match_id == uuid.UUID(kept)) == 2
    assert await _count(auth, User, User.id == pair.a.student.user_id) == 1
    # Its photos left storage before the stop: Discover no longer counts them.
    assert await auth.db.scalar(pictured.execution_options(populate_existing=True)) is False
    act_as(auth, duos[str(gone)].student)
    assert (await auth.client.get("/v1/matches")).json()["items"] == []
    act_as(auth, duos[kept].student)
    [still] = (await auth.client.get("/v1/matches")).json()["items"]
    assert (still["matchId"], still["partnerDeleted"], still["card"]) == (kept, True, None)

    monkeypatch.setattr(deletion, "erase_duo", real_erase_duo)
    assert await erase_held(auth.db, auth.app.state.media_storage, "x" * 40) == 1
    assert await _count(auth, User, User.id == pair.a.student.user_id) == 0
    assert await _count(auth, Match, Match.id.in_([uuid.UUID(d) for d in duos])) == 0
    assert await _count(auth, DuoMessage, DuoMessage.match_id == uuid.UUID(kept)) == 0
    assert (await auth.client.get("/v1/matches")).json()["items"] == []
    assert await _count(auth, User, User.id == pair.b.student.user_id) == 1


async def test_once_erased_the_address_joins_afresh(auth: AuthHarness) -> None:
    student = await make_student(auth)
    email = await _email(auth)
    await _delete(auth)
    await _thirty_days_pass(auth, student.user_id)
    # Only a scramble of the address is kept, not the address.
    [kept] = list((await auth.db.scalars(select(DeletedAccount))).all())
    assert email not in kept.email_hash
    assert len(kept.email_hash) == 64

    auth.client.cookies.clear()
    welcome = await auth.sign_in(email)
    assert welcome["isNewUser"] is True
    assert uuid.UUID(welcome["user"]["id"]) != student.user_id
    # A fresh account does both checks again.
    assert welcome["user"]["humanVerified"] is False
    assert welcome["user"]["idVerified"] is False


async def test_a_held_account_can_still_be_banned(auth: AuthHarness) -> None:
    from app.modules.moderation import actions

    student = await make_student(auth)
    email = await _email(auth)
    await _delete(auth)
    user = await auth.db.get(User, student.user_id)
    assert user is not None
    await actions._restrict(auth.db, user, UserStatus.BANNED)
    await auth.db.commit()

    # Signing in doesn't bring a banned account back.
    with pytest.raises(AppError) as refused:
        await find_or_create_user(auth.db, email)
    assert refused.value.code == "account_banned"
    await auth.db.rollback()
    # Still erased on time.
    assert await _thirty_days_pass(auth, student.user_id) == 1


async def test_deleting_needs_a_session(auth: AuthHarness) -> None:
    assert (await _delete(auth)).status_code == 401


async def test_a_request_by_email_deletes_it_as_settings_would(auth: AuthHarness) -> None:
    """campuscrush.cc/delete-account lets someone ask by email; the operator's
    command then does exactly what Settings -> Delete account does, and logs who."""
    import argparse

    from app.cli import _accounts, _parser
    from app.db.models import AuditLog

    student = await make_student(auth)
    act_as(auth, student)
    email = await _email(auth)

    parsed = _parser().parse_args(
        ["accounts", "delete", "--email", email.upper(), "--operator", "ops"]
    )
    assert (parsed.group, parsed.command) == ("accounts", "delete")

    said = await _accounts(parsed, auth.db)
    assert said.startswith(f"deletion started for {email}")
    assert (await auth.client.get("/v1/me")).status_code == 401
    auth.db.expire_all()
    user = await auth.db.get(User, student.user_id)
    assert user is not None
    assert user.status is UserStatus.DELETED
    assert await _count(auth, Profile, Profile.user_id == student.user_id) == 1
    logged = await auth.db.scalar(
        select(AuditLog).where(
            AuditLog.action == "account.deletion_requested_by_email",
            AuditLog.target_id == student.user_id,
        )
    )
    assert logged is not None
    assert logged.details == {"by": "ops"}

    again = argparse.Namespace(email=email, operator="ops")
    assert await _accounts(again, auth.db) == f"{email} is deleted: nothing to delete"
    nobody = argparse.Namespace(email="nobody@example.edu", operator="ops")
    assert await _accounts(nobody, auth.db) == "no account for nobody@example.edu"
    typo = argparse.Namespace(email="not an address", operator="ops")
    assert (await _accounts(typo, auth.db)).startswith("error:")
