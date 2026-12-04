"""Proving which student: the card is checked at once, and only its answer and
its (encrypted) details are kept. Every name and number here is made up.

The local card reader stands in for Amazon in most tests (it answers as if the
photo were a valid card for the address). Tests about refusals swap in a
scripted reader that "reads" exactly the lines given.
"""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update

from app.db.enums import AdminRole, NotificationKind
from app.db.models import AuditLog, IdCardCheck, MediaAsset, Notification, StudentRecord, User
from app.modules.idcheck.reader import CardReaderUnavailableError, TextLine
from tests.admin.test_console import _as_operator, _operator
from tests.auth.conftest import AuthHarness
from tests.profiles.conftest import birth_date_for_age, card_photo, new_email

ADDRESS = "25mc1ab2@example.edu"
SEVENTEEN = (date.today() - timedelta(days=365 * 17)).strftime("%d-%m-%Y")


class ScriptedReader:
    """Reads the given rows off any photo, as Rekognition would return lines."""

    name = "scripted"

    def __init__(self, rows: list[str], fail: bool = False) -> None:
        self.rows = rows
        self.fail = fail
        self.reads = 0

    async def read(self, image: bytes, address: str) -> list[TextLine]:
        self.reads += 1
        if self.fail:
            raise CardReaderUnavailableError
        return [TextLine(row, 0.1, 0.04 + i * 0.06, 0.8, 0.03) for i, row in enumerate(self.rows)]


def college_id(
    *,
    roll: str = "BTMC25O1002",
    name: str = "ABHINAV RAO",
    born: str = "07-03-2004",
    valid: str = "June 2099",
) -> list[str]:
    return [
        "MADHAV INSTITUTE OF TECHNOLOGY & SCIENCE, GWALIOR",
        "DEEMED UNIVERSITY",
        name,
        "Father's Name : VIKRAM RAO",
        f"Enrollment No. : {roll}",
        "Course : B.Tech.",
        "Branch : Mathematics and Computing",
        f"D.O.B. : {born}",
        "Mobile No. : 9876543210",
        "Father's : 9123456780",
        "Mobile No.",
        f"Valid Upto : {valid}",
        "IDENTITY CARD",
    ]


def library_card(*, roll: str = "BTMC25O1002", name: str = "ABHINAV RAO") -> list[str]:
    return [
        "MADHAV INSTITUTE OF TECHNOLOGY & SCIENCE, GWALIOR (M.P.), INDIA",
        "(Declared under Distinct Category by Ministry of Education)",
        "Contact No: 0751-2409300, Website: www.mitsgwalior.in",
        f"Name: {name}",
        "Father Name: VIKRAM RAO",
        "Branch: B.Tech-MAC",
        "Role: Student",
        "Valid Upto: 30-06-2099",
        "Contact No: 9988776655",
        roll,
    ]


async def _live_checked(auth: AuthHarness, email: str = ADDRESS) -> dict[str, Any]:
    auth.client.cookies.clear()
    signed_in = await auth.sign_in(email)
    session = (await auth.client.post("/v1/verification/liveness/sessions")).json()
    await auth.client.post(f"/v1/verification/liveness/sessions/{session['id']}/result")
    return signed_in


async def _send(auth: AuthHarness, kind: str = "college_id", **extra: Any) -> httpx.Response:
    return await auth.client.post(
        "/v1/verification/id-card", json={"kind": kind, "photo": card_photo(), **extra}
    )


def _script(auth: AuthHarness, rows: list[str], fail: bool = False) -> ScriptedReader:
    reader = ScriptedReader(rows, fail)
    auth.app.state.card_reader = reader
    return reader


async def test_a_good_card_is_approved_at_once_and_unlocks_the_app(auth: AuthHarness) -> None:
    student = await _live_checked(auth)
    _script(auth, college_id())
    # Before the card, nothing but the card check is open.
    blocked = await auth.client.get("/v1/discovery/feed")
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "id_verification_required"
    assert (await auth.client.get("/v1/verification/id-card")).json()["status"] == "none"

    sent = await _send(auth)
    assert sent.status_code == 200, sent.text
    assert sent.json()["status"] == "approved"
    assert sent.json()["reason"] is None

    me = (await auth.client.get("/v1/me")).json()
    assert me["idVerified"] is True
    # Past the card gate (what stops them now is the unfinished profile).
    after = await auth.client.get("/v1/discovery/feed")
    assert after.status_code == 200 or after.json()["code"] != "id_verification_required"

    # The thank-you swaps, said once.
    note = await auth.db.scalar(
        select(Notification).where(
            Notification.user_id == uuid.UUID(student["user"]["id"]),
            Notification.kind == NotificationKind.BONUS,
        )
    )
    assert note is not None
    assert note.source_id == "id-verified"


async def test_what_the_card_says_is_kept_encrypted_and_the_photo_not_at_all(
    auth: AuthHarness,
) -> None:
    student = await _live_checked(auth)
    _script(auth, college_id())
    await _send(auth)
    record = await auth.db.get(StudentRecord, uuid.UUID(student["user"]["id"]))
    assert record is not None
    stored = b"".join(
        value
        for value in (record.name, record.roll_number, record.father_name, record.mobile)
        if value is not None
    )
    for plain in (b"ABHINAV", b"BTMC25O1002", b"VIKRAM", b"9876543210"):
        assert plain not in stored
    assert record.card_valid_until == date(2099, 6, 30)
    assert record.date_of_birth_from_card is True
    # Nothing was uploaded anywhere: the photo lived only in the request.
    assert await auth.db.scalar(select(func.count()).select_from(MediaAsset)) == 0
    # And nothing read off the card reached the audit log.
    audits = (await auth.db.scalars(select(AuditLog.details))).all()
    assert "ABHINAV" not in str(audits)
    assert "BTMC25O1002" not in str(audits)


async def test_the_live_check_comes_first(auth: AuthHarness) -> None:
    await auth.sign_in(new_email())
    refused = await _send(auth)
    assert refused.status_code == 403
    assert refused.json()["code"] == "human_verification_required"


@pytest.mark.parametrize(
    ("rows", "reason"),
    [
        (["A PHOTO OF A CAT"], "unreadable"),
        (
            ["SOME OTHER COLLEGE OF ENGINEERING, INDORE", *college_id()[1:]],
            "not_mits_card",
        ),
        (library_card(), "wrong_kind_library_card"),
        (college_id(roll="BTMC24O1002"), "roll_mismatch"),
        (college_id(roll="BTMC25O1009"), "roll_mismatch"),
        (college_id(name="ROHIT RAO"), "initials_mismatch"),
        (college_id(valid="June 2020"), "expired"),
        (college_id(born=SEVENTEEN), "under_18"),
        ([r for r in college_id() if not r.startswith("Enrollment")], "roll_unreadable"),
    ],
)
async def test_a_card_that_doesnt_prove_this_student_is_refused_and_says_why(
    auth: AuthHarness, rows: list[str], reason: str
) -> None:
    await _live_checked(auth)
    _script(auth, rows)
    sent = await _send(auth)
    assert sent.status_code == 200, sent.text
    body = sent.json()
    assert body["status"] == "rejected"
    assert body["reason"] == reason
    assert body["message"]
    # Still locked out, and free to try again with a better photo.
    assert (await auth.client.get("/v1/me")).json()["idVerified"] is False
    assert (await auth.client.get("/v1/verification/id-card")).json()["reason"] == reason


async def test_an_address_with_no_roll_number_cannot_be_matched(auth: AuthHarness) -> None:
    await _live_checked(auth, "principal@example.edu")
    _script(auth, college_id())
    assert (await _send(auth)).json()["reason"] == "address_has_no_roll"


async def test_a_library_card_needs_a_typed_birth_date(auth: AuthHarness) -> None:
    await _live_checked(auth)
    _script(auth, library_card())
    missing = await _send(auth, "library_card")
    assert missing.status_code == 422
    assert missing.json()["code"] == "date_of_birth_required"

    young = await _send(auth, "library_card", dateOfBirth=birth_date_for_age(17))
    assert young.json()["reason"] == "under_18"

    ok = await _send(auth, "library_card", dateOfBirth=birth_date_for_age(19))
    assert ok.json()["status"] == "approved", ok.text
    record = await auth.db.scalar(select(StudentRecord))
    assert record is not None
    assert record.date_of_birth_from_card is False


async def test_the_same_roll_number_on_a_second_account_is_card_in_use(auth: AuthHarness) -> None:
    first, second = "25mc1ab2@example.edu", "25mc1ab002@example.edu"
    _script(auth, college_id())
    await _live_checked(auth, first)
    assert (await _send(auth)).json()["status"] == "approved"
    await _live_checked(auth, second)
    _script(auth, college_id())
    refused = await _send(auth)
    assert refused.json()["reason"] == "card_in_use"


async def test_an_approved_student_is_not_checked_again(auth: AuthHarness) -> None:
    await _live_checked(auth)
    _script(auth, college_id())
    await _send(auth)
    again = await _send(auth)
    assert again.status_code == 409
    assert again.json()["code"] == "id_check_done"


async def test_when_the_reader_is_down_nothing_is_decided(auth: AuthHarness) -> None:
    await _live_checked(auth)
    _script(auth, [], fail=True)
    down = await _send(auth)
    assert down.status_code == 503
    assert down.json()["code"] == "id_check_unavailable"
    assert await auth.db.scalar(select(func.count()).select_from(IdCardCheck)) == 0


async def test_a_sideways_card_is_read_after_turning_it(auth: AuthHarness) -> None:
    await _live_checked(auth)

    class Sideways(ScriptedReader):
        """Finds nothing the way up the photo was taken; reads it turned."""

        async def read(self, image: bytes, address: str) -> list[TextLine]:
            lines = await super().read(image, address)
            return [] if self.reads == 1 else lines

    reader = Sideways(college_id())
    auth.app.state.card_reader = reader
    assert (await _send(auth)).json()["status"] == "approved"
    assert reader.reads == 2


async def test_a_photo_that_isnt_a_photo_is_refused(auth: AuthHarness) -> None:
    await _live_checked(auth)
    sent = await auth.client.post(
        "/v1/verification/id-card", json={"kind": "college_id", "photo": "bm90IGEgcGhvdG8="}
    )
    assert sent.status_code == 422
    assert sent.json()["code"] == "photo_unusable"


async def test_card_photos_cant_be_uploaded_as_media_any_more(auth: AuthHarness) -> None:
    await _live_checked(auth)
    _script(auth, college_id())
    await _send(auth)
    refused = await auth.client.post(
        "/v1/media/uploads",
        json={"contentType": "image/jpeg", "bytes": 1000, "purpose": "id_card"},
    )
    assert refused.status_code == 422


async def test_only_the_owner_role_sees_the_card_details_and_each_look_is_logged(
    auth: AuthHarness,
) -> None:
    student = await _live_checked(auth)
    _script(auth, college_id())
    await _send(auth)
    user_id = student["user"]["id"]

    _, moderator = await _operator(auth, AdminRole.MODERATOR)
    _as_operator(auth, moderator)
    assert (await auth.client.get(f"/v1/admin/users/{user_id}/student-record")).status_code == 403

    owner, jar = await _operator(auth, AdminRole.ADMIN)
    _as_operator(auth, jar)
    shown = await auth.client.get(f"/v1/admin/users/{user_id}/student-record")
    assert shown.status_code == 200, shown.text
    body = shown.json()
    assert body["name"] == "ABHINAV RAO"
    assert body["rollNumber"] == "BTMC25O1002"
    assert body["fatherName"] == "VIKRAM RAO"
    assert body["mobile"] == "9876543210"
    assert body["fatherMobile"] == "9123456780"
    assert body["dateOfBirth"] == "2004-03-07"
    looked = await auth.db.scalar(
        select(AuditLog).where(AuditLog.action == "admin.student_record_viewed")
    )
    assert looked is not None
    assert looked.actor_admin_id == owner.id


async def test_a_card_past_its_validity_has_to_be_checked_again(auth: AuthHarness) -> None:
    from app.modules.idcheck.service import retire_expired_cards

    student = await _live_checked(auth)
    _script(auth, college_id())
    await _send(auth)
    user_id = uuid.UUID(student["user"]["id"])
    await auth.db.execute(
        update(StudentRecord)
        .where(StudentRecord.user_id == user_id)
        .values(card_valid_until=date(2020, 1, 1))
    )
    await auth.db.commit()
    assert await retire_expired_cards(auth.db) == 1
    auth.db.expire_all()
    user = await auth.db.get(User, user_id)
    assert user is not None
    assert user.id_verified_at is None
    assert (await auth.client.get("/v1/discovery/feed")).json()["code"] == (
        "id_verification_required"
    )
    latest = (await auth.client.get("/v1/verification/id-card")).json()
    assert latest["status"] == "none"
    assert latest["reason"] == "card_lapsed"
