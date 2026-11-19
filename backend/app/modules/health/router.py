"""Health endpoints.

* ``GET /health/live``: the process is up (never touches dependencies).
* ``GET /health/ready``: the database and Redis answer; the load balancer only
  sends traffic when this returns 200.
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from app.core.logging import get_logger

router = APIRouter(tags=["health"])
log = get_logger(__name__)

CheckState = Literal["ok", "unavailable"]


class LiveResponse(BaseModel):
    status: Literal["ok"]


class ReadyResponse(BaseModel):
    status: Literal["ready", "unavailable"]
    checks: dict[str, CheckState]


@router.get("/health/live", response_model=LiveResponse, summary="Process liveness")
async def live() -> LiveResponse:
    return LiveResponse(status="ok")


@router.get(
    "/health/ready",
    response_model=ReadyResponse,
    summary="Dependency readiness",
    responses={503: {"model": ReadyResponse, "description": "A dependency is unavailable"}},
)
async def ready(request: Request, response: Response) -> ReadyResponse:
    state = request.app.state
    checks: dict[str, CheckState] = {}

    try:
        await state.db.ping()
        checks["database"] = "ok"
    except Exception as exc:  # any failure means "not ready"
        log.warning("readiness_database_failed", error_type=type(exc).__name__)
        checks["database"] = "unavailable"

    try:
        await state.redis.ping()
        checks["redis"] = "ok"
    except Exception as exc:
        log.warning("readiness_redis_failed", error_type=type(exc).__name__)
        checks["redis"] = "unavailable"

    # The realtime listener: if it has stopped, this instance's open sockets
    # hear nothing, and only a restart brings it back.
    hub = getattr(state, "realtime", None)
    checks["realtime"] = "ok" if hub is None or hub.listening else "unavailable"

    if all(value == "ok" for value in checks.values()):
        return ReadyResponse(status="ready", checks=checks)
    response.status_code = 503
    return ReadyResponse(status="unavailable", checks=checks)
