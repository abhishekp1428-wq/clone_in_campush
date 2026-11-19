"""Turning a phone's video into something a campus feed can afford to serve.

A phone records 4K at 60fps. Thirty seconds of that is a couple of hundred
megabytes, and every student who watches it pays for the egress out of our
bill, not theirs. So nothing a phone sends is ever served: it is probed,
refused if it is not what it claims to be, re-encoded to a known ceiling, and
the original is thrown away — the same shape the photo pipeline already has.

Two things this deliberately does *not* do:

- **It does not moderate the video.** It cuts poster frames, and the existing
  image moderation reads those. Frames catch a still of something that should
  not be there; they do not catch four seconds of it between samples. Full
  video moderation is a different, asynchronous, more expensive AWS API
  (``StartContentModeration``), and pretending frame sampling is the same
  thing would be the dangerous kind of wrong.
- **It does not run anywhere near a request.** ``ffmpeg`` will use every core
  it is given. On one small machine that is the API's cores, so this belongs
  in the worker, and the worker belongs in its own process
  (``MEDIA_WORKER=external``) before any of it is switched on.
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
from dataclasses import dataclass
from pathlib import Path

from app.core.logging import get_logger

log = get_logger(__name__)

#: The longest a Campus video may be. Instagram cuts a story into fifteen
#: second pieces and caps a Reel at ninety; thirty is the right length for
#: something that disappears in a day, and it is what the storage bill is
#: sized for.
MAX_SECONDS = 30
#: Longest edge after re-encoding. A phone screen is not 4K, and the feed
#: shows everything at one shape anyway.
MAX_EDGE = 1080
#: Bitrate ceiling. Thirty seconds at this is roughly nine megabytes, which is
#: what a student on campus data can actually load.
VIDEO_BITRATE = "2500k"
AUDIO_BITRATE = "96k"
#: ffmpeg is given a hard stop: a corrupt file can otherwise spin forever.
TIMEOUT_SECONDS = 180
#: What a phone sends. Anything else is refused before it is decoded.
ALLOWED_TYPES = {"video/mp4": ".mp4", "video/quicktime": ".mov"}
#: How every file is opened (SEC-041). ffmpeg picks a demuxer from a file's
#: content, not its name, so a text file starting ``#EXTM3U`` or ``ffconcat``
#: is read as a playlist that names other files and other URLs: the known
#: "playlist upload" way to make ffmpeg read files off the server. The mov
#: demuxer (MP4, MOV, 3GP) is the only one used, only local files can be
#: opened, and a MOV's references to files outside itself are not followed.
_SAFE_INPUT = (
    "-protocol_whitelist",
    "file",
    "-f",
    "mov",
    "-enable_drefs",
    "0",
)
#: The box types an MP4 or MOV can begin with. A playlist begins with text.
_FIRST_BOXES = frozenset({b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip"})
#: Frames handed to the image moderator. The first is nearly always the
#: thumbnail somebody chose to show; the rest are spread through.
MODERATION_FRAMES = 4


class VideoError(Exception):
    """The file is not a video we can use. ``reason`` is a stable code."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class VideoInfo:
    duration_ms: int
    width: int
    height: int
    has_audio: bool


def available() -> bool:
    """Whether this machine can do any of this at all."""
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


#: Where programs and temporary files are (Windows also needs its system folder
#: to start one). Nothing else of this process's environment reaches ffmpeg.
_PASSED_THROUGH = ("PATH", "SYSTEMROOT", "TMPDIR", "TEMP", "TMP", "LANG")


def _environment() -> dict[str, str]:
    """All ffmpeg is given of this process's environment. The API's own (the
    database URL, storage keys) is no business of a decoder reading a
    stranger's file."""
    return {key: os.environ[key] for key in _PASSED_THROUGH if key in os.environ}


async def _run(*args: str) -> tuple[int, bytes, bytes]:
    process = await asyncio.create_subprocess_exec(
        *args,
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        env=_environment(),
    )
    try:
        out, err = await asyncio.wait_for(process.communicate(), TIMEOUT_SECONDS)
    except TimeoutError:
        process.kill()
        await process.wait()
        raise VideoError("video_timeout") from None
    return process.returncode or 0, out, err


async def _written(path: Path) -> bool:
    """Whether ffmpeg actually produced something. Off the event loop: a stat
    on a slow disk is still a blocking call."""
    return await asyncio.to_thread(lambda: path.exists() and path.stat().st_size > 0)


def _starts_like_a_movie(path: Path) -> bool:
    """Whether the file opens with an MP4/MOV box: a size, then a known type."""
    with path.open("rb") as handle:
        head = handle.read(8)
    return len(head) == 8 and head[4:8] in _FIRST_BOXES


async def probe(path: Path) -> VideoInfo:
    """What the file actually is, which is not necessarily what it said it was."""
    if not await asyncio.to_thread(_starts_like_a_movie, path):
        raise VideoError("video_unreadable")
    code, out, _err = await _run(
        "ffprobe",
        "-v",
        "error",
        *_SAFE_INPUT,
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    )
    if code != 0:
        raise VideoError("video_unreadable")
    try:
        data = json.loads(out)
        streams = data["streams"]
        video = next(s for s in streams if s.get("codec_type") == "video")
        duration = float(data["format"]["duration"])
        width, height = int(video["width"]), int(video["height"])
    except (ValueError, KeyError, StopIteration) as exc:
        raise VideoError("video_unreadable") from exc
    if duration <= 0:
        raise VideoError("video_unreadable")
    if duration > MAX_SECONDS + 1:  # a second of slack for a rounded recording
        raise VideoError("video_too_long")
    return VideoInfo(
        duration_ms=int(duration * 1000),
        width=width,
        height=height,
        has_audio=any(s.get("codec_type") == "audio" for s in streams),
    )


async def transcode(source: Path, target: Path, info: VideoInfo) -> None:
    """One known shape: H.264 and AAC, capped, with the metadata at the front.

    ``faststart`` matters more than it looks: without it the index sits at the
    end of the file and a phone has to download the whole thing before the
    first frame appears.
    """
    scale = f"scale='min({MAX_EDGE},iw)':'min({MAX_EDGE},ih)':force_original_aspect_ratio=decrease"
    args = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-y",
        *_SAFE_INPUT,
        "-i",
        str(source),
        "-t",
        str(MAX_SECONDS),
        "-vf",
        f"{scale},pad=ceil(iw/2)*2:ceil(ih/2)*2",
        "-c:v",
        "libx264",
        "-profile:v",
        "main",
        "-preset",
        "veryfast",
        "-maxrate",
        VIDEO_BITRATE,
        "-bufsize",
        "5000k",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        # Everything a camera records about where and when, dropped: a video
        # is not a place to leave somebody's GPS track.
        "-map_metadata",
        "-1",
    ]
    args += ["-c:a", "aac", "-b:a", AUDIO_BITRATE] if info.has_audio else ["-an"]
    args += [str(target)]
    code, _out, err = await _run(*args)
    if code != 0 or not await _written(target):
        log.warning("video_transcode_failed", stderr=err[-400:].decode("utf-8", "replace"))
        raise VideoError("video_unreadable")


async def frames(source: Path, into: Path, info: VideoInfo, count: int) -> list[Path]:
    """Stills spread through the video, for the poster and for moderation.

    The first is at the very start, which is the frame a feed shows before
    anybody presses play, so it is the one that most needs to be looked at.
    """
    spread = max(1, count)
    cut: list[Path] = []
    for index in range(spread):
        at = (info.duration_ms / 1000) * (index / spread)
        out = into / f"frame-{index}.jpg"
        code, _o, _e = await _run(
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-ss",
            f"{at:.3f}",
            *_SAFE_INPUT,
            "-i",
            str(source),
            "-frames:v",
            "1",
            "-vf",
            f"scale='min({MAX_EDGE},iw)':-2",
            "-q:v",
            "4",
            str(out),
        )
        if code == 0 and await _written(out):
            cut.append(out)
    if not cut:
        raise VideoError("video_unreadable")
    return cut
