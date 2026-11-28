"""Set me up: the server picks one person for a student, once a plan period.

**Who can be picked** is whoever the deck could show the student (``_visible``
and ``_undecided``), who fits the student's Show me **and** whose own Show me
fits the student, and who has never been this student's pick before. Filters
don't apply: asking to be set up is letting go of them. The complete-profile
rule is for the student asking, never for who is picked.

**The pick** is the candidate with the highest shared-signal score, the deck's
own weights with the boosts off, then the deck's stable per-viewer tie-break.
Nothing is random and no score leaves the server.

**The allowance** is the plan's ``pick_allowance`` per ``pick_period``, a
calendar period in India time: a week from Monday 00:00 (Free, Crush) or a day
from 00:00 (Crush+). It is the student's plan *now* that decides, so upgrading
to Crush+ mid-week gives a pick today, and downgrading never gives an extra one
(the earlier pick is inside the new, longer week).

**A pick is spent when it is made, and kept.** Asking again in the period, from
any phone, returns the same person with the same numbers. Two taps at once
queue on a lock on the student's row, so they make one pick. When nobody fits,
nothing is stored and nothing is spent.

**A pick stops counting** (``void_at``) when the other person makes it invalid,
which is whenever the deck could no longer show them for a reason that is
theirs (``_reachable``): they block the student, lose their account, go
Incognito without having liked the student, have no photo left, lose their
verification or leave the campus. What the student does themselves (liking,
passing, matching, blocking, reporting) leaves it spent.

The person picked is never told, and nothing about picks reaches anyone else.
"""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import ColumnElement, delete, exists, false, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import bad_request, conflict
from app.core.rate_limit import Limit
from app.db.enums import SelectionCategory
from app.db.models import (
    Block,
    DiscoveryPreference,
    IdempotencyKey,
    Like,
    Plan,
    Profile,
    ProfileSelection,
    Report,
    SetMeUpPick,
    User,
)
from app.modules.discovery.schemas import MissingItem, PickOut, PickStateOut
from app.modules.discovery.service import (
    _GENDER,
    Viewer,
    _profiles,
    _reachable,
    _show_me,
    _sql_score,
    _sql_tiebreak,
    _undecided,
    _visible,
    cards,
    get_preferences,
    traits_of,
)
from app.modules.discovery.shared_context import shared_signals
from app.modules.likes import service as likes
from app.modules.media.service import MediaUrls
from app.modules.profiles.rules import CAMPUS_TZ
from app.modules.profiles.service import load_bundle

# Asking for a pick is one tap a period; this only bounds a script.
PICK_LIMIT = Limit("set-me-up", max_hits=10, window_seconds=60)

# A complete profile, for the student asking.
COMPLETE_PHOTOS = 3
COMPLETE_BIO = 40
COMPLETE_PROMPTS = 2
# The reveal's numbers under this are sent as null ("a few").
SMALLEST_COUNT = 3

_PERIOD_LENGTH = {"week": timedelta(days=7), "day": timedelta(days=1)}

IDEMPOTENCY_SCOPE = "set-me-up"
# A retry comes within seconds. Short, because a replayed body carries signed
# photo URLs, and those last an hour.
IDEMPOTENCY_TTL = timedelta(minutes=10)
_REQUEST_HASH = hashlib.sha256(b"{}").hexdigest()  # the request has no body


def _now() -> datetime:
    return datetime.now(UTC)


# --- the period --------------------------------------------------------------------------------


def period_of(plan: Plan, now: datetime) -> tuple[datetime, datetime]:
    """The calendar period ``now`` falls in on ``plan``, in India time: its start and end."""
    local = now.astimezone(CAMPUS_TZ)
    start = local.replace(hour=0, minute=0, second=0, microsecond=0)
    if plan.pick_period == "week":
        start -= timedelta(days=local.weekday())
    end = start + _PERIOD_LENGTH[plan.pick_period]
    return start.astimezone(UTC), end.astimezone(UTC)


def _spoiled(user_id: uuid.UUID, college_id: uuid.UUID) -> ColumnElement[bool]:
    """A pick the other person has made invalid: the deck could no longer show
    them to the student, for a reason that is theirs (or moderation's) and not
    the student's. They blocked the student, lost their account, went Incognito
    without having liked them, have no photo left to show, lost their
    verification, or left the campus."""
    return ~exists(
        _profiles(
            (Profile.user_id,),
            Profile.user_id == SetMeUpPick.picked_user_id,
            *_reachable(user_id, college_id),
        )
    )


async def _live(
    db: AsyncSession,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    start: datetime,
    end: datetime,
    now: datetime,
) -> tuple[list[SetMeUpPick], bool]:
    """The period's picks that still count, newest first, after voiding the ones
    the other person spoiled; and whether any were voided."""
    in_period = (
        SetMeUpPick.user_id == user_id,
        SetMeUpPick.void_at.is_(None),
        SetMeUpPick.created_at >= start,
        SetMeUpPick.created_at < end,
    )
    voided = await db.execute(
        update(SetMeUpPick)
        .where(*in_period, _spoiled(user_id, college_id))
        .values(void_at=now)
        .execution_options(synchronize_session=False)
        .returning(SetMeUpPick.id)
    )
    changed = bool(voided.all())
    found = await db.scalars(
        select(SetMeUpPick)
        .where(*in_period)
        .order_by(SetMeUpPick.created_at.desc(), SetMeUpPick.id.desc())
        .execution_options(populate_existing=True)
    )
    return list(found.all()), changed


async def current_pick(
    db: AsyncSession, user_id: uuid.UUID, college_id: uuid.UUID, now: datetime
) -> SetMeUpPick | None:
    """The student's live pick in their current plan's current period, if any."""
    plan = await likes.effective_plan(db, user_id, now)
    start, end = period_of(plan, now)
    live, _changed = await _live(db, user_id, college_id, start, end, now)
    return live[0] if live else None


# --- the asker ---------------------------------------------------------------------------------


async def missing(db: AsyncSession, user_id: uuid.UUID) -> list[MissingItem]:
    """What the student's profile needs before asking, in checklist order."""
    bundle = await load_bundle(db, user_id)
    if bundle is None:
        return ["photos", "bio", "prompts"]
    needed: list[MissingItem] = []
    if len(bundle.photos) < COMPLETE_PHOTOS:
        needed.append("photos")
    if len(bundle.profile.bio.strip()) < COMPLETE_BIO:
        needed.append("bio")
    if len(bundle.prompts) < COMPLETE_PROMPTS:
        needed.append("prompts")
    return needed


# --- the pick ----------------------------------------------------------------------------------


def _they_would_see(identity: str) -> ColumnElement[bool]:
    """The candidate's own Show me includes someone of ``identity`` (no stored
    preference is "Everyone"), exactly as the deck's Show me reads it."""
    leaves_out = [preference for preference, shown in _GENDER.items() if shown != identity]
    return ~exists().where(
        DiscoveryPreference.user_id == Profile.user_id,
        DiscoveryPreference.gender_pref.in_(leaves_out),
    )


async def _conditions(db: AsyncSession, viewer: Viewer) -> list[ColumnElement[bool]]:
    preferences = await get_preferences(db, viewer.user_id)
    identity = await db.scalar(select(Profile.identity).where(Profile.user_id == viewer.user_id))
    never_picked = ~exists().where(
        SetMeUpPick.user_id == viewer.user_id, SetMeUpPick.picked_user_id == Profile.user_id
    )
    return [
        *_visible(viewer.user_id, viewer.college.id),
        *_undecided(viewer.user_id),
        *_show_me(preferences.gender_pref),
        _they_would_see(str(identity)),
        never_picked,
    ]


def _small(count: int) -> int | None:
    return count if count >= SMALLEST_COUNT else None


async def _counts(
    db: AsyncSession, viewer: Viewer, conditions: list[ColumnElement[bool]]
) -> list[int | None]:
    """Candidates, those sharing an interest, those here for the same thing."""
    traits = viewer.traits
    shares_interest: ColumnElement[bool] = (
        exists().where(
            ProfileSelection.user_id == Profile.user_id,
            ProfileSelection.category == SelectionCategory.INTEREST,
            ProfileSelection.value.in_(traits.interests),
        )
        if traits.interests
        else false()
    )
    same_intent: ColumnElement[bool] = (
        Profile.intent_id == traits.intent_id if traits.intent_id is not None else false()
    )
    row = (
        await db.execute(
            _profiles(
                (
                    func.count(),
                    func.count().filter(shares_interest),
                    func.count().filter(same_intent),
                ),
                *conditions,
            )
        )
    ).one()
    return [_small(int(value)) for value in row]


async def _choose(
    db: AsyncSession, viewer: Viewer, now: datetime
) -> tuple[uuid.UUID, list[int | None]] | None:
    """The best candidate and the reveal's numbers, or None when nobody fits."""
    conditions = await _conditions(db, viewer)
    score, shared = _sql_score(viewer, now, None, boosts=False)
    query = _profiles((Profile.user_id,), *conditions)
    if shared is not None:
        query = query.outerjoin(shared, shared.c.user_id == Profile.user_id)
    best: uuid.UUID | None = await db.scalar(
        query.order_by(score.desc(), _sql_tiebreak(viewer.user_id), Profile.public_id).limit(1)
    )
    if best is None:
        return None
    return best, await _counts(db, viewer, conditions)


async def _pick_out(
    db: AsyncSession, urls: MediaUrls, viewer: Viewer, plan: Plan, row: SetMeUpPick
) -> PickOut | None:
    """The pick as the student sees it. Not shown once the student has blocked
    or reported them: the pick is spent, but their card isn't brought back."""
    other = row.picked_user_id
    turned_away = await db.scalar(
        select(
            exists().where(Block.blocker_id == viewer.user_id, Block.blocked_id == other)
            | exists().where(Report.reporter_id == viewer.user_id, Report.subject_user_id == other)
        )
    )
    if turned_away:
        return None
    traits_rows = (
        await db.execute(
            select(Profile.user_id, Profile.program, Profile.year, Profile.intent_id).where(
                Profile.user_id == other
            )
        )
    ).all()
    if not traits_rows:
        return None
    traits = await traits_of(db, traits_rows)
    found = await cards(
        db, urls, viewer.college, [(other, shared_signals(viewer.traits, traits[other]))]
    )
    if not found:
        return None
    liked = row.liked_at is not None or bool(
        await db.scalar(
            select(exists().where(Like.from_user_id == viewer.user_id, Like.to_user_id == other))
        )
    )
    # Liking back someone who already liked the student is free on every plan
    # (it's a match), and a paid plan already shows who likes them.
    liked_you = bool(
        await db.scalar(
            select(exists().where(Like.from_user_id == other, Like.to_user_id == viewer.user_id))
        )
    )
    free = plan.is_default or plan.likes_per_period is None or liked_you
    return PickOut(
        card=found[0], counts=list(row.counts), cost="free" if free else "swap", liked=liked
    )


async def _state(
    db: AsyncSession, urls: MediaUrls, viewer: Viewer, now: datetime
) -> tuple[PickStateOut, Plan, datetime, bool]:
    """The period's state; with the plan, the period's end and whether a pick
    was voided just now."""
    plan = await likes.effective_plan(db, viewer.user_id, now)
    start, end = period_of(plan, now)
    live, changed = await _live(db, viewer.user_id, viewer.college.id, start, end, now)
    pick = await _pick_out(db, urls, viewer, plan, live[0]) if live else None
    if len(live) >= plan.pick_allowance:
        return PickStateOut(status="used", pick=pick, next_at=end), plan, end, changed
    needed = await missing(db, viewer.user_id)
    if needed:
        state = PickStateOut(status="incomplete", pick=pick, next_at=end, missing=needed)
        return state, plan, end, changed
    return PickStateOut(status="ready", pick=pick, next_at=end), plan, end, changed


async def state(db: AsyncSession, urls: MediaUrls, viewer: Viewer, now: datetime) -> PickStateOut:
    """Whether a pick can be made now, or this period's pick."""
    result, _plan, _end, changed = await _state(db, urls, viewer, now)
    if changed:
        await db.commit()
    return result


# --- making the pick ---------------------------------------------------------------------------


def check_idempotency_key(key: str | None) -> str:
    if key is None:
        raise bad_request(
            "idempotency_key_required", "Send an Idempotency-Key header with each request."
        )
    if not likes.IDEMPOTENCY_KEY.match(key):
        raise bad_request(
            "idempotency_key_invalid", "Idempotency-Key: 8 to 128 letters, digits, - or _."
        )
    return key


async def _replay(
    db: AsyncSession, user_id: uuid.UUID, key: str, now: datetime
) -> PickStateOut | None:
    stored = await db.get(IdempotencyKey, (user_id, IDEMPOTENCY_SCOPE, key))
    if stored is None or stored.expires_at <= now:
        return None
    return PickStateOut.model_validate(stored.response_body)


async def _remember(
    db: AsyncSession, user_id: uuid.UUID, key: str, result: PickStateOut, now: datetime
) -> None:
    await db.execute(
        delete(IdempotencyKey).where(
            IdempotencyKey.user_id == user_id,
            IdempotencyKey.scope == IDEMPOTENCY_SCOPE,
            IdempotencyKey.expires_at <= now,
        )
    )
    body = result.model_dump(mode="json", by_alias=True)
    values = {
        "request_hash": _REQUEST_HASH,
        "response_body": body,
        "expires_at": now + IDEMPOTENCY_TTL,
    }
    await db.execute(
        insert(IdempotencyKey)
        .values(user_id=user_id, scope=IDEMPOTENCY_SCOPE, key=key, response_status=200, **values)
        .on_conflict_do_update(
            index_elements=[IdempotencyKey.user_id, IdempotencyKey.scope, IdempotencyKey.key],
            set_=values,
        )
    )


async def make(
    db: AsyncSession,
    urls: MediaUrls,
    viewer: Viewer,
    now: datetime,
    *,
    idempotency_key: str | None = None,
) -> PickStateOut:
    """Makes this period's pick, or returns the one already made.

    Under a lock on the student's row, so two taps at once make one pick. NO KEY
    UPDATE, as a like takes it: storing the pick references the picked person's
    row, so two students picked for each other at once would otherwise deadlock.
    """
    await db.execute(
        select(User.id).where(User.id == viewer.user_id).with_for_update(key_share=True)
    )
    if idempotency_key is not None:
        replayed = await _replay(db, viewer.user_id, idempotency_key, now)
        if replayed is not None:
            return replayed

    current, plan, end, _changed = await _state(db, urls, viewer, now)
    if current.status == "incomplete":
        raise conflict("profile_incomplete", "Finish your profile first.")
    result = current
    if current.status == "ready":
        chosen = await _choose(db, viewer, now)
        if chosen is None:
            result = PickStateOut(status="none", next_at=end)
        else:
            other, counts = chosen
            row = SetMeUpPick(
                user_id=viewer.user_id, picked_user_id=other, created_at=now, counts=counts
            )
            db.add(row)
            await db.flush()
            result = PickStateOut(
                status="used", pick=await _pick_out(db, urls, viewer, plan, row), next_at=end
            )
    if idempotency_key is not None:
        await _remember(db, viewer.user_id, idempotency_key, result, now)
    await db.commit()
    return result
