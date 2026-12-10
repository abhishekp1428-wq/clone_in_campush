"""How the server judges each photo of a check, one rule at a time (no database, no model)."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace

import pytest

from app.modules.verification.challenges import (
    MOVES_PER_CHECK,
    Challenge,
    move_problem,
    pick_challenges,
    straight_problem,
)
from app.modules.verification.faces import FaceReading
from tests.verification.conftest import DONE, STRAIGHT


def test_three_different_moves_and_every_move_turns_up() -> None:
    seen: Counter[Challenge] = Counter()
    for _ in range(600):
        picked = pick_challenges()
        assert len(picked) == len(set(picked)) == MOVES_PER_CHECK
        seen.update(picked)
    assert set(seen) == set(Challenge)
    assert len(Challenge) == 7


@pytest.mark.parametrize("move", list(Challenge))
def test_each_move_passes_when_it_shows(move: Challenge) -> None:
    assert move_problem(move, STRAIGHT, DONE[move.value]) is None


@pytest.mark.parametrize("move", list(Challenge))
def test_no_move_is_seen_in_a_face_that_didnt_move(move: Challenge) -> None:
    # A printed face reads the same in every photo, whatever it's asked to do.
    assert move_problem(move, STRAIGHT, STRAIGHT) == "move_not_seen"


@pytest.mark.parametrize(
    ("asked", "shown"),
    [
        (Challenge.TURN_LEFT, "turn_right"),
        (Challenge.TURN_RIGHT, "turn_left"),
        (Challenge.LOOK_UP, "look_down"),
        (Challenge.LOOK_DOWN, "look_up"),
        (Challenge.SMILE, "open_mouth"),
    ],
)
def test_the_wrong_move_isnt_the_move(asked: Challenge, shown: str) -> None:
    assert move_problem(asked, STRAIGHT, DONE[shown]) == "move_not_seen"


def test_a_small_turn_or_tilt_isnt_enough() -> None:
    assert move_problem(Challenge.TURN_LEFT, STRAIGHT, replace(STRAIGHT, yaw=0.08)) is not None
    assert move_problem(Challenge.LOOK_UP, STRAIGHT, replace(STRAIGHT, pitch=0.1)) is not None


def test_turns_and_tilts_are_measured_from_the_straight_photo() -> None:
    # A head that rests a little to one side still has to move the full amount.
    resting = replace(STRAIGHT, yaw=0.14, pitch=-0.15)
    assert move_problem(Challenge.TURN_LEFT, resting, replace(resting, yaw=0.2)) is not None
    assert move_problem(Challenge.LOOK_UP, resting, replace(resting, pitch=0.0)) is not None
    assert move_problem(Challenge.LOOK_UP, resting, replace(resting, pitch=0.05)) is None


def test_a_smile_or_open_mouth_has_to_grow_from_the_straight_photo() -> None:
    smiling = replace(STRAIGHT, smile=0.7, jaw=0.6)
    assert move_problem(Challenge.SMILE, smiling, DONE["smile"]) == "move_not_seen"
    assert move_problem(Challenge.OPEN_MOUTH, smiling, DONE["open_mouth"]) == "move_not_seen"


def test_half_closed_eyes_arent_a_blink() -> None:
    assert move_problem(Challenge.BLINK, STRAIGHT, replace(STRAIGHT, blink=0.3)) is not None


@pytest.mark.parametrize(
    ("straight", "reason"),
    [
        (replace(STRAIGHT, yaw=0.3), "not_straight"),
        (replace(STRAIGHT, blink=0.8), "not_straight"),
        (FaceReading(faces=0), "no_face"),
        (FaceReading(faces=2), "many_faces"),
        (replace(STRAIGHT, size=0.1), "too_far"),
    ],
)
def test_the_straight_photo_must_be_one_open_eyed_face_looking_ahead(
    straight: FaceReading, reason: str
) -> None:
    assert straight_problem(straight) == reason
    assert straight_problem(STRAIGHT) is None


def test_a_second_face_in_a_move_photo_fails() -> None:
    assert move_problem(Challenge.BLINK, STRAIGHT, FaceReading(faces=2)) == "many_faces"
