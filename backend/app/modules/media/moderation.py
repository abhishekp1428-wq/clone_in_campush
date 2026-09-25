"""Photo moderation.

**Amazon Rekognition** ``DetectModerationLabels`` (staging, production,
development) looks at the re-encoded photo. Only label names and confidences
are kept, never the image. A photo is refused when any detected label is in
``BLOCKED_LABELS`` at or above ``MEDIA_MODERATION_MIN_CONFIDENCE``.

``BLOCKED_LABELS`` is the launch policy: explicit content, nudity short of
swimwear, violence (weapons included), disturbing imagery and hate symbols.
Swimwear, shirtless photos, alcohol, smoking and kissing are allowed. Trust &
Safety owns this list (MW-023). It covers both of Rekognition's taxonomies
(version 6 and version 7 label names).

**Local development** (``local_dev``, refused outside local and test by
config) approves every photo so uploads can be developed without AWS. It is
not a safety check and never runs in a deployed environment.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import AppEnv, Settings
from app.core.logging import get_logger

if TYPE_CHECKING:
    from mypy_boto3_rekognition import RekognitionClient

log = get_logger(__name__)

BLOCKED_LABELS = frozenset(
    {
        # top-level categories
        "Explicit",
        "Explicit Nudity",
        "Violence",
        "Visually Disturbing",
        "Hate Symbols",
        # nudity below "explicit" that a profile photo still shouldn't show
        "Obstructed Intimate Parts",
        "Partially Exposed Female Breast",
        "Partially Exposed Buttocks",
        "Implied Nudity",
        "Partial Nudity",
        "Sexual Situations",
    }
)


@dataclass(frozen=True)
class ModerationLabel:
    name: str
    confidence: float


@dataclass(frozen=True)
class ModerationVerdict:
    approved: bool
    provider: str
    # The labels that caused a refusal (empty when approved).
    blocking: list[ModerationLabel] = field(default_factory=list)
    model_version: str | None = None

    def record(self) -> dict[str, object]:
        """What is stored on the asset: the decision and label names only."""
        return {
            "provider": self.provider,
            "decision": "approved" if self.approved else "rejected",
            "labels": [
                {"name": label.name, "confidence": round(label.confidence, 1)}
                for label in self.blocking
            ],
            "modelVersion": self.model_version,
        }


class ModerationUnavailableError(Exception):
    """The moderation service couldn't give a verdict (processing retries later)."""


class ModerationProvider(Protocol):
    async def check(self, image: bytes) -> ModerationVerdict: ...


class RekognitionModerationProvider:
    name = "aws_rekognition"

    def __init__(self, settings: Settings, client: RekognitionClient | None = None) -> None:
        if not settings.media_moderation_region:
            raise ValueError("Rekognition moderation needs MEDIA_MODERATION_REGION")
        self.min_confidence = settings.media_moderation_min_confidence
        self.client: RekognitionClient = client or boto3.client(
            "rekognition",
            region_name=settings.media_moderation_region,
            config=Config(retries={"max_attempts": 3, "mode": "standard"}, read_timeout=20),
        )

    async def check(self, image: bytes) -> ModerationVerdict:
        def _detect() -> ModerationVerdict:
            response = self.client.detect_moderation_labels(
                Image={"Bytes": image}, MinConfidence=self.min_confidence
            )
            blocking = [
                ModerationLabel(name=label["Name"], confidence=float(label["Confidence"]))
                for label in response.get("ModerationLabels", [])
                if label.get("Name") in BLOCKED_LABELS or label.get("ParentName") in BLOCKED_LABELS
            ]
            return ModerationVerdict(
                approved=not blocking,
                provider=self.name,
                blocking=blocking,
                model_version=response.get("ModerationModelVersion"),
            )

        try:
            return await asyncio.to_thread(_detect)
        except (ClientError, BotoCoreError) as exc:
            log.error("moderation_failed", provider=self.name, error_type=type(exc).__name__)
            raise ModerationUnavailableError from exc


class LocalDevModerationProvider:
    """Local-only stand-in (see the module docstring). Config refuses it elsewhere."""

    name = "local_dev"

    def __init__(self, settings: Settings) -> None:
        if settings.app_env not in (AppEnv.LOCAL, AppEnv.TEST):
            raise ValueError("the local_dev moderation provider only runs in local and test")

    async def check(self, image: bytes) -> ModerationVerdict:
        return ModerationVerdict(approved=True, provider=self.name)


def build_moderation_provider(settings: Settings) -> ModerationProvider:
    if settings.media_moderation_provider == "aws_rekognition":
        return RekognitionModerationProvider(settings)
    return LocalDevModerationProvider(settings)
