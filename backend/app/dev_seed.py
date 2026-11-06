"""Development seed data: demo students for trying the app locally.

``python -m app.cli seed dev`` makes demo students on a campus exactly as the
app would: an account with a verified membership, a passed live check, two
photos processed by the media pipeline into the media store, a profile
completed through the same checks as onboarding, and a photo posted to the
Campus feed. Discover and Campus then have people to show on a developer's
machine, and a developer can sign in as one of them (the code arrives in
Mailpit).

Every demo student has also liked every real student on the campus, so liking
one back in Discover makes a real match, through the same path as any other. If
the student liked them first, nothing is left for them to swipe on, so the seed
makes that match itself. Run it again after signing up a new student (they get
those likes too) or when the feed has gone quiet: posts last a day, and an
expired one is replaced.

They are refused outside ``local`` and ``development`` (:mod:`app.db.seeding`),
and marked by their address: every one is ``dev-seed-<n>@<campus domain>``.
``python -m app.cli seed remove-dev`` deletes exactly those accounts (and
everything they own) and their photos.
"""

from __future__ import annotations

import io
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime

from PIL import Image, ImageDraw
from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.crypto import FieldCipher
from app.core.errors import AppError
from app.core.ids import uuid7
from app.db.enums import Identity, MediaPurpose, MediaStatus, MembershipMethod
from app.db.models import (
    CampusPost,
    College,
    CollegeDomain,
    CollegeMembership,
    Like,
    Match,
    MediaAsset,
    Profile,
    ProfilePhoto,
    User,
)
from app.db.seeding import assert_dev_seed_allowed
from app.infra.storage import ObjectStorage, ObjectStorageError
from app.modules.campus.service import POST_LIFETIME
from app.modules.likes.service import make_match
from app.modules.media import images
from app.modules.media.service import (
    VARIANT_CACHE_CONTROL,
    VARIANT_CONTENT_TYPE,
    original_key,
    stored_keys,
    variant_key,
)
from app.modules.profiles import catalog
from app.modules.profiles.schemas import ProfileAnswers, PromptIn
from app.modules.profiles.service import complete_onboarding

SEED_PREFIX = "dev-seed-"
DEFAULT_COLLEGE = "mits-gwalior"  # the launch college (migration 5b0c8e1d2a47)
MAX_STUDENTS = 40
PHOTOS_EACH = 2

_NAMES = (
    ("Aanya Verma", Identity.WOMAN),
    ("Kabir Singh", Identity.MAN),
    ("Meher Kaur", Identity.WOMAN),
    ("Arnav Joshi", Identity.MAN),
    ("Ishita Rao", Identity.WOMAN),
    ("Vihaan Gupta", Identity.MAN),
    ("Diya Nair", Identity.WOMAN),
    ("Reyansh Iyer", Identity.MAN),
    ("Sam Menon", Identity.NON_BINARY),
    ("Tara Bhat", Identity.WOMAN),
    ("Rohan Das", Identity.MAN),
    ("Naina Sethi", Identity.WOMAN),
)
_ANSWERS = (
    "Chai, a long walk and no plans.",
    "Remembering everyone's birthday.",
    "A good playlist and better company.",
    "Anything with extra cheese.",
    "Explaining why this song is underrated.",
)
_PROGRAMS = tuple(program for program in catalog.PROGRAM_OPTIONS if program != "Other")
_CAPTIONS = (
    "Golden hour behind the library.",
    "The canteen queue at 1pm. Worth it.",
    "Fest setup is finally up.",
    "Found the quiet corner of the campus.",
    "Last lecture of the week.",
    "Chai break between labs.",
    "The hostel terrace after dark.",
    "Cricket on the main ground.",
    "Library, third floor, window seat.",
    "Rain on the way to class.",
    "Practice before the cultural night.",
    "Maggi at midnight. No regrets.",
)


class SeedError(Exception):
    """A seed that couldn't run; the message is shown as-is."""


@dataclass(frozen=True)
class Seeded:
    created: list[str]
    existing: list[str]
    likes: int = 0
    matches: int = 0


def seed_email(n: int, domain: str) -> str:
    return f"{SEED_PREFIX}{n}@{domain}"


def answers_for(n: int, today: date) -> ProfileAnswers:
    """Valid, varied onboarding answers for demo student ``n`` (from 1), so that
    Discover's shared context has something to find."""
    name, identity = _NAMES[(n - 1) % len(_NAMES)]
    year_index = (n - 1) % 4
    return ProfileAnswers(
        name=name,
        username=f"devseed{n}",
        birth_date=date(today.year - 19 - (n % 3), 1 + (n % 12), 10 + (n % 15)),
        identity=identity,
        program=_PROGRAMS[n % len(_PROGRAMS)],
        year=catalog.YEAR_OPTIONS[year_index],
        semester=f"Semester {2 * year_index + 1}",
        graduation_year=str(today.year + 4 - year_index),
        city="Gwalior",
        campus_location=catalog.CAMPUS_LOCATION_OPTIONS[n % 4],
        intention=catalog.INTENT_IDS[n % len(catalog.INTENT_IDS)],
        interests=[
            catalog.INTEREST_OPTIONS[(2 * n + k) % len(catalog.INTEREST_OPTIONS)] for k in range(3)
        ],
        vibes=[catalog.VIBE_OPTIONS[n % len(catalog.VIBE_OPTIONS)]],
        campus_rhythm=[catalog.RHYTHM_OPTIONS[n % len(catalog.RHYTHM_OPTIONS)]],
        first_hangout=[catalog.HANGOUT_OPTIONS[n % len(catalog.HANGOUT_OPTIONS)]],
        red_flags=[catalog.RED_FLAG_IDS[n % len(catalog.RED_FLAG_IDS)]],
        prompts=[
            PromptIn(
                question=catalog.PROMPT_SET_1[n % 5],
                answer=_ANSWERS[n % len(_ANSWERS)],
            ),
            PromptIn(
                question=catalog.PROMPT_SET_2[n % 5],
                answer=_ANSWERS[(n + 2) % len(_ANSWERS)],
            ),
        ],
        bio="A demo student, made for trying Campus Crush locally.",
    )


def demo_photo(n: int, index: int) -> bytes:
    """A 900 x 1200 JPEG: a colour gradient with a few soft shapes. No faces."""
    hue = (n * 67 + index * 140) % 360
    image = Image.new("RGB", (900, 1200))
    draw = ImageDraw.Draw(image)
    for y in range(1200):
        light = 72 - y * 30 // 1200
        draw.line([(0, y), (900, y)], fill=f"hsl({hue}, 55%, {light}%)")
    draw.ellipse((250, 300, 650, 700), fill=f"hsl({(hue + 40) % 360}, 45%, 80%)")
    draw.rectangle((150, 820, 750, 1000), fill=f"hsl({(hue + 200) % 360}, 35%, 60%)")
    out = io.BytesIO()
    image.save(out, "JPEG", quality=90)
    return out.getvalue()


async def _college(db: AsyncSession, slug: str) -> tuple[College, str]:
    college = await db.scalar(select(College).where(College.slug == slug))
    if college is None or not college.is_active:
        raise SeedError(f"no active college {slug!r} (python -m app.cli colleges list)")
    domain = await db.scalar(
        select(CollegeDomain.domain)
        .where(CollegeDomain.college_id == college.id, CollegeDomain.is_active.is_(True))
        .order_by(CollegeDomain.domain)
        .limit(1)
    )
    if domain is None:
        raise SeedError(f"{slug} has no active email domain")
    return college, domain


async def _photo(
    db: AsyncSession,
    storage: ObjectStorage,
    owner: User,
    n: int,
    index: int,
    purpose: MediaPurpose = MediaPurpose.PROFILE_PHOTO,
) -> MediaAsset:
    """A processed photo, as the media worker leaves one (the original is
    deleted after processing, so only the variants are stored)."""
    data = demo_photo(n, index)
    processed = images.process(data, "image/jpeg")
    asset_id = uuid7()
    keys = {name: variant_key(asset_id, name) for name in processed.variants}
    for name, blob in processed.variants.items():
        await storage.write(keys[name], blob, VARIANT_CONTENT_TYPE, VARIANT_CACHE_CONTROL)
    now = datetime.now(UTC)
    asset = MediaAsset(
        id=asset_id,
        owner_id=owner.id,
        purpose=purpose,
        status=MediaStatus.READY,
        content_type="image/jpeg",
        declared_bytes=len(data),
        original_key=original_key(owner.id, asset_id),
        upload_expires_at=now,
        variants=keys,
        width=processed.width,
        height=processed.height,
        processed_at=now,
        # Honest about it: generated here, never through moderation.
        moderation={"provider": "dev_seed", "decision": "approved", "labels": []},
    )
    db.add(asset)
    return asset


async def _campus_post(
    db: AsyncSession, storage: ObjectStorage, owner: User, college: College, n: int
) -> None:
    """One photo on the Campus feed, as a student's post would be: the photo is
    processed and ready, and the post expires a day after it was made."""
    asset = await _photo(db, storage, owner, n, PHOTOS_EACH, MediaPurpose.CAMPUS_POST)
    await db.flush()
    now = datetime.now(UTC)
    db.add(
        CampusPost(
            id=uuid7(),
            college_id=college.id,
            author_id=owner.id,
            media_asset_id=asset.id,
            caption=_CAPTIONS[n % len(_CAPTIONS)],
            created_at=now,
            expires_at=now + POST_LIFETIME,
        )
    )


async def _has_live_post(db: AsyncSession, owner_id: uuid.UUID) -> bool:
    live: bool | None = await db.scalar(
        select(
            exists().where(
                CampusPost.author_id == owner_id,
                CampusPost.expires_at > datetime.now(UTC),
            )
        )
    )
    return bool(live)


async def _like_real_students(
    db: AsyncSession, college: College, demo_students: list[uuid.UUID]
) -> tuple[int, int]:
    """Every demo student likes every real student who finished onboarding on the
    campus; returns how many likes and matches are new.

    Only the one direction, so the match is normally made by the real student's
    own like. The exception is a student who already liked the demo student: Discover
    won't show that card again, so a pair that likes each other and has never
    matched is matched here. An ended match stays ended: they unmatched."""
    real = (
        await db.scalars(
            select(User.id)
            .join(CollegeMembership, CollegeMembership.user_id == User.id)
            .join(Profile, Profile.user_id == User.id)
            .where(
                CollegeMembership.college_id == college.id,
                Profile.onboarding_completed_at.is_not(None),
                ~User.email.startswith(SEED_PREFIX, autoescape=True),
            )
        )
    ).all()
    already = {
        (row[0], row[1])
        for row in await db.execute(
            select(Like.from_user_id, Like.to_user_id).where(Like.from_user_id.in_(demo_students))
        )
    }
    likes = [
        Like(from_user_id=demo, to_user_id=student)
        for demo in demo_students
        for student in real
        if (demo, student) not in already
    ]
    db.add_all(likes)
    await db.flush()

    liked_back = {
        (row[0], row[1])
        for row in await db.execute(
            select(Like.from_user_id, Like.to_user_id).where(Like.to_user_id.in_(demo_students))
        )
    }
    matched = {
        (row[0], row[1])
        for row in await db.execute(
            select(Match.user_low_id, Match.user_high_id).where(
                or_(
                    Match.user_low_id.in_(demo_students),
                    Match.user_high_id.in_(demo_students),
                )
            )
        )
    }
    matches = 0
    for demo in demo_students:
        for student in real:
            if (student, demo) in liked_back and tuple(sorted((demo, student))) not in matched:
                await make_match(db, student, demo)
                matches += 1
    await db.commit()
    return len(likes), matches


async def seed_students(
    db: AsyncSession,
    storage: ObjectStorage,
    cipher: FieldCipher,
    settings: Settings,
    *,
    count: int,
    college_slug: str = DEFAULT_COLLEGE,
) -> Seeded:
    """Demo students 1..count on the college. Ones already there keep everything
    they have, but get a new Campus post if theirs has expired."""
    assert_dev_seed_allowed(settings.app_env)
    if not 1 <= count <= MAX_STUDENTS:
        raise SeedError(f"count must be 1 to {MAX_STUDENTS}")
    college, domain = await _college(db, college_slug)
    today = datetime.now(UTC).date()
    created: list[str] = []
    existing: list[str] = []
    demo_students: list[uuid.UUID] = []
    for n in range(1, count + 1):
        email = seed_email(n, domain)
        found = await db.scalar(select(User).where(User.email == email))
        if found is not None:
            existing.append(email)
            demo_students.append(found.id)
            if not await _has_live_post(db, found.id):
                await _campus_post(db, storage, found, college, n)
                await db.commit()
            continue
        now = datetime.now(UTC)
        user = User(email=email, human_verified_at=now)
        db.add(user)
        await db.flush()
        demo_students.append(user.id)
        db.add(
            CollegeMembership(
                user_id=user.id,
                college_id=college.id,
                verified_email=email,
                method=MembershipMethod.EMAIL_OTP,
                verified_at=now,
            )
        )
        for index in range(PHOTOS_EACH):
            try:
                asset = await _photo(db, storage, user, n, index)
            except ObjectStorageError as exc:
                await db.rollback()
                raise SeedError(
                    f"the photo store refused ({settings.media_bucket}); locally, run "
                    "`python -m app.cli media setup-local-bucket` first"
                ) from exc
            await db.flush()
            db.add(ProfilePhoto(user_id=user.id, media_asset_id=asset.id, position=index))
        await db.flush()
        try:
            await complete_onboarding(db, cipher, user.id, answers_for(n, today), None)
        except AppError as exc:
            await db.rollback()
            raise SeedError(f"{email}: {exc.title} {exc.fields or ''}".strip()) from exc
        # After the profile: its own commit, since nothing else follows it (the
        # last student's post would otherwise stay uncommitted).
        await _campus_post(db, storage, user, college, n)
        await db.commit()
        created.append(email)
    likes, matches = await _like_real_students(db, college, demo_students)
    return Seeded(created=created, existing=existing, likes=likes, matches=matches)


async def remove_students(db: AsyncSession, storage: ObjectStorage, settings: Settings) -> int:
    """Deletes every ``dev-seed-*`` account (cascading to all it owns) and its photos."""
    assert_dev_seed_allowed(settings.app_env)
    users = (
        await db.scalars(select(User).where(User.email.startswith(SEED_PREFIX, autoescape=True)))
    ).all()
    if not users:
        return 0
    owners = [user.id for user in users]
    assets = (await db.scalars(select(MediaAsset).where(MediaAsset.owner_id.in_(owners)))).all()
    keys = [key for asset in assets for key in stored_keys(asset)]
    for user in users:
        await db.delete(user)
    await db.commit()
    await storage.delete(keys)
    return len(users)


def summary(seeded: Seeded) -> str:
    lines = [f"created {len(seeded.created)}, already there {len(seeded.existing)}"]
    lines += [f"  {email}" for email in seeded.created]
    lines.append(f"{seeded.likes} new likes for real students: like a demo student to match")
    lines.append(f"{seeded.matches} new matches from likes made before this")
    return "\n".join(lines)
