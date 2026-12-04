"""Reading the text on a card photo.

**Amazon Rekognition** ``DetectText`` (staging, production, development) reads
the photo, which is sent as bytes and kept by nobody: Rekognition doesn't store
images it is sent this way, and nor do we. Only the lines of text come back.

DetectText reads at most 100 words in one go, and a card with a busy
background can have more. When a read comes back that full, the card is read
again in two halves and the lines put together.

**Local development** (``local_dev``, refused outside local and test by
config) reads nothing: it answers as if the photo were a valid college ID card
for the address being checked, so sign-up can be built and tested end to end
without AWS. It is not a check and never runs in a deployed environment.
"""

from __future__ import annotations

import asyncio
import io
from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image

from app.core.config import AppEnv, Settings
from app.core.logging import get_logger
from app.modules.idcheck.roll import from_address

if TYPE_CHECKING:
    from mypy_boto3_rekognition import RekognitionClient

log = get_logger(__name__)

# DetectText's own limit is 100 words; a read this full may have stopped short.
FULL_READ_WORDS = 95
# The halves overlap, so a line across the middle is whole in one of them.
HALF_OVERLAP = 0.08


@dataclass(frozen=True)
class TextLine:
    """One line of text, placed on the picture as shares of its width and height."""

    text: str
    left: float
    top: float
    width: float
    height: float
    confidence: float = 100.0

    @property
    def middle(self) -> float:
        return self.top + self.height / 2


class CardReaderUnavailableError(Exception):
    """The reading service couldn't be reached (the student is asked to try again)."""


class CardReader(Protocol):
    name: str

    async def read(self, image: bytes, address: str) -> list[TextLine]:
        """The lines of text on a JPEG. ``address`` is only for the local stand-in."""
        ...


class RekognitionCardReader:
    name = "aws_rekognition"

    def __init__(self, settings: Settings, client: RekognitionClient | None = None) -> None:
        if not settings.media_moderation_region:
            raise ValueError("the card reader needs MEDIA_MODERATION_REGION")
        self.client: RekognitionClient = client or boto3.client(
            "rekognition",
            region_name=settings.media_moderation_region,
            config=Config(retries={"max_attempts": 3, "mode": "standard"}, read_timeout=20),
        )

    def _detect(self, image: bytes) -> tuple[list[TextLine], int]:
        response = self.client.detect_text(Image={"Bytes": image})
        lines: list[TextLine] = []
        words = 0
        for found in response.get("TextDetections", []):
            if found.get("Type") == "WORD":
                words += 1
                continue
            if found.get("Type") != "LINE":
                continue
            box = found.get("Geometry", {}).get("BoundingBox", {})
            lines.append(
                TextLine(
                    text=str(found.get("DetectedText", "")),
                    left=float(box.get("Left", 0.0)),
                    top=float(box.get("Top", 0.0)),
                    width=float(box.get("Width", 0.0)),
                    height=float(box.get("Height", 0.0)),
                    confidence=float(found.get("Confidence", 0.0)),
                )
            )
        return lines, words

    def _read(self, image: bytes) -> list[TextLine]:
        lines, words = self._detect(image)
        if words < FULL_READ_WORDS:
            return lines
        # Too much to read at once: read the top and the bottom on their own.
        picture = Image.open(io.BytesIO(image))
        width, height = picture.size
        merged: list[TextLine] = []
        for start, end in ((0.0, 0.5 + HALF_OVERLAP), (0.5 - HALF_OVERLAP, 1.0)):
            box = (0, int(height * start), width, int(height * end))
            out = io.BytesIO()
            picture.crop(box).save(out, "JPEG", quality=90)
            part, _ = self._detect(out.getvalue())
            share = end - start
            for line in part:
                placed = TextLine(
                    line.text,
                    line.left,
                    start + line.top * share,
                    line.width,
                    line.height * share,
                    line.confidence,
                )
                if not any(_same_line(placed, kept) for kept in merged):
                    merged.append(placed)
        return merged

    async def read(self, image: bytes, address: str) -> list[TextLine]:
        try:
            return await asyncio.to_thread(self._read, image)
        except (ClientError, BotoCoreError) as exc:
            log.error("card_read_failed", error_type=type(exc).__name__)
            raise CardReaderUnavailableError from exc


def _same_line(a: TextLine, b: TextLine) -> bool:
    """The overlap of the halves reads some lines twice."""
    return a.text == b.text and abs(a.middle - b.middle) < max(a.height, b.height)


class LocalDevCardReader:
    """Local-only stand-in (see the module docstring). Config refuses it elsewhere."""

    name = "local_dev"

    def __init__(self, settings: Settings) -> None:
        if settings.app_env not in (AppEnv.LOCAL, AppEnv.TEST):
            raise ValueError("the local_dev card reader only runs in local and test")

    async def read(self, image: bytes, address: str) -> list[TextLine]:
        parts = from_address(address)
        if parts is None:
            return []
        roll = f"BT{parts.branch}{parts.year}O{parts.semester}{parts.serial:03d}"
        name = f"{parts.initials}ISHA SHARMA"
        rows = [
            "MADHAV INSTITUTE OF TECHNOLOGY & SCIENCE, GWALIOR",
            "DEEMED UNIVERSITY",
            name,
            "Father's Name : RAMESH SHARMA",
            f"Enrollment No. : {roll}",
            "Course : B.Tech.",
            "Branch : Computer Science",
            "D.O.B. : 01-01-2005",
            "Mobile No. : 9000000001",
            "Father's Mobile No. : 9000000002",
            "Valid Upto : June 2099",
            "IDENTITY CARD",
        ]
        return [
            TextLine(text, 0.1, 0.05 + index * 0.07, 0.8, 0.04) for index, text in enumerate(rows)
        ]


def build_card_reader(settings: Settings) -> CardReader:
    if settings.effective_id_card_reader == "aws_rekognition":
        return RekognitionCardReader(settings)
    return LocalDevCardReader(settings)
