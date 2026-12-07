"""Duo DTOs (DU1 to DU3)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, StrictBool, model_validator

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
    # The Duo's agreed name, a proposal waiting for an answer, and both members'
    # leaderboard switches.
    name: DuoNameOut


class DuoNameProposalOut(ApiModel):
    """A name waiting for the other member's answer. ``by``: who proposed it."""

    name: str
    by: Literal["me", "them"]
    at: datetime


class DuoBoardOut(ApiModel):
    """Both members' leaderboard switches. The Duo is on the board only while it has a
    name and neither member hides it; names show only while both show theirs."""

    hidden_mine: bool
    hidden_theirs: bool
    show_name_mine: bool
    show_name_theirs: bool


class DuoNameOut(ApiModel):
    name: str | None
    proposal: DuoNameProposalOut | None
    board: DuoBoardOut


class DuoNameIn(ApiModel):
    """A name for the Duo: 3-24 letters, digits, spaces and ' - . & !"""

    name: str = Field(min_length=1, max_length=60)


class DuoBoardIn(ApiModel):
    """The student's own leaderboard switches; leave one out to keep it as it is."""

    hidden: StrictBool | None = None
    show_name: StrictBool | None = None

    @model_validator(mode="after")
    def _something(self) -> DuoBoardIn:
        if self.hidden is None and self.show_name is None:
            raise ValueError("Say what to change: hidden, showName or both.")
        return self


BoardKind = Literal["together", "quiz_battle", "word_battle", "swim_team", "egg_race"]


class BoardEntryOut(ApiModel):
    """One Duo on the board. ``people``: both members' first names, only while both
    show theirs. ``score`` is in the board's ``unit``."""

    rank: int
    duo_id: uuid.UUID
    name: str
    people: list[str] | None
    score: int
    you: bool


class BoardYouOut(ApiModel):
    """The viewer's Duo this week, on the board or not. ``rank``: null with no score
    yet. ``missing``: why it isn't on the board (no name yet, or a member hides it)."""

    rank: int | None
    score: int
    on_board: bool
    missing: Literal["name", "hidden"] | None


class BoardOut(ApiModel):
    board: BoardKind
    unit: Literal["points", "millimetres", "milliseconds"]
    week_start: datetime
    week_end: datetime
    entries: list[BoardEntryOut]
    you: BoardYouOut
    last_week: list[BoardEntryOut]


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
