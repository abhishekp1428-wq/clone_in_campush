"""Human check tests sign students in through the same harness as the auth tests."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.modules.verification.faces import FaceReading
from app.modules.verification.providers import FaceChallengeChecker
from tests.auth.conftest import auth  # noqa: F401 (re-exported pytest fixture)

STRAIGHT = FaceReading(faces=1, yaw=0.0, blink=0.05, smile=0.05, size=0.35)

# A reading that shows each move, against STRAIGHT.
DONE = {
    "turn_left": FaceReading(faces=1, yaw=0.25, blink=0.05, smile=0.05, size=0.33),
    "turn_right": FaceReading(faces=1, yaw=-0.25, blink=0.05, smile=0.05, size=0.33),
    "blink": FaceReading(faces=1, yaw=0.0, blink=0.85, smile=0.05, size=0.35),
    "smile": FaceReading(faces=1, yaw=0.0, blink=0.1, smile=0.8, size=0.35),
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


def scripted_checker(
    *readings: FaceReading | Exception,
) -> tuple[FaceChallengeChecker, ScriptedReader]:
    reader = ScriptedReader(readings=list(readings))
    return FaceChallengeChecker(reader), reader


def passing(challenges: list[str]) -> list[FaceReading | Exception]:
    return [STRAIGHT, *(DONE[move] for move in challenges)]
