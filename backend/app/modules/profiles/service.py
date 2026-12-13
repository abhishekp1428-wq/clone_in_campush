"""Profiles: completing onboarding, reading and editing one's own profile,
and reading other students' public profiles.

The college on a profile is always the student's verified membership, never
an answer. Red flags go only through ``private_service``.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import record_audit
from app.core.crypto import FieldCipher
from app.core.errors import AppError, conflict, not_found
from app.db.enums import SelectionCategory, UserStatus
from app.db.models import (
    Block,
    College,
    MediaAsset,
    Profile,
    ProfilePrompt,
    ProfileSelection,
    User,
)
from app.infra.outbox import emit
from app.modules.colleges.service import membership_of
from app.modules.media.service import PHOTO_LIMITS, profile_photo_assets, profile_photos_for
from app.modules.notifications import service as notifications
from app.modules.profiles import onboarding_service, private_service
from app.modules.profiles.catalog import PROGRAM_OPTIONS, YEAR_OPTIONS
from app.modules.profiles.rules import (
    Problems,
    PromptAnswer,
    Selection,
    age_on,
    check_bio,
    check_birth_date,
    check_campus_location,
    check_city,
    check_graduation_year,
    check_identity,
    check_intent,
    check_name,
    check_option_or_own,
    check_prompts,
    check_read_together,
    check_red_flags,
    check_selections,
    check_semester,
    check_username,
    public_words,
    today_on_campus,
    typed_words,
    username_problem,
)
from app.modules.profiles.schemas import ProfileAnswers, ProfileEdit, PromptIn
from app.modules.verification.deps import fully_verified

_FIELDS = {
    SelectionCategory.INTEREST: "interests",
    SelectionCategory.VIBE: "vibes",
    SelectionCategory.RHYTHM: "campus_rhythm",
    SelectionCategory.HANGOUT: "first_hangout",
}


def profile_not_found() -> AppError:
    return not_found("profile_not_found", "No profile yet.")


def username_taken() -> AppError:
    return conflict("username_taken", "That username is taken.")


@dataclass
class ProfileBundle:
    """A profile with its selections, prompts and processed photos (never private data)."""

    profile: Profile
    selections: dict[SelectionCategory, list[str]] = field(default_factory=dict)
    prompts: list[ProfilePrompt] = field(default_factory=list)
    photos: list[MediaAsset] = field(default_factory=list)

    def values(self, category: SelectionCategory) -> list[str]:
        return self.selections.get(category, [])

    @property
    def age(self) -> int:
        return age_on(self.profile.birth_date, today_on_campus())


def completeness(bundle: ProfileBundle) -> int:
    """How filled-in the profile is: the required answers and two photos make 60."""
    score = 60
    if len(bundle.photos) >= 3:
        score += 5
    if len(bundle.photos) >= 4:
        score += 5
    if len(bundle.profile.bio) > 40:
        score += 10
    if len(bundle.values(SelectionCategory.INTEREST)) >= 4:
        score += 8
    if len(bundle.prompts) >= 1:
        score += 6
    if bundle.profile.campus_location:
        score += 6
    return min(score, 100)


async def load_bundle(db: AsyncSession, user_id: uuid.UUID) -> ProfileBundle | None:
    profile = await db.get(Profile, user_id)
    if profile is None or profile.onboarding_completed_at is None:
        return None
    bundle = ProfileBundle(profile=profile)
    rows = await db.scalars(
        select(ProfileSelection)
        .where(ProfileSelection.user_id == user_id)
        .order_by(ProfileSelection.category, ProfileSelection.position)
    )
    for row in rows:
        bundle.selections.setdefault(row.category, []).append(row.value)
    bundle.prompts = list(
        (
            await db.scalars(
                select(ProfilePrompt)
                .where(ProfilePrompt.user_id == user_id)
                .order_by(ProfilePrompt.position)
            )
        ).all()
    )
    bundle.photos = await profile_photo_assets(db, user_id)
    return bundle


async def load_bundles(
    db: AsyncSession, user_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, ProfileBundle]:
    """Finished profiles for several students in four queries (Discover pages)."""
    if not user_ids:
        return {}
    profiles = (
        await db.scalars(
            select(Profile).where(
                Profile.user_id.in_(user_ids), Profile.onboarding_completed_at.is_not(None)
            )
        )
    ).all()
    bundles = {profile.user_id: ProfileBundle(profile=profile) for profile in profiles}
    found = list(bundles)
    if not found:
        return {}
    selections = await db.scalars(
        select(ProfileSelection)
        .where(ProfileSelection.user_id.in_(found))
        .order_by(ProfileSelection.user_id, ProfileSelection.category, ProfileSelection.position)
    )
    for row in selections:
        bundles[row.user_id].selections.setdefault(row.category, []).append(row.value)
    prompts = await db.scalars(
        select(ProfilePrompt)
        .where(ProfilePrompt.user_id.in_(found))
        .order_by(ProfilePrompt.user_id, ProfilePrompt.position)
    )
    for prompt in prompts:
        bundles[prompt.user_id].prompts.append(prompt)
    photos = await profile_photos_for(db, found)
    for user_id, assets in photos.items():
        bundles[user_id].photos = assets
    return bundles


async def profile_is_complete(db: AsyncSession, user_id: uuid.UUID) -> bool:
    completed = await db.scalar(
        select(Profile.onboarding_completed_at).where(Profile.user_id == user_id)
    )
    return completed is not None


async def refresh_completeness(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Recomputes the stored score after a change outside the profile row (photos)."""
    bundle = await load_bundle(db, user_id)
    if bundle is not None:
        bundle.profile.completeness = completeness(bundle)
        await db.flush()


def _replace_selections(
    db: AsyncSession, user_id: uuid.UUID, category: SelectionCategory, chosen: list[Selection]
) -> None:
    for position, item in enumerate(chosen, start=1):
        db.add(
            ProfileSelection(
                user_id=user_id,
                category=category,
                value=item.value,
                is_custom=item.is_custom,
                position=position,
            )
        )


def _add_prompts(db: AsyncSession, user_id: uuid.UUID, prompts: Iterable[PromptAnswer]) -> None:
    for position, prompt in enumerate(prompts, start=1):
        db.add(
            ProfilePrompt(
                user_id=user_id,
                position=position,
                question=prompt.question,
                is_custom=prompt.is_custom,
                answer=prompt.answer,
            )
        )


def _prompt_pairs(prompts: list[PromptIn]) -> list[tuple[str, str]]:
    return [(prompt.question, prompt.answer) for prompt in prompts]


async def username_free(
    db: AsyncSession, username: str, user_id: uuid.UUID, college_id: uuid.UUID
) -> bool:
    """Whether this student may take this handle *on their own campus*.

    Handles belong to a campus. Asking about the whole product would refuse a
    name because somebody at another college has it — somebody this student
    will never meet, and whose existence is not theirs to learn about.
    """
    owner = await db.scalar(
        select(Profile.user_id).where(
            Profile.username == username, Profile.college_id == college_id
        )
    )
    return owner is None or owner == user_id


async def available_usernames(
    db: AsyncSession, candidates: list[str], user_id: uuid.UUID, college_id: uuid.UUID
) -> list[str]:
    wanted = [c.strip().lower() for c in candidates]
    wellformed = [c for c in dict.fromkeys(wanted) if username_problem(c) is None]
    if not wellformed:
        return []
    rows = await db.execute(
        select(Profile.username, Profile.user_id).where(
            Profile.username.in_(wellformed), Profile.college_id == college_id
        )
    )
    owners = dict(rows.tuples().all())
    return [c for c in wellformed if owners.get(c) in (None, user_id)]


# --- completing onboarding --------------------------------------------------------------


async def complete_onboarding(
    db: AsyncSession,
    cipher: FieldCipher,
    user_id: uuid.UUID,
    college_id: uuid.UUID,
    body: ProfileAnswers,
    ip_hash: str | None,
) -> ProfileBundle:
    existing = await db.get(Profile, user_id, with_for_update=True)
    if existing is not None and existing.onboarding_completed_at is not None:
        raise conflict("onboarding_already_completed", "Your profile is already set up.")

    problems = Problems()
    name = check_name(body.name, problems)
    username = check_username(body.username, problems)
    birth_date = check_birth_date(body.birth_date, problems)
    identity_custom = check_identity(body.identity, body.self_description, problems)
    program = check_option_or_own(body.program, PROGRAM_OPTIONS, "program", problems)
    year = check_option_or_own(body.year, YEAR_OPTIONS, "year", problems)
    semester = check_semester(body.semester, problems)
    graduation_year = check_graduation_year(body.graduation_year, problems)
    city = check_city(body.city, problems)
    campus_location = check_campus_location(body.campus_location, problems)
    intent_id, intent_custom = check_intent(body.intention, body.custom_intention, problems)
    selections = {
        SelectionCategory.INTEREST: check_selections(
            SelectionCategory.INTEREST, body.interests, problems
        ),
        SelectionCategory.VIBE: check_selections(SelectionCategory.VIBE, body.vibes, problems),
        SelectionCategory.RHYTHM: check_selections(
            SelectionCategory.RHYTHM, body.campus_rhythm, problems
        ),
        SelectionCategory.HANGOUT: check_selections(
            SelectionCategory.HANGOUT, body.first_hangout, problems
        ),
    }
    red_flags = check_red_flags(body.red_flags, body.custom_red_flag, problems)
    prompts = check_prompts(_prompt_pairs(body.prompts), problems, minimum=1)
    bio = check_bio(body.bio, problems)
    check_read_together(
        {},
        public_words(
            name=name,
            username=username,
            city=city,
            campus_location=campus_location,
            intent_custom=intent_custom,
            bio=bio,
            selections=selections,
            prompts=prompts,
        ),
        problems,
    )
    if "username" not in problems.fields and not await username_free(
        db, username, user_id, college_id
    ):
        problems.add("username", "That username is taken.")
    # Photos are uploaded and ordered beforehand (PUT /v1/profile/me/photos).
    photos = await profile_photo_assets(db, user_id)
    if len(photos) < PHOTO_LIMITS[0]:
        problems.add("photos", f"Add at least {PHOTO_LIMITS[0]} photos.")
    problems.raise_if_any()

    now = datetime.now(UTC)
    if existing is None:
        existing = Profile(user_id=user_id, college_id=college_id)
        db.add(existing)
    else:  # a half-written row can't exist today, but be safe: start clean
        await db.execute(delete(ProfileSelection).where(ProfileSelection.user_id == user_id))
        await db.execute(delete(ProfilePrompt).where(ProfilePrompt.user_id == user_id))
    existing.college_id = college_id
    # Attached before the profile existed, so set_profile_photos couldn't record it.
    existing.has_ready_photo = bool(photos)
    existing.username = username
    existing.name = name
    existing.birth_date = birth_date
    existing.identity = body.identity
    existing.identity_custom = identity_custom
    existing.program = program
    existing.year = year
    existing.semester = semester
    existing.graduation_year = graduation_year
    existing.city = city
    existing.campus_location = campus_location or None
    existing.intent_id = intent_id
    existing.intent_custom = intent_custom
    existing.bio = bio
    existing.onboarding_completed_at = now
    existing.version = 1
    try:
        await db.flush()
    except IntegrityError as exc:  # someone claimed the username a moment ago
        raise username_taken() from exc
    for category, chosen in selections.items():
        _replace_selections(db, user_id, category, chosen)
    _add_prompts(db, user_id, prompts)
    await private_service.replace_red_flags(db, cipher, user_id, red_flags)
    await onboarding_service.clear_draft(db, user_id)
    await db.flush()
    bundle = await load_bundle(db, user_id)
    if bundle is None:  # just written in this transaction
        raise profile_not_found()
    existing.completeness = completeness(bundle)
    # Everyone on the campus who might see them in Discover hears someone new
    # joined (counted, never named). The event commits with the profile; the
    # notices are written after it, from the outbox, so a busy campus never
    # holds up, or deadlocks, the last step of signing up.
    emit(db, notifications.MEMBER_JOINED, {"userId": str(user_id)})
    record_audit(
        db,
        "profile.created",
        actor_user_id=user_id,
        target_type="profile",
        target_id=user_id,
        ip_hash=ip_hash,
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise username_taken() from exc
    return bundle


# --- editing -------------------------------------------------------------------------------


async def _saved_lists(
    db: AsyncSession, user_id: uuid.UUID
) -> tuple[dict[SelectionCategory, list[Selection]], list[PromptAnswer]]:
    """The lists and prompts a profile has now, as the checks see them."""
    selections: dict[SelectionCategory, list[Selection]] = {}
    chosen = await db.scalars(
        select(ProfileSelection)
        .where(ProfileSelection.user_id == user_id)
        .order_by(ProfileSelection.position)
    )
    for row in chosen:
        selections.setdefault(row.category, []).append(Selection(row.value, row.is_custom))
    answered = await db.scalars(
        select(ProfilePrompt)
        .where(ProfilePrompt.user_id == user_id)
        .order_by(ProfilePrompt.position)
    )
    prompts = [PromptAnswer(row.question, row.answer, row.is_custom) for row in answered]
    return selections, prompts


async def edit_profile(
    db: AsyncSession, user_id: uuid.UUID, body: ProfileEdit, ip_hash: str | None
) -> ProfileBundle:
    profile = await db.get(Profile, user_id, with_for_update=True)
    if profile is None or profile.onboarding_completed_at is None:
        raise profile_not_found()
    if body.version != profile.version:
        raise conflict(
            "profile_version_conflict",
            "Your profile changed somewhere else. Reload and try again.",
        )

    problems = Problems()
    saved_lists, saved_prompts = await _saved_lists(db, user_id)
    before = public_words(
        name=profile.name,
        username=profile.username,
        city=profile.city,
        campus_location=profile.campus_location,
        intent_custom=profile.intent_custom,
        bio=profile.bio,
        selections=saved_lists,
        prompts=saved_prompts,
    )
    saved = typed_words(before)
    changed: list[str] = []
    if body.name is not None:
        profile.name = check_name(body.name, problems, saved)
        changed.append("name")
    if body.username is not None:
        username = check_username(body.username, problems, saved)
        if "username" not in problems.fields and not await username_free(
            db, username, user_id, profile.college_id
        ):
            problems.add("username", "That username is taken.")
        profile.username = username
        changed.append("username")
    if body.program is not None:
        profile.program = check_option_or_own(body.program, PROGRAM_OPTIONS, "program", problems)
        changed.append("program")
    if body.year is not None:
        profile.year = check_option_or_own(body.year, YEAR_OPTIONS, "year", problems)
        changed.append("year")
    if body.semester is not None:
        profile.semester = check_semester(body.semester, problems)
        changed.append("semester")
    if body.graduation_year is not None:
        profile.graduation_year = check_graduation_year(body.graduation_year, problems)
        changed.append("graduationYear")
    if body.city is not None:
        profile.city = check_city(body.city, problems, saved)
        changed.append("city")
    if body.campus_location is not None:
        profile.campus_location = (
            check_campus_location(body.campus_location, problems, saved) or None
        )
        changed.append("campusLocation")
    if body.intention is not None:
        profile.intent_id, profile.intent_custom = check_intent(
            body.intention, body.custom_intention or "", problems, saved
        )
        changed.append("intention")
    if body.bio is not None:
        profile.bio = check_bio(body.bio, problems, saved)
        changed.append("bio")
    replaced: dict[SelectionCategory, list[Selection]] = {}
    for category, attribute in _FIELDS.items():
        values = getattr(body, attribute)
        if values is not None:
            replaced[category] = check_selections(category, values, problems, saved)
            changed.append(attribute)
    prompts = (
        check_prompts(_prompt_pairs(body.prompts), problems, saved, minimum=0)
        if body.prompts is not None
        else None
    )
    check_read_together(
        before,
        public_words(
            name=profile.name,
            username=profile.username,
            city=profile.city,
            campus_location=profile.campus_location,
            intent_custom=profile.intent_custom,
            bio=profile.bio,
            selections={**saved_lists, **replaced},
            prompts=saved_prompts if prompts is None else prompts,
        ),
        problems,
    )
    problems.raise_if_any()

    for category, chosen in replaced.items():
        await db.execute(
            delete(ProfileSelection).where(
                ProfileSelection.user_id == user_id, ProfileSelection.category == category
            )
        )
        _replace_selections(db, user_id, category, chosen)
    if prompts is not None:
        await db.execute(delete(ProfilePrompt).where(ProfilePrompt.user_id == user_id))
        await db.flush()
        _add_prompts(db, user_id, prompts)
        changed.append("prompts")
    profile.version += 1
    try:
        await db.flush()
    except IntegrityError as exc:
        raise username_taken() from exc
    bundle = await load_bundle(db, user_id)
    if bundle is None:
        raise profile_not_found()
    profile.completeness = completeness(bundle)
    record_audit(
        db,
        "profile.updated",
        actor_user_id=user_id,
        target_type="profile",
        target_id=user_id,
        ip_hash=ip_hash,
        details={"fields": changed},
    )
    await db.commit()
    return bundle


# --- other students --------------------------------------------------------------------------


@dataclass(frozen=True)
class PublicView:
    bundle: ProfileBundle
    college: College
    verified: bool


async def public_profile(
    db: AsyncSession, viewer_id: uuid.UUID, viewer_college_id: uuid.UUID, username: str
) -> PublicView:
    """Another student's public profile, from the viewer's own campus.

    Campus Crush is one college at a time, and this is the one place a student
    can name somebody rather than be shown them. A handle is short enough to
    guess, so without the campus check a student at one college could read
    whole profiles at another — name, photos, prompts — by typing usernames.

    Somebody on another campus reads as not found, exactly as a blocked pair
    does: a refusal worded any other way would confirm the handle exists and
    turn this into a way to enumerate a campus the student cannot see.
    """
    owner_id = await db.scalar(
        select(Profile.user_id)
        .join(User, User.id == Profile.user_id)
        .where(
            Profile.username == username.strip().lower(),
            # Scoped in the lookup, not checked afterwards: handles are unique
            # per campus, so the same one can exist on two, and "find it
            # anywhere, then compare" would hand back the wrong student's row
            # and refuse a profile the viewer is entitled to see.
            Profile.college_id == viewer_college_id,
            Profile.onboarding_completed_at.is_not(None),
            User.status == UserStatus.ACTIVE,
        )
    )
    if owner_id is None:
        raise profile_not_found()
    blocked = await db.scalar(
        select(func.count())
        .select_from(Block)
        .where(
            or_(
                (Block.blocker_id == viewer_id) & (Block.blocked_id == owner_id),
                (Block.blocker_id == owner_id) & (Block.blocked_id == viewer_id),
            )
        )
    )
    membership = await membership_of(db, owner_id)
    bundle = await load_bundle(db, owner_id)
    if blocked or membership is None or bundle is None:
        raise profile_not_found()
    # The lookup above already scoped by the profile's campus; this says the
    # membership agrees with it. Two tables now carry the same fact, so the
    # cheap check that they have not drifted is worth keeping.
    if membership[0].college_id != viewer_college_id:
        raise profile_not_found()
    owner = await db.get(User, owner_id)
    verified = bool(owner and fully_verified(owner)) and membership[1].is_active
    return PublicView(bundle=bundle, college=membership[1], verified=verified)
