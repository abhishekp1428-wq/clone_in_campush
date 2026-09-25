"""Liveness providers.

**Amazon Rekognition Face Liveness** (staging, production, development):

1. The API creates a session (``CreateFaceLivenessSession``) with no S3 output
   and no audit images: nothing biometric is kept.
2. The API assumes ``LIVENESS_CLIENT_ROLE_ARN`` with a session policy that
   allows only ``rekognition:StartFaceLivenessSession``, for 15 minutes, and
   gives those credentials to the student's browser.
3. The browser runs AWS's ``FaceLivenessDetector``, which streams the video
   straight to Rekognition. The API never sees the video.
4. The API reads the verdict itself (``GetFaceLivenessSessionResults``). The
   reference image in that response is discarded unread.

**Local development** (``local_dev``, refused outside local and test by config):
a stand-in with the same shape that reports every session as passed, so the
sign-up flow can be developed and tested end to end without AWS. It is not a
security check and never runs in a deployed environment.
"""

from __future__ import annotations

import asyncio
import json
import uuid
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Protocol

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import Settings
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.db.enums import LivenessProvider

if TYPE_CHECKING:
    from mypy_boto3_rekognition import RekognitionClient
    from mypy_boto3_sts import STSClient

log = get_logger(__name__)

CLIENT_CREDENTIALS_SECONDS = 900  # the STS minimum; the provider session itself lasts 3 minutes
CLIENT_POLICY = json.dumps(
    {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": "rekognition:StartFaceLivenessSession",
                "Resource": "*",
            }
        ],
    }
)
LOCAL_DEV_CONFIDENCE = 99.0


class ProviderStatus(StrEnum):
    CREATED = "CREATED"
    IN_PROGRESS = "IN_PROGRESS"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"


@dataclass(frozen=True)
class ClientCredentials:
    """Temporary AWS credentials for the browser (never logged or stored)."""

    access_key_id: str
    secret_access_key: str
    session_token: str
    expiration: datetime


@dataclass(frozen=True)
class ProviderSession:
    session_id: str
    region: str | None
    credentials: ClientCredentials | None


@dataclass(frozen=True)
class ProviderResult:
    status: ProviderStatus
    confidence: float | None


class LivenessProviderError(Exception):
    """The provider couldn't be reached or refused the request."""


class LivenessProviderClient(Protocol):
    kind: LivenessProvider

    async def create_session(self, user_id: uuid.UUID) -> ProviderSession: ...

    async def get_result(self, session_id: str) -> ProviderResult: ...


class RekognitionLivenessProvider:
    kind = LivenessProvider.AWS_REKOGNITION

    def __init__(
        self,
        settings: Settings,
        rekognition: RekognitionClient | None = None,
        sts: STSClient | None = None,
    ) -> None:
        if not settings.liveness_region or not settings.liveness_client_role_arn:
            raise ValueError(
                "Rekognition liveness needs LIVENESS_REGION and LIVENESS_CLIENT_ROLE_ARN"
            )
        self.region = settings.liveness_region
        self.role_arn = settings.liveness_client_role_arn
        self.rekognition: RekognitionClient = rekognition or boto3.client(
            "rekognition", region_name=self.region
        )
        self.sts: STSClient = sts or boto3.client("sts", region_name=self.region)

    async def create_session(self, user_id: uuid.UUID) -> ProviderSession:
        def _create() -> ProviderSession:
            created = self.rekognition.create_face_liveness_session(
                ClientRequestToken=str(uuid7()),
                Settings={"AuditImagesLimit": 0},
            )
            assumed = self.sts.assume_role(
                RoleArn=self.role_arn,
                RoleSessionName=f"liveness-{user_id.hex}",
                DurationSeconds=CLIENT_CREDENTIALS_SECONDS,
                Policy=CLIENT_POLICY,
            )
            credentials = assumed["Credentials"]
            return ProviderSession(
                session_id=created["SessionId"],
                region=self.region,
                credentials=ClientCredentials(
                    access_key_id=credentials["AccessKeyId"],
                    secret_access_key=credentials["SecretAccessKey"],
                    session_token=credentials["SessionToken"],
                    expiration=credentials["Expiration"],
                ),
            )

        try:
            return await asyncio.to_thread(_create)
        except (ClientError, BotoCoreError) as exc:
            log.error(
                "liveness_create_failed", provider=self.kind.value, error_type=type(exc).__name__
            )
            raise LivenessProviderError from exc

    async def get_result(self, session_id: str) -> ProviderResult:
        def _get() -> ProviderResult:
            response = self.rekognition.get_face_liveness_session_results(SessionId=session_id)
            # The response may carry a reference image; it is deliberately not used.
            confidence = response.get("Confidence")
            return ProviderResult(
                status=ProviderStatus(response["Status"]),
                confidence=float(confidence) if confidence is not None else None,
            )

        try:
            return await asyncio.to_thread(_get)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "SessionNotFoundException":
                return ProviderResult(status=ProviderStatus.EXPIRED, confidence=None)
            log.error(
                "liveness_result_failed", provider=self.kind.value, error_type=type(exc).__name__
            )
            raise LivenessProviderError from exc
        except BotoCoreError as exc:
            log.error(
                "liveness_result_failed", provider=self.kind.value, error_type=type(exc).__name__
            )
            raise LivenessProviderError from exc


class LocalDevLivenessProvider:
    """Local-only stand-in (see the module docstring). Config refuses it elsewhere."""

    kind = LivenessProvider.LOCAL_DEV

    def __init__(self, settings: Settings) -> None:
        if settings.app_env.value not in ("local", "test"):
            raise ValueError("the local_dev liveness provider only runs in local and test")

    async def create_session(self, user_id: uuid.UUID) -> ProviderSession:
        return ProviderSession(session_id=f"local-{uuid.uuid4()}", region=None, credentials=None)

    async def get_result(self, session_id: str) -> ProviderResult:
        return ProviderResult(status=ProviderStatus.SUCCEEDED, confidence=LOCAL_DEV_CONFIDENCE)


def build_liveness_provider(settings: Settings) -> LivenessProviderClient:
    if settings.liveness_provider == "aws_rekognition":
        return RekognitionLivenessProvider(settings)
    return LocalDevLivenessProvider(settings)
