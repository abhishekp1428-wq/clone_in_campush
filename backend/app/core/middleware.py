"""ASGI middleware: request context, error boundary, security headers, body limits.

These are plain ASGI middlewares (not ``BaseHTTPMiddleware``) so they add no
per-request task overhead and never buffer streaming bodies.
"""

from __future__ import annotations

import time
from collections.abc import Iterable

import structlog
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import internal_error_response, problem_response
from app.core.logging import get_logger
from app.core.request_context import (
    REQUEST_ID_HEADER,
    reset_request_id,
    sanitize_request_id,
    set_request_id,
)

log = get_logger("app.http")
UNMATCHED_PATH = "<unmatched>"


def route_path(scope: Scope) -> str:
    """The request's path with each path parameter's value replaced by its name
    (``/v1/duos/{duo_id}``): a log line says which endpoint, never whose record.

    Read after routing (the router fills ``route`` and ``path_params``). A path
    no route matched is logged as ``UNMATCHED_PATH``: a mistyped or probing URL
    can carry a handle or an id, and the status already says it was a 404.
    """
    if scope.get("route") is None:
        return UNMATCHED_PATH
    path = str(scope.get("path", ""))
    params = {str(value): name for name, value in (scope.get("path_params") or {}).items()}
    params.pop("", None)
    if not params:
        return path
    templated = "/".join(
        f"{{{params[part]}}}" if part in params else part for part in path.split("/")
    )
    for value, name in params.items():
        if "/" in value:  # a {name:path} parameter spans segments
            templated = templated.replace(value, f"{{{name}}}")
    return templated


class RequestContextMiddleware:
    """Assigns a request id, logs one access line per request and is the last
    line of defence for unexpected exceptions (a 500 problem, never a stack trace)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        request_id = sanitize_request_id(headers.get(REQUEST_ID_HEADER))
        token = set_request_id(request_id)
        structlog.contextvars.bind_contextvars(request_id=request_id)
        started = time.perf_counter()
        state = {"status": 500, "started": False}

        async def send_with_request_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                state["status"] = message["status"]
                state["started"] = True
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        except Exception:
            # The type, the route and frames; never the message (core.logging).
            log.exception("unhandled_exception", method=scope.get("method"), path=route_path(scope))
            if not state["started"]:
                response = internal_error_response()
                response.headers[REQUEST_ID_HEADER] = request_id
                await response(scope, receive, send_with_request_id)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            status = int(state["status"])
            # The route only: no query string, and no ids from the path.
            log.info(
                "http_request",
                method=scope.get("method"),
                path=route_path(scope),
                status=status,
                duration_ms=duration_ms,
            )
            structlog.contextvars.unbind_contextvars("request_id")
            reset_request_id(token)


class SecurityHeadersMiddleware:
    """Baseline security headers for every API response."""

    def __init__(self, app: ASGIApp, *, hsts: bool, docs_paths: Iterable[str]) -> None:
        self.app = app
        self.hsts = hsts
        self.docs_paths = tuple(docs_paths)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = str(scope.get("path", ""))
        is_docs = bool(self.docs_paths) and path.startswith(self.docs_paths)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "no-referrer")
                headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
                headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
                if not is_docs:
                    # JSON API responses never need to load anything.
                    headers.setdefault(
                        "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
                    )
                    headers.setdefault("Cache-Control", "no-store")
                if self.hsts:
                    headers.setdefault(
                        "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)


class NulGuardMiddleware:
    """Refuses a NUL in the path or the query string with 400.

    PostgreSQL can't hold one in text, so ``/v1/profiles/a%00b`` reached the
    database as a username and answered 500 (INPUT-001). No URL this API
    serves has a reason to carry one. Bodies are checked by ``ApiModel``.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket"):
            path = str(scope.get("path", ""))
            query = bytes(scope.get("query_string", b"")).lower()
            if "\x00" in path or b"%00" in query or b"\x00" in query:
                if scope["type"] == "websocket":
                    await send({"type": "websocket.close", "code": 1008})
                    return
                response = problem_response(400, "malformed_request", "The request is not valid.")
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


class BodySizeLimitMiddleware:
    """Rejects request bodies above the configured size with 413, including chunked uploads.
    (Photos never pass through the API: they go straight to object storage.)"""

    def __init__(self, app: ASGIApp, *, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        declared = Headers(scope=scope).get("content-length")
        if declared is not None and declared.isdigit() and int(declared) > self.max_bytes:
            await self._reject(scope, receive, send)
            return

        received = 0
        too_large = False
        rejected = False

        async def limited_receive() -> Message:
            nonlocal received, too_large
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    too_large = True
                    raise _BodyTooLargeError
            return message

        async def guarded_send(message: Message) -> None:
            # Once the body was found too large, whatever the app tries to answer
            # (frameworks turn the read error into their own 400) is replaced by 413.
            nonlocal rejected
            if too_large:
                if not rejected:
                    rejected = True
                    await self._reject(scope, receive, send)
                return
            await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except _BodyTooLargeError:
            if not rejected:
                rejected = True
                await self._reject(scope, receive, send)
        except Exception:
            if too_large:
                if not rejected:
                    await self._reject(scope, receive, send)
                return
            raise

    async def _reject(self, scope: Scope, receive: Receive, send: Send) -> None:
        response = problem_response(413, "payload_too_large", "The request body is too large.")
        await response(scope, receive, send)


class _BodyTooLargeError(Exception):
    pass
