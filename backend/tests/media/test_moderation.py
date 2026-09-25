"""The Amazon Rekognition moderation adapter, against botocore's Stubber
(Rekognition has no sandbox), and the local stand-in's limits."""

from __future__ import annotations

from typing import Any

import boto3
import pytest
from botocore.stub import Stubber

from app.core.config import Settings
from app.modules.media.moderation import (
    BLOCKED_LABELS,
    LocalDevModerationProvider,
    ModerationUnavailableError,
    RekognitionModerationProvider,
    build_moderation_provider,
)
from tests.conftest import deployed_overrides, make_settings

REGION = "ap-south-1"
IMAGE = b"\xff\xd8\xff" + b"\x00" * 64
_FAKE_KEYS: dict[str, Any] = {
    "region_name": REGION,
    "aws_access_key_id": "testing",
    "aws_secret_access_key": "testing",
}


def _settings(**overrides: Any) -> Settings:
    return make_settings(
        media_moderation_provider="aws_rekognition", media_moderation_region=REGION, **overrides
    )


def _provider(**overrides: Any) -> tuple[RekognitionModerationProvider, Stubber]:
    client = boto3.client("rekognition", **_FAKE_KEYS)
    return RekognitionModerationProvider(_settings(**overrides), client=client), Stubber(client)


def _label(name: str, parent: str = "", confidence: float = 95.0, level: int = 1) -> dict[str, Any]:
    return {"Name": name, "ParentName": parent, "Confidence": confidence, "TaxonomyLevel": level}


async def test_the_photo_bytes_and_threshold_are_sent() -> None:
    provider, stub = _provider(media_moderation_min_confidence=85.0)
    stub.add_response(
        "detect_moderation_labels",
        {"ModerationLabels": [], "ModerationModelVersion": "7.0"},
        {"Image": {"Bytes": IMAGE}, "MinConfidence": 85.0},
    )
    with stub:
        verdict = await provider.check(IMAGE)
    stub.assert_no_pending_responses()
    assert verdict.approved
    assert verdict.record() == {
        "provider": "aws_rekognition",
        "decision": "approved",
        "labels": [],
        "modelVersion": "7.0",
    }


@pytest.mark.parametrize(
    "labels",
    [
        [_label("Explicit"), _label("Explicit Nudity", "Explicit", level=2)],  # taxonomy v7
        [_label("Explicit Nudity"), _label("Graphic Male Nudity", "Explicit Nudity", level=2)],
        [_label("Exposed Female Breast", "Partially Exposed Female Breast", level=3)],
        [_label("Violence"), _label("Weapons", "Violence", level=2)],
        [_label("Hate Symbols"), _label("Nazi Party", "Hate Symbols", level=2)],
        [_label("Visually Disturbing")],
    ],
)
async def test_blocked_content_is_refused(labels: list[dict[str, Any]]) -> None:
    provider, stub = _provider()
    stub.add_response("detect_moderation_labels", {"ModerationLabels": labels})
    with stub:
        verdict = await provider.check(IMAGE)
    assert not verdict.approved
    assert verdict.blocking
    assert {blocked.name for blocked in verdict.blocking} <= {label["Name"] for label in labels}
    assert verdict.record()["decision"] == "rejected"


def test_the_policy_covers_both_taxonomies() -> None:
    assert {"Explicit", "Explicit Nudity"} <= BLOCKED_LABELS  # version 7 and version 6
    assert "Swimwear or Underwear" not in BLOCKED_LABELS
    assert "Suggestive" not in BLOCKED_LABELS


@pytest.mark.parametrize(
    "labels",
    [
        [_label("Swimwear or Underwear"), _label("Female Swimwear or Underwear", level=2)],
        [_label("Suggestive"), _label("Barechested Male", "Suggestive", level=2)],
        [_label("Alcohol"), _label("Drinking", "Alcohol", level=2)],
        [_label("Non-Explicit Nudity of Intimate parts and Kissing")],
        [
            _label(
                "Kissing on the Lips", "Non-Explicit Nudity of Intimate parts and Kissing", level=2
            )
        ],
        [_label("Drugs & Tobacco"), _label("Smoking", "Drugs & Tobacco", level=2)],
    ],
)
async def test_ordinary_photos_are_allowed(labels: list[dict[str, Any]]) -> None:
    provider, stub = _provider()
    stub.add_response("detect_moderation_labels", {"ModerationLabels": labels})
    with stub:
        assert (await provider.check(IMAGE)).approved


@pytest.mark.parametrize(
    "error", ["ThrottlingException", "InternalServerError", "AccessDeniedException"]
)
async def test_service_problems_mean_try_later(error: str) -> None:
    provider, stub = _provider()
    stub.add_client_error("detect_moderation_labels", service_error_code=error)
    with stub, pytest.raises(ModerationUnavailableError):
        await provider.check(IMAGE)


@pytest.mark.parametrize("env", ["development", "staging", "production"])
def test_the_local_stand_in_is_refused_outside_local_and_test(env: str) -> None:
    overrides = deployed_overrides(env) if env != "development" else {"app_env": env}
    overrides["media_moderation_provider"] = "local_dev"
    if env == "development":
        overrides.update(
            liveness_provider="aws_rekognition",
            liveness_region=REGION,
            liveness_client_role_arn=deployed_overrides()["liveness_client_role_arn"],
        )
    with pytest.raises(ValueError, match="MEDIA_MODERATION_PROVIDER=local_dev"):
        make_settings(**overrides)


def test_the_local_stand_in_checks_its_environment_too() -> None:
    settings = make_settings(**deployed_overrides("production"))
    with pytest.raises(ValueError, match="only runs in local and test"):
        LocalDevModerationProvider(settings)


def test_providers_by_environment() -> None:
    assert isinstance(build_moderation_provider(make_settings()), LocalDevModerationProvider)
    deployed = build_moderation_provider(make_settings(**deployed_overrides("production")))
    assert isinstance(deployed, RekognitionModerationProvider)


def test_rekognition_needs_a_region() -> None:
    with pytest.raises(ValueError, match="MEDIA_MODERATION_REGION"):
        make_settings(media_moderation_provider="aws_rekognition")
