"""Video on a Campus post: the limits, and the switch that keeps it off.

A phone records 4K at 60fps, and thirty seconds of that is a couple of hundred
megabytes that every viewer pays for out of our egress bill. So nothing a
phone sends is served: it is probed, refused if it is not what it claims to
be, re-encoded to a known ceiling, and the original thrown away.

These tests are about the shape rather than the pixels: that the limits are
real, that bad input is refused rather than retried forever, and that the
whole thing stays off until a server is actually set up for it.
"""

from __future__ import annotations

import asyncio
import shutil
import subprocess
from pathlib import Path

import pytest

from app.modules.media import video

needs_ffmpeg = pytest.mark.skipif(
    not video.available(), reason="ffmpeg and ffprobe are not on this machine"
)


def _make(path: Path, *, seconds: int = 3, size: str = "320x240", audio: bool = True) -> Path:
    args = [
        "ffmpeg", "-nostdin", "-v", "error", "-y",
        "-f", "lavfi", "-i", f"testsrc=size={size}:rate=15:duration={seconds}",
    ]  # fmt: skip
    if audio:
        args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}"]
    args += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-shortest"]
    if audio:
        args += ["-c:a", "aac"]
    args += [str(path)]
    subprocess.run(args, check=True, capture_output=True)  # noqa: S603
    return path


def test_the_limits_are_what_the_bill_was_sized_for() -> None:
    """Thirty seconds, 1080 on the longest edge. Instagram cuts a story into
    fifteen second pieces and caps a Reel at ninety; this disappears in a day."""
    assert video.MAX_SECONDS == 30
    assert video.MAX_EDGE == 1080
    assert set(video.ALLOWED_TYPES) == {"video/mp4", "video/quicktime"}


def test_availability_is_a_real_check() -> None:
    assert video.available() == bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


@needs_ffmpeg
def test_a_video_is_measured_for_what_it_is(tmp_path: Path) -> None:
    info = asyncio.run(video.probe(_make(tmp_path / "a.mp4", seconds=3, size="640x480")))
    assert info.width == 640
    assert info.height == 480
    assert 2500 <= info.duration_ms <= 3500
    assert info.has_audio is True


@needs_ffmpeg
def test_something_that_is_not_a_video_is_refused(tmp_path: Path) -> None:
    fake = tmp_path / "fake.mp4"
    fake.write_text("this is not a video")
    with pytest.raises(video.VideoError) as refused:
        asyncio.run(video.probe(fake))
    assert refused.value.reason == "video_unreadable"


@pytest.mark.parametrize(
    "playlist",
    [
        "#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:10.0,\nfile:///etc/passwd\n#EXT-X-ENDLIST\n",
        "ffconcat version 1.0\nfile '/etc/passwd'\n",
    ],
)
def test_a_playlist_named_like_a_video_never_reaches_ffmpeg(
    tmp_path: Path, playlist: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """SEC-041: ffmpeg reads a playlist from its content, not its name, and a
    playlist names other files. It is refused before ffmpeg is ever started."""

    async def ffmpeg_must_not_run(*_args: str) -> tuple[int, bytes, bytes]:
        raise AssertionError("ffprobe was started on a playlist")

    monkeypatch.setattr(video, "_run", ffmpeg_must_not_run)
    upload = tmp_path / "clip.mp4"
    upload.write_text(playlist)
    with pytest.raises(video.VideoError) as refused:
        asyncio.run(video.probe(upload))
    assert refused.value.reason == "video_unreadable"


def test_ffmpeg_is_told_what_kind_of_file_it_is_reading() -> None:
    """Only the mov demuxer, only local files, and no references outside the file."""
    safe = list(video._SAFE_INPUT)
    assert safe[safe.index("-f") + 1] == "mov"
    assert safe[safe.index("-protocol_whitelist") + 1] == "file"
    assert safe[safe.index("-enable_drefs") + 1] == "0"


def test_ffmpeg_inherits_none_of_the_apis_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://secret")
    monkeypatch.setenv("MEDIA_SECRET_ACCESS_KEY", "secret")
    environment = video._environment()
    assert "DATABASE_URL" not in environment
    assert "MEDIA_SECRET_ACCESS_KEY" not in environment
    assert "PATH" in environment


@needs_ffmpeg
def test_too_long_is_refused_before_anything_is_encoded(tmp_path: Path) -> None:
    long_one = _make(tmp_path / "long.mp4", seconds=video.MAX_SECONDS + 15, audio=False)
    with pytest.raises(video.VideoError) as refused:
        asyncio.run(video.probe(long_one))
    assert refused.value.reason == "video_too_long"


@needs_ffmpeg
def test_what_is_served_is_never_what_was_sent(tmp_path: Path) -> None:
    """Re-encoded to a known ceiling, and smaller than it arrived."""
    source = _make(tmp_path / "big.mp4", seconds=4, size="1920x1080")
    info = asyncio.run(video.probe(source))
    out = tmp_path / "out.mp4"
    asyncio.run(video.transcode(source, out, info))

    final = asyncio.run(video.probe(out))
    assert max(final.width, final.height) <= video.MAX_EDGE
    # Even dimensions, or half the phones in India cannot decode it.
    assert final.width % 2 == 0
    assert final.height % 2 == 0
    assert out.stat().st_size < source.stat().st_size


@needs_ffmpeg
def test_frames_come_out_for_the_poster_and_the_moderator(tmp_path: Path) -> None:
    source = _make(tmp_path / "c.mp4", seconds=5, audio=False)
    info = asyncio.run(video.probe(source))
    cut = asyncio.run(video.frames(source, tmp_path, info, video.MODERATION_FRAMES))
    assert len(cut) == video.MODERATION_FRAMES
    assert all(frame.stat().st_size > 0 for frame in cut)


@needs_ffmpeg
def test_a_silent_video_still_works(tmp_path: Path) -> None:
    """Plenty of phone video has no sound, and that is not a reason to refuse."""
    source = _make(tmp_path / "quiet.mp4", seconds=2, audio=False)
    info = asyncio.run(video.probe(source))
    assert info.has_audio is False
    out = tmp_path / "quiet-out.mp4"
    asyncio.run(video.transcode(source, out, info))
    assert out.stat().st_size > 0


def test_the_switch_is_off_until_a_server_is_set_up_for_it() -> None:
    """ffmpeg takes every core it is given. On one small machine those are the
    API's cores, so this stays off until somebody decides otherwise."""
    from tests.conftest import make_settings

    assert make_settings().media_video_enabled is False


@pytest.mark.parametrize("content_type", ["video/mp4", "video/quicktime"])
def test_video_is_refused_while_the_switch_is_off(content_type: str) -> None:
    from app.core.errors import AppError
    from app.db.enums import MediaPurpose
    from app.modules.media.service import _check_kind
    from tests.conftest import make_settings

    with pytest.raises(AppError) as refused:
        _check_kind(make_settings(), content_type, MediaPurpose.CAMPUS_POST)
    assert refused.value.code == "video_not_enabled"


def test_video_is_only_ever_a_campus_post() -> None:
    """Not a profile photo, and never a college ID: those are looked at by a
    person or shown forever, and neither wants a video."""
    from app.core.errors import AppError
    from app.db.enums import MediaPurpose
    from app.modules.media.service import _check_kind
    from tests.conftest import make_settings

    on = make_settings(media_video_enabled=True)
    _check_kind(on, "video/mp4", MediaPurpose.CAMPUS_POST)  # fine
    for purpose in (MediaPurpose.PROFILE_PHOTO, MediaPurpose.ID_CARD):
        with pytest.raises(AppError) as refused:
            _check_kind(on, "video/mp4", purpose)
        assert refused.value.code == "video_not_allowed_here"


def test_a_photo_is_never_held_to_any_of_this() -> None:
    from app.db.enums import MediaPurpose
    from app.modules.media.service import _check_kind
    from tests.conftest import make_settings

    _check_kind(make_settings(), "image/jpeg", MediaPurpose.PROFILE_PHOTO)


def test_a_machine_configured_for_video_that_cannot_do_video_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Said at startup, where somebody is watching, rather than much later and
    much worse: students offered video, and every upload sitting in a retry
    loop until it gives up."""
    from app.modules.media.worker import check_video_support
    from tests.conftest import make_settings

    monkeypatch.setattr(video, "available", lambda: False)
    with pytest.raises(RuntimeError, match="MEDIA_VIDEO_ENABLED"):
        check_video_support(make_settings(media_video_enabled=True))


def test_a_machine_without_ffmpeg_is_fine_while_the_switch_is_off(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.media.worker import check_video_support
    from tests.conftest import make_settings

    monkeypatch.setattr(video, "available", lambda: False)
    check_video_support(make_settings())


def test_the_check_is_not_in_the_constructor(monkeypatch: pytest.MonkeyPatch) -> None:
    """The API builds a processor whether or not it is the one that runs it, so
    checking in ``__init__`` would stop an API from starting on a machine that
    was never meant to have ffmpeg — which is the whole point of
    ``MEDIA_WORKER=external``."""
    from unittest.mock import Mock

    from app.modules.media.worker import MediaProcessor
    from tests.conftest import make_settings

    monkeypatch.setattr(video, "available", lambda: False)
    MediaProcessor(Mock(), Mock(), Mock(), make_settings(media_video_enabled=True))
