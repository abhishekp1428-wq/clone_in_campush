"""Likes, the like quota, plans and matches. The server is the only authority.

**Plans** (Phase 0 BR-21) are reference data in ``plans``: Free 7 likes a
week, Crush+ ₹29 for 25 a week, Crush+ Monthly ₹99 for 100 a month. A
student's plan is their active entitlement's (granted by an operator today,
by payments later), otherwise the default plan (Free).

**Periods** are measured on server time (UTC), never the device's:

- A period lasts 7 days (week) or 30 days (month). It begins with the first
  like after the previous period ended, so nothing is used up while a student
  is away.
- When the plan changes, the current period closes and the next like starts a
  new one with the new plan's allowance.
- Timezones don't matter: periods are durations, not calendar weeks. The app
  shows the refill time in the student's own timezone.

**A like** (L1) is one transaction under a lock on the student's row, so two
likes from the same student never interleave. The lock is ``FOR NO KEY
UPDATE``: it still lets other students' likes reference this row, so two
people liking each other at once can't deadlock.

1. The Idempotency-Key is checked first. A retry gets the first response
   again, and the same key with another body is refused.
2. The person must be someone the student can see (Discover's rules). Then a
   lock on the pair serialises the two people's likes, so liking each other at
   the same moment still makes the match. A person already passed on is
   refused.
3. Liking someone already liked spends nothing (BR-24).
4. The like is spent with ``UPDATE … SET used = used + 1 WHERE used <
   allowance``. The table's CHECK (``used <= allowance``) backs it up. At zero
   the outcome is ``no_likes`` and nothing is saved (BR-23).
5. The like is saved. If they already like the student, the match (and the
   Duo it opens) is created in the same transaction (one per pair, BR-25/26),
   with a ``match.created`` outbox event.

Passing and viewing never touch the quota (BR-22).
"""

from __future__ import annotations

import base64
import hashlib
import json
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, exists, func, or_, select, tuple_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import DecryptionError, FieldCipher
from app.core.errors import bad_request, conflict, not_found, unprocessable
from app.core.rate_limit import Limit
from app.db.enums import MatchEndReason, MatchStatus, PlanPeriod
from app.db.models import (
    DuoMember,
    Entitlement,
    IdempotencyKey,
    Like,
    Match,
    Pass,
    Plan,
    QuotaPeriod,
    User,
)
from app.modules.activities import summary as activity_summary
from app.modules.chat.summary import summaries
from app.modules.discovery.service import (
    Viewer,
    cards,
    partner_rows,
    traits_of,
    visible_account,
)
from app.modules.discovery.shared_context import shared_signals
from app.modules.duos import lifecycle
from app.modules.duos.schemas import DuoMemberState
from app.modules.likes.schemas import LikeQuotaOut, LikeResult, MatchesOut, MatchOut, PlanOut
from app.modules.media.service import MediaUrls

PERIOD_LENGTH = {PlanPeriod.WEEK: timedelta(days=7), PlanPeriod.MONTH: timedelta(days=30)}
IDEMPOTENCY_SCOPE = "likes"
IDEMPOTENCY_TTL = timedelta(hours=24)
IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9_-]{8,128}$")
# The quota is the real limit; this only bounds abuse (like requests at zero).
# Two a second for a minute is well beyond anyone reading the cards.
LIKE_LIMIT = Limit("likes", max_hits=120, window_seconds=60)
MATCHES_PAGE = 50
MATCHES_CURSOR_PURPOSE = "matches-cursor"


# --- plans ---------------------------------------------------------------------------------


async def plans(db: AsyncSession) -> list[PlanOut]:
    rows = await db.scalars(select(Plan).where(Plan.is_active.is_(True)).order_by(Plan.sort_order))
    return [
        PlanOut(
            id=plan.id,
            name=plan.name,
            price_paise=plan.price_paise,
            currency=plan.currency,
            period=plan.period,
            likes_per_period=plan.likes_per_period,
            message_allowance=plan.message_allowance,
            feature_use_allowance=plan.feature_use_allowance,
            badge=plan.badge,
            is_default=plan.is_default,
        )
        for plan in rows
    ]


async def effective_plan(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> Plan:
    """The active entitlement's plan, otherwise the default one (Free)."""
    granted = await db.scalar(
        select(Plan)
        .join(Entitlement, Entitlement.plan_id == Plan.id)
        .where(
            Entitlement.user_id == user_id,
            Entitlement.valid_from <= now,
            Entitlement.valid_until > now,
            Entitlement.revoked_at.is_(None),
            Plan.is_active.is_(True),
        )
        .order_by(Entitlement.valid_until.desc())
        .limit(1)
    )
    if granted is not None:
        return granted
    default = await db.scalar(select(Plan).where(Plan.is_default.is_(True)).limit(1))
    if default is None:  # reference data from the initial migration
        raise RuntimeError("no default plan")
    return default


# --- quota periods -------------------------------------------------------------------------


async def _open_period(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> QuotaPeriod | None:
    period: QuotaPeriod | None = await db.scalar(
        select(QuotaPeriod)
        .where(
            QuotaPeriod.user_id == user_id,
            QuotaPeriod.period_start <= now,
            QuotaPeriod.period_end > now,
        )
        .order_by(QuotaPeriod.period_start.desc())
        .limit(1)
    )
    return period


def _quota_out(period: QuotaPeriod) -> LikeQuotaOut:
    return LikeQuotaOut(
        plan_id=period.plan_id,
        allowance=period.allowance,
        used=period.used,
        remaining=max(0, period.allowance - period.used),
        period_start=period.period_start,
        period_end=period.period_end,
    )


def _untouched(plan: Plan, now: datetime) -> LikeQuotaOut:
    """No period yet (or a new plan): the full allowance, from now. A plan with
    no ceiling never opens a period at all, so this is all it ever reports."""
    return LikeQuotaOut(
        plan_id=plan.id,
        allowance=plan.likes_per_period,
        used=0,
        remaining=plan.likes_per_period,
        period_start=now,
        period_end=now + PERIOD_LENGTH[plan.period],
    )


async def quota(db: AsyncSession, user_id: uuid.UUID, now: datetime | None = None) -> LikeQuotaOut:
    """The student's quota right now (L3). Reading never starts a period."""
    now = now or datetime.now(UTC)
    plan = await effective_plan(db, user_id, now)
    if plan.likes_per_period is None:  # unlimited: nothing is ever spent
        return _untouched(plan, now)
    period = await _open_period(db, user_id, now)
    if period is None or period.plan_id != plan.id:
        return _untouched(plan, now)
    return _quota_out(period)


async def _period_for_like(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> QuotaPeriod:
    """The period a like spends from, starting one if needed. Caller holds the
    student's lock."""
    plan = await effective_plan(db, user_id, now)
    period = await _open_period(db, user_id, now)
    if period is not None and period.plan_id == plan.id:
        return period
    if period is not None:  # the plan changed: that period ends now
        period.period_end = max(now, period.period_start + timedelta(microseconds=1))
    fresh = QuotaPeriod(
        user_id=user_id,
        plan_id=plan.id,
        period_start=now,
        period_end=now + PERIOD_LENGTH[plan.period],
        allowance=plan.likes_per_period,
        used=0,
    )
    db.add(fresh)
    await db.flush()
    return fresh


async def _spend(db: AsyncSession, period: QuotaPeriod) -> bool:
    """Takes one like from the period, atomically. False when none are left."""
    spent = (
        await db.execute(
            update(QuotaPeriod)
            .where(QuotaPeriod.id == period.id, QuotaPeriod.used < QuotaPeriod.allowance)
            .values(used=QuotaPeriod.used + 1)
            .returning(QuotaPeriod.used)
        )
    ).first()
    if spent is None:
        return False
    period.used = int(spent[0])
    return True


# --- idempotency ---------------------------------------------------------------------------


def check_idempotency_key(key: str | None) -> str:
    if key is None:
        raise bad_request(
            "idempotency_key_required", "Send an Idempotency-Key header with each like."
        )
    if not IDEMPOTENCY_KEY.match(key):
        raise bad_request(
            "idempotency_key_invalid", "Idempotency-Key: 8 to 128 letters, digits, - or _."
        )
    return key


def _request_hash(body: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


async def _replay(
    db: AsyncSession, user_id: uuid.UUID, key: str, request_hash: str, now: datetime
) -> LikeResult | None:
    stored = await db.get(IdempotencyKey, (user_id, IDEMPOTENCY_SCOPE, key))
    if stored is None or stored.expires_at <= now:
        return None
    if stored.request_hash != request_hash:
        raise unprocessable(
            "idempotency_key_reused", "That Idempotency-Key was used for a different like."
        )
    return LikeResult.model_validate(stored.response_body)


async def _forget_expired(db: AsyncSession, user_id: uuid.UUID, now: datetime) -> None:
    """The student's keys older than a day: nobody retries that late."""
    await db.execute(
        delete(IdempotencyKey).where(
            IdempotencyKey.user_id == user_id,
            IdempotencyKey.scope == IDEMPOTENCY_SCOPE,
            IdempotencyKey.expires_at <= now,
        )
    )


async def _remember(
    db: AsyncSession,
    user_id: uuid.UUID,
    key: str,
    request_hash: str,
    result: LikeResult,
    now: datetime,
) -> None:
    body = result.model_dump(mode="json", by_alias=True)
    await db.execute(
        insert(IdempotencyKey)
        .values(
            user_id=user_id,
            scope=IDEMPOTENCY_SCOPE,
            key=key,
            request_hash=request_hash,
            response_status=200,
            response_body=body,
            expires_at=now + IDEMPOTENCY_TTL,
        )
        .on_conflict_do_update(
            index_elements=[IdempotencyKey.user_id, IdempotencyKey.scope, IdempotencyKey.key],
            set_={
                "request_hash": request_hash,
                "response_body": body,
                "expires_at": now + IDEMPOTENCY_TTL,
            },
        )
    )


# --- liking --------------------------------------------------------------------------------


def _pair(a: uuid.UUID, b: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID]:
    low, high = sorted((a, b))
    return low, high


async def _lock_pair(db: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> None:
    """Until the transaction ends, the pair's likes happen one at a time: of two
    people liking each other at once, the second sees the first like (and makes
    the match). A hash collision only makes two unrelated pairs wait briefly."""
    low, high = _pair(a, b)
    digest = hashlib.sha256(b"like-pair:" + low.bytes + high.bytes).digest()
    await db.execute(
        select(func.pg_advisory_xact_lock(int.from_bytes(digest[:8], "big", signed=True)))
    )


async def _match_between(db: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> Match | None:
    low, high = _pair(a, b)
    match: Match | None = await db.scalar(
        select(Match).where(Match.user_low_id == low, Match.user_high_id == high)
    )
    return match


async def _make_match(db: AsyncSession, liker: uuid.UUID, other: uuid.UUID) -> Match:
    """The pair's match and its Duo, created (or, after a block was lifted, started
    again with fresh Duo state)."""
    low, high = _pair(liker, other)
    await db.execute(
        insert(Match)
        .values(user_low_id=low, user_high_id=high, status=MatchStatus.ACTIVE)
        .on_conflict_do_nothing(index_elements=[Match.user_low_id, Match.user_high_id])
    )
    match = await _match_between(db, liker, other)
    if match is None:  # just inserted or already there
        raise RuntimeError("match missing after insert")
    if match.status is not MatchStatus.ACTIVE:
        match.status = MatchStatus.ACTIVE
        match.ended_at = None
        match.end_reason = None
        match.ended_by_id = None
        match.version += 1
    await lifecycle.started(db, match, liked_by=liker)
    return match


@dataclass(frozen=True)
class LikeDone:
    result: LikeResult
    spent: bool


async def like(
    db: AsyncSession, viewer: Viewer, public_id: uuid.UUID, idempotency_key: str
) -> LikeDone:
    now = datetime.now(UTC)
    request_hash = _request_hash({"profileId": str(public_id)})
    # One like at a time per student: the quota can't be spent twice at once.
    # NO KEY UPDATE, so other students' likes of them (which reference this row)
    # don't wait on it: two people liking each other would otherwise deadlock.
    await db.execute(
        select(User.id).where(User.id == viewer.user_id).with_for_update(key_share=True)
    )
    replayed = await _replay(db, viewer.user_id, idempotency_key, request_hash, now)
    if replayed is not None:
        return LikeDone(result=replayed, spent=False)
    await _forget_expired(db, viewer.user_id, now)

    other_id = await visible_account(db, viewer.user_id, viewer.college.id, public_id)
    await _lock_pair(db, viewer.user_id, other_id)
    passed = await db.scalar(
        select(exists().where(Pass.from_user_id == viewer.user_id, Pass.to_user_id == other_id))
    )
    if passed:
        raise conflict("already_passed", "You passed on them. Undo that pass to like them.")

    already = await db.scalar(
        select(exists().where(Like.from_user_id == viewer.user_id, Like.to_user_id == other_id))
    )
    spent = False
    plan = await effective_plan(db, viewer.user_id, now)
    if not already:
        # A plan with no ceiling spends nothing, but the like is still new, and
        # `spent` is what decides whether this call makes the match.
        if plan.likes_per_period is not None:
            period = await _period_for_like(db, viewer.user_id, now)
            if not await _spend(db, period):
                result = LikeResult(outcome="no_likes", quota=_quota_out(period), match_id=None)
                await _remember(db, viewer.user_id, idempotency_key, request_hash, result, now)
                await db.commit()
                return LikeDone(result=result, spent=False)
        db.add(Like(from_user_id=viewer.user_id, to_user_id=other_id))
        await db.flush()
        spent = True

    liked_back = await db.scalar(
        select(exists().where(Like.from_user_id == other_id, Like.to_user_id == viewer.user_id))
    )
    match: Match | None = None
    if liked_back and spent:
        match = await _make_match(db, viewer.user_id, other_id)
    elif liked_back:  # a repeat like: report the pair's match if it's current
        existing = await _match_between(db, viewer.user_id, other_id)
        match = existing if existing and existing.status is MatchStatus.ACTIVE else None
    await db.flush()
    result = LikeResult(
        outcome="matched" if match is not None else "liked",
        quota=await quota(db, viewer.user_id, now),
        match_id=match.id if match is not None else None,
    )
    await _remember(db, viewer.user_id, idempotency_key, request_hash, result, now)
    await db.commit()
    return LikeDone(result=result, spent=spent)


# --- matches -------------------------------------------------------------------------------


def _encode_matches_cursor(cipher: FieldCipher, viewer: Viewer, last: Match) -> str:
    payload = json.dumps({"t": last.created_at.isoformat(), "id": str(last.id)})
    token = cipher.encrypt(payload, purpose=MATCHES_CURSOR_PURPOSE, owner=str(viewer.user_id))
    return base64.urlsafe_b64encode(token).decode().rstrip("=")


def _decode_matches_cursor(
    cipher: FieldCipher, viewer: Viewer, cursor: str
) -> tuple[datetime, uuid.UUID]:
    """The match a cursor points after. Tampered or foreign cursors are refused."""
    try:
        token = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        payload = json.loads(
            cipher.decrypt(token, purpose=MATCHES_CURSOR_PURPOSE, owner=str(viewer.user_id))
        )
        return datetime.fromisoformat(payload["t"]), uuid.UUID(payload["id"])
    except (ValueError, KeyError, TypeError, DecryptionError, json.JSONDecodeError) as exc:
        raise bad_request("cursor_invalid", "Start the list again.") from exc


async def matches(
    db: AsyncSession,
    urls: MediaUrls,
    cipher: FieldCipher,
    viewer: Viewer,
    cursor: str | None = None,
) -> MatchesOut:
    """The student's active matches (their Duos), newest first, a page at a time,
    with each person's card and the student's own state in the Duo. Only people
    they can still see: a block ends a match anyway, and a suspended student
    disappears until the suspension is lifted."""
    query = (
        select(Match)
        .where(
            Match.status == MatchStatus.ACTIVE,
            or_(Match.user_low_id == viewer.user_id, Match.user_high_id == viewer.user_id),
        )
        .order_by(Match.created_at.desc(), Match.id.desc())
        .limit(MATCHES_PAGE + 1)
    )
    if cursor is not None:
        after = _decode_matches_cursor(cipher, viewer, cursor)
        query = query.where(tuple_(Match.created_at, Match.id) < after)
    # An empty page on error tells a student their matches are gone, which is
    # the most alarming thing this screen can say. Let it surface as an error
    # so the Matches screen can offer its retry instead.
    fetched = (await db.execute(query)).scalars().all()
    rows = fetched[:MATCHES_PAGE]
    next_cursor = (
        _encode_matches_cursor(cipher, viewer, rows[-1]) if len(fetched) > MATCHES_PAGE else None
    )
    others = {
        (m.user_high_id if m.user_low_id == viewer.user_id else m.user_low_id): m for m in rows
    }
    rows_visible = await partner_rows(db, viewer.user_id, list(others))
    traits = await traits_of(db, rows_visible)
    built = await cards(
        db,
        urls,
        viewer.college,
        [(row.user_id, shared_signals(viewer.traits, traits[row.user_id])) for row in rows_visible],
    )
    by_public = {card.profile.id: card for card in built}
    states = {
        member.match_id: member
        for member in (
            await db.scalars(
                select(DuoMember).where(
                    DuoMember.user_id == viewer.user_id,
                    DuoMember.match_id.in_([match.id for match in rows]),
                )
            )
        ).all()
    }
    conversations = await summaries(db, cipher, viewer.user_id, rows)
    activities = await activity_summary.summaries(db, rows)
    result: list[MatchOut] = []
    for row in rows_visible:
        card = by_public.get(row.public_id)
        if card is None:
            continue
        match = others[row.user_id]
        result.append(
            MatchOut(
                match_id=match.id,
                created_at=match.created_at,
                version=match.version,
                me=DuoMemberState.of(states.get(match.id)),
                conversation=conversations[match.id],
                activity=activities[match.id],
                card=card,
            )
        )
    result.sort(key=lambda item: (item.created_at, item.match_id), reverse=True)
    return MatchesOut(items=result, next_cursor=next_cursor)


async def unmatch(db: AsyncSession, viewer_id: uuid.UUID, match_id: uuid.UUID) -> None:
    """Ends a match and its Duo for both (BR-32). Only its two people may; again
    changes nothing."""
    match = await db.scalar(
        select(Match)
        .where(
            Match.id == match_id,
            or_(Match.user_low_id == viewer_id, Match.user_high_id == viewer_id),
        )
        .with_for_update()
    )
    if match is None:
        raise not_found("match_not_found", "That match doesn't exist.")
    await lifecycle.end(db, match, MatchEndReason.UNMATCHED, viewer_id)
    await db.commit()
