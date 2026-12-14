"""Campus DTOs.

A post names its author (name and main photo): the feed is everyone on campus,
not anonymous: a post carries its author. Branch and year are absent — on
one campus they narrow someone to a handful of people, so they are not sent at
all rather than merely hidden in the app.
How many people liked a post is in the response only for its author.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, ValidationInfo, field_validator, model_validator

from app.core.schemas import ApiModel
from app.modules.media.schemas import PhotoOut

CAPTION_MAX_LENGTH = 220


class CampusPersonOut(ApiModel):
    """Who posted, or who is playing: enough to recognise them, nothing more."""

    public_id: uuid.UUID
    name: str
    # Their main profile photo's thumbnail; absent while it is reprocessed.
    photo_url: str | None


class MusicOut(ApiModel):
    """A track, and where in it a post starts playing."""

    id: uuid.UUID
    title: str
    artist: str
    #: Signed, and short-lived, like a photo's.
    url: str
    duration_ms: int
    start_ms: int = 0


class MusicCatalogueOut(ApiModel):
    #: Empty when nobody has licensed anything into it yet, which is when the
    #: app shows no music button at all.
    tracks: list[MusicOut]


class CampusSongSelection(ApiModel):
    """A provider reference. Display metadata always comes from the server cache."""

    source: Literal["itunes", "youtube"]
    id: str = Field(min_length=1, max_length=64)
    start_sec: int = Field(default=0, ge=0)

    @field_validator("id")
    @classmethod
    def valid_provider_id(cls, value: str, info: ValidationInfo) -> str:
        source = info.data.get("source")
        pattern = r"[0-9]{1,20}" if source == "itunes" else r"[A-Za-z0-9_-]{11}"
        if re.fullmatch(pattern, value) is None:
            raise ValueError("Invalid music id for provider")
        return value


class CampusSongOut(ApiModel):
    source: Literal["itunes", "youtube"]
    id: str
    title: str
    artist: str
    artwork_url: str | None
    link: str
    start_sec: int = 0


class CampusSongMetadata(ApiModel):
    """Normalized Music Engine result used server-side and in test mocks."""

    source: Literal["itunes", "youtube"]
    id: str
    title: str
    artist: str
    artwork_url: str | None
    preview_url: str | None = None
    link: str
    duration_sec: int | None = None


class CampusSongSearchItemOut(CampusSongOut):
    """Search-only metadata; preview URLs are ephemeral and Apple-hosted."""

    preview_url: str | None = None

    @field_validator("preview_url")
    @classmethod
    def apple_preview_only(cls, value: str | None, info: ValidationInfo) -> str | None:
        if value is None or info.data.get("source") != "itunes":
            return None
        try:
            parsed = urlsplit(value)
            host = (parsed.hostname or "").lower()
            allowed_host = (
                host == "itunes.apple.com"
                or host.endswith(".itunes.apple.com")
                or (host == "mzstatic.com" or host.endswith(".mzstatic.com"))
            )
            if (
                parsed.scheme == "https"
                and allowed_host
                and parsed.username is None
                and parsed.password is None
                and parsed.port in (None, 443)
            ):
                return value
        except (ValueError, UnicodeError):
            pass
        return None


class CampusSongSearchOut(ApiModel):
    songs: list[CampusSongSearchItemOut]


class CampusMusicBrowseSectionOut(ApiModel):
    id: str
    title: str
    tracks: list[CampusSongSearchItemOut]


class CampusMusicBrowseOut(ApiModel):
    sections: list[CampusMusicBrowseSectionOut]


class CampusSongResolveIn(ApiModel):
    source: Literal["itunes", "youtube"]
    # A YouTube resolve may carry a pasted URL; create requests use the strict
    # 11-character video ID in CampusSongSelection.
    id: str = Field(min_length=1, max_length=2048)


class CampusSongPlaybackOut(ApiModel):
    source: Literal["itunes", "youtube"]
    preview_url: str | None = None
    youtube_id: str | None = None
    start_sec: int
    end_sec: int


class CampusPostOut(ApiModel):
    id: uuid.UUID
    author: CampusPersonOut
    photo: PhotoOut
    caption: str
    created_at: datetime
    expires_at: datetime
    mine: bool
    liked_by_me: bool
    # Only on the viewer's own posts; null on everyone else's.
    like_count: int | None
    # What it is set to, if anything.
    music: MusicOut | None = None
    song: CampusSongOut | None = None


class CampusFeedOut(ApiModel):
    posts: list[CampusPostOut]
    # Pass back as ``cursor`` for the next page; null when this is the last.
    next_cursor: str | None


class CampusPostCreate(ApiModel):
    """A post from a photo uploaded with purpose ``campus_post`` and processed."""

    media_asset_id: uuid.UUID
    caption: str = Field(default="", max_length=CAPTION_MAX_LENGTH)
    music_track_id: uuid.UUID | None = None
    music_start_ms: int = Field(default=0, ge=0)
    song: CampusSongSelection | None = None

    @model_validator(mode="after")
    def only_one_music_attachment(self) -> CampusPostCreate:
        if self.music_track_id is not None and self.song is not None:
            raise ValueError("A Campus post can have only one song")
        return self


class PostViewersOut(ApiModel):
    """Who watched the author's post.

    ``total`` is always the true number. ``people`` is empty on a plan that
    does not show names, which is a paid line rather than a lie: the student
    is told how many, just not who.
    """

    total: int
    people: list[CampusPersonOut]
    #: False when the plan is what is keeping the names back, so the screen can
    #: offer the upgrade instead of looking broken.
    names_shown: bool


class CampusLikeOut(ApiModel):
    liked: bool
    # As on the post: the count only when it is the viewer's own post.
    like_count: int | None


# --- games ------------------------------------------------------------------------------------


class GameInviteCreate(ApiModel):
    """Ask the author of ``post_id`` to play. They have a minute to answer."""

    post_id: uuid.UUID


class GameInviteOut(ApiModel):
    id: uuid.UUID
    to: CampusPersonOut
    expires_at: datetime


class GamePickIn(ApiModel):
    round: int = Field(ge=0)
    # The option's index in the question (This or That has two).
    choice: int = Field(ge=0, le=1)


class GameRoundOut(ApiModel):
    question_id: str
    mine: int
    theirs: int


GameStatus = Literal["playing", "finished", "left"]


class CurrentGameOut(ApiModel):
    game_id: uuid.UUID | None


class GameOut(ApiModel):
    """A game as one player sees it. Nothing here is ever written to the database:
    the game lives in Redis for a few minutes and is gone afterwards."""

    id: uuid.UUID
    kind: Literal["this_or_that"]
    partner: CampusPersonOut
    question_ids: list[str]
    # The round being played (``len(question_ids)`` once every round is revealed).
    round: int
    # Revealed rounds, in order: both picks are shown only once both are in.
    results: list[GameRoundOut]
    my_pick: int | None
    they_picked: bool
    status: GameStatus
    # Who left, when the game ended early.
    left_by: Literal["me", "them"] | None
    expires_at: datetime
