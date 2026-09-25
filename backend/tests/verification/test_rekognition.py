"""The Amazon Rekognition Face Liveness adapter, against botocore's Stubber.

Rekognition has no sandbox, so the requests the adapter makes (and how it reads
the answers) are checked against the real SDK's request validation.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import boto3
import pytest
from botocore.stub import ANY, Stubber

from app.core.config import Settings
from app.modules.verification.providers import (
    CLIENT_POLICY,
    LivenessProviderError,
    ProviderStatus,
    RekognitionLivenessProvider,
)
from tests.conftest import TEST_LIVENESS_ROLE_ARN, make_settings

REGION = "ap-south-1"
SESSION_ID = "3f1c2a7e-9b0d-4c1e-8f5a-2d6b7c8e9f01"


def _settings() -> Settings:
    return make_settings(
        liveness_provider="aws_rekognition",
        liveness_region=REGION,
        liveness_client_role_arn=TEST_LIVENESS_ROLE_ARN,
    )


# Stubbed clients never send anything; the keys only satisfy botocore.
_FAKE_KEYS: dict[str, Any] = {
    "region_name": REGION,
    "aws_access_key_id": "testing",
    "aws_secret_access_key": "testing",
}


def _provider() -> tuple[RekognitionLivenessProvider, Stubber, Stubber]:
    rekognition = boto3.client("rekognition", **_FAKE_KEYS)
    sts = boto3.client("sts", **_FAKE_KEYS)
    provider = RekognitionLivenessProvider(_settings(), rekognition=rekognition, sts=sts)
    return provider, Stubber(rekognition), Stubber(sts)


async def test_create_session_keeps_no_images_and_scopes_the_browser_credentials() -> None:
    provider, rekognition, sts = _provider()
    user_id = uuid.uuid4()
    expiration = datetime.now(UTC) + timedelta(minutes=15)
    rekognition.add_response(
        "create_face_liveness_session",
        {"SessionId": "3f1c2a7e-9b0d-4c1e-8f5a-2d6b7c8e9f01"},
        {"ClientRequestToken": ANY, "Settings": {"AuditImagesLimit": 0}},
    )
    sts.add_response(
        "assume_role",
        {
            "Credentials": {
                "AccessKeyId": "ASIATESTTESTTESTTEST",
                "SecretAccessKey": "test-secret-access-key-for-stubs-only-000",
                "SessionToken": "test-session-token",
                "Expiration": expiration,
            }
        },
        {
            "RoleArn": TEST_LIVENESS_ROLE_ARN,
            "RoleSessionName": f"liveness-{user_id.hex}",
            "DurationSeconds": 900,
            "Policy": CLIENT_POLICY,
        },
    )
    with rekognition, sts:
        session = await provider.create_session(user_id)
        rekognition.assert_no_pending_responses()
        sts.assert_no_pending_responses()

    assert session.session_id == "3f1c2a7e-9b0d-4c1e-8f5a-2d6b7c8e9f01"
    assert session.region == REGION
    assert session.credentials is not None
    assert session.credentials.access_key_id == "ASIATESTTESTTESTTEST"
    assert '"rekognition:StartFaceLivenessSession"' in CLIENT_POLICY
    assert "rekognition:*" not in CLIENT_POLICY


@pytest.mark.parametrize(
    ("status", "confidence"),
    [("SUCCEEDED", 93.4), ("FAILED", 12.0), ("IN_PROGRESS", None), ("EXPIRED", None)],
)
async def test_results_are_read_from_rekognition(status: str, confidence: float | None) -> None:
    provider, rekognition, _ = _provider()
    response: dict[str, Any] = {"SessionId": SESSION_ID, "Status": status}
    if confidence is not None:
        response["Confidence"] = confidence
        response["ReferenceImage"] = {"Bytes": b"\xff\xd8 not kept"}
    rekognition.add_response(
        "get_face_liveness_session_results", response, {"SessionId": SESSION_ID}
    )
    with rekognition:
        result = await provider.get_result(SESSION_ID)
    assert result.status is ProviderStatus(status)
    assert result.confidence == confidence


async def test_a_session_rekognition_no_longer_knows_is_expired() -> None:
    provider, rekognition, _ = _provider()
    rekognition.add_client_error(
        "get_face_liveness_session_results", "SessionNotFoundException", "gone"
    )
    with rekognition:
        result = await provider.get_result(SESSION_ID)
    assert result.status is ProviderStatus.EXPIRED


@pytest.mark.parametrize(
    "error", ["ThrottlingException", "InternalServerError", "AccessDeniedException"]
)
async def test_provider_errors_become_a_retryable_failure(error: str) -> None:
    provider, rekognition, _ = _provider()
    rekognition.add_client_error("get_face_liveness_session_results", error, "nope")
    with rekognition, pytest.raises(LivenessProviderError):
        await provider.get_result(SESSION_ID)


async def test_create_errors_become_a_retryable_failure() -> None:
    provider, rekognition, _ = _provider()
    rekognition.add_client_error("create_face_liveness_session", "ThrottlingException", "slow down")
    with rekognition, pytest.raises(LivenessProviderError):
        await provider.create_session(uuid.uuid4())
