"""/v1/verification/liveness: start a check, then send its photos for the server's decision."""

from __future__ import annotations

import base64
import binascii
import math
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import FileResponse

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import PROBLEM_RESPONSES, AppError
from app.core.origin import require_trusted_origin
from app.db.enums import LivenessProvider, LivenessStatus
from app.modules.auth.deps import IpHashDep, RateLimiterDep
from app.modules.colleges.deps import CurrentMemberDep
from app.modules.verification.faces import MODEL_PATH
from app.modules.verification.providers import LivenessChecker
from app.modules.verification.schemas import (
    LivenessResultRequest,
    LivenessResultResponse,
    LivenessSessionResponse,
    Move,
)
from app.modules.verification.service import decide, start_check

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


def get_liveness_checker(request: Request) -> LivenessChecker:
    checker: LivenessChecker = request.app.state.liveness_checker
    return checker


LivenessCheckerDep = Annotated[LivenessChecker, Depends(get_liveness_checker)]


def _photos(body: LivenessResultRequest | None) -> list[bytes]:
    if body is None:
        return []
    try:
        return [base64.b64decode(photo, validate=True) for photo in body.photos]
    except (binascii.Error, ValueError) as exc:
        raise AppError(422, "invalid_photo", "A photo from the check couldn't be read.") from exc


@router.get(
    "/face-model",
    response_class=FileResponse,
    summary="The face model the phone guides the check with (the server judges with it too)",
)
async def face_model() -> FileResponse:
    return FileResponse(
        MODEL_PATH,
        media_type="application/octet-stream",
        headers={"Cache-Control": "public, max-age=604800"},
    )


@router.post(
    "/sessions",
    status_code=status.HTTP_201_CREATED,
    response_model=LivenessSessionResponse,
    summary="Start a human check (verified college members who aren't verified yet)",
)
async def create_session(
    member: CurrentMemberDep,
    db: SessionDep,
    settings: SettingsDep,
    checker: LivenessCheckerDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
) -> LivenessSessionResponse:
    session = await start_check(db, member.user.id, checker, limiter, settings, ip_hash)
    now = datetime.now(UTC)
    provider: Literal["face_challenge", "local_dev"] = (
        "local_dev" if session.provider is LivenessProvider.LOCAL_DEV else "face_challenge"
    )
    return LivenessSessionResponse(
        id=session.id,
        provider=provider,
        challenges=cast(list[Move], session.challenges),
        expires_at=session.expires_at,
        expires_in_seconds=max(0, math.ceil((session.expires_at - now).total_seconds())),
    )


@router.post(
    "/sessions/{session_id}/result",
    response_model=LivenessResultResponse,
    summary="Send the check's photos; the server judges them, records its decision and drops them",
)
async def session_result(
    session_id: uuid.UUID,
    member: CurrentMemberDep,
    db: SessionDep,
    checker: LivenessCheckerDep,
    limiter: RateLimiterDep,
    ip_hash: IpHashDep,
    request: Request,
    body: LivenessResultRequest | None = None,
) -> LivenessResultResponse:
    photos = _photos(body)
    decision = await decide(
        db,
        member.user.id,
        session_id,
        photos,
        checker,
        limiter,
        ip_hash,
        faces=request.app.state.face_matcher,
        cipher=request.app.state.field_cipher,
    )
    return LivenessResultResponse(
        status=_OUTCOME[decision.status],
        reason=decision.reason,
        human_verified=decision.human_verified,
    )
