"""The face model on real pictures. The face is a public-domain painting (Leonardo's
Mona Lisa, from Wikimedia Commons), never a real person's photo."""

from __future__ import annotations

import io
import math
from collections.abc import Iterator
from pathlib import Path

import pytest
from PIL import Image, ImageOps

from app.modules.verification.faces import FrameError, MediaPipeFaceReader, decode, measure

PAINTING = Path(__file__).with_name("fixtures") / "painting.jpg"


def _jpeg(image: Image.Image) -> bytes:
    out = io.BytesIO()
    image.save(out, "JPEG", quality=85)
    return out.getvalue()


@pytest.fixture(scope="module")
def reader() -> Iterator[MediaPipeFaceReader]:
    loaded = MediaPipeFaceReader()
    loaded.warm()
    yield loaded
    loaded.close()


@pytest.fixture(scope="module")
def painting() -> Image.Image:
    with Image.open(PAINTING) as opened:
        return opened.convert("RGB")


def test_one_face_is_read_with_its_turn(reader: MediaPipeFaceReader, painting: Image.Image) -> None:
    reading = reader.read(_jpeg(painting))
    assert reading.faces == 1
    assert reading.size > 0.2
    # She looks a little towards the picture's left: her nose sits left of the middle.
    assert reading.yaw < -0.12
    assert reading.blink < 0.3
    # Head pose and mouth come through: she looks about level, mouth closed.
    assert abs(reading.pitch) < 0.25
    assert reading.jaw < 0.2


def test_a_mirrored_face_turns_the_other_way(
    reader: MediaPipeFaceReader, painting: Image.Image
) -> None:
    straight = reader.read(_jpeg(painting))
    mirrored = reader.read(_jpeg(ImageOps.mirror(painting)))
    assert mirrored.faces == 1
    assert mirrored.yaw > 0.12
    assert abs(mirrored.yaw + straight.yaw) < 0.05


def test_two_faces_are_both_seen(reader: MediaPipeFaceReader, painting: Image.Image) -> None:
    both = Image.new("RGB", (painting.width * 2, painting.height))
    both.paste(painting, (0, 0))
    both.paste(ImageOps.mirror(painting), (painting.width, 0))
    assert reader.read(_jpeg(both)).faces == 2


def test_no_face_in_an_empty_room(reader: MediaPipeFaceReader) -> None:
    assert reader.read(_jpeg(Image.new("RGB", (640, 480), (120, 110, 100)))).faces == 0


@pytest.mark.parametrize(
    "photo",
    [
        b"not a photo",
        b"",
    ],
)
def test_bytes_that_arent_a_photo_are_refused(photo: bytes) -> None:
    with pytest.raises(FrameError):
        decode(photo)


def test_only_jpegs_of_a_phone_camera_size_are_read() -> None:
    png = io.BytesIO()
    Image.new("RGB", (640, 480)).save(png, "PNG")
    with pytest.raises(FrameError, match="not a JPEG"):
        decode(png.getvalue())
    with pytest.raises(FrameError, match="too small or too large"):
        decode(_jpeg(Image.new("RGB", (120, 90))))
    with pytest.raises(FrameError, match="too small or too large"):
        decode(_jpeg(Image.new("RGB", (4000, 3000))))


def test_measure_reads_the_nose_against_the_face_edges() -> None:
    landmarks = [(0.5, 0.5)] * 478
    landmarks[1] = (0.6, 0.5)  # nose tip, right of the middle
    landmarks[234] = (0.3, 0.5)
    landmarks[454] = (0.7, 0.5)
    reading = measure(
        landmarks,
        [
            ("eyeBlinkLeft", 0.8),
            ("eyeBlinkRight", 0.6),
            ("mouthSmileLeft", 0.2),
            ("jawOpen", 0.55),
        ],
        faces=1,
    )
    assert reading.yaw == pytest.approx(0.25)
    assert reading.blink == pytest.approx(0.7)
    assert reading.smile == pytest.approx(0.1)
    assert reading.jaw == pytest.approx(0.55)
    assert reading.size == pytest.approx(0.4)
    assert reading.pitch == 0.0  # no head pose given


def test_pitch_is_the_upward_part_of_where_the_face_points() -> None:
    # Turned 20 degrees up about the camera's x axis: the face, which looks
    # along +z, now looks up by sin(20 degrees).
    angle = math.radians(20)
    pose = [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, math.cos(angle), math.sin(angle), 0.0],
        [0.0, -math.sin(angle), math.cos(angle), -40.0],
        [0.0, 0.0, 0.0, 1.0],
    ]
    up = measure([(0.5, 0.5)] * 478, [], faces=1, pose=pose)
    assert up.pitch == pytest.approx(math.sin(angle))
    flipped = [[1.0, 0.0, 0.0, 0.0], [0.0, pose[1][1], -pose[1][2], 0.0], *pose[2:]]
    down = measure([(0.5, 0.5)] * 478, [], faces=1, pose=flipped)
    assert down.pitch == pytest.approx(-math.sin(angle))


def test_a_progressive_jpeg_is_refused() -> None:
    out = io.BytesIO()
    Image.new("RGB", (640, 480), (90, 80, 70)).save(out, "JPEG", progressive=True)
    with pytest.raises(FrameError, match="not a JPEG the app takes"):
        decode(out.getvalue())
