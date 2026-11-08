"""Invites and the check-in, as the app sees them."""

from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.core.schemas import ApiModel


class InviteOut(ApiModel):
    """The student's own code, what it has earned them, and the rules in numbers
    (so the app never states an amount the server doesn't pay)."""

    code: str
    friends_joined: int
    swaps_earned: int
    # Until when the student may still enter a friend's code: null once they have
    # entered one, or when their account is too old to.
    redeem_until: datetime | None
    join_bonus: int
    crush_bonus: int
    crush_plus_bonus: int
    monthly_limit: int


class RedeemIn(ApiModel):
    code: str = Field(min_length=1, max_length=32)


class RedeemOut(ApiModel):
    # The swaps the student was given for joining with the code.
    bonus: int


class CheckInOut(ApiModel):
    streak_days: int
    # True when this check-in completed a streak and a bonus swap was given.
    rewarded: bool
    # Days of opening the app still to go before the next bonus swap.
    days_to_reward: int
    rewards_left_this_month: int
