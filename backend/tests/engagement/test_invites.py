"""Invites: a code each, swaps for both sides, and nothing a guesser can farm.

Everyone can invite. A friend who joins with the code gets 3 swaps and so does
the student who invited them (up to 10 friends a month). The friend's first
purchase pays both again: 5 and 2 for Crush, 10 and 5 for Crush+.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update

from app.db.enums import NotificationKind, SwapBonusReason, UserStatus
from app.db.models import DeletedAccount, Notification, User
from app.modules.engagement import invites
from app.modules.likes import bonuses
from app.modules.users.deletion import HELD_FOR, erase_held
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import Student, act_as, make_student
from tests.engagement.conftest import bonus_of, my_invite, redeem
from tests.profiles.conftest import new_email, verified_student


async def _erased(auth: AuthHarness, student: Student) -> None:
    """A deleted account's 30 days pass and it is erased."""
    await auth.db.execute(
        update(User)
        .where(User.id == student.user_id)
        .values(deleted_at=datetime.now(UTC) - HELD_FOR - timedelta(minutes=1))
    )
    await auth.db.commit()
    secret = auth.app.state.settings.auth_secret.get_secret_value()
    assert await erase_held(auth.db, auth.app.state.media_storage, secret) == 1


async def _pair(auth: AuthHarness) -> tuple[Student, str, Student]:
    """Abhishek (with his code) and Gaurav, who has just joined; Gaurav is signed in."""
    abhishek = await make_student(auth)
    code = (await my_invite(auth))["code"]
    gaurav = await make_student(auth)
    return abhishek, code, gaurav


async def test_every_student_has_a_code_and_keeps_it(auth: AuthHarness) -> None:
    await make_student(auth)
    first = await my_invite(auth)
    again = await my_invite(auth)
    assert first["code"] == again["code"]
    assert len(first["code"]) == invites.CODE_LENGTH
    assert all(char in invites.ALPHABET for char in first["code"])
    # The rules, in the server's own numbers.
    assert (first["joinBonus"], first["crushBonus"], first["crushPlusBonus"]) == (3, 5, 10)
    assert first["monthlyLimit"] == 10


async def test_a_friend_joining_pays_both(auth: AuthHarness) -> None:
    abhishek, code, gaurav = await _pair(auth)
    response = await redeem(auth, code)
    assert response.status_code == 200, response.text
    assert response.json()["bonus"] == 3
    assert await bonus_of(auth) == 3

    act_as(auth, abhishek)
    assert await bonus_of(auth) == 3
    mine = await my_invite(auth)
    assert (mine["friendsJoined"], mine["swapsEarned"]) == (1, 3)
    told = await auth.db.scalar(
        select(Notification).where(
            Notification.user_id == abhishek.user_id, Notification.kind == NotificationKind.BONUS
        )
    )
    assert told is not None
    assert told.title == "+3 bonus swaps"
    assert gaurav.user_id != abhishek.user_id


async def test_a_code_is_typed_any_way(auth: AuthHarness) -> None:
    """Lower case, spaces and dashes are what people type; they still count."""
    _, code, _ = await _pair(auth)
    typed = f" {code[:3].lower()}-{code[3:].lower()} "
    assert (await redeem(auth, typed)).status_code == 200


async def test_a_student_enters_only_one_code(auth: AuthHarness) -> None:
    _, code, _ = await _pair(auth)
    assert (await redeem(auth, code)).status_code == 200
    again = await redeem(auth, code)
    assert again.status_code == 409
    assert again.json()["code"] == "already_invited"
    assert await bonus_of(auth) == 3


async def test_your_own_code_doesnt_count(auth: AuthHarness) -> None:
    await make_student(auth)
    refused = await redeem(auth, (await my_invite(auth))["code"])
    assert refused.status_code == 422
    assert refused.json()["code"] == "own_invite_code"
    assert await bonus_of(auth) == 0


async def test_two_students_cant_invite_each_other(auth: AuthHarness) -> None:
    abhishek, code, gaurav = await _pair(auth)
    assert (await redeem(auth, code)).status_code == 200
    gauravs_code = (await my_invite(auth))["code"]
    act_as(auth, abhishek)  # also new, so his window is open
    refused = await redeem(auth, gauravs_code)
    assert refused.status_code == 422
    assert refused.json()["code"] == "invited_each_other"
    assert gaurav.user_id is not None


async def test_an_unknown_code_is_not_found(auth: AuthHarness) -> None:
    await make_student(auth)
    for typed in ("ZZZZZZ", "abc", "!!!!!!", "0O1IL0"):
        refused = await redeem(auth, typed)
        assert refused.status_code == 404, typed
        assert refused.json()["code"] == "invite_code_not_found"


async def test_guessing_codes_is_cut_off(auth: AuthHarness) -> None:
    """A code is six characters: guessing is bounded at ten tries an hour."""
    _, code, _ = await _pair(auth)
    for _ in range(10):
        assert (await redeem(auth, "ZZZZZZ")).status_code == 404
    blocked = await redeem(auth, code)  # even the right one, once the hour is used
    assert blocked.status_code == 429
    assert await bonus_of(auth) == 0


async def test_codes_are_for_new_students(auth: AuthHarness) -> None:
    """Two old friends can't hand each other swaps by swapping codes."""
    _, code, gaurav = await _pair(auth)
    await auth.db.execute(
        update(User)
        .where(User.id == gaurav.user_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=15))
    )
    await auth.db.commit()
    assert (await my_invite(auth))["redeemUntil"] is None
    refused = await redeem(auth, code)
    assert refused.status_code == 422
    assert refused.json()["code"] == "invite_window_closed"


async def test_a_code_waits_for_a_finished_sign_up(auth: AuthHarness) -> None:
    """Swaps go to real students: the live check passed and the profile done."""
    await make_student(auth)
    code = (await my_invite(auth))["code"]
    auth.client.cookies.clear()
    await verified_student(auth)  # live check passed, no profile yet
    refused = await redeem(auth, code)
    assert refused.status_code == 422
    assert refused.json()["code"] == "finish_signup_first"


async def test_leaving_and_coming_back_does_not_pay_the_bonus_twice(auth: AuthHarness) -> None:
    """Deleting an account and, once it is erased, signing up again on the same
    address is allowed and free. What it must not do is mint swaps: a friend's code pays both
    sides, so a pair could otherwise loop it for as long as they liked."""
    abhishek = await make_student(auth)
    code = (await my_invite(auth))["code"]

    gaurav_email = new_email()
    gaurav = await make_student(auth, email=gaurav_email)
    assert (await auth.client.post("/v1/me/delete", json={"confirm": "DELETE"})).status_code == 204
    await _erased(auth, gaurav)

    await make_student(auth, email=gaurav_email)
    refused = await redeem(auth, code)
    assert refused.status_code == 422, refused.text
    assert refused.json()["code"] == "invite_bonus_held"
    assert await bonus_of(auth) == 0
    act_as(auth, abhishek)
    assert (await my_invite(auth))["friendsJoined"] == 0


async def test_the_hold_lifts_after_thirty_days(auth: AuthHarness) -> None:
    await make_student(auth)
    code = (await my_invite(auth))["code"]

    gaurav_email = new_email()
    gaurav = await make_student(auth, email=gaurav_email)
    await auth.client.post("/v1/me/delete", json={"confirm": "DELETE"})
    await _erased(auth, gaurav)
    await auth.db.execute(
        update(DeletedAccount).values(deleted_at=datetime.now(UTC) - timedelta(days=31))
    )
    await auth.db.commit()

    await make_student(auth, email=gaurav_email)
    assert (await redeem(auth, code)).status_code == 200
    assert await bonus_of(auth) == 3


async def test_a_suspended_students_code_stops_working(auth: AuthHarness) -> None:
    abhishek, code, _ = await _pair(auth)
    await auth.db.execute(
        update(User).where(User.id == abhishek.user_id).values(status=UserStatus.SUSPENDED)
    )
    await auth.db.commit()
    refused = await redeem(auth, code)
    assert refused.status_code == 404
    assert await bonus_of(auth) == 0


async def test_ten_rewarded_friends_a_month(auth: AuthHarness) -> None:
    """Past ten, the inviter's swaps stop; the new student still gets theirs."""
    abhishek, code, _ = await _pair(auth)
    for _ in range(invites.INVITES_PER_MONTH):
        await bonuses.grant(
            auth.db, abhishek.user_id, SwapBonusReason.INVITED_A_FRIEND, 3, ref=str(uuid.uuid4())
        )
    await auth.db.commit()
    assert (await redeem(auth, code)).status_code == 200
    assert await bonus_of(auth) == 3
    act_as(auth, abhishek)
    assert await bonus_of(auth) == 30  # the ten before, and nothing for the eleventh


async def test_a_friends_first_purchase_pays_both_once(auth: AuthHarness) -> None:
    abhishek, code, gaurav = await _pair(auth)
    assert (await redeem(auth, code)).status_code == 200

    await invites.reward_first_purchase(auth.db, gaurav.user_id, "crush_weekly")
    await auth.db.commit()
    assert await bonus_of(auth) == 3 + 2
    act_as(auth, abhishek)
    assert await bonus_of(auth) == 3 + 5

    # Only the first purchase counts, whatever comes next.
    await invites.reward_first_purchase(auth.db, gaurav.user_id, "crush_plus_monthly")
    await auth.db.commit()
    assert await bonus_of(auth) == 3 + 5
    mine = await my_invite(auth)
    assert mine["swapsEarned"] == 8


async def test_crush_plus_pays_more(auth: AuthHarness) -> None:
    abhishek, code, gaurav = await _pair(auth)
    assert (await redeem(auth, code)).status_code == 200
    await invites.reward_first_purchase(auth.db, gaurav.user_id, "crush_plus_monthly")
    await auth.db.commit()
    assert await bonus_of(auth) == 3 + 5
    act_as(auth, abhishek)
    assert await bonus_of(auth) == 3 + 10


async def test_a_purchase_without_an_invite_pays_nobody_extra(auth: AuthHarness) -> None:
    student = await make_student(auth)
    await invites.reward_first_purchase(auth.db, student.user_id, "crush_plus_monthly")
    await auth.db.commit()
    assert await bonus_of(auth) == 0


async def test_the_invite_endpoints_need_a_student(auth: AuthHarness) -> None:
    assert (await auth.client.get("/v1/me/invite")).status_code == 401
    assert (await redeem(auth, "ABCDEF")).status_code == 401
    counted = await auth.db.scalar(select(func.count()).select_from(User))
    assert counted == 0
