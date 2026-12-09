"""Who judges a human check, one photo at a time.

**Face challenge** (staging, production, development): the server's own check.
The phone sends a photo looking straight at the camera, then one for each move
as the server reveals it. Each photo is read here, in memory, three ways:

* MediaPipe's Face Landmarker (``faces.py``): how the face is turned, tilted,
  and what it's doing, judged against the move (``challenges.py``);
* SFace (``app.modules.faces.matcher``): who it is, so every photo must be the
  same person as the first;
* MiniFASNet (``app.modules.faces.spoof``): whether it's a live face or a
  picture of one, on a screen or paper; averaged over the check and judged at
  the end.

The photo is dropped once read. What is kept until the check is decided (a few
minutes at most, in Valkey) is a ``Frame``: the measures, the face's 128-number
description and its score. The service deletes it with the decision.

**Local development** (``local_dev``, refused outside local and test by config):
a stand-in that passes every check without looking at photos, so sign-up can be
developed and tested end to end with a laptop's camera or a browser's fake one.
It is not a security check and never runs in a deployed environment.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
from dataclasses import asdict, dataclass
from typing import Any, Protocol

from app.core.config import Settings
from app.db.enums import LivenessProvider
from app.modules.faces.matcher import FaceMatcher, SFaceMatcher
from app.modules.faces.spoof import MiniFasSpoofDetector, SpoofDetector
from app.modules.verification.challenges import Challenge, move_problem, straight_problem
from app.modules.verification.faces import FaceReader, FaceReading, MediaPipeFaceReader


@dataclass(frozen=True)
class Frame:
    """What one photo of a check showed. Kept only until the check is decided."""

    reading: FaceReading
    # The photo's fingerprint: the same photo can't be sent for two steps.
    digest: str
    # The face as 128 numbers (SFace), for "same person as the first photo".
    identity: bytes | None = None
    # 0 (a picture of a face) to 1 (a live one).
    real: float | None = None

    def to_json(self) -> dict[str, Any]:
        return {
            "reading": asdict(self.reading),
            "digest": self.digest,
            "identity": base64.b64encode(self.identity).decode() if self.identity else None,
            "real": self.real,
        }

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> Frame:
        identity = data.get("identity")
        return cls(
            reading=FaceReading(**data["reading"]),
            digest=str(data["digest"]),
            identity=base64.b64decode(identity) if identity else None,
            real=data.get("real"),
        )


def digest_of(photo: bytes) -> str:
    return hashlib.sha256(photo).hexdigest()


class LivenessChecker(Protocol):
    kind: LivenessProvider

    async def read(self, photo: bytes) -> Frame:
        """Reads one photo. Raises ``FrameError`` for bytes the app couldn't have sent."""
        ...

    def step_problem(
        self, move: Challenge | None, straight: Frame | None, frame: Frame
    ) -> str | None:
        """Why this photo fails its step (``move`` is ``None`` for the first), or ``None``."""
        ...

    def final_problem(self, frames: list[Frame]) -> str | None:
        """Why the whole check fails once every photo is in, or ``None``."""
        ...


# Photos read at once in this process. The models read one photo at a time
# anyway; this keeps the rest waiting here, not each holding a worker thread.
CHECKS_AT_ONCE = 2


class FaceChallengeChecker:
    kind = LivenessProvider.FACE_CHALLENGE

    def __init__(
        self,
        reader: FaceReader | None = None,
        matcher: FaceMatcher | None = None,
        spoof: SpoofDetector | None = None,
        *,
        min_similarity: float = 0.363,
        min_real: float = 0.3,
    ) -> None:
        self.reader: FaceReader = reader or MediaPipeFaceReader()
        self.matcher: FaceMatcher = matcher or SFaceMatcher()
        self.spoof: SpoofDetector = spoof or MiniFasSpoofDetector()
        self.min_similarity = min_similarity
        self.min_real = min_real
        self._turns = asyncio.Semaphore(CHECKS_AT_ONCE)

    def warm(self) -> None:
        if isinstance(self.reader, MediaPipeFaceReader):
            self.reader.warm()

    def close(self) -> None:
        if isinstance(self.reader, MediaPipeFaceReader):
            self.reader.close()

    def _read(self, photo: bytes) -> Frame:
        reading = self.reader.read(photo)  # FrameError for anything the app can't send
        if reading.faces != 1:
            return Frame(reading, digest_of(photo))
        return Frame(
            reading,
            digest_of(photo),
            identity=self.matcher.describe(photo),
            real=self.spoof.real_score(photo),
        )

    async def read(self, photo: bytes) -> Frame:
        async with self._turns:
            return await asyncio.to_thread(self._read, photo)

    def step_problem(
        self, move: Challenge | None, straight: Frame | None, frame: Frame
    ) -> str | None:
        if move is None or straight is None:
            problem = straight_problem(frame.reading)
        else:
            problem = move_problem(move, straight.reading, frame.reading)
        if problem:
            return problem
        if frame.identity is None:
            # MediaPipe saw one face; the face describer couldn't read it.
            return "no_face"
        if straight is not None and straight.identity is not None:
            alike = self.matcher.similarity(straight.identity, frame.identity)
            if alike < self.min_similarity:
                return "not_same_person"
        return None

    def final_problem(self, frames: list[Frame]) -> str | None:
        scores = [frame.real if frame.real is not None else 0.0 for frame in frames]
        if not scores or sum(scores) / len(scores) < self.min_real:
            return "not_live"
        return None


class LocalDevChecker:
    """Local-only stand-in (see the module docstring). Config refuses it elsewhere."""

    kind = LivenessProvider.LOCAL_DEV

    def __init__(self, settings: Settings) -> None:
        if settings.app_env.value not in ("local", "test"):
            raise ValueError("the local_dev liveness checker only runs in local and test")

    async def read(self, photo: bytes) -> Frame:
        return Frame(FaceReading(faces=1, size=0.5), digest_of(photo), b"local", 1.0)

    def step_problem(
        self, move: Challenge | None, straight: Frame | None, frame: Frame
    ) -> str | None:
        return None

    def final_problem(self, frames: list[Frame]) -> str | None:
        return None


def build_liveness_checker(settings: Settings) -> LivenessChecker:
    if settings.liveness_provider == "face_challenge":
        return FaceChallengeChecker(
            min_similarity=settings.face_match_min_similarity,
            min_real=settings.liveness_min_real_score,
        )
    return LocalDevChecker(settings)
