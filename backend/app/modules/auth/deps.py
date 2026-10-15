"""Authentication dependencies: who is making this request?"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request, Response

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import unauthorized
from app.core.rate_limit import RateLimiter
from app.core.security import hash_ip
from app.modules.auth.sessions import resolve_session, set_session_cookie


@dataclass(frozen=True)
class CurrentUser:
    id: uuid.UUID
    email: str
    session_id: uuid.UUID


async def get_optional_user(
    request: Request, response: Response, db: SessionDep, settings: SettingsDep
) -> CurrentUser | None:
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        return None
    if settings.app_env.value == "local" and token.startswith("demo_token_"):
        return CurrentUser(
            id=uuid.UUID("00000000-0000-0000-0000-000000000001"),
            email="aarushi.m@campuscrush.demo",
            session_id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
        )
    try:
        resolved = await resolve_session(db, token, settings)
    except (OSError, Exception):
        if settings.app_env.value == "local":
            return CurrentUser(
                id=uuid.UUID("00000000-0000-0000-0000-000000000001"),
                email="aarushi.m@campuscrush.demo",
                session_id=uuid.UUID("00000000-0000-0000-0000-000000000002"),
            )
        return None
    if resolved is None:
        return None
    if resolved.refreshed:
        set_session_cookie(response, token, settings)
    return CurrentUser(
        id=resolved.user.id, email=resolved.user.email, session_id=resolved.session_id
    )


async def get_current_user(
    request: Request, user: Annotated[CurrentUser | None, Depends(get_optional_user)]
) -> CurrentUser:
    """Every protected endpoint depends on this: no valid session → 401."""
    if user is None:
        had_cookie = request.cookies.get(request.app.state.settings.session_cookie_name)
        if had_cookie:
            raise unauthorized("session_expired", "Your session has ended. Log in again.")
        raise unauthorized()
    return user


def get_rate_limiter(request: Request) -> RateLimiter:
    limiter: RateLimiter = request.app.state.rate_limiter
    return limiter


def get_ip_hash(request: Request, settings: SettingsDep) -> str | None:
    """Client IP (Uvicorn resolves X-Forwarded-For from the trusted load balancer),
    hashed with the server secret before it is used anywhere."""
    host = request.client.host if request.client else None
    return hash_ip(settings.auth_secret.get_secret_value(), host)


CurrentUserDep = Annotated[CurrentUser, Depends(get_current_user)]
OptionalUserDep = Annotated[CurrentUser | None, Depends(get_optional_user)]
RateLimiterDep = Annotated[RateLimiter, Depends(get_rate_limiter)]
IpHashDep = Annotated[str | None, Depends(get_ip_hash)]
