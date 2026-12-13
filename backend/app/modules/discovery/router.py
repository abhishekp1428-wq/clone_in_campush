"""Discover (D1 to D4), Set me up, people who like you (L2) and blocks (B1 to B3).

Every endpoint needs a verified student; the ones about other people also need
the viewer's own finished profile. People are referred to by their profile's
public id, never an account id.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, status

from app.core.deps import FieldCipherDep, RedisDep, SessionDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.core.rate_limit import Limit
from app.db.enums import GenderPreference
from app.modules.auth.deps import IpHashDep, per_account
from app.modules.discovery import pick, service
from app.modules.discovery.schemas import (
    BlockedList,
    BlockedProfile,
    DiscoveryCard,
    DiscoveryCount,
    DiscoveryFeed,
    DiscoveryFilters,
    DiscoveryPreferences,
    LikesReceived,
    PickStateOut,
    ProfileTarget,
    ProfileView,
)
from app.modules.media.deps import MediaUrlsDep
from app.modules.profiles.schemas import IntentValue
from app.modules.verification.deps import CurrentStudentDep

router = APIRouter(
    tags=["discovery"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


async def viewer(student: CurrentStudentDep, db: SessionDep) -> service.Viewer:
    return await service.viewer_for(db, student.user.id, student.college)


ViewerDep = Annotated[service.Viewer, Depends(viewer)]

# Per account (SEC-037). Ranking the deck is the costliest thing the API does,
# and with no limit one script with one valid account could keep it busy for
# everyone: 150 parallel pages took 21 s of the server. A student loads a page
# every ten or so cards, and the filter sheet counts as filters change.
DECK = per_account(Limit("discover_deck", 60, 60), fail_open=True)
# Passing, undoing and asking to see again: as fast as a thumb, like liking.
DECISIONS = per_account(Limit("discover_decision", 120, 60))
# Opening someone's card, the likes list and the blocked list.
VIEWS = per_account(Limit("discover_view", 120, 60), fail_open=True)
# Set me up: one bucket for both routes. Looking may go on without Redis;
# making a pick spends the allowance, so it may not.
PICK_LOOK = per_account(pick.PICK_LIMIT, fail_open=True)
PICK_MAKE = per_account(pick.PICK_LIMIT)


# --- Discover ----------------------------------------------------------------------------------


@router.get(
    "/discovery/feed",
    response_model=DiscoveryFeed,
    summary="The next people in the student's Discover deck (D1)",
    dependencies=[DECK],
)
async def get_feed(
    viewer: ViewerDep,
    db: SessionDep,
    redis: RedisDep,
    cipher: FieldCipherDep,
    urls: MediaUrlsDep,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
) -> DiscoveryFeed:
    # An error is not an empty deck: reporting "exhausted" tells a student they
    # have seen everyone on campus when in truth the query failed, and it hides
    # a refused cursor (400) that the client needs in order to start over.
    page = await service.feed(db, redis, cipher, urls, viewer, cursor=cursor, limit=limit)
    return DiscoveryFeed(
        items=page.items, next_cursor=page.next_cursor, empty_reason=page.empty_reason
    )


@router.get(
    "/discovery/count",
    response_model=DiscoveryCount,
    summary="How many people these preferences would show right now (the filter sheet)",
    dependencies=[DECK],
)
async def get_count(
    viewer: ViewerDep,
    db: SessionDep,
    redis: RedisDep,
    gender_pref: Annotated[GenderPreference, Query(alias="genderPref")] = GenderPreference.EVERYONE,
    years: Annotated[list[str], Query(max_length=10)] = [],  # noqa: B006
    programs: Annotated[list[str], Query(max_length=30)] = [],  # noqa: B006
    intentions: Annotated[list[IntentValue], Query(max_length=10)] = [],  # noqa: B006
    interests: Annotated[list[str], Query(max_length=60)] = [],  # noqa: B006
    vibes: Annotated[list[str], Query(max_length=30)] = [],  # noqa: B006
    rhythms: Annotated[list[str], Query(max_length=20)] = [],  # noqa: B006
) -> DiscoveryCount:
    preferences = DiscoveryPreferences(
        gender_pref=gender_pref,
        filters=DiscoveryFilters(
            years=years,
            programs=programs,
            intentions=intentions,
            interests=interests,
            vibes=vibes,
            rhythms=rhythms,
        ),
    )
    # A swallowed error here reads as "nobody matches these filters", and it
    # also hid the 422 an unknown year or programme is supposed to raise.
    return DiscoveryCount(count=await service.count(db, redis, viewer, preferences))


@router.get(
    "/discovery/profiles/{profile_id}",
    response_model=ProfileView,
    summary="One person's card, if the student can see them",
    dependencies=[VIEWS],
)
async def get_profile(
    profile_id: uuid.UUID, viewer: ViewerDep, db: SessionDep, urls: MediaUrlsDep
) -> ProfileView:
    card, actionable = await service.profile_view(db, urls, viewer, profile_id)
    return ProfileView(card=card, actionable=actionable)


@router.post(
    "/discovery/passes",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Pass on someone (D3; never costs a like)",
    dependencies=[DECISIONS],
)
async def post_pass(
    body: ProfileTarget, viewer: ViewerDep, db: SessionDep, redis: RedisDep
) -> None:
    await service.pass_profile(db, redis, viewer, body.profile_id)


@router.delete(
    "/discovery/passes/last",
    response_model=DiscoveryCard,
    summary="Undo the most recent pass, if it was the last decision (D4)",
    dependencies=[DECISIONS],
)
async def undo_pass(
    viewer: ViewerDep, db: SessionDep, redis: RedisDep, urls: MediaUrlsDep
) -> DiscoveryCard:
    return await service.undo_last_pass(db, redis, urls, viewer)


@router.post(
    "/discovery/see-again",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Put someone back in the deck, at the front (from a Campus post)",
    dependencies=[DECISIONS],
)
async def post_see_again(
    body: ProfileTarget, viewer: ViewerDep, db: SessionDep, redis: RedisDep
) -> None:
    await service.ask_to_see_again(db, redis, viewer, body.profile_id)


@router.get(
    "/discovery/pick",
    response_model=PickStateOut,
    summary="Set me up: this period's pick, or whether one can be made",
    dependencies=[PICK_LOOK],
)
async def get_pick(viewer: ViewerDep, db: SessionDep, urls: MediaUrlsDep) -> PickStateOut:
    return await pick.state(db, urls, viewer, pick._now())


@router.post(
    "/discovery/pick",
    response_model=PickStateOut,
    summary="Set me up: make this period's pick, or return the one already made",
    dependencies=[PICK_MAKE],
)
async def post_pick(
    viewer: ViewerDep,
    db: SessionDep,
    urls: MediaUrlsDep,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> PickStateOut:
    key = pick.check_idempotency_key(idempotency_key)
    return await pick.make(db, urls, viewer, pick._now(), idempotency_key=key)


@router.get(
    "/me/discovery-preferences",
    response_model=DiscoveryPreferences,
    summary='"Show me" and the Discover filters (D2)',
)
async def get_preferences(student: CurrentStudentDep, db: SessionDep) -> DiscoveryPreferences:
    return await service.get_preferences(db, student.user.id)


@router.put(
    "/me/discovery-preferences",
    response_model=DiscoveryPreferences,
    summary='Save "Show me" and the filters (D2)',
)
async def put_preferences(
    body: DiscoveryPreferences, student: CurrentStudentDep, db: SessionDep, redis: RedisDep
) -> DiscoveryPreferences:
    saved = await service.save_preferences(db, student.user.id, body)
    await service.forget_counts(redis, student.user.id)
    return saved


# --- people who like you -----------------------------------------------------------------------


@router.get(
    "/likes/received",
    response_model=LikesReceived,
    summary="People who like the student and are waiting for an answer (L2)",
    dependencies=[VIEWS],
)
async def get_likes_received(
    viewer: ViewerDep, db: SessionDep, urls: MediaUrlsDep
) -> LikesReceived:
    from app.modules.likes.service import effective_plan

    plan = await effective_plan(db, viewer.user_id, datetime.now(UTC))
    found = await service.likes_received(db, urls, viewer, show_all=not plan.is_default)
    return LikesReceived(items=found.items, hidden=found.hidden)


# --- safety ------------------------------------------------------------------------------------


@router.post("/blocks", status_code=status.HTTP_204_NO_CONTENT, summary="Block someone (B1)")
async def post_block(
    body: ProfileTarget,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    ip_hash: IpHashDep,
) -> None:
    other_id = await service.block(
        db, student.user.id, student.college.id, body.profile_id, ip_hash
    )
    await service.forget_undo(redis, student.user.id, other_id)
    await service.forget_counts(redis, student.user.id)


@router.delete(
    "/blocks/{profile_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Unblock someone; they return as someone new (B2)",
)
async def delete_block(
    profile_id: uuid.UUID,
    student: CurrentStudentDep,
    db: SessionDep,
    redis: RedisDep,
    ip_hash: IpHashDep,
) -> None:
    await service.unblock(db, student.user.id, student.college.id, profile_id, ip_hash)
    await service.forget_counts(redis, student.user.id)


@router.get(
    "/blocks",
    response_model=BlockedList,
    summary="Everyone the student blocked (B3)",
    dependencies=[VIEWS],
)
async def get_blocks(student: CurrentStudentDep, db: SessionDep, urls: MediaUrlsDep) -> BlockedList:
    # Safety screen: an empty list on error would tell a student they have
    # blocked nobody, and invite them to block someone they already had.
    blocked = await service.blocked_by(db, urls, student.user.id)
    return BlockedList(
        items=[
            BlockedProfile(
                profile_id=profile.public_id,
                name=profile.name,
                username=profile.username,
                photo_url=photo_url,
            )
            for profile, photo_url in blocked
        ]
    )
