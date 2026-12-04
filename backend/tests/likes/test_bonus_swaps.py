"""Swaps beyond the plan: liking back is free, and earned bonus swaps.

Free's five run out for good, so a free student needs some way to keep going
that isn't paying: answering someone who already said yes costs nothing (it is
how matches happen), and an approved college ID earns two more.
"""

from __future__ import annotations

from sqlalchemy import func, select, update

from app.db.enums import SwapBonusReason
from app.db.models import Like, SwapBonus, User
from app.modules.likes import bonuses
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import Student, make_student
from tests.likes.conftest import Target, likeable, liked, quota
from tests.profiles.conftest import card_photo


async def _spend_all_free(auth: AuthHarness) -> None:
    for _ in range(7):
        assert (await liked(auth, await likeable(auth)))["outcome"] == "liked"
    assert (await quota(auth))["remaining"] == 0


async def _likes_me(auth: AuthHarness, me: Student) -> Target:
    """Someone on the campus who has already liked `me`."""
    them = await likeable(auth)
    auth.db.add(Like(from_user_id=them.user_id, to_user_id=me.user_id))
    await auth.db.commit()
    return them


async def test_liking_back_with_no_swaps_left_makes_the_match(auth: AuthHarness) -> None:
    me = await make_student(auth)
    await _spend_all_free(auth)
    them = await _likes_me(auth, me)

    answered = await liked(auth, them)
    assert answered["outcome"] == "matched"
    assert answered["matchId"] is not None
    assert answered["quota"]["remaining"] == 0


async def test_liking_back_doesnt_cost_a_swap(auth: AuthHarness) -> None:
    me = await make_student(auth)
    them = await _likes_me(auth, me)
    assert (await liked(auth, them))["outcome"] == "matched"
    assert (await quota(auth))["remaining"] == 7


async def test_liking_someone_new_still_costs_one(auth: AuthHarness) -> None:
    await make_student(auth)
    assert (await liked(auth, await likeable(auth)))["outcome"] == "liked"
    assert (await quota(auth))["remaining"] == 6


async def test_bonus_swaps_are_spent_after_the_plans_own(auth: AuthHarness) -> None:
    me = await make_student(auth)
    assert await bonuses.grant(auth.db, me.user_id, SwapBonusReason.ID_VERIFIED, 2)
    await auth.db.commit()
    shown = await quota(auth)
    assert (shown["remaining"], shown["bonus"]) == (9, 2)

    for _ in range(7):
        await liked(auth, await likeable(auth))
    # The plan's five went first; the bonus is untouched.
    shown = await quota(auth)
    assert (shown["remaining"], shown["bonus"]) == (2, 2)

    assert (await liked(auth, await likeable(auth)))["outcome"] == "liked"
    assert (await liked(auth, await likeable(auth)))["outcome"] == "liked"
    assert (await liked(auth, await likeable(auth)))["outcome"] == "no_likes"
    shown = await quota(auth)
    assert (shown["remaining"], shown["bonus"]) == (0, 0)


async def test_a_bonus_is_given_once_per_reason(auth: AuthHarness) -> None:
    me = await make_student(auth)
    assert await bonuses.grant(auth.db, me.user_id, SwapBonusReason.ID_VERIFIED, 2)
    assert not await bonuses.grant(auth.db, me.user_id, SwapBonusReason.ID_VERIFIED, 2)
    await auth.db.commit()
    balance = await auth.db.scalar(select(User.bonus_swaps).where(User.id == me.user_id))
    assert balance == 2


async def test_an_invite_pays_once_per_friend(auth: AuthHarness) -> None:
    me = await make_student(auth)
    first, second = await likeable(auth), await likeable(auth)
    reason = SwapBonusReason.INVITED_A_FRIEND
    assert await bonuses.grant(auth.db, me.user_id, reason, 3, ref=str(first.user_id))
    assert not await bonuses.grant(auth.db, me.user_id, reason, 3, ref=str(first.user_id))
    assert await bonuses.grant(auth.db, me.user_id, reason, 3, ref=str(second.user_id))
    await auth.db.commit()
    assert (await quota(auth))["bonus"] == 6
    rows = await auth.db.scalar(
        select(func.count()).select_from(SwapBonus).where(SwapBonus.user_id == me.user_id)
    )
    assert rows == 2


async def test_an_approved_id_card_earns_two_swaps(auth: AuthHarness) -> None:
    """Through the card check itself (the local reader approves any card)."""
    student = await make_student(auth)
    # Test students have the card check marked done; this one sends its card.
    await auth.db.execute(
        update(User).where(User.id == student.user_id).values(id_verified_at=None)
    )
    await auth.db.commit()
    sent = await auth.client.post(
        "/v1/verification/id-card", json={"kind": "college_id", "photo": card_photo()}
    )
    assert sent.json()["status"] == "approved", sent.text
    shown = await quota(auth)
    assert (shown["remaining"], shown["bonus"]) == (9, 2)
