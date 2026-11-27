"""Duo DTOs (DU1 to DU3)."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import StrictBool, model_validator

from app.core.schemas import ApiModel
from app.db.enums import ActivityKind, MomentKind
from app.db.models import DuoMember, DuoMoment
from app.modules.activities.schemas import ActivitySummary, GameSummary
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
    # Per game: times played and the last result. A game never played is missing.
    games: dict[ActivityKind, GameSummary]
    # The first-hangout run pinned as "our plan" (AC4), if any.
    saved_plan_run_id: uuid.UUID | None
    # Each member's After dark switch; the shelf shows only while both are on.
    after_dark: AfterDarkOut


class AfterDarkOut(ApiModel):
    """Both switches as the viewer sees them: theirs is the quiet hint (decision 8)."""

    mine: bool
    theirs: bool


class AfterDarkIn(ApiModel):
    """The student's own After dark switch."""

    on: StrictBool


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


class SharedMomentOut(ApiModel):
    """One thing the two of them did together (DU4).

    The app words each moment from what it already has — the run, or the track
    or film the source points at — so this carries the moment's identity and
    where it came from, not a sentence baked on the server.
    """

    id: uuid.UUID
    kind: MomentKind
    # "run:<id>", "song:<trackId>" or "scene:<movieId>": one moment per source.
    source_key: str
    run_id: uuid.UUID | None
    created_at: datetime

    @classmethod
    def of(cls, moment: DuoMoment) -> SharedMomentOut:
        return cls(
            id=moment.id,
            kind=moment.kind,
            source_key=moment.source_key,
            run_id=moment.run_id,
            created_at=moment.created_at,
        )


class SharedMomentsPage(ApiModel):
    """A Duo's history, newest first.

    Pass ``nextBefore`` **and** ``nextBeforeId`` back to continue: the cursor is
    the pair, because two activities can finish in the same microsecond and a
    timestamp alone would skip one of them across a page boundary.
    """

    items: list[SharedMomentOut]
    next_before: datetime | None
    next_before_id: uuid.UUID | None
