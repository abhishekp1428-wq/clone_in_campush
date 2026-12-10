"""Is the face in front of the camera, or a picture of one?

MiniFASNet (Minivision's Silent-Face-Anti-Spoofing) was trained on faces
photographed live and on faces shown to a camera on paper and on screens. It
answers from small details a picture of a picture carries: screen pixels and
moiré, glare, paper texture, a frame's edge. Two of its models look at the face
at two crop sizes (2.7 and 4 times the face, so the second also sees around
it); their answers are averaged into one score, 0 (a picture) to 1 (real).

What it can't do: say anything about a picture that never went through a
camera, such as an AI image sent straight to the server. That is for the app
itself to stop (only the real app can take the check), not for this model.
"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np

from app.modules.faces.matcher import decode_bgr, find_faces, new_detector

_HERE = Path(__file__).parent
# Each model with the size of the crop it reads, as a multiple of the face.
MODELS = ((_HERE / "minifasnet_v2.onnx", 2.7), (_HERE / "minifasnet_v1se.onnx", 4.0))
INPUT_SIDE = 80
# The models' second class is "real"; the other two are paper and screen.
REAL = 1


class SpoofDetector(Protocol):
    def real_score(self, photo: bytes) -> float | None:
        """0 (a picture of a face) to 1 (a real one), or ``None`` when no face is found."""
        ...


def crop(image: np.ndarray, box: np.ndarray, scale: float) -> np.ndarray:
    """The face's box grown ``scale`` times around its middle, kept inside the image."""
    height, width = image.shape[:2]
    x, y, box_w, box_h = (float(value) for value in box[:4])
    scale = min((height - 1) / box_h, (width - 1) / box_w, scale)
    middle_x, middle_y = x + box_w / 2, y + box_h / 2
    new_w, new_h = box_w * scale, box_h * scale
    left = max(0, int(middle_x - new_w / 2))
    top = max(0, int(middle_y - new_h / 2))
    right = min(width - 1, int(middle_x + new_w / 2))
    bottom = min(height - 1, int(middle_y + new_h / 2))
    return cv2.resize(image[top : bottom + 1, left : right + 1], (INPUT_SIDE, INPUT_SIDE))


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = np.exp(logits - logits.max())
    return np.asarray(shifted / shifted.sum())


class MiniFasSpoofDetector:
    def __init__(self) -> None:
        self._detector = new_detector()
        self._nets = [(cv2.dnn.readNetFromONNX(str(path)), scale) for path, scale in MODELS]
        # OpenCV's networks aren't safe to share between threads.
        self._lock = threading.Lock()

    def real_score(self, photo: bytes) -> float | None:
        try:
            image = decode_bgr(photo)
        except ValueError:
            return None
        scores: list[float] = []
        with self._lock:
            faces = find_faces(self._detector, image)
            if not faces:
                return None
            for net, scale in self._nets:
                # BGR, 0 to 255, channels first: as the models were trained.
                patch = crop(image, faces[0], scale).astype(np.float32).transpose(2, 0, 1)
                net.setInput(patch[np.newaxis])
                scores.append(float(_softmax(net.forward()[0])[REAL]))
        return sum(scores) / len(scores)
