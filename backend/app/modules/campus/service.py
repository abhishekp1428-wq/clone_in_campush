"""Campus posts: the feed, posting, deleting and likes.

Who sees a post (one rule, ``_visible``):

- it is from the viewer's college, has not expired and is not hidden;
- its author is an active student with a finished profile, and its photo is ready;
- neither has blocked the other, and the viewer has not reported its author
  (a reported person disappears for the reporter, as in Discover, BR-29).

The viewer's own posts are always in their feed while they last. A post lasts
``POST_LIFETIME``; ``expire_posts`` (housekeeping) deletes it afterwards and
releases its photo, unless an open moderation case still needs it.
"""

from __future__ import annotations

import base64
import binascii
import re
import unicodedata
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import ColumnElement, delete, exists, func, select, tuple_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.audit import record_audit
from app.core.errors import AppError, bad_request, conflict, forbidden, not_found, unprocessable
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.core.rate_limit import Limit, RateLimiter
from app.core.text import strip_invisible
from app.db.enums import CaseStatus, MediaPurpose, MediaStatus, ReportStatus, ReportSubject
from app.db.models import (
    CampusPost,
    CampusPostLike,
    CampusPostView,
    MediaAsset,
    ModerationCase,
    MusicTrack,
    Profile,
    Report,
    User,
)
from app.infra.storage import ObjectStorage
from app.modules.campus import music
from app.modules.campus.schemas import (
    CampusFeedOut,
    CampusLikeOut,
    CampusPersonOut,
    CampusPostOut,
    CampusSongMetadata,
    CampusSongOut,
    MusicOut,
)
from app.modules.chat.contact import refuse_contact_details
from app.modules.media.service import MediaUrls, profile_photos_for
from app.modules.moderation.policy import account_usable, not_blocked_between
from app.modules.realtime.hub import to_users
from app.modules.realtime.protocol import event

log = get_logger(__name__)

POST_LIFETIME = timedelta(hours=24)
#: The most names one Who-watched sheet lists. The count is always the real
#: total; a story watched by more people than this is already a rare story.
VIEWER_NAMES = 200
HIDE_AT_REPORTS = 3
#: Someone with this many reports dismissed by moderators lately no longer
#: hides posts by reporting them; their reports still reach a moderator.
BASELESS_REPORTS_LIMIT = 2
BASELESS_REPORTS_WINDOW = timedelta(days=30)
FEED_PAGE = 20
EXPIRE_BATCH = 200
POSTS_PER_DAY = Limit("campus_post", 6, 86_400)
LIKES_PER_HOUR = Limit("campus_like", 300, 3_600)


def post_not_found() -> AppError:
    return not_found("post_not_found", "That post isn't available any more.")


async def require_profile(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Campus is for students with a finished profile: a post names its author,
    and someone nobody can see doesn't browse others (as in Discover)."""
    finished = await db.scalar(
        select(
            exists().where(Profile.user_id == user_id, Profile.onboarding_completed_at.is_not(None))
        )
    )
    if not finished:
        raise forbidden("profile_required", "Finish your profile to use Campus.")


def clean_caption(text: str) -> str:
    """One line: line breaks and runs of spaces become a single space (before
    control characters are dropped, so words either side stay apart)."""
    spaced = re.sub(r"\s+", " ", strip_invisible(text))
    return "".join(ch for ch in spaced if unicodedata.category(ch) != "Cc").strip()


# --- who sees what ----------------------------------------------------------------------------


def _visible(
    viewer_id: uuid.UUID, college_id: uuid.UUID, now: datetime
) -> list[ColumnElement[bool]]:
    return [
        CampusPost.college_id == college_id,
        CampusPost.expires_at > now,
        CampusPost.hidden_at.is_(None),
        MediaAsset.status == MediaStatus.READY,
        account_usable(),
        Profile.onboarding_completed_at.is_not(None),
        not_blocked_between(viewer_id, CampusPost.author_id),
        ~exists().where(
            Report.reporter_id == viewer_id, Report.subject_user_id == CampusPost.author_id
        ),
    ]


def _posts(*conditions: ColumnElement[bool]) -> Any:
    return (
        select(CampusPost, MediaAsset, Profile)
        .join(MediaAsset, MediaAsset.id == CampusPost.media_asset_id)
        .join(User, User.id == CampusPost.author_id)
        .join(Profile, Profile.user_id == CampusPost.author_id)
        .where(*conditions)
    )


async def visible_post(
    db: AsyncSession, viewer_id: uuid.UUID, college_id: uuid.UUID, post_id: uuid.UUID
) -> CampusPost:
    post = await db.scalar(
        select(CampusPost)
        .join(MediaAsset, MediaAsset.id == CampusPost.media_asset_id)
        .join(User, User.id == CampusPost.author_id)
        .join(Profile, Profile.user_id == CampusPost.author_id)
        .where(CampusPost.id == post_id, *_visible(viewer_id, college_id, datetime.now(UTC)))
    )
    if post is None:
        raise post_not_found()
    return post


# --- turning rows into responses --------------------------------------------------------------


async def main_photo_urls(
    db: AsyncSession, urls: MediaUrls, user_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, str]:
    """Each student's main profile photo thumbnail (missing while it reprocesses)."""
    photos = await profile_photos_for(db, list(dict.fromkeys(user_ids)))
    firsts = {user_id: assets[0] for user_id, assets in photos.items() if assets}
    signed = {photo.id: photo.thumbnail_url for photo in await urls.photos(list(firsts.values()))}
    return {user_id: signed[asset.id] for user_id, asset in firsts.items() if asset.id in signed}


def person_out(profile: Profile, photo_url: str | None) -> CampusPersonOut:
    return CampusPersonOut(
        public_id=profile.public_id,
        name=profile.name,
        photo_url=photo_url,
    )


async def _like_counts(db: AsyncSession, post_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not post_ids:
        return {}
    rows = await db.execute(
        select(CampusPostLike.post_id, func.count())
        .where(CampusPostLike.post_id.in_(list(post_ids)))
        .group_by(CampusPostLike.post_id)
    )
    return {post_id: int(count) for post_id, count in rows.tuples().all()}


async def watched(
    db: AsyncSession, viewer_id: uuid.UUID, college_id: uuid.UUID, post_id: uuid.UUID
) -> None:
    """Records that this student has seen this post, once.

    The author is the only person this is ever shown to. A viewer is not told
    they were counted, which is the same rule the like count already follows.
    """
    post = await visible_post(db, viewer_id, college_id, post_id)
    if post.author_id == viewer_id:
        return  # looking at your own is not an audience
    await db.execute(
        insert(CampusPostView)
        .values(post_id=post.id, user_id=viewer_id)
        .on_conflict_do_nothing(index_elements=[CampusPostView.post_id, CampusPostView.user_id])
    )
    await db.commit()


async def viewers(
    db: AsyncSession,
    urls: MediaUrls,
    viewer_id: uuid.UUID,
    post_id: uuid.UUID,
    *,
    show_names: bool,
) -> tuple[int, list[CampusPersonOut]]:
    """How many people watched the author's post, and who — if their plan says.

    The count is the honest answer either way: a student on Free is told the
    true number and not the names, rather than being told nothing or a lie.

    Somebody who has since blocked the author, or been blocked by them, or
    whose account is no longer usable, is not in the number or the list. A
    block means those two cannot reach each other anywhere in the app, and a
    name and a face in this sheet is reaching.
    """
    post = await db.scalar(select(CampusPost).where(CampusPost.id == post_id))
    if post is None or post.author_id != viewer_id:
        raise not_found("post_not_found", "That post isn't available.")
    audience = (
        select(CampusPostView.user_id, CampusPostView.created_at)
        .join(User, User.id == CampusPostView.user_id)
        .where(
            CampusPostView.post_id == post_id,
            account_usable(),
            not_blocked_between(viewer_id, CampusPostView.user_id),
        )
        .subquery()
    )
    total = int(await db.scalar(select(func.count()).select_from(audience)) or 0)
    if not show_names or total == 0:
        return total, []
    rows = (
        await db.execute(
            select(Profile)
            .join(audience, audience.c.user_id == Profile.user_id)
            .order_by(audience.c.created_at.desc())
            .limit(VIEWER_NAMES)
        )
    ).scalars()
    people = list(rows.all())
    faces = await main_photo_urls(db, urls, [person.user_id for person in people])
    return total, [person_out(person, faces.get(person.user_id)) for person in people]


async def _tracks_for(
    db: AsyncSession,
    rows: Sequence[tuple[CampusPost, MediaAsset, Profile]],
) -> dict[uuid.UUID, MusicTrack]:
    """The music these posts are set to."""
    wanted = {post.music_track_id for post, _, _ in rows if post.music_track_id is not None}
    if not wanted:
        return {}
    found = await db.scalars(select(MusicTrack).where(MusicTrack.id.in_(wanted)))
    return {track.id: track for track in found.all()}


async def _out(
    db: AsyncSession,
    urls: MediaUrls,
    storage: ObjectStorage,
    viewer_id: uuid.UUID,
    rows: Sequence[tuple[CampusPost, MediaAsset, Profile]],
) -> list[CampusPostOut]:
    if not rows:
        return []
    tracks = await _tracks_for(db, rows)
    post_ids = [post.id for post, _, _ in rows]
    photos = {photo.id: photo for photo in await urls.photos([asset for _, asset, _ in rows])}
    faces = await main_photo_urls(db, urls, [post.author_id for post, _, _ in rows])
    liked = set(
        (
            await db.scalars(
                select(CampusPostLike.post_id).where(
                    CampusPostLike.user_id == viewer_id, CampusPostLike.post_id.in_(post_ids)
                )
            )
        ).all()
    )
    counts = await _like_counts(db, [post.id for post, _, _ in rows if post.author_id == viewer_id])
    out: list[CampusPostOut] = []
    for post, asset, profile in rows:
        photo = photos.get(asset.id)
        if photo is None:  # its variants are missing: skip it rather than fail the feed
            continue
        mine = post.author_id == viewer_id
        out.append(
            CampusPostOut(
                id=post.id,
                author=person_out(profile, faces.get(post.author_id)),
                photo=photo,
                caption=post.caption,
                created_at=post.created_at,
                expires_at=post.expires_at,
                mine=mine,
                liked_by_me=post.id in liked,
                like_count=counts.get(post.id, 0) if mine else None,
                music=_music_out(tracks.get(post.music_track_id), post.music_start_ms, storage)
                if post.music_track_id is not None
                else None,
                song=_song_out(post),
            )
        )
    return out


def _song_out(post: CampusPost) -> CampusSongOut | None:
    if post.music_source == "itunes":
        source: Literal["itunes", "youtube"] = "itunes"
    elif post.music_source == "youtube":
        source = "youtube"
    else:
        return None
    if post.music_id is None:
        return None
    # Rows created before this cache was added cannot have partial metadata.
    if post.music_title is None or post.music_artist is None or post.music_link is None:
        return None
    return CampusSongOut(
        source=source,
        id=post.music_id,
        title=post.music_title,
        artist=post.music_artist,
        artwork_url=post.music_artwork_url,
        link=post.music_link,
        start_sec=post.music_start_sec or 0,
    )


def _music_out(track: MusicTrack | None, start_ms: int, storage: ObjectStorage) -> MusicOut | None:
    """A retired track still plays on the posts made with it, until they go.

    ``None`` only when the row is gone outright, which the foreign key turns
    into a post with no music rather than a post pointing at nothing.
    """
    if track is None:
        return None
    return MusicOut(
        id=track.id,
        title=track.title,
        artist=track.artist,
        url=music.playable_url(storage, track),
        duration_ms=track.duration_ms,
        start_ms=start_ms,
    )


# --- the feed ---------------------------------------------------------------------------------


def encode_cursor(post: CampusPost) -> str:
    raw = f"{post.created_at.isoformat()}|{post.id}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        created_at, post_id = raw.split("|", 1)
        return datetime.fromisoformat(created_at), uuid.UUID(post_id)
    except (binascii.Error, UnicodeDecodeError, ValueError) as exc:
        raise bad_request("invalid_cursor", "Start the feed again from the top.") from exc


async def feed(
    db: AsyncSession,
    urls: MediaUrls,
    storage: ObjectStorage,
    viewer_id: uuid.UUID,
    college_id: uuid.UUID,
    cursor: str | None,
    limit: int = FEED_PAGE,
) -> CampusFeedOut:
    await require_profile(db, viewer_id)
    conditions = _visible(viewer_id, college_id, datetime.now(UTC))
    if cursor:
        before, before_id = decode_cursor(cursor)
        conditions.append(tuple_(CampusPost.created_at, CampusPost.id) < (before, before_id))
    rows = (
        (
            await db.execute(
                _posts(*conditions)
                .order_by(CampusPost.created_at.desc(), CampusPost.id.desc())
                .limit(limit + 1)
            )
        )
        .tuples()
        .all()
    )
    page = list(rows[:limit])
    more = len(rows) > limit
    return CampusFeedOut(
        posts=await _out(db, urls, storage, viewer_id, page),
        next_cursor=encode_cursor(page[-1][0]) if more and page else None,
    )


# --- posting and deleting ---------------------------------------------------------------------


@dataclass(frozen=True)
class Viewer:
    user_id: uuid.UUID
    college_id: uuid.UUID


async def create_post(
    db: AsyncSession,
    urls: MediaUrls,
    storage: ObjectStorage,
    limiter: RateLimiter,
    viewer: Viewer,
    asset_id: uuid.UUID,
    caption: str,
    ip_hash: str | None,
    music_track_id: uuid.UUID | None = None,
    music_start_ms: int = 0,
    song: CampusSongMetadata | None = None,
    song_start_sec: int = 0,
) -> CampusPostOut:
    await require_profile(db, viewer.user_id)
    caption = clean_caption(caption)
    # The whole campus reads a caption, so every plan is held to the profile's rule.
    refuse_contact_details(caption, "post", field="caption")
    asset = await db.scalar(
        select(MediaAsset)
        .where(MediaAsset.id == asset_id, MediaAsset.owner_id == viewer.user_id)
        .with_for_update()
    )
    if (
        asset is None
        or asset.status is MediaStatus.DELETED
        or asset.purpose is not MediaPurpose.CAMPUS_POST
    ):
        raise unprocessable("photo_not_found", "That photo no longer exists. Pick it again.")
    if asset.status is MediaStatus.REJECTED:
        raise unprocessable("photo_rejected", "That photo can't be posted. Try a different one.")
    if asset.status is not MediaStatus.READY:
        raise unprocessable("photo_not_ready", "Wait for the photo to finish processing.")
    used = await db.scalar(select(exists().where(CampusPost.media_asset_id == asset.id)))
    if used:
        raise conflict("photo_already_posted", "That photo is already posted.")
    track_id, start_ms = await music.chosen(db, music_track_id, music_start_ms)
    if song is None:
        cached_song = None
        start_sec = None
    else:
        cached_song = song
        upper = 3600 if song.source == "youtube" else max(0, (song.duration_sec or 30) - 30)
        start_sec = min(max(song_start_sec, 0), upper)
    await limiter.hit(POSTS_PER_DAY, str(viewer.user_id))

    now = datetime.now(UTC)
    post = CampusPost(
        id=uuid7(),
        author_id=viewer.user_id,
        college_id=viewer.college_id,
        media_asset_id=asset.id,
        caption=caption,
        music_track_id=track_id,
        music_start_ms=start_ms,
        music_source=cached_song.source if cached_song else None,
        music_id=cached_song.id if cached_song else None,
        music_title=cached_song.title if cached_song else None,
        music_artist=cached_song.artist if cached_song else None,
        music_artwork_url=cached_song.artwork_url if cached_song else None,
        music_link=cached_song.link if cached_song else None,
        music_start_sec=start_sec,
        created_at=now,
        expires_at=now + POST_LIFETIME,
    )
    db.add(post)
    # Touching the row keeps the unused-upload sweep away from it (see media/worker.py).
    asset.updated_at = now
    record_audit(
        db,
        "campus.posted",
        actor_user_id=viewer.user_id,
        target_type="post",
        target_id=post.id,
        ip_hash=ip_hash,
    )
    await db.commit()
    profile = await db.scalar(select(Profile).where(Profile.user_id == viewer.user_id))
    if profile is None:  # require_profile passed in this transaction
        raise RuntimeError("profile missing after the check")
    (out,) = await _out(db, urls, storage, viewer.user_id, [(post, asset, profile)])
    return out


async def delete_post(
    db: AsyncSession, author_id: uuid.UUID, post_id: uuid.UUID, ip_hash: str | None
) -> MediaAsset | None:
    """Deletes the author's own post; returns its photo, to be purged from the store."""
    post = await db.scalar(
        select(CampusPost)
        .where(CampusPost.id == post_id, CampusPost.author_id == author_id)
        .with_for_update()
    )
    if post is None:
        raise post_not_found()
    asset = await db.get(MediaAsset, post.media_asset_id, with_for_update=True)
    await db.delete(post)
    if asset is not None and asset.status is not MediaStatus.DELETED:
        asset.status = MediaStatus.DELETED
        asset.deleted_at = datetime.now(UTC)
    record_audit(
        db,
        "campus.post_deleted",
        actor_user_id=author_id,
        target_type="post",
        target_id=post_id,
        ip_hash=ip_hash,
    )
    await db.commit()
    return asset


# --- likes ------------------------------------------------------------------------------------


async def set_like(
    db: AsyncSession,
    redis: Redis,
    limiter: RateLimiter,
    viewer: Viewer,
    post_id: uuid.UUID,
    *,
    liked: bool,
) -> CampusLikeOut:
    post = await visible_post(db, viewer.user_id, viewer.college_id, post_id)
    mine = post.author_id == viewer.user_id
    if mine and liked:
        raise unprocessable("cannot_like_own_post", "That's your own post.")
    await limiter.hit(LIKES_PER_HOUR, str(viewer.user_id))
    if liked:
        changed = await db.scalar(
            insert(CampusPostLike)
            .values(post_id=post.id, user_id=viewer.user_id)
            .on_conflict_do_nothing()
            .returning(CampusPostLike.post_id)
        )
    else:
        changed = await db.scalar(
            delete(CampusPostLike)
            .where(CampusPostLike.post_id == post.id, CampusPostLike.user_id == viewer.user_id)
            .returning(CampusPostLike.post_id)
        )
    await db.commit()
    if changed is not None:
        # The author's open feed updates live; it says how many, never who.
        count = (await _like_counts(db, [post.id])).get(post.id, 0)
        try:
            await to_users(
                redis,
                [post.author_id],
                event("campus:post:likes", postId=str(post.id), likeCount=count),
            )
        except RedisError:
            log.warning("campus_like_push_failed")
    return CampusLikeOut(liked=liked, like_count=None)


# --- reports and expiry -----------------------------------------------------------------------


async def reported_post_author(
    db: AsyncSession, college_id: uuid.UUID, post_id: uuid.UUID
) -> uuid.UUID:
    """The author of a post on the reporter's campus. Reporting works on a post
    that has just expired or been hidden: what was seen may still be why."""
    author_id = await db.scalar(
        select(CampusPost.author_id).where(
            CampusPost.id == post_id, CampusPost.college_id == college_id
        )
    )
    if author_id is None:
        raise post_not_found()
    return author_id


async def count_report(db: AsyncSession, post_id: uuid.UUID) -> None:
    """One more report on a post; the third that counts hides it (D8).

    Hiding before anyone has looked is right for something harmful, and an
    easy way for three friends to silence someone. So a report counts towards
    hiding only while it is waiting for a moderator (a dismissed case's reports
    are spent, and dismissing brings the post back), and only from someone
    whose recent reports haven't kept turning out baseless. Every report still
    reaches the moderators; this decides only what happens before they look.
    """
    post = await db.get(CampusPost, post_id, with_for_update=True)
    if post is None:
        return
    post.report_count += 1
    if post.hidden_at is not None:
        return
    past = aliased(Report)
    baseless = (
        select(func.count())
        .select_from(past)
        .where(
            past.reporter_id == Report.reporter_id,
            past.status == ReportStatus.DISMISSED,
            past.created_at >= datetime.now(UTC) - BASELESS_REPORTS_WINDOW,
        )
        .scalar_subquery()
    )
    counting = await db.scalar(
        select(func.count())
        .select_from(Report)
        .where(
            Report.subject_type == ReportSubject.POST,
            Report.subject_id == post_id,
            Report.status == ReportStatus.OPEN,
            baseless < BASELESS_REPORTS_LIMIT,
        )
    )
    if (counting or 0) >= HIDE_AT_REPORTS:
        post.hidden_at = datetime.now(UTC)


async def expire_posts(db: AsyncSession) -> int:
    """Deletes posts past their day, and marks their photos deleted for the media
    worker to purge. A post under an open moderation case waits for the case."""
    now = datetime.now(UTC)
    expired = (
        (
            await db.execute(
                select(CampusPost.id, CampusPost.media_asset_id)
                .where(
                    CampusPost.expires_at <= now,
                    ~exists().where(
                        ModerationCase.subject_type == ReportSubject.POST,
                        ModerationCase.subject_id == CampusPost.id,
                        ModerationCase.status == CaseStatus.OPEN,
                    ),
                )
                .limit(EXPIRE_BATCH)
                .with_for_update(skip_locked=True)
            )
        )
        .tuples()
        .all()
    )
    if not expired:
        return 0
    await db.execute(delete(CampusPost).where(CampusPost.id.in_([p for p, _ in expired])))
    await db.execute(
        update(MediaAsset)
        .where(MediaAsset.id.in_([a for _, a in expired]), MediaAsset.status != MediaStatus.DELETED)
        .values(status=MediaStatus.DELETED, deleted_at=now)
    )
    await db.commit()
    return len(expired)
