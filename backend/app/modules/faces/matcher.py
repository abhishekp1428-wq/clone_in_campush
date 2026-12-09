"""Are two of the live check's photos the same person?

Each photo's one face is found (YuNet) and described as 128 numbers (SFace);
two descriptions are compared by cosine similarity. Everything runs on this
server, in memory: the photos and their descriptions are dropped once the
check is decided.
"""

from __future__ import annotations

import io
import threading
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

_HERE = Path(__file__).parent
DETECTOR_PATH = _HERE / "face_detection_yunet_2023mar.onnx"
RECOGNIZER_PATH = _HERE / "face_recognition_sface_2021dec_int8.onnx"

# Faces are found on a copy no larger than this.
DETECT_SIDE = 1024
# How sure the detector must be that it's a face.
DETECT_SCORE = 0.8
# A face narrower than this share of the photo is somebody in the background.
MIN_FACE_SHARE = 0.04


class FaceMatcher(Protocol):
    def describe(self, photo: bytes) -> bytes | None:
        """The one clear face in a photo as 128 numbers, or ``None`` (no face, or several)."""
        ...

    def similarity(self, first: bytes, second: bytes) -> float:
        """How alike two descriptions are: about 0 for strangers, near 1 for the same photo."""
        ...


def decode_bgr(photo: bytes, largest_side: int = DETECT_SIDE) -> np.ndarray:
    """A photo as OpenCV's BGR pixels, upright and no larger than ``largest_side``."""
    try:
        with Image.open(io.BytesIO(photo)) as opened:
            picture = ImageOps.exif_transpose(opened).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValueError("not a photo") from exc
    picture.thumbnail((largest_side, largest_side))
    return cv2.cvtColor(np.asarray(picture), cv2.COLOR_RGB2BGR)


def find_faces(detector: cv2.FaceDetectorYN, image: np.ndarray) -> list[np.ndarray]:
    """YuNet's faces in an image, large enough to matter, largest first.

    Each row is x, y, width, height, five landmarks and a score. The caller
    holds the detector's lock.
    """
    height, width = image.shape[:2]
    detector.setInputSize((width, height))
    _, detected = detector.detect(image)
    # OpenCV gives None, not an empty array, when there are no faces.
    faces: list[np.ndarray] = [] if detected is None else list(detected)
    wanted = [face for face in faces if face[2] >= MIN_FACE_SHARE * max(width, height)]
    wanted.sort(key=lambda face: face[2] * face[3], reverse=True)
    return wanted


def new_detector() -> cv2.FaceDetectorYN:
    return cv2.FaceDetectorYN.create(str(DETECTOR_PATH), "", (320, 320), DETECT_SCORE, 0.3, 5000)


class SFaceMatcher:
    def __init__(self) -> None:
        self._detector = new_detector()
        self._recognizer = cv2.FaceRecognizerSF.create(str(RECOGNIZER_PATH), "")
        # OpenCV's networks aren't safe to share between threads.
        self._lock = threading.Lock()

    def describe(self, photo: bytes) -> bytes | None:
        try:
            image = decode_bgr(photo)
        except ValueError:
            return None
        with self._lock:
            faces = find_faces(self._detector, image)
            if len(faces) != 1:
                return None
            feature = self._recognizer.feature(self._recognizer.alignCrop(image, faces[0]))
        return np.asarray(feature, dtype=np.float32).tobytes()

    def similarity(self, first: bytes, second: bytes) -> float:
        one = np.frombuffer(first, dtype=np.float32).reshape(1, -1)
        two = np.frombuffer(second, dtype=np.float32).reshape(1, -1)
        with self._lock:
            return float(self._recognizer.match(one, two, cv2.FaceRecognizerSF_FR_COSINE))
