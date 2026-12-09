"""The moves of the human check, and how the server judges each photo.

The server picks three different moves of seven at random for every check and
shows them one at a time: the next move is revealed only once the photo of the
last one has arrived, and each must arrive soon after it was shown
(``service``). A video recorded beforehand can't know the moves, and a
prepared photo needs one for every move. The phone guides the student through
each move with the same face model and stricter lines than the ones here
(frontend ``src/lib/faceChallenge.ts``), so a photo the phone accepted passes
here even after JPEG compression has nudged its numbers a little.

A photo passes when it holds exactly one face, close enough to read; the first
looks straight at the camera with open eyes, and each move's shows that move
clearly against the first. That they are all the same person, and a live one
rather than a picture held up to the camera, is judged beside this
(``providers``, ``app.modules.faces``).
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
    LOOK_UP = "look_up"
    LOOK_DOWN = "look_down"
    OPEN_MOUTH = "open_mouth"


MOVES_PER_CHECK = 3

# The face's width as a share of the picture's width.
MIN_FACE_SIZE = 0.18
# Looking straight on: the nose this close to the middle, the eyes this open.
STRAIGHT_YAW = 0.15
OPEN_EYES = 0.45
# A turn: the nose this much further to the side than in the straight photo
# (about 13 degrees; the phone asks for about 20).
TURN = 0.12
# Looking up or down: this much further than in the straight photo (about 10
# degrees; the phone asks for about 15).
LOOK = 0.17
# A blink: eyes this closed.
CLOSED_EYES = 0.5
# A smile: this much smile, and this much more than in the straight photo.
SMILE = 0.45
SMILE_GAIN = 0.15
# An open mouth: this open, and this much more than in the straight photo.
JAW = 0.35
JAW_GAIN = 0.2


def pick_challenges() -> list[Challenge]:
    """Three different moves, in a random order, from a secure source."""
    pool = list(Challenge)
    picked: list[Challenge] = []
    while len(picked) < MOVES_PER_CHECK:
        picked.append(pool.pop(secrets.randbelow(len(pool))))
    return picked


def face_problem(reading: FaceReading) -> str | None:
    if reading.faces == 0:
        return "no_face"
    if reading.faces > 1:
        return "many_faces"
    if reading.size < MIN_FACE_SIZE:
        return "too_far"
    return None


def move_done(move: Challenge, straight: FaceReading, reading: FaceReading) -> bool:
    turned = reading.yaw - straight.yaw
    tilted = reading.pitch - straight.pitch
    if move is Challenge.TURN_LEFT:  # the student's left is the picture's right
        return turned >= TURN
    if move is Challenge.TURN_RIGHT:
        return turned <= -TURN
    if move is Challenge.LOOK_UP:
        return tilted >= LOOK
    if move is Challenge.LOOK_DOWN:
        return tilted <= -LOOK
    if move is Challenge.BLINK:
        return reading.blink >= CLOSED_EYES
    if move is Challenge.OPEN_MOUTH:
        return reading.jaw >= JAW and reading.jaw - straight.jaw >= JAW_GAIN
    return reading.smile >= SMILE and reading.smile - straight.smile >= SMILE_GAIN


def straight_problem(reading: FaceReading) -> str | None:
    """Why the first photo doesn't do, or ``None``."""
    problem = face_problem(reading)
    if problem:
        return problem
    if abs(reading.yaw) > STRAIGHT_YAW or reading.blink > OPEN_EYES:
        return "not_straight"
    return None


def move_problem(move: Challenge, straight: FaceReading, reading: FaceReading) -> str | None:
    """Why a move's photo doesn't show it, or ``None``."""
    problem = face_problem(reading)
    if problem:
        return problem
    return None if move_done(move, straight, reading) else "move_not_seen"
