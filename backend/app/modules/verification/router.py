"""/v1/verification/liveness: start a check, then ask the server for its decision."""

from __future__ import annotations

import math
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, status

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES
from app.core.origin import require_trusted_origin
from app.db.enums import LivenessProvider, LivenessStatus
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.colleges.deps import CurrentMemberDep
from app.modules.verification.providers import LivenessProviderClient
from app.modules.verification.schemas import (
    LivenessCredentials,
    LivenessResultResponse,
    LivenessSessionResponse,
)
from app.modules.verification.service import decide, start_check

_PROVIDER: dict[LivenessProvider, Literal["aws_rekognition", "local_dev"]] = {
    LivenessProvider.AWS_REKOGNITION: "aws_rekognition",
    LivenessProvider.LOCAL_DEV: "local_dev",
}
_OUTCOME: dict[LivenessStatus, Literal["succeeded", "failed", "expired"]] = {
    LivenessStatus.SUCCEEDED: "succeeded",
    LivenessStatus.FAILED: "failed",
    LivenessStatus.EXPIRED: "expired",
}

router = APIRouter(
    prefix="/verification/liveness",
    tags=["verification"],
    dependencies=[Depends(require_trusted_origin)],
    responses=PROBLEM_RESPONSES,
)


def get_liveness_provider(request: Request) -> LivenessProviderClient:
    provider: LivenessProviderClient = request.app.state.liveness_provider
    return provider


LivenessProviderDep = Annotated[LivenessProviderClient, Depends(get_liveness_provider)]


@router.post(
    "/sessions",
    status_code=status.HTTP_201_CREATED,
    response_model=LivenessSessionResponse,
    summary="Start a liveness check (verified college members who aren't verified yet)",
)
async def create_session(
    member: CurrentMemberDep,
    db: SessionDep,
    settings: SettingsDep,
    provider: LivenessProviderDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
) -> LivenessSessionResponse:
    started = await start_check(db, member.user.id, provider, limiter, settings, ip_hash)
    credentials = started.provider.credentials
    now = datetime.now(UTC)
    return LivenessSessionResponse(
        id=started.session.id,
        provider=_PROVIDER[started.session.provider],
        provider_session_id=started.session.provider_session_id,
        region=started.provider.region,
        credentials=LivenessCredentials(
            access_key_id=credentials.access_key_id,
            secret_access_key=credentials.secret_access_key,
            session_token=credentials.session_token,
            expiration=credentials.expiration,
        )
        if credentials
        else None,
        expires_at=started.session.expires_at,
        expires_in_seconds=max(0, math.ceil((started.session.expires_at - now).total_seconds())),
    )


@router.post(
    "/sessions/{session_id}/result",
    response_model=LivenessResultResponse,
    summary="The server's decision for a finished check (asks the provider itself)",
)
async def session_result(
    session_id: uuid.UUID,
    member: CurrentMemberDep,
    db: SessionDep,
    settings: SettingsDep,
    provider: LivenessProviderDep,
    ip_hash: IpHashDep,
) -> LivenessResultResponse:
    decision = await decide(db, member.user.id, session_id, provider, settings, ip_hash)
    return LivenessResultResponse(
        status=_OUTCOME[decision.status],
        reason=decision.reason,
        human_verified=decision.human_verified,
    )
