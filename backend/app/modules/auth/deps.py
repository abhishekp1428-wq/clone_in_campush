"""Authentication dependencies: who is making this request?"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, Request, Response

from app.core.deps import SessionDep, SettingsDep
from app.core.errors import unauthorized
from app.core.rate_limit import Limit, RateLimiter
from app.core.security import hash_ip
from app.modules.auth.sessions import refresh_session, resolve_session, set_session_cookie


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
    # Only a session the server issued and can still resolve identifies anyone.
    # A cookie whose *prefix* grants identity is a forgeable credential, and a
    # swallowed lookup error silently turns a broken database into a signed-in
    # user.
    resolved = await resolve_session(db, token, settings)
    if resolved is None:
        return None
    if resolved.due_refresh:
        # In a transaction of its own: a dependency committing the request's
        # session would commit whatever else had been written to it. The
        # request's connection goes back to the pool first: requests that each
        # hold one while they wait for another lock the pool up when as many
        # arrive at once as it has connections. ``db`` takes one again at its
        # next query.
        await db.close()
        await refresh_session(request.app.state.db, resolved, settings)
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


def per_account(limit: Limit, *, fail_open: bool = False) -> Any:
    """A route dependency: ``limit`` per signed-in account (SEC-037).

    For reads that cost the server something, so one script with one valid
    account can't occupy the API for everyone else.
    """

    async def check(user: CurrentUserDep, limiter: RateLimiterDep) -> None:
        await limiter.hit(limit, str(user.id), fail_open=fail_open)

    return Depends(check)
