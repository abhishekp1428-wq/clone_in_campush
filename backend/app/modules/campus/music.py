"""The music a post can be set to.

A catalogue, not a player: the app is handed a signed URL and plays it the way
it plays anything else. What matters here is where the rows come from, because
that is the part that changes.

**Today**: whatever an operator has licensed and uploaded
(``python -m app.cli music add``). The table starts empty, and an empty
catalogue shows no music button at all — which is the honest thing for it to
do, rather than offering a feature with nothing behind it.

**Later**: a provider built for licensing music into user content — Feed.fm,
Epidemic Sound, Songtradr, Lickd. Each serves the same two things this needs,
a list and a playable URL, so swapping one in replaces ``catalogue`` and
nothing else.

**Never**: Spotify. Their developer policy forbids synchronising their
recordings with video or slideshows, and setting a photo to music is exactly
that. Their own developer support has told people building this feature so.
Spotify is fine for *naming* a song and linking out to it; it is not a source
of audio for anything the student makes.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import unprocessable
from app.db.models import MusicTrack
from app.infra.storage import ObjectStorage

#: How long a signed link to a track is good for. Long enough to watch a feed,
#: short enough that a copied URL is not a download link.
TRACK_URL_TTL_SECONDS = 3600


async def catalogue(db: AsyncSession) -> list[MusicTrack]:
    """Everything a student may set a post to, in the operator's order."""
    rows = await db.scalars(
        select(MusicTrack)
        .where(MusicTrack.is_active.is_(True))
        .order_by(MusicTrack.sort_order, MusicTrack.title)
    )
    return list(rows.all())


def playable_url(storage: ObjectStorage, track: MusicTrack) -> str:
    return storage.view_url(track.object_key, TRACK_URL_TTL_SECONDS)


async def chosen(
    db: AsyncSession, track_id: uuid.UUID | None, start_ms: int
) -> tuple[uuid.UUID | None, int]:
    """Checks a post's choice of music, and where in the track it starts.

    A start past the end of the track would be silence, which reads as the
    feature being broken rather than as a choice.
    """
    if track_id is None:
        return None, 0
    track = await db.scalar(
        select(MusicTrack).where(MusicTrack.id == track_id, MusicTrack.is_active.is_(True))
    )
    if track is None:
        raise unprocessable("music_not_found", "That music isn't available any more.")
    if not 0 <= start_ms < track.duration_ms:
        raise unprocessable("music_start_invalid", "That isn't a point in the track.")
    return track.id, start_ms
