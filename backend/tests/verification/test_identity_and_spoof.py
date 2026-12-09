"""The live check's same-person and screen-or-paper models on real pictures.

The faces are public-domain paintings from Wikimedia Commons (Leonardo's Mona
Lisa and a second portrait), never a real person's photo.
"""

from __future__ import annotations

import io
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageOps

from app.modules.faces.matcher import SFaceMatcher
from app.modules.faces.spoof import INPUT_SIDE, MiniFasSpoofDetector, crop

FIXTURES = Path(__file__).with_name("fixtures")


def _jpeg(image: Image.Image) -> bytes:
    out = io.BytesIO()
    image.save(out, "JPEG", quality=85)
    return out.getvalue()


def _painting(name: str) -> Image.Image:
    with Image.open(FIXTURES / name) as opened:
        return opened.convert("RGB")


@pytest.fixture(scope="module")
def matcher() -> SFaceMatcher:
    return SFaceMatcher()


@pytest.fixture(scope="module")
def spoof() -> MiniFasSpoofDetector:
    return MiniFasSpoofDetector()


def test_the_same_face_matches_itself_and_not_another(matcher: SFaceMatcher) -> None:
    mona = _painting("painting.jpg")
    first = matcher.describe(_jpeg(mona))
    smaller = matcher.describe(_jpeg(mona.resize((mona.width * 3 // 4, mona.height * 3 // 4))))
    other = matcher.describe(_jpeg(_painting("painting2.jpg")))
    assert first is not None
    assert smaller is not None
    assert other is not None
    assert len(first) == 128 * 4
    assert matcher.similarity(first, smaller) > 0.8
    assert matcher.similarity(first, other) < 0.363


def test_no_face_or_two_faces_cant_be_described(matcher: SFaceMatcher) -> None:
    mona = _painting("painting.jpg")
    both = Image.new("RGB", (mona.width * 2, mona.height))
    both.paste(mona, (0, 0))
    both.paste(ImageOps.mirror(mona), (mona.width, 0))
    assert matcher.describe(_jpeg(both)) is None
    assert matcher.describe(_jpeg(Image.new("RGB", (640, 480), (120, 110, 100)))) is None
    assert matcher.describe(b"not a photo") is None


def test_a_photographed_picture_scores_as_a_picture(spoof: MiniFasSpoofDetector) -> None:
    # The second painting was photographed hanging on a wall: the model sees it.
    score = spoof.real_score(_jpeg(_painting("painting2.jpg")))
    assert score is not None
    assert 0.0 <= score < 0.3


def test_no_face_gives_no_score(spoof: MiniFasSpoofDetector) -> None:
    assert spoof.real_score(_jpeg(Image.new("RGB", (640, 480), (120, 110, 100)))) is None
    assert spoof.real_score(b"not a photo") is None


def test_the_crop_grows_around_the_face_and_stays_inside_the_picture() -> None:
    image = np.zeros((480, 640, 3), dtype=np.uint8)
    image[100:200, 300:400] = 255  # the "face"
    patch = crop(image, np.array([300.0, 100.0, 100.0, 100.0]), 2.7)
    assert patch.shape == (INPUT_SIDE, INPUT_SIDE, 3)
    # Grown 2.7 times: the face fills about the middle 37 percent.
    assert patch[40, 40].tolist() == [255, 255, 255]
    assert patch[5, 5].tolist() == [0, 0, 0]
    # Near the edge the crop is cut by the picture instead of leaving it.
    edge = crop(image, np.array([0.0, 0.0, 100.0, 100.0]), 4.0)
    assert edge.shape == (INPUT_SIDE, INPUT_SIDE, 3)
