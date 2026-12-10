"""Human check tests sign students in through the same harness as the auth tests."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.modules.verification.faces import FaceReading
from app.modules.verification.providers import FaceChallengeChecker
from tests.auth.conftest import auth  # noqa: F401 (re-exported pytest fixture)

STRAIGHT = FaceReading(faces=1, yaw=0.0, pitch=0.0, blink=0.05, smile=0.05, jaw=0.05, size=0.35)

# A reading that shows each move, against STRAIGHT.
DONE = {
    "turn_left": FaceReading(faces=1, yaw=0.25, blink=0.05, smile=0.05, size=0.33),
    "turn_right": FaceReading(faces=1, yaw=-0.25, blink=0.05, smile=0.05, size=0.33),
    "look_up": FaceReading(faces=1, pitch=0.3, blink=0.05, smile=0.05, size=0.33),
    "look_down": FaceReading(faces=1, pitch=-0.3, blink=0.3, smile=0.05, size=0.33),
    "blink": FaceReading(faces=1, yaw=0.0, blink=0.85, smile=0.05, size=0.35),
    "smile": FaceReading(faces=1, yaw=0.0, blink=0.1, smile=0.8, size=0.35),
    "open_mouth": FaceReading(faces=1, blink=0.1, smile=0.1, jaw=0.7, size=0.35),
}


@dataclass
class ScriptedReader:
    """Test double for the face model: hands back the readings it's given, in order."""

    readings: list[FaceReading | Exception] = field(default_factory=list)
    read_photos: list[bytes] = field(default_factory=list)

    def read(self, photo: bytes) -> FaceReading:
        self.read_photos.append(photo)
        outcome = self.readings.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


@dataclass
class ScriptedMatcher:
    """Test double for SFace: every photo is ``person`` unless ``people`` says otherwise."""

    person: bytes = b"the student"
    people: dict[bytes, bytes | None] = field(default_factory=dict)

    def describe(self, photo: bytes) -> bytes | None:
        return self.people.get(photo, self.person)

    def similarity(self, first: bytes, second: bytes) -> float:
        return 0.9 if first == second else 0.1


@dataclass
class ScriptedSpoof:
    """Test double for MiniFASNet: every photo scores ``score`` unless ``scores`` says otherwise."""

    score: float = 0.97
    scores: dict[bytes, float | None] = field(default_factory=dict)

    def real_score(self, photo: bytes) -> float | None:
        return self.scores.get(photo, self.score)


def scripted_checker(
    *readings: FaceReading | Exception,
) -> tuple[FaceChallengeChecker, ScriptedReader]:
    reader = ScriptedReader(readings=list(readings))
    return FaceChallengeChecker(reader, ScriptedMatcher(), ScriptedSpoof()), reader
