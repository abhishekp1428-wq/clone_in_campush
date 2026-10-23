"""CSRF defence for cookie-authenticated, state-changing requests.

The session cookie is ``SameSite=Lax``, which already stops cross-site POSTs in
current browsers. As a second, browser-independent layer, every POST, PUT, PATCH
and DELETE under ``/v1`` must carry an ``Origin`` (or, failing that, a
``Referer``) that is one of the trusted origins (``CORS_ALLOWED_ORIGINS``, which
must include the app's own origin). Requests without either header are refused:
the only client of this API is the browser app, which always sends ``Origin``
on these methods.
"""

from __future__ import annotations

from urllib.parse import urlsplit

from fastapi import Request

from app.core.errors import forbidden

_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _origin_of(url: str) -> str | None:
    parts = urlsplit(url)
    if not parts.scheme or not parts.netloc:
        return None
    return f"{parts.scheme}://{parts.netloc}"


async def require_trusted_origin(request: Request) -> None:
    """FastAPI dependency; attach to every router with state-changing endpoints."""
    if request.method not in _UNSAFE_METHODS:
        return
    settings = request.app.state.settings
    trusted: list[str] = settings.cors_allowed_origins
    origin = request.headers.get("origin")
    if origin is None:
        referer = request.headers.get("referer")
        origin = _origin_of(referer) if referer else None
    if origin is None:
        raise forbidden("origin_missing", "This request must come from the Campus Crush app.")
    if settings.app_env.value == "local" and origin in (
        "http://localhost",
        "https://localhost",
        "http://localhost:5173",
        "http://127.0.0.1",
        "http://127.0.0.1:5173",
    ):
        return
    if origin not in trusted:
        raise forbidden("origin_not_allowed", "This request must come from the Campus Crush app.")
