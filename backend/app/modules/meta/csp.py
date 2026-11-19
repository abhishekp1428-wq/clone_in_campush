"""Where browsers report Content-Security-Policy violations (SEC-038).

The policy ships Report-Only until a real sign-up and a real payment have run
under it (deploy/Caddyfile). Report-Only with nowhere to report to blocks
nothing and tells nobody anything, so this is the somewhere: each violation is
logged as one line, and a week of those lines is what says the policy is safe
to enforce.

Only what is needed to fix the policy is kept: the directive, the kind of thing
blocked (its origin, or a keyword such as ``inline``), and the page's path.
Never a full URL, whose query could carry anything, and never the sample of
script text a browser may include.
"""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import urlsplit

from fastapi import APIRouter, Request, Response, status

from app.core.errors import AppError
from app.core.logging import get_logger
from app.core.rate_limit import Limit
from app.modules.auth.deps import IpHashDep, RateLimiterDep

log = get_logger("app.csp")

router = APIRouter(tags=["meta"], include_in_schema=False)

#: A page with a broken policy can report on every element; this is plenty to
#: learn from, and not a way to fill the logs.
REPORTS_PER_MINUTE = Limit("csp_report", 30, 60)
MAX_REPORT_BYTES = 16 * 1024
_KEYWORDS = frozenset({"inline", "eval", "wasm-eval", "trusted-types-policy", "data", "blob"})


def _origin(value: object) -> str:
    """A URL reduced to its origin; a CSP keyword kept as it is."""
    text = str(value or "")
    if text in _KEYWORDS or not text:
        return text or "unknown"
    parts = urlsplit(text)
    if parts.scheme and parts.netloc:
        return f"{parts.scheme}://{parts.netloc}"
    return parts.scheme or "unknown"


def _path(value: object) -> str:
    return urlsplit(str(value or "")).path[:200] or "/"


def _violations(payload: Any) -> list[dict[str, str]]:
    """Both report formats: the old ``{"csp-report": {...}}`` and the
    Reporting API's list of ``{"type": "csp-violation", "body": {...}}``."""
    bodies: list[dict[str, Any]] = []
    if isinstance(payload, dict) and isinstance(payload.get("csp-report"), dict):
        bodies.append(payload["csp-report"])
    elif isinstance(payload, list):
        bodies.extend(
            item["body"]
            for item in payload[:20]
            if isinstance(item, dict)
            and item.get("type") == "csp-violation"
            and isinstance(item.get("body"), dict)
        )
    return [
        {
            "directive": str(
                body.get("effective-directive")
                or body.get("effectiveDirective")
                or body.get("violated-directive")
                or "unknown"
            )[:60],
            "blocked": _origin(body.get("blocked-uri") or body.get("blockedURL"))[:200],
            "page": _path(body.get("document-uri") or body.get("documentURL")),
            "disposition": str(body.get("disposition") or "report")[:10],
        }
        for body in bodies
    ]


@router.post("/csp-reports", status_code=status.HTTP_204_NO_CONTENT)
async def csp_report(request: Request, limiter: RateLimiterDep, ip_hash: IpHashDep) -> Response:
    """Always 204: a browser does nothing with the answer, and an error here
    would only be noise in someone's console."""
    if ip_hash:
        try:
            await limiter.hit(REPORTS_PER_MINUTE, ip_hash, fail_open=True)
        except AppError:
            # Over the limit: dropped, quietly.
            return Response(status_code=status.HTTP_204_NO_CONTENT)
    body = await request.body()
    if len(body) <= MAX_REPORT_BYTES:
        try:
            payload = json.loads(body)
        except ValueError:
            payload = None
        for violation in _violations(payload):
            log.warning("csp_violation", **violation)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
