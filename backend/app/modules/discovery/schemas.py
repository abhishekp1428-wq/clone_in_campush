"""Discovery DTOs.

A card is another student's **public** profile plus the reasons they're in the
deck. Nothing here carries red flags, identity, birth date, email, account ids,
moderation state or ranking numbers.
"""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import GenderPreference, ReportReason
from app.modules.discovery.shared_context import SignalKind
from app.modules.profiles.schemas import IntentValue, PublicProfileResponse

_Values = list[str]


class DiscoveryFilters(ApiModel):
    """Any-of within a group, all non-empty groups together (Phase 0 BR-36).
    Values are the onboarding catalogue's; an empty group means anyone."""

    years: _Values = Field(default_factory=list, max_length=10)
    programs: _Values = Field(default_factory=list, max_length=30)
    intentions: list[IntentValue] = Field(default_factory=list, max_length=10)
    interests: _Values = Field(default_factory=list, max_length=60)
    vibes: _Values = Field(default_factory=list, max_length=30)
    rhythms: _Values = Field(default_factory=list, max_length=20)


class DiscoveryPreferences(ApiModel):
    """ "Show me" and the filters. Only ever the viewer's own choice: nobody's
    answers hide them from anyone."""

    gender_pref: GenderPreference = GenderPreference.EVERYONE
    filters: DiscoveryFilters = Field(default_factory=DiscoveryFilters)


class SharedSignalOut(ApiModel):
    """One reason two students might get along, e.g. interests ["Music", "Chess"].
    Signals come most useful first; how much each counts is never sent."""

    kind: SignalKind
    values: list[str]


class DiscoveryCard(ApiModel):
    profile: PublicProfileResponse
    signals: list[SharedSignalOut]


EmptyReason = Literal["none", "filtered", "exhausted"]


class DiscoveryFeed(ApiModel):
    items: list[DiscoveryCard]
    # Opaque; send it back for the next page. Null when there is no more.
    next_cursor: str | None
    # Only on an empty first page: nobody else here yet ("none"), nobody fits the
    # filters ("filtered"), or everyone has been seen ("exhausted").
    empty_reason: EmptyReason | None = None


class DiscoveryCount(ApiModel):
    count: int


class ProfileTarget(ApiModel):
    profile_id: uuid.UUID


class ProfileView(ApiModel):
    card: DiscoveryCard
    # Can still be liked or passed (not already decided on or matched).
    actionable: bool


class LikesReceived(ApiModel):
    items: list[DiscoveryCard]


class BlockedProfile(ApiModel):
    profile_id: uuid.UUID
    name: str
    username: str
    photo_url: str | None


class BlockedList(ApiModel):
    items: list[BlockedProfile]


class ReportCreate(ApiModel):
    subject_type: Literal["profile"]
    subject_id: uuid.UUID
    reason: ReportReason
    detail: str = Field(default="", max_length=300)
