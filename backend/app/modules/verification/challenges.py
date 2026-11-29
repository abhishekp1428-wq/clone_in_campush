"""The moves of the human check, and how the server judges them.

The server picks three different moves at random for every check, so a single
photo, or a video recorded in a fixed order, can't follow them. It does not
stop someone who already holds a photo of each move and sends them through the
API by hand: the college email and the ID card check behind it are what stop
fake accounts. The check promises a real person, not who. The phone guides the student
through them with the same face model and stricter lines than the ones here
(frontend ``src/lib/faceChallenge.ts``), so a photo the phone accepted passes
here even after JPEG compression has nudged its numbers a little.

A check passes when every photo holds exactly one face, close enough to read,
the first photo looks straight at the camera with open eyes, and each move's
photo shows that move clearly against the first one.
"""

from __future__ import annotations

import secrets
from enum import StrEnum

from app.modules.verification.faces import FaceReading


class Challenge(StrEnum):
    TURN_LEFT = "turn_left"
    TURN_RIGHT = "turn_right"
    BLINK = "blink"
    SMILE = "smile"


MOVES_PER_CHECK = 3

# The face's width as a share of the picture's width.
MIN_FACE_SIZE = 0.18
# Looking straight on: the nose this close to the middle, the eyes this open.
STRAIGHT_YAW = 0.15
OPEN_EYES = 0.45
# A turn: the nose this much further to the side than in the straight photo
# (about 13 degrees; the phone asks for about 20).
TURN = 0.12
# A blink: eyes this closed.
CLOSED_EYES = 0.5
# A smile: this much smile, and this much more than in the straight photo.
SMILE = 0.45
SMILE_GAIN = 0.15


def pick_challenges() -> list[Challenge]:
    """Three different moves, in a random order, from a secure source."""
    pool = list(Challenge)
    picked: list[Challenge] = []
    while len(picked) < MOVES_PER_CHECK:
        picked.append(pool.pop(secrets.randbelow(len(pool))))
    return picked


def _face_problem(reading: FaceReading) -> str | None:
    if reading.faces == 0:
        return "no_face"
    if reading.faces > 1:
        return "many_faces"
    if reading.size < MIN_FACE_SIZE:
        return "too_far"
    return None


def _move_done(move: Challenge, straight: FaceReading, reading: FaceReading) -> bool:
    turned = reading.yaw - straight.yaw
    if move is Challenge.TURN_LEFT:  # the student's left is the picture's right
        return turned >= TURN
    if move is Challenge.TURN_RIGHT:
        return turned <= -TURN
    if move is Challenge.BLINK:
        return reading.blink >= CLOSED_EYES
    return reading.smile >= SMILE and reading.smile - straight.smile >= SMILE_GAIN


def judge(challenges: list[Challenge], readings: list[FaceReading]) -> str | None:
    """``None`` when the check passes, otherwise why it didn't."""
    if len(readings) != len(challenges) + 1:
        return "bad_frames"
    for reading in readings:
        problem = _face_problem(reading)
        if problem:
            return problem
    straight, *moves = readings
    if abs(straight.yaw) > STRAIGHT_YAW or straight.blink > OPEN_EYES:
        return "not_straight"
    for move, reading in zip(challenges, moves, strict=True):
        if not _move_done(move, straight, reading):
            return "move_not_seen"
    return None
