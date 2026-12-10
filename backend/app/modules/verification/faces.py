"""Reading a face from one photo of the human check.

The phone sends one photo looking straight at the camera and one for each move
it was asked to make. Each is read here with Google's MediaPipe Face Landmarker
(the same model file the phone uses, ``face_landmarker.task``, served to it by
``GET /v1/verification/liveness/face-model``), on this server, in memory. The
photo is decoded, read and dropped: nothing is written anywhere.

What a reading measures, in the camera's own picture (not mirrored):

* ``yaw``: how far the nose tip sits from the middle of the face, as a share of
  the face's width. About 0 looking straight on; positive when the nose points
  to the right of the picture, which is the student's own left.
* ``blink``: how closed the eyes are, 0 to 1 (both eyes' scores, averaged).
* ``pitch``: how far the face points up, from the model's head pose: the
  upward part of the direction the face points in (the sine of the angle). About
  0 looking straight on, +0.26 at 15 degrees up, negative looking down.
* ``blink``: how closed the eyes are, 0 to 1 (both eyes' scores, averaged).
* ``smile``: how much the mouth smiles, 0 to 1 (both corners, averaged).
* ``jaw``: how open the mouth is, 0 to 1.
* ``size``: the face's width as a share of the picture's width.
"""

from __future__ import annotations

import io
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

from PIL import Image, UnidentifiedImageError

if TYPE_CHECKING:
    from mediapipe.tasks.python.vision import FaceLandmarker

MODEL_PATH = Path(__file__).with_name("face_landmarker.task")

# Landmarks of MediaPipe's 478-point face mesh.
NOSE_TIP = 1
FACE_RIGHT_EDGE = 234  # the student's right cheek, at the face's outline
FACE_LEFT_EDGE = 454

# A phone sends 640x480 or so (800 at most); anything outside this isn't from the app.
MIN_SIDE = 240
MAX_SIDE = 1280
# Two faces are looked for, so a second person in the photo is seen.
MAX_FACES = 2


class FrameError(ValueError):
    """The bytes aren't a photo the app could have taken."""


@dataclass(frozen=True)
class FaceReading:
    faces: int
    yaw: float = 0.0
    pitch: float = 0.0
    blink: float = 0.0
    smile: float = 0.0
    jaw: float = 0.0
    size: float = 0.0


class FaceReader(Protocol):
    def read(self, photo: bytes) -> FaceReading: ...


def decode(photo: bytes) -> Image.Image:
    """A JPEG of a sensible size, as RGB pixels. Anything else is refused."""
    if not photo.startswith(b"\xff\xd8"):  # every JPEG starts with this marker
        raise FrameError("not a JPEG")
    try:
        # Only the JPEG reader looks at the bytes; the phone never sends a
        # progressive JPEG, and one with many scans is slow to decode.
        with Image.open(io.BytesIO(photo), formats=["JPEG"]) as opened:
            if opened.info.get("progressive") or opened.info.get("progression"):
                raise FrameError("not a JPEG the app takes")
            width, height = opened.size
            if min(width, height) < MIN_SIDE or max(width, height) > MAX_SIDE:
                raise FrameError("the photo is too small or too large")
            return opened.convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise FrameError("not a readable photo") from exc


def _score(categories: list[tuple[str, float]], *names: str) -> float:
    found = dict(categories)
    return sum(found.get(name, 0.0) for name in names) / len(names)


def measure(
    landmarks: list[tuple[float, float]],
    blendshapes: list[tuple[str, float]],
    faces: int,
    pose: list[list[float]] | None = None,
) -> FaceReading:
    """A reading from one face's landmarks (x and y as shares of the picture),
    blendshape scores, and head pose (the model's 4x4 face transform)."""
    nose_x = landmarks[NOSE_TIP][0]
    right_x = landmarks[FACE_RIGHT_EDGE][0]
    left_x = landmarks[FACE_LEFT_EDGE][0]
    width = abs(left_x - right_x)
    middle = (left_x + right_x) / 2
    xs = [x for x, _ in landmarks]
    return FaceReading(
        faces=faces,
        yaw=(nose_x - middle) / width if width > 0 else 0.0,
        # The transform turns the face model, which looks along +z, into the
        # camera's space (y up); its third column is where the face now looks.
        pitch=float(pose[1][2]) if pose is not None else 0.0,
        blink=_score(blendshapes, "eyeBlinkLeft", "eyeBlinkRight"),
        smile=_score(blendshapes, "mouthSmileLeft", "mouthSmileRight"),
        jaw=_score(blendshapes, "jawOpen"),
        size=max(xs) - min(xs),
    )


class MediaPipeFaceReader:
    """One Face Landmarker per process, used one photo at a time.

    The landmarker isn't safe to share between threads, and the API reads
    photos in a worker thread, so a lock keeps it to one photo at a time. A
    photo takes a few tens of milliseconds on the server.
    """

    def __init__(self, model_path: Path = MODEL_PATH) -> None:
        self._model_path = model_path
        self._lock = threading.Lock()
        self._landmarker: FaceLandmarker | None = None

    def _ready(self) -> FaceLandmarker:
        if self._landmarker is None:
            from mediapipe.tasks.python.core.base_options import BaseOptions
            from mediapipe.tasks.python.vision import FaceLandmarker, FaceLandmarkerOptions

            self._landmarker = FaceLandmarker.create_from_options(
                FaceLandmarkerOptions(
                    base_options=BaseOptions(model_asset_path=str(self._model_path)),
                    num_faces=MAX_FACES,
                    output_face_blendshapes=True,
                    output_facial_transformation_matrixes=True,
                )
            )
        return self._landmarker

    def warm(self) -> None:
        """Loads the model now, so the first student doesn't wait for it."""
        with self._lock:
            self._ready()

    def close(self) -> None:
        """Lets the model go. Left to the garbage collector at exit, MediaPipe
        tears itself down after its own C library has gone, and says so."""
        with self._lock:
            if self._landmarker is not None:
                self._landmarker.close()
                self._landmarker = None

    def read(self, photo: bytes) -> FaceReading:
        import mediapipe as mp
        import numpy as np

        pixels = np.asarray(decode(photo))
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=pixels)
        with self._lock:
            result = self._ready().detect(image)
        faces = len(result.face_landmarks)
        if faces != 1:
            return FaceReading(faces=faces)
        landmarks = [(point.x or 0.0, point.y or 0.0) for point in result.face_landmarks[0]]
        blendshapes = [
            (category.category_name or "", category.score or 0.0)
            for category in (result.face_blendshapes[0] if result.face_blendshapes else [])
        ]
        matrixes = result.facial_transformation_matrixes
        pose = np.asarray(matrixes[0]).tolist() if matrixes else None
        return measure(landmarks, blendshapes, faces, pose)
