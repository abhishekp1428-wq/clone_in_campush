"""Discover: who a student can see, in what order, and what they share.

**Visible** (can be seen at all). A candidate:

- is someone else (Phase 0 BR-41);
- belongs to the viewer's college (their verified membership);
- has an active account that passed the live check (the shared interaction
  policy, ``moderation.policy``);
- has finished onboarding with at least one processed photo;
- hasn't blocked the viewer and isn't blocked by them (BR-30, the same policy);
- hasn't been reported by the viewer (BR-29).

**In the deck** also requires that the viewer hasn't passed, liked or matched
them (BR-28), and that they fit the viewer's "Show me" and filters (BR-36).
Intent and distance are never filters. Nobody's own answers hide them from
anyone (BR-40).

**Order** is the hidden sum of shared-signal weights, plus three boosts, then a
per-viewer stable shuffle (BR-37), all computed by PostgreSQL: the deck is
ranked and paged in one query, and only the page's own cards are scored again
in Python to say what they share. (Scoring every classmate in Python on every
page was most of the API's time under load, A3.) The boosts put the people most likely to
lead somewhere first: someone who already liked the viewer (liking back is a
match, and free), someone who opened the app lately, and someone new (their
first likes are what make them stay). The order and the scores never leave the
server, and nothing marks a card as boosted. Pages use an encrypted keyset
cursor, so decisions made between pages simply drop out and nothing is served
twice.

**Likes you** shows a student on Free the newest person who likes them, and
only how many others there are: who they are is what Crush is for. The server
leaves the others out of the response, not just the screen.
"""

from __future__ import annotations

import base64
import hashlib
import json
import time
import uuid
from collections.abc import Sequence
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import (
    BigInteger,
    ColumnElement,
    String,
    and_,
    case,
    delete,
    exists,
    func,
    literal,
    or_,
    select,
    tuple_,
)
from sqlalchemy import cast as sql_cast
from sqlalchemy.dialects.postgresql import BIT, insert
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.audit import record_audit
from app.core.crypto import DecryptionError, FieldCipher
from app.core.errors import (
    AppError,
    bad_request,
    conflict,
    forbidden,
    not_found,
    service_unavailable,
    unprocessable,
)
from app.core.logging import get_logger
from app.db.enums import (
    GenderPreference,
    MatchEndReason,
    MatchStatus,
    SelectionCategory,
)
from app.db.models import (
    Block,
    College,
    CollegeMembership,
    DiscoveryPreference,
    Like,
    Match,
    Pass,
    Profile,
    ProfileSelection,
    Report,
    User,
    UserSettings,
)
from app.modules.discovery import shared_context as sc
from app.modules.discovery.schemas import (
    DiscoveryCard,
    DiscoveryFilters,
    DiscoveryPreferences,
    EmptyReason,
    PublicSignalKind,
    SharedSignalOut,
)
from app.modules.discovery.shared_context import Signal, Traits, shared_signals
from app.modules.duos import lifecycle
from app.modules.media.service import MediaUrls, profile_photos_for
from app.modules.moderation.policy import account_usable, not_blocked_between
from app.modules.profiles.catalog import (
    INTENT_IDS,
    PROGRAM_OPTIONS,
    SELECTIONS,
    YEAR_OPTIONS,
)
from app.modules.profiles.service import load_bundles
from app.modules.profiles.views import public_response

# The boosts, in the same doubled units as the score (shared-signal weights run
# 2.5 to 6.5 each). Large enough to lift someone past a signal or two, not to
# bury someone the viewer has a lot in common with.
LIKED_YOU_BOOST = 6
ACTIVE_BOOST = ((timedelta(days=3), 3), (timedelta(days=7), 1))
NEW_BOOST = 4
NEW_FOR = timedelta(hours=48)
MAX_LIKES_RECEIVED = 50
CURSOR_PURPOSE = "discovery-cursor"
UNDO_SECONDS = 86_400  # how long the last pass stays undoable
# Asking for someone again puts them at the front of the next deck. Bigger than
# every other boost added together, because this is the one piece of ranking the
# student asked for by name: anything that outranked it would read as the app
# ignoring them.
ASKED_FOR_BOOST = 100
# How long they stay at the front if the student never opens Discover. Long
# enough to survive a few days of not looking, short enough that a deck is not
# still honouring a tap from last month.
ASKED_FOR_SECONDS = 7 * 86_400
# The filter sheet asks for a count on every change. Each set of filters is
# counted at most this often per student; whatever the student does that changes
# who they'd see (``forget_counts``) has it counted afresh.
COUNT_SECONDS = 60

log = get_logger(__name__)

_GENDER = {GenderPreference.WOMEN: "woman", GenderPreference.MEN: "man"}
_FILTER_CATEGORY = {
    "interests": SelectionCategory.INTEREST,
    "vibes": SelectionCategory.VIBE,
    "rhythms": SelectionCategory.RHYTHM,
}
_CATALOGUE: dict[str, frozenset[str]] = {
    "years": frozenset(YEAR_OPTIONS),
    "programs": frozenset(PROGRAM_OPTIONS),
    "intentions": frozenset(INTENT_IDS),
    "interests": frozenset(SELECTIONS[SelectionCategory.INTEREST][0]),
    "vibes": frozenset(SELECTIONS[SelectionCategory.VIBE][0]),
    "rhythms": frozenset(SELECTIONS[SelectionCategory.RHYTHM][0]),
}


def profile_not_found() -> AppError:
    return not_found("profile_not_found", "That profile isn't available.")


# --- the viewer ------------------------------------------------------------------------------


@dataclass(frozen=True)
class Viewer:
    user_id: uuid.UUID
    college: College
    traits: Traits


async def traits_of(db: AsyncSession, rows: Sequence[Any]) -> dict[uuid.UUID, Traits]:
    """Traits for (user_id, program, year, intent_id) rows, with their selections."""
    ids = [row.user_id for row in rows]
    chosen: dict[uuid.UUID, dict[SelectionCategory, list[str]]] = {i: {} for i in ids}
    if ids:
        selections = await db.execute(
            select(ProfileSelection.user_id, ProfileSelection.category, ProfileSelection.value)
            .where(ProfileSelection.user_id.in_(ids))
            .order_by(
                ProfileSelection.user_id, ProfileSelection.category, ProfileSelection.position
            )
        )
        for user_id, category, value in selections.tuples().all():
            chosen[user_id].setdefault(category, []).append(value)
    return {
        row.user_id: Traits(
            interests=tuple(chosen[row.user_id].get(SelectionCategory.INTEREST, ())),
            vibes=tuple(chosen[row.user_id].get(SelectionCategory.VIBE, ())),
            campus_rhythm=tuple(chosen[row.user_id].get(SelectionCategory.RHYTHM, ())),
            first_hangout=tuple(chosen[row.user_id].get(SelectionCategory.HANGOUT, ())),
            intent_id=row.intent_id,
            program=row.program,
            year=row.year,
        )
        for row in rows
    }


async def viewer_for(db: AsyncSession, user_id: uuid.UUID, college: College) -> Viewer:
    """The signed-in student as a viewer. Discover is for students with a finished
    profile: someone nobody can see doesn't browse others."""
    row = (
        await db.execute(
            select(Profile.user_id, Profile.program, Profile.year, Profile.intent_id).where(
                Profile.user_id == user_id, Profile.onboarding_completed_at.is_not(None)
            )
        )
    ).one_or_none()
    if row is None:
        # No invented traits for a well-known id: the shared context the deck
        # shows ("you both like…") would then be about a student who does not
        # exist, and a failed read would look like an unfinished profile.
        raise forbidden("profile_required", "Finish your profile to use Discover.")
    traits = await traits_of(db, [row])
    return Viewer(user_id=user_id, college=college, traits=traits[user_id])


# --- who can be seen ---------------------------------------------------------------------------


def _reachable(viewer_id: uuid.UUID, college_id: uuid.UUID) -> list[ColumnElement[bool]]:
    """The other person's half of ``_visible``: what they (or moderation)
    decide, never the viewer. A finished, usable, verified account on the
    campus with a photo to show, who hasn't blocked the viewer or gone Incognito
    without liking them. Set me up voids a pick when this stops holding."""
    return [
        Profile.onboarding_completed_at.is_not(None),
        account_usable(),
        User.human_verified_at.is_not(None),
        User.id_verified_at.is_not(None),
        CollegeMembership.college_id == college_id,
        Profile.has_ready_photo.is_(True),
        ~exists().where(Block.blocker_id == Profile.user_id, Block.blocked_id == viewer_id),
        # Incognito (decision D3): candidate is hidden unless they already liked the viewer
        ~exists().where(
            UserSettings.user_id == Profile.user_id,
            UserSettings.incognito.is_(True),
            ~exists().where(
                Like.from_user_id == Profile.user_id,
                Like.to_user_id == viewer_id,
            ),
        ),
    ]


def _visible(viewer_id: uuid.UUID, college_id: uuid.UUID) -> list[ColumnElement[bool]]:
    return [
        Profile.user_id != viewer_id,
        *_reachable(viewer_id, college_id),
        # The viewer's own half: they haven't blocked or reported them.
        ~exists().where(Block.blocker_id == viewer_id, Block.blocked_id == Profile.user_id),
        ~exists().where(Report.reporter_id == viewer_id, Report.subject_user_id == Profile.user_id),
    ]


def _unmatched(viewer_id: uuid.UUID) -> list[ColumnElement[bool]]:
    """No match that keeps the pair out of the deck: one that is open, or one that
    ended by unmatching or a ban. One a block ended doesn't: unblocking brings
    someone back as someone new (BR-31), and while the block stands
    ``not_blocked_between`` keeps them apart anyway. One test per side of the
    pair, so each walks its own index rather than every match against every
    candidate."""
    keeps_apart = or_(Match.end_reason.is_(None), Match.end_reason != MatchEndReason.BLOCKED)
    return [
        ~exists().where(
            Match.user_low_id == viewer_id, Match.user_high_id == Profile.user_id, keeps_apart
        ),
        ~exists().where(
            Match.user_low_id == Profile.user_id, Match.user_high_id == viewer_id, keeps_apart
        ),
    ]


def _undecided(viewer_id: uuid.UUID) -> list[ColumnElement[bool]]:
    return [
        ~exists().where(Pass.from_user_id == viewer_id, Pass.to_user_id == Profile.user_id),
        ~exists().where(Like.from_user_id == viewer_id, Like.to_user_id == Profile.user_id),
        *_unmatched(viewer_id),
    ]


def _show_me(gender_pref: GenderPreference) -> list[ColumnElement[bool]]:
    identity = _GENDER.get(gender_pref)
    return [] if identity is None else [Profile.identity == identity]


def _filters(filters: DiscoveryFilters) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = []
    if filters.years:
        conditions.append(Profile.year.in_(filters.years))
    if filters.programs:
        conditions.append(Profile.program.in_(filters.programs))
    if filters.intentions:
        conditions.append(Profile.intent_id.in_(filters.intentions))
    for group, category in _FILTER_CATEGORY.items():
        values: list[str] = getattr(filters, group)
        if values:
            conditions.append(
                exists().where(
                    ProfileSelection.user_id == Profile.user_id,
                    ProfileSelection.category == category,
                    ProfileSelection.value.in_(values),
                )
            )
    return conditions


def _profiles(columns: Sequence[Any], *conditions: ColumnElement[bool]) -> Any:
    """``columns`` of profiles with their account and membership, where ``conditions``."""
    return (
        select(*columns)
        .select_from(Profile)
        .join(User, User.id == Profile.user_id)
        .join(CollegeMembership, CollegeMembership.user_id == Profile.user_id)
        .where(*conditions)
    )


_CANDIDATE_COLUMNS = (
    Profile.user_id,
    Profile.public_id,
    Profile.program,
    Profile.year,
    Profile.intent_id,
    User.last_active_at,
    Profile.onboarding_completed_at,
)


def _candidates(*conditions: ColumnElement[bool]) -> Any:
    return _profiles(_CANDIDATE_COLUMNS, *conditions)


async def _count(db: AsyncSession, conditions: Sequence[ColumnElement[bool]]) -> int:
    subquery = _candidates(*conditions).subquery()
    return await db.scalar(select(func.count()).select_from(subquery)) or 0


# --- preferences -------------------------------------------------------------------------------


def check_filters(filters: DiscoveryFilters) -> DiscoveryFilters:
    """Only catalogue values can be filtered on (own answers aren't filters)."""
    problems: dict[str, str] = {}
    for group, allowed in _CATALOGUE.items():
        values: list[str] = getattr(filters, group)
        if any(value not in allowed for value in values):
            problems[f"filters.{group}"] = "Pick from the listed options."
    if problems:
        raise unprocessable("filters_invalid", "Some filters aren't options.", fields=problems)
    return DiscoveryFilters.model_validate(
        {group: list(dict.fromkeys(getattr(filters, group))) for group in _CATALOGUE}
    )


async def get_preferences(db: AsyncSession, user_id: uuid.UUID) -> DiscoveryPreferences:
    stored = await db.get(DiscoveryPreference, user_id)
    if stored is None:
        return DiscoveryPreferences()
    return DiscoveryPreferences(
        gender_pref=stored.gender_pref,
        filters=DiscoveryFilters.model_validate(stored.filters or {}),
    )


async def save_preferences(
    db: AsyncSession, user_id: uuid.UUID, preferences: DiscoveryPreferences
) -> DiscoveryPreferences:
    filters = check_filters(preferences.filters)
    values = {"gender_pref": preferences.gender_pref, "filters": filters.model_dump()}
    await db.execute(
        insert(DiscoveryPreference)
        .values(user_id=user_id, **values)
        .on_conflict_do_update(index_elements=[DiscoveryPreference.user_id], set_=values)
    )
    await db.commit()
    return DiscoveryPreferences(gender_pref=preferences.gender_pref, filters=filters)


# --- ranking and pages -------------------------------------------------------------------------


@dataclass(frozen=True)
class Ranked:
    user_id: uuid.UUID
    public_id: uuid.UUID
    signals: list[Signal]
    key: tuple[int, int, str]


def _tiebreak(viewer_id: uuid.UUID, public_id: uuid.UUID) -> int:
    """The per-viewer shuffle: the first 8 bytes of a hash, read as a signed
    64-bit number, which is what PostgreSQL computes in ``_sql_tiebreak``."""
    digest = hashlib.sha256(f"{viewer_id}:{public_id}".encode()).digest()
    return int.from_bytes(digest[:8], "big", signed=True)


def _sql_tiebreak(viewer_id: uuid.UUID) -> ColumnElement[int]:
    digest = func.sha256(
        func.convert_to(literal(f"{viewer_id}:") + sql_cast(Profile.public_id, String), "UTF8")
    )
    first_8_bytes = func.substr(func.encode(digest, "hex"), 1, 16)
    return sql_cast(sql_cast(literal("x") + first_8_bytes, BIT(64)), BigInteger)


def _fingerprint(preferences: DiscoveryPreferences) -> str:
    canonical = json.dumps(preferences.model_dump(mode="json"), sort_keys=True)
    return hashlib.sha256(canonical.encode()).hexdigest()[:16]


# Bumped when the sort key changes meaning, so a cursor from before is refused
# (the app starts the list again) rather than read as a position it isn't.
CURSOR_VERSION = 2
_INT64 = range(-(2**63), 2**63)


def encode_cursor(
    cipher: FieldCipher, viewer: Viewer, key: tuple[int, int, str], fingerprint: str
) -> str:
    payload = json.dumps({"k": list(key), "f": fingerprint, "v": CURSOR_VERSION})
    token = cipher.encrypt(payload, purpose=CURSOR_PURPOSE, owner=str(viewer.user_id))
    return base64.urlsafe_b64encode(token).decode().rstrip("=")


def decode_cursor(
    cipher: FieldCipher, viewer: Viewer, cursor: str, fingerprint: str
) -> tuple[int, int, str]:
    """The position a cursor points after. Tampered, foreign or stale cursors
    (made for other preferences) are refused: start again without one."""
    invalid = bad_request("cursor_invalid", "Start the list again.")
    try:
        token = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        payload = json.loads(
            cipher.decrypt(token, purpose=CURSOR_PURPOSE, owner=str(viewer.user_id))
        )
        score, tiebreak, public_id = payload["k"]
        if payload["f"] != fingerprint or payload.get("v") != CURSOR_VERSION:
            raise invalid
        if int(score) not in _INT64 or int(tiebreak) not in _INT64:
            raise invalid
        return int(score), int(tiebreak), str(uuid.UUID(str(public_id)))
    except (ValueError, KeyError, TypeError, DecryptionError, json.JSONDecodeError) as exc:
        raise invalid from exc


def _counted(count: ColumnElement[int], first: int, each_more: int) -> ColumnElement[int]:
    """A doubled weight for ``count`` shared values: ``first``, plus ``each_more``
    for every one after it (``shared_context._counted``)."""
    return case((count > 0, first + each_more * (count - 1)), else_=0)


_SHARED_COUNTS = (
    ("interests", SelectionCategory.INTEREST),
    ("vibes", SelectionCategory.VIBE),
    ("rhythms", SelectionCategory.RHYTHM),
    ("hangouts", SelectionCategory.HANGOUT),
)


def _sql_score(
    viewer: Viewer, now: datetime, asked_for: uuid.UUID | None, *, boosts: bool = True
) -> tuple[ColumnElement[int], Any | None]:
    """The deck's score as SQL: the doubled shared-signal weights
    (``shared_context``), plus the boosts. Returns the score and the
    shared-selection counts it reads, to be outer-joined on the profile.

    ``boosts=False`` leaves out the three boosts, for Set me up (``pick``):
    one pick, chosen on what the two share alone."""
    traits = viewer.traits
    mine = [
        (category, value)
        for category, values in (
            (SelectionCategory.INTEREST, traits.interests),
            (SelectionCategory.VIBE, traits.vibes),
            (SelectionCategory.RHYTHM, traits.campus_rhythm),
            (SelectionCategory.HANGOUT, traits.first_hangout),
        )
        for value in values
    ]
    parts: list[ColumnElement[int]] = []
    shared = None
    if mine:
        shared = (
            select(
                ProfileSelection.user_id.label("user_id"),
                *(
                    func.count().filter(ProfileSelection.category == category).label(name)
                    for name, category in _SHARED_COUNTS
                ),
            )
            .where(tuple_(ProfileSelection.category, ProfileSelection.value).in_(mine))
            .group_by(ProfileSelection.user_id)
            .subquery("shared")
        )
        hangouts = func.coalesce(shared.c.hangouts, 0)
        interests = func.coalesce(shared.c.interests, 0)
        rhythms = func.coalesce(shared.c.rhythms, 0)
        vibes = func.coalesce(shared.c.vibes, 0)
        one, two, three = sc.INTERESTS_BY_COUNT
        parts += [
            _counted(hangouts, sc.HANGOUT_FIRST, sc.HANGOUT_EACH_MORE),
            case((interests >= 3, three), (interests == 2, two), (interests == 1, one), else_=0),
            _counted(rhythms, sc.RHYTHM_FIRST, sc.RHYTHM_EACH_MORE),
            _counted(vibes, sc.VIBE_FIRST, sc.VIBE_EACH_MORE),
        ]
    if traits.intent_id is not None:
        open_ended = traits.intent_id in sc.OPEN_ENDED_INTENTS
        weight = sc.INTENT_OPEN_ENDED if open_ended else sc.INTENT_SPECIFIC
        parts.append(case((Profile.intent_id == traits.intent_id, weight), else_=0))
    if traits.program and traits.program != "Other":
        parts.append(case((Profile.program == traits.program, sc.SAME_PROGRAM), else_=0))
    if traits.year:
        parts.append(case((Profile.year == traits.year, sc.SAME_YEAR), else_=0))

    if boosts:
        # The boosts, in the same doubled units.
        liked_you = exists().where(
            Like.from_user_id == Profile.user_id, Like.to_user_id == viewer.user_id
        )
        parts.append(case((liked_you, LIKED_YOU_BOOST), else_=0))
        (recently, recent_points), (lately, late_points) = ACTIVE_BOOST
        parts.append(
            case(
                (User.last_active_at >= now - recently, recent_points),
                (User.last_active_at >= now - lately, late_points),
                else_=0,
            )
        )
        parts.append(case((Profile.onboarding_completed_at >= now - NEW_FOR, NEW_BOOST), else_=0))
    if asked_for is not None:
        parts.append(case((Profile.user_id == asked_for, ASKED_FOR_BOOST), else_=0))

    score: ColumnElement[int] = literal(0)
    for part in parts:
        score = score + part
    return score, shared


@dataclass(frozen=True)
class _Row:
    """What ``traits_of`` reads of a candidate."""

    user_id: uuid.UUID
    program: str
    year: str
    intent_id: str | None


async def _ranked_page(
    db: AsyncSession,
    viewer: Viewer,
    conditions: Sequence[ColumnElement[bool]],
    *,
    after: tuple[int, int, str] | None,
    limit: int,
    asked_for: uuid.UUID | None = None,
) -> tuple[list[Ranked], bool]:
    """One page of the deck after ``after``, ranked by the database, and
    whether there is more after it."""
    score, shared = _sql_score(viewer, datetime.now(UTC), asked_for)
    query = _profiles(
        (
            Profile.user_id.label("user_id"),
            Profile.public_id.label("public_id"),
            Profile.program.label("program"),
            Profile.year.label("year"),
            Profile.intent_id.label("intent_id"),
            (-score).label("rank"),
            _sql_tiebreak(viewer.user_id).label("tiebreak"),
        ),
        *conditions,
    )
    if shared is not None:
        query = query.outerjoin(shared, shared.c.user_id == Profile.user_id)
    deck = query.subquery("deck")
    page = select(deck).order_by(deck.c.rank, deck.c.tiebreak, deck.c.public_id)
    if after is not None:
        page = page.where(
            tuple_(deck.c.rank, deck.c.tiebreak, deck.c.public_id)
            # Typed: the driver casts each value to its type, and a bare
            # literal() of the 64-bit tiebreak would be cast to INTEGER.
            > tuple_(
                literal(after[0], BigInteger),
                literal(after[1], BigInteger),
                literal(uuid.UUID(after[2]), PG_UUID(as_uuid=True)),
            )
        )
    rows = (await db.execute(page.limit(limit + 1))).all()
    more = len(rows) > limit
    rows = rows[:limit]
    # What they share, worded, for this page only.
    traits = await traits_of(
        db, [_Row(row.user_id, row.program, row.year, row.intent_id) for row in rows]
    )
    ranked = [
        Ranked(
            row.user_id,
            row.public_id,
            shared_signals(viewer.traits, traits[row.user_id]),
            (int(row.rank), int(row.tiebreak), str(row.public_id)),
        )
        for row in rows
    ]
    return ranked, more


# Branch and year help order the deck, but they never leave the server: on one
# campus "Same year" and "You're both in Civil" narrow someone down before they
# have chosen to share it, and what reaches the browser is readable by anyone.
_PRIVATE_SIGNALS = frozenset({"program", "year"})


def _signals_out(signals: Sequence[Signal]) -> list[SharedSignalOut]:
    return [
        SharedSignalOut(kind=cast(PublicSignalKind, s.kind), values=list(s.values))
        for s in signals
        if s.kind not in _PRIVATE_SIGNALS
    ]


async def cards(
    db: AsyncSession,
    urls: MediaUrls,
    college: College,
    items: Sequence[tuple[uuid.UUID, Sequence[Signal]]],
) -> list[DiscoveryCard]:
    """Public cards for (user_id, signals), in the given order."""
    user_ids = [user_id for user_id, _ in items]
    bundles = await load_bundles(db, user_ids)
    photos = await profile_photos_for(db, user_ids)
    signed = await urls.photos([asset for user_id in user_ids for asset in photos[user_id]])
    by_id = {photo.id: photo for photo in signed}
    result: list[DiscoveryCard] = []
    for user_id, signals in items:
        bundle = bundles.get(user_id)
        if bundle is None:
            continue
        own = [by_id[asset.id] for asset in photos[user_id] if asset.id in by_id]
        result.append(
            DiscoveryCard(
                profile=public_response(bundle, college, True, own),
                signals=_signals_out(signals),
            )
        )
    return result


@dataclass(frozen=True)
class FeedPage:
    items: list[DiscoveryCard]
    next_cursor: str | None
    empty_reason: EmptyReason | None


async def feed(
    db: AsyncSession,
    redis: Redis,
    cipher: FieldCipher,
    urls: MediaUrls,
    viewer: Viewer,
    *,
    cursor: str | None,
    limit: int,
) -> FeedPage:
    preferences = await get_preferences(db, viewer.user_id)
    fingerprint = _fingerprint(preferences)
    after = decode_cursor(cipher, viewer, cursor, fingerprint) if cursor else None
    base = _visible(viewer.user_id, viewer.college.id) + _undecided(viewer.user_id)
    conditions = base + _show_me(preferences.gender_pref) + _filters(preferences.filters)
    # Someone the student asked to see again is ranked first, not spliced in
    # afterwards: the cursor is the sort key, so a card inserted out of order
    # would come round a second time on the next page.
    page, more = await _ranked_page(
        db,
        viewer,
        conditions,
        after=after,
        limit=limit,
        asked_for=await asked_for(redis, viewer.user_id),
    )
    next_cursor = encode_cursor(cipher, viewer, page[-1].key, fingerprint) if more else None
    items = await cards(db, urls, viewer.college, [(i.user_id, i.signals) for i in page])
    empty_reason: EmptyReason | None = None
    if not items and after is None:
        empty_reason = await _why_empty(db, viewer, preferences, base)
    return FeedPage(items=items, next_cursor=next_cursor, empty_reason=empty_reason)


async def _why_empty(
    db: AsyncSession,
    viewer: Viewer,
    preferences: DiscoveryPreferences,
    undecided: Sequence[ColumnElement[bool]],
) -> EmptyReason:
    if await _count(db, _visible(viewer.user_id, viewer.college.id)) == 0:
        return "none"
    filters = _filters(preferences.filters)
    if filters:
        unfiltered = [*undecided, *_show_me(preferences.gender_pref)]
        if await _count(db, unfiltered) > 0:
            return "filtered"
    return "exhausted"


def _counts_key(viewer_id: uuid.UUID) -> str:
    return f"discovery:counts:{viewer_id}"


async def count(
    db: AsyncSession, redis: Redis, viewer: Viewer, preferences: DiscoveryPreferences
) -> int:
    """How many people a set of preferences would show right now (the filter sheet)."""
    filters = check_filters(preferences.filters)
    asked = _fingerprint(DiscoveryPreferences(gender_pref=preferences.gender_pref, filters=filters))
    key = _counts_key(viewer.user_id)
    try:
        held = await redis.hget(key, asked)
    except RedisError:
        held = None
    if held is not None:
        counted, _, at = _text(held).partition(":")
        with suppress(ValueError):
            if time.time() - float(at) < COUNT_SECONDS:
                return int(counted)
    conditions = (
        _visible(viewer.user_id, viewer.college.id)
        + _undecided(viewer.user_id)
        + _show_me(preferences.gender_pref)
        + _filters(filters)
    )
    found = await _count(db, conditions)
    try:
        async with redis.pipeline(transaction=True) as pipe:
            pipe.hset(key, asked, f"{found}:{time.time():.0f}")
            pipe.expire(key, COUNT_SECONDS)
            await pipe.execute()
    except RedisError:
        log.warning("discovery_count_cache_write_failed")
    return found


async def forget_counts(redis: Redis, viewer_id: uuid.UUID) -> None:
    """The student changed who they'd see (a pass, a like, a block, their filters)."""
    try:
        await redis.delete(_counts_key(viewer_id))
    except RedisError:
        log.warning("discovery_count_cache_forget_failed")


# --- one profile -------------------------------------------------------------------------------


async def visible_account(
    db: AsyncSession, viewer_id: uuid.UUID, college_id: uuid.UUID, public_id: uuid.UUID
) -> uuid.UUID:
    """The account behind a public id, if the viewer can see them."""
    user_id: uuid.UUID | None = await db.scalar(
        _profiles(
            (Profile.user_id,), *_visible(viewer_id, college_id), Profile.public_id == public_id
        )
    )
    if user_id is None:
        raise profile_not_found()
    return user_id


async def partner_rows(
    db: AsyncSession, viewer_id: uuid.UUID, user_ids: Sequence[uuid.UUID]
) -> list[Any]:
    """Of ``user_ids`` (people the viewer shares a Duo with), the ones to show, as
    candidate rows. A Duo lasts while the two can interact: a block ends it, a
    suspension hides it, but a report doesn't (reporting isn't blocking)."""
    if not user_ids:
        return []
    rows = await db.execute(
        _candidates(
            Profile.user_id.in_(list(user_ids)),
            Profile.onboarding_completed_at.is_not(None),
            account_usable(),
            not_blocked_between(viewer_id, Profile.user_id),
        )
    )
    return list(rows.all())


async def _decided(db: AsyncSession, viewer_id: uuid.UUID, other_id: uuid.UUID) -> bool:
    decided = await db.scalar(
        select(
            exists().where(Pass.from_user_id == viewer_id, Pass.to_user_id == other_id)
            | exists().where(Like.from_user_id == viewer_id, Like.to_user_id == other_id)
            | exists().where(
                or_(
                    and_(Match.user_low_id == viewer_id, Match.user_high_id == other_id),
                    and_(Match.user_low_id == other_id, Match.user_high_id == viewer_id),
                )
            )
        )
    )
    return bool(decided)


async def profile_view(
    db: AsyncSession, urls: MediaUrls, viewer: Viewer, public_id: uuid.UUID
) -> tuple[DiscoveryCard, bool]:
    other_id = await visible_account(db, viewer.user_id, viewer.college.id, public_id)
    rows = (
        await db.execute(
            select(Profile.user_id, Profile.program, Profile.year, Profile.intent_id).where(
                Profile.user_id == other_id
            )
        )
    ).all()
    traits = await traits_of(db, rows)
    signals = shared_signals(viewer.traits, traits[other_id])
    (card,) = await cards(db, urls, viewer.college, [(other_id, signals)])
    return card, not await _decided(db, viewer.user_id, other_id)


# --- pass and undo -----------------------------------------------------------------------------


def _undo_key(viewer_id: uuid.UUID) -> str:
    return f"discovery:undo:{viewer_id}"


def _asked_for_key(viewer_id: uuid.UUID) -> str:
    return f"discovery:asked-for:{viewer_id}"


async def asked_for(redis: Redis, viewer_id: uuid.UUID) -> uuid.UUID | None:
    """Whoever the student asked to see again, if the deck hasn't reached them."""
    try:
        stored = await redis.get(_asked_for_key(viewer_id))
    except RedisError:
        log.warning("discovery_asked_for_unavailable")  # the deck is merely ordered as usual
        return None
    if stored is None:
        return None
    try:
        return uuid.UUID(_text(stored))
    except ValueError:
        return None


async def forget_asked_for(redis: Redis, viewer_id: uuid.UUID, other_id: uuid.UUID) -> None:
    """They have been decided on, so the deck has no more work to do for them."""
    try:
        current = await redis.get(_asked_for_key(viewer_id))
        if current is not None and _text(current) == str(other_id):
            await redis.delete(_asked_for_key(viewer_id))
    except RedisError:
        log.warning("discovery_asked_for_unavailable")


async def forget_undo(
    redis: Redis, viewer_id: uuid.UUID, other_id: uuid.UUID | None = None
) -> None:
    """Ends the chance to undo: any decision (``other_id`` None), or one about that person."""
    key = _undo_key(viewer_id)
    try:
        if other_id is None:
            await redis.delete(key)
            return
        current = await redis.get(key)
        if current is not None and _text(current) == str(other_id):
            await redis.delete(key)
    except RedisError:
        log.warning("discovery_undo_unavailable")


def _text(value: bytes | str) -> str:
    return value.decode() if isinstance(value, bytes) else value


async def pass_profile(
    db: AsyncSession, redis: Redis, viewer: Viewer, public_id: uuid.UUID
) -> None:
    """ "Not now". Passing twice is harmless; passing someone already liked isn't possible.
    The pass becomes the one thing Undo can take back (BR-27)."""
    other_id = await visible_account(db, viewer.user_id, viewer.college.id, public_id)
    liked = await db.scalar(
        select(exists().where(Like.from_user_id == viewer.user_id, Like.to_user_id == other_id))
    )
    if liked:
        raise conflict("already_liked", "You've already liked them.")
    await db.execute(
        insert(Pass)
        .values(from_user_id=viewer.user_id, to_user_id=other_id)
        .on_conflict_do_nothing(index_elements=[Pass.from_user_id, Pass.to_user_id])
    )
    await db.commit()
    try:
        await redis.set(_undo_key(viewer.user_id), str(other_id), ex=UNDO_SECONDS)
    except RedisError:
        log.warning("discovery_undo_unavailable")  # the pass stands; it just can't be undone
    # Passing again answers the question the student asked by bringing them
    # back, so the deck stops holding a place for them.
    await forget_asked_for(redis, viewer.user_id, other_id)
    await forget_counts(redis, viewer.user_id)


async def forget_asked_for_profile(
    db: AsyncSession, redis: Redis, viewer: Viewer, public_id: uuid.UUID
) -> None:
    """Clears the place held for a profile the student has now liked.

    A liked profile leaves the deck anyway, so this is tidiness rather than
    correctness — but a marker that outlives what it was for is a thing the
    next person has to reason about.
    """
    pinned = await asked_for(redis, viewer.user_id)
    if pinned is None:
        return
    theirs = await db.scalar(select(Profile.public_id).where(Profile.user_id == pinned))
    if theirs == public_id:
        await forget_asked_for(redis, viewer.user_id, pinned)


async def ask_to_see_again(
    db: AsyncSession, redis: Redis, viewer: Viewer, public_id: uuid.UUID
) -> None:
    """Put someone back in the deck, at the front of it.

    Discover is the only way to reach a person, and passing is final: a student
    who passed on somebody on Tuesday and thought better of it on Thursday had
    no way back, because Undo covers the last decision only and there is no
    search. Campus is where they see that face again, so this is the way back
    from there.

    One-sided and silent, like every other decision in Discover: nothing
    reaches the other student, who is never told they were passed on in the
    first place.
    """
    other_id = await visible_account(db, viewer.user_id, viewer.college.id, public_id)
    pair = (
        await db.execute(
            select(Match.status, Match.end_reason).where(
                or_(
                    and_(Match.user_low_id == viewer.user_id, Match.user_high_id == other_id),
                    and_(Match.user_low_id == other_id, Match.user_high_id == viewer.user_id),
                )
            )
        )
    ).first()
    if pair is not None and pair.status is MatchStatus.ACTIVE:
        raise conflict("already_matched", "You're already matched. Open the chat instead.")
    if pair is not None and pair.end_reason is not MatchEndReason.BLOCKED:
        # An ended match keeps them out of the deck whatever happens here, so
        # say that rather than appear to work and change nothing. Said without
        # saying how it ended: "you two unmatched" is wrong after a ban.
        raise conflict(
            "match_ended", "Your Duo with them ended, so they don't come back to Discover."
        )
    if await db.scalar(
        select(exists().where(Like.from_user_id == viewer.user_id, Like.to_user_id == other_id))
    ):
        raise conflict("already_liked", "You've already liked them. Wait for them to answer.")

    await db.execute(
        delete(Pass).where(Pass.from_user_id == viewer.user_id, Pass.to_user_id == other_id)
    )
    await db.commit()
    try:
        await redis.set(_asked_for_key(viewer.user_id), str(other_id), ex=ASKED_FOR_SECONDS)
    except RedisError:
        # The pass is already gone, which is the half that matters: they are
        # back in the deck, just not at the front of it.
        log.warning("discovery_asked_for_unavailable")
    await forget_counts(redis, viewer.user_id)


async def undo_last_pass(
    db: AsyncSession, redis: Redis, urls: MediaUrls, viewer: Viewer
) -> DiscoveryCard:
    """Takes back the last decision if it was a pass (BR-27), once. A like since
    then, or a report or block of that person, ends the chance."""
    nothing = conflict("nothing_to_undo", "There's nothing to undo.")
    try:
        stored = await redis.getdel(_undo_key(viewer.user_id))
    except RedisError as exc:
        raise service_unavailable("undo_unavailable", "Undo isn't available right now.") from exc
    if stored is None:
        raise nothing
    try:
        other_id = uuid.UUID(_text(stored))
    except ValueError as exc:
        raise nothing from exc
    public_id = await db.scalar(select(Profile.public_id).where(Profile.user_id == other_id))
    if public_id is None:
        raise nothing
    try:
        await visible_account(db, viewer.user_id, viewer.college.id, public_id)
    except AppError as exc:  # hidden since (blocked, suspended, no longer on campus)
        raise nothing from exc
    removed = (
        await db.execute(
            delete(Pass)
            .where(Pass.from_user_id == viewer.user_id, Pass.to_user_id == other_id)
            .returning(Pass.to_user_id)
        )
    ).first()
    if removed is None:
        raise nothing
    await db.commit()
    await forget_counts(redis, viewer.user_id)
    card, _actionable = await profile_view(db, urls, viewer, public_id)
    return card


# --- people who like you -----------------------------------------------------------------------


@dataclass(frozen=True)
class LikesYou:
    items: list[DiscoveryCard]
    # Likers left out of `items` because the student's plan doesn't show them.
    hidden: int


async def likes_received(
    db: AsyncSession, urls: MediaUrls, viewer: Viewer, *, show_all: bool
) -> LikesYou:
    """Pending likers, newest first: not answered (liked back or passed), not
    matched. "Show me" applies; filters don't (BR-35). Without `show_all` (Free),
    only the newest is shown and the rest are counted, never sent."""
    preferences = await get_preferences(db, viewer.user_id)
    conditions = (
        _visible(viewer.user_id, viewer.college.id)
        + _undecided(viewer.user_id)
        + _show_me(preferences.gender_pref)
    )
    # Aliased: the "not liked back" check refers to the likes table too.
    liked_me = aliased(Like)
    rows = (
        await db.execute(
            _candidates(*conditions)
            .join(
                liked_me,
                and_(
                    liked_me.from_user_id == Profile.user_id, liked_me.to_user_id == viewer.user_id
                ),
            )
            .order_by(liked_me.created_at.desc())
            .limit(MAX_LIKES_RECEIVED)
        )
    ).all()
    shown = rows if show_all else rows[:1]
    traits = await traits_of(db, shown)
    items = [(row.user_id, shared_signals(viewer.traits, traits[row.user_id])) for row in shown]
    return LikesYou(
        items=await cards(db, urls, viewer.college, items), hidden=len(rows) - len(shown)
    )


# --- blocks and reports ------------------------------------------------------------------------


async def campus_profile(
    db: AsyncSession, college_id: uuid.UUID, public_id: uuid.UUID
) -> uuid.UUID:
    """Anyone with a profile on the campus (blocking and reporting also work on
    people already hidden from the viewer)."""
    user_id = await db.scalar(
        select(Profile.user_id)
        .join(CollegeMembership, CollegeMembership.user_id == Profile.user_id)
        .where(Profile.public_id == public_id, CollegeMembership.college_id == college_id)
    )
    if user_id is None:
        raise profile_not_found()
    return user_id


async def block(
    db: AsyncSession,
    viewer_id: uuid.UUID,
    college_id: uuid.UUID,
    public_id: uuid.UUID,
    ip_hash: str | None,
) -> uuid.UUID:
    """Both disappear for each other everywhere; their Duo ends for both (BR-30)."""
    other_id = await campus_profile(db, college_id, public_id)
    if other_id == viewer_id:
        raise unprocessable("cannot_block_self", "You can't block yourself.")
    created = (
        await db.execute(
            insert(Block)
            .values(blocker_id=viewer_id, blocked_id=other_id)
            .on_conflict_do_nothing(index_elements=[Block.blocker_id, Block.blocked_id])
            .returning(Block.blocker_id)
        )
    ).first()
    low, high = sorted((viewer_id, other_id))
    match = await db.scalar(
        select(Match).where(Match.user_low_id == low, Match.user_high_id == high).with_for_update()
    )
    if match is not None:
        await lifecycle.end(db, match, MatchEndReason.BLOCKED, viewer_id)
    if created:
        record_audit(
            db,
            "safety.blocked",
            actor_user_id=viewer_id,
            target_type="user",
            target_id=other_id,
            ip_hash=ip_hash,
        )
    await db.commit()
    return other_id


async def unblock(
    db: AsyncSession,
    viewer_id: uuid.UUID,
    college_id: uuid.UUID,
    public_id: uuid.UUID,
    ip_hash: str | None,
) -> None:
    """They come back as someone new: the viewer's likes and passes of them are
    forgotten; an ended match stays ended (BR-31)."""
    other_id = await campus_profile(db, college_id, public_id)
    removed = (
        await db.execute(
            delete(Block)
            .where(Block.blocker_id == viewer_id, Block.blocked_id == other_id)
            .returning(Block.blocker_id)
        )
    ).first()
    if removed:
        await db.execute(
            delete(Like).where(Like.from_user_id == viewer_id, Like.to_user_id == other_id)
        )
        await db.execute(
            delete(Pass).where(Pass.from_user_id == viewer_id, Pass.to_user_id == other_id)
        )
        record_audit(
            db,
            "safety.unblocked",
            actor_user_id=viewer_id,
            target_type="user",
            target_id=other_id,
            ip_hash=ip_hash,
        )
    await db.commit()


async def blocked_by(
    db: AsyncSession, urls: MediaUrls, viewer_id: uuid.UUID
) -> list[tuple[Profile, str | None]]:
    """Everyone the viewer blocked (newest first), with their main photo."""
    profiles = list(
        (
            await db.scalars(
                select(Profile)
                .join(Block, Block.blocked_id == Profile.user_id)
                .where(Block.blocker_id == viewer_id)
                .order_by(Block.created_at.desc())
            )
        ).all()
    )
    photos = await profile_photos_for(db, [p.user_id for p in profiles])
    mains = [photos[p.user_id][0] for p in profiles if photos[p.user_id]]
    signed = {photo.id: photo.thumbnail_url for photo in await urls.photos(mains)}
    return [
        (p, signed.get(photos[p.user_id][0].id) if photos[p.user_id] else None) for p in profiles
    ]
