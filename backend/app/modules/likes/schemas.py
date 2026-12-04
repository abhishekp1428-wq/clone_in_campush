"""Likes, quota, plans and matches DTOs."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from app.core.schemas import ApiModel
from app.db.enums import PlanPeriod
from app.modules.activities.schemas import ActivitySummary
from app.modules.chat.schemas import ConversationSummary
from app.modules.discovery.schemas import DiscoveryCard, ProfileTarget
from app.modules.duos.schemas import DuoMemberState

LikeOutcome = Literal["liked", "matched", "no_likes"]


class PlanOut(ApiModel):
    """A plan as the product sells it. Prices are in paise (₹1 = 100)."""

    id: str
    name: str
    price_paise: int
    currency: str
    period: PlanPeriod
    # null on all three means unlimited.
    likes_per_period: int | None
    message_allowance: int | None
    feature_use_allowance: int | None
    badge: str | None
    is_default: bool


class PlansOut(ApiModel):
    items: list[PlanOut]


class LikeQuotaOut(ApiModel):
    """The student's likes for the current period. The server decides; the app
    only shows it. ``period_start``/``period_end`` are when the period began
    and when likes refill (a period begins with the first like after the last
    one ended, so before that it shows the full allowance from now)."""

    plan_id: str
    # null when the plan has no ceiling; ``used`` still counts for the record.
    allowance: int | None
    used: int
    # Everything the student can still spend: the period's swaps plus ``bonus``.
    remaining: int | None
    # Earned swaps (an approved ID check, an invite), spent after the period's.
    bonus: int
    # False on Free, whose swaps are once per student: ``period_end`` is then not
    # a refill, and the app shouldn't promise one.
    refills: bool
    period_start: datetime
    period_end: datetime
    # How long one message may be on this plan; null is the app's own maximum.
    # The composer needs it to show the limit rather than let a student write
    # past it and be refused, and it is the server's number, not the app's.
    message_char_limit: int | None = None


class LikeRequest(ProfileTarget):
    # "pick": liking the person Set me up chose. Free on the Free plan.
    source: Literal["deck", "pick"] = "deck"


class LikeResult(ApiModel):
    # liked: the like counts (or already did). matched: they like the student too.
    # no_likes: none left this period; nothing was saved.
    outcome: LikeOutcome
    quota: LikeQuotaOut
    match_id: uuid.UUID | None


class MatchOut(ApiModel):
    # Also the Duo's id (GET /v1/duos/{matchId}).
    match_id: uuid.UUID
    created_at: datetime
    # The Duo's version: it changes whenever its shared state does.
    version: int
    # The student's own state in the Duo.
    me: DuoMemberState
    # The conversation at a glance (last message, unread, how far they've read).
    conversation: ConversationSummary
    # Activities at a glance (how many runs; one waiting to be revealed).
    activity: ActivitySummary
    # Who the Duo is with. Empty when they deleted their account (it is held for
    # 30 days in case they come back): the app shows "Deleted account".
    card: DiscoveryCard | None
    partner_deleted: bool = False
    # Who the Duo is with, by their profile id, when ``card`` is empty.
    partner_profile_id: str | None = None


class MatchesOut(ApiModel):
    items: list[MatchOut]
    # More, older matches: pass it back as ``cursor``. Opaque and bound to the student.
    next_cursor: str | None
