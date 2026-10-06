"""Duo DTOs (DU1 to DU3)."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import model_validator

from app.core.schemas import ApiModel
from app.db.models import DuoMember
from app.modules.activities.schemas import ActivitySummary
from app.modules.chat.schemas import ConversationSummary
from app.modules.discovery.schemas import DiscoveryCard


class DuoMemberState(ApiModel):
    """The student's own state in a Duo. Never shown to the other person."""

    last_seen_at: datetime | None
    moments_seen_at: datetime | None
    muted: bool

    @classmethod
    def of(cls, member: DuoMember | None) -> DuoMemberState:
        if member is None:
            return cls(last_seen_at=None, moments_seen_at=None, muted=False)
        return cls(
            last_seen_at=member.last_seen_at,
            moments_seen_at=member.moments_seen_at,
            muted=member.muted,
        )


class DuoSnapshot(ApiModel):
    """A Duo as its member sees it now (DU1). Later phases add the conversation,
    activities, rooms and moments. ``version`` changes whenever the shared part
    does; the student's own state (``me``) changes only by their own actions."""

    id: uuid.UUID
    created_at: datetime
    version: int
    partner: DiscoveryCard
    me: DuoMemberState
    conversation: ConversationSummary
    activity: ActivitySummary
    # The first-hangout run pinned as "our plan" (AC4), if any.
    saved_plan_run_id: uuid.UUID | None


class DuoSeen(ApiModel):
    """What the student has now seen (DU2). The server stamps its own time."""

    duo: bool = False
    moments: bool = False

    @model_validator(mode="after")
    def _something(self) -> DuoSeen:
        if not (self.duo or self.moments):
            raise ValueError("Say what was seen: duo, moments or both.")
        return self


class DuoMemberSettings(ApiModel):
    """The student's own settings for one Duo (DU3)."""

    muted: bool
