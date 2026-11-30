"""How the server judges a check's photos, one rule at a time (no database, no model)."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace

import pytest

from app.modules.verification.challenges import MOVES_PER_CHECK, Challenge, judge, pick_challenges
from app.modules.verification.faces import FaceReading
from tests.verification.conftest import DONE, STRAIGHT

ALL = [Challenge.TURN_LEFT, Challenge.BLINK, Challenge.SMILE]


def readings(*moves: Challenge) -> list[FaceReading]:
    return [STRAIGHT, *(DONE[move.value] for move in moves)]


def test_three_different_moves_and_every_move_turns_up() -> None:
    seen: Counter[Challenge] = Counter()
    for _ in range(400):
        picked = pick_challenges()
        assert len(picked) == len(set(picked)) == MOVES_PER_CHECK
        seen.update(picked)
    assert set(seen) == set(Challenge)


@pytest.mark.parametrize("move", list(Challenge))
def test_each_move_passes_when_it_shows(move: Challenge) -> None:
    others = [other for other in Challenge if other is not move][:2]
    moves = [move, *others]
    assert judge(moves, readings(*moves)) is None


def test_a_turn_the_wrong_way_isnt_the_move() -> None:
    moves = [Challenge.TURN_LEFT, Challenge.BLINK, Challenge.SMILE]
    photos = readings(Challenge.TURN_RIGHT, Challenge.BLINK, Challenge.SMILE)
    assert judge(moves, photos) == "move_not_seen"


def test_a_small_turn_isnt_enough() -> None:
    photos = readings(*ALL)
    photos[1] = replace(photos[1], yaw=0.08)
    assert judge(ALL, photos) == "move_not_seen"


def test_turns_are_measured_from_the_straight_photo() -> None:
    # A head that rests a little to one side still has to turn the full amount.
    moves = [Challenge.TURN_LEFT, Challenge.BLINK, Challenge.SMILE]
    photos = readings(*moves)
    photos[0] = replace(STRAIGHT, yaw=0.14)
    photos[1] = replace(photos[1], yaw=0.2)
    assert judge(moves, photos) == "move_not_seen"


def test_a_smile_has_to_grow_from_the_straight_photo() -> None:
    moves = [Challenge.SMILE, Challenge.BLINK, Challenge.TURN_LEFT]
    photos = readings(*moves)
    photos[0] = replace(STRAIGHT, smile=0.7)
    assert judge(moves, photos) == "move_not_seen"


def test_half_closed_eyes_arent_a_blink() -> None:
    moves = [Challenge.BLINK, Challenge.SMILE, Challenge.TURN_LEFT]
    photos = readings(*moves)
    photos[1] = replace(photos[1], blink=0.3)
    assert judge(moves, photos) == "move_not_seen"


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
    photos = readings(*ALL)
    photos[0] = straight
    assert judge(ALL, photos) == reason


def test_a_second_face_in_any_photo_fails() -> None:
    photos = readings(*ALL)
    photos[2] = FaceReading(faces=2)
    assert judge(ALL, photos) == "many_faces"


@pytest.mark.parametrize("count", [0, 1, 3, 5])
def test_one_photo_per_move_plus_the_straight_one(count: int) -> None:
    photos = (readings(*ALL) * 2)[:count]
    assert judge(ALL, photos) == "bad_frames"


def test_a_photo_of_a_photo_cant_make_the_moves() -> None:
    # A printed face reads the same in every photo, whatever it's asked to do.
    assert judge(ALL, [STRAIGHT] * 4) == "move_not_seen"
