"""Finding faces in a photo and comparing them with a student's face reference.

Everything runs on this server, in memory. A photo is decoded, its faces found
and described, and the photo dropped; only the comparison's answer is kept.
"""

from __future__ import annotations

import base64
import io
import threading
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import AppEnv, Settings

_HERE = Path(__file__).parent
DETECTOR_PATH = _HERE / "face_detection_yunet_2023mar.onnx"
RECOGNIZER_PATH = _HERE / "face_recognition_sface_2021dec_int8.onnx"
MODEL_NAME = "sface-2021dec-int8"

# Faces are found on a copy no larger than this (a phone photo is far larger,
# and a face that matters is never a few pixels wide).
DETECT_SIDE = 1024
# How sure the detector must be that it's a face.
DETECT_SCORE = 0.8
# A face narrower than this share of the photo is somebody in the background.
MIN_FACE_SHARE = 0.04
# Faces compared per photo: a crowd is not a profile photo of anyone.
MAX_FACES = 8


class Verdict(StrEnum):
    MATCH = "match"  # one of the faces is the student
    NOT_YOU = "not_you"  # faces, none of them the student
    NO_FACE = "no_face"  # nobody in it
    UNCHECKED = "unchecked"  # the student has no face reference (see policy)


@dataclass(frozen=True)
class Comparison:
    verdict: Verdict
    # The best match found, 0 to 1 (cosine); kept to tune the threshold, never shown.
    best: float | None = None


class FaceMatcher(Protocol):
    name: str

    def reference(self, photo: bytes) -> bytes | None:
        """The face reference of the one clear face in a photo, or ``None``."""
        ...

    def compare(self, photo: bytes, reference: bytes) -> Comparison: ...


def _decode(photo: bytes) -> np.ndarray:
    try:
        with Image.open(io.BytesIO(photo)) as opened:
            picture = ImageOps.exif_transpose(opened).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValueError("not a photo") from exc
    picture.thumbnail((DETECT_SIDE, DETECT_SIDE))
    return cv2.cvtColor(np.asarray(picture), cv2.COLOR_RGB2BGR)


class SFaceMatcher:
    name = MODEL_NAME

    def __init__(self, min_similarity: float) -> None:
        self.min_similarity = min_similarity
        self._detector = cv2.FaceDetectorYN.create(
            str(DETECTOR_PATH), "", (320, 320), DETECT_SCORE, 0.3, 5000
        )
        self._recognizer = cv2.FaceRecognizerSF.create(str(RECOGNIZER_PATH), "")
        # OpenCV's networks aren't safe to share between threads.
        self._lock = threading.Lock()

    def _features(self, photo: bytes) -> list[np.ndarray]:
        image = _decode(photo)
        height, width = image.shape[:2]
        with self._lock:
            self._detector.setInputSize((width, height))
            _, detected = self._detector.detect(image)
            # OpenCV gives None, not an empty array, when there are no faces.
            faces: list[np.ndarray] = [] if detected is None else list(detected)
            wanted = [face for face in faces if face[2] >= MIN_FACE_SHARE * max(width, height)]
            wanted.sort(key=lambda face: face[2] * face[3], reverse=True)
            return [
                self._recognizer.feature(self._recognizer.alignCrop(image, face)).copy()
                for face in wanted[:MAX_FACES]
            ]

    def reference(self, photo: bytes) -> bytes | None:
        try:
            found = self._features(photo)
        except ValueError:
            return None
        # The live check's straight photo has the student alone in it.
        if len(found) != 1:
            return None
        return found[0].astype(np.float32).tobytes()

    def compare(self, photo: bytes, reference: bytes) -> Comparison:
        try:
            found = self._features(photo)
        except ValueError:
            return Comparison(Verdict.NO_FACE)
        if not found:
            return Comparison(Verdict.NO_FACE)
        theirs = np.frombuffer(reference, dtype=np.float32).reshape(1, -1)
        with self._lock:
            best = max(
                float(self._recognizer.match(face, theirs, cv2.FaceRecognizerSF_FR_COSINE))
                for face in found
            )
        verdict = Verdict.MATCH if best >= self.min_similarity else Verdict.NOT_YOU
        return Comparison(verdict, round(best, 3))


class LocalDevFaceMatcher:
    """Local and test only, beside the ``local_dev`` live check (which has no real
    photo to make a reference from): every photo is the student's."""

    name = "local_dev"

    def __init__(self, settings: Settings) -> None:
        if settings.app_env not in (AppEnv.LOCAL, AppEnv.TEST):
            raise ValueError("the local_dev face matcher only runs in local and test")

    def reference(self, photo: bytes) -> bytes | None:
        return b"local-dev-reference"

    def compare(self, photo: bytes, reference: bytes) -> Comparison:
        return Comparison(Verdict.MATCH, 1.0)


def build_face_matcher(settings: Settings) -> FaceMatcher:
    if settings.liveness_provider == "face_challenge":
        return SFaceMatcher(settings.face_match_min_similarity)
    return LocalDevFaceMatcher(settings)


def seal(reference: bytes) -> str:
    """A reference as text, for ``FieldCipher.encrypt``."""
    return base64.b64encode(reference).decode("ascii")


def unseal(text: str) -> bytes:
    return base64.b64decode(text)
