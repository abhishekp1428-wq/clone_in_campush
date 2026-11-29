"""Who judges a human check.

**Face challenge** (staging, production, development): the server's own check.
The phone follows three random moves and sends one photo looking straight at
the camera plus one per move. This server reads each photo with MediaPipe's
Face Landmarker (``faces.py``) and judges them against the moves
(``challenges.py``). The photos are only ever in memory: read, judged, dropped.

**Local development** (``local_dev``, refused outside local and test by config):
a stand-in that passes every check without looking at photos, so sign-up can be
developed and tested end to end with a laptop's camera or a browser's fake one.
It is not a security check and never runs in a deployed environment.
"""

from __future__ import annotations

import asyncio
from typing import Protocol

from app.core.config import Settings
from app.db.enums import LivenessProvider
from app.modules.verification.challenges import Challenge, judge
from app.modules.verification.faces import FaceReader, FrameError, MediaPipeFaceReader


class LivenessChecker(Protocol):
    kind: LivenessProvider

    async def judge(self, challenges: list[Challenge], photos: list[bytes]) -> str | None:
        """``None`` when the check passed, otherwise why it didn't."""
        ...


# Checks read at once in this process. The model reads one photo at a time
# anyway; this keeps the rest waiting here, not each holding a worker thread.
CHECKS_AT_ONCE = 2


class FaceChallengeChecker:
    kind = LivenessProvider.FACE_CHALLENGE

    def __init__(self, reader: FaceReader | None = None) -> None:
        self.reader: FaceReader = reader or MediaPipeFaceReader()
        self._turns = asyncio.Semaphore(CHECKS_AT_ONCE)

    def warm(self) -> None:
        if isinstance(self.reader, MediaPipeFaceReader):
            self.reader.warm()

    def close(self) -> None:
        if isinstance(self.reader, MediaPipeFaceReader):
            self.reader.close()

    async def judge(self, challenges: list[Challenge], photos: list[bytes]) -> str | None:
        if len(photos) != len(challenges) + 1 or len(set(photos)) != len(photos):
            return "bad_frames"
        try:
            async with self._turns:
                readings = await asyncio.to_thread(lambda: [self.reader.read(p) for p in photos])
        except FrameError:
            return "bad_frames"
        return judge(challenges, readings)


class LocalDevChecker:
    """Local-only stand-in (see the module docstring). Config refuses it elsewhere."""

    kind = LivenessProvider.LOCAL_DEV

    def __init__(self, settings: Settings) -> None:
        if settings.app_env.value not in ("local", "test"):
            raise ValueError("the local_dev liveness checker only runs in local and test")

    async def judge(self, challenges: list[Challenge], photos: list[bytes]) -> str | None:
        return None


def build_liveness_checker(settings: Settings) -> LivenessChecker:
    if settings.liveness_provider == "face_challenge":
        return FaceChallengeChecker()
    return LocalDevChecker(settings)
