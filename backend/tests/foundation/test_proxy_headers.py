"""The client IP (used for rate limits and audit) must come from the load
balancer, not from a header the client wrote."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pytest
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

DOCKERFILE = Path(__file__).resolve().parents[2] / "Dockerfile"

LOAD_BALANCER = ("10.0.1.5", 43210)
# The client sent a fake X-Forwarded-For; the load balancer appended the real address.
SPOOFED_CHAIN = b"6.6.6.6, 203.0.113.9"


async def _client_seen_by_app(trusted: str) -> str:
    seen: dict[str, Any] = {}

    async def app(scope: dict[str, Any], receive: Any, send: Any) -> None:
        seen["client"] = scope["client"]

    middleware = ProxyHeadersMiddleware(app, trusted_hosts=trusted)  # type: ignore[arg-type]
    scope = {
        "type": "http",
        "scheme": "http",
        "client": LOAD_BALANCER,
        "headers": [(b"x-forwarded-for", SPOOFED_CHAIN)],
    }
    await middleware(scope, None, None)  # type: ignore[arg-type]
    return str(seen["client"][0])


async def test_trusting_the_vpc_yields_the_real_client() -> None:
    assert await _client_seen_by_app("10.0.0.0/16") == "203.0.113.9"


async def test_trusting_everyone_would_let_clients_pick_their_ip() -> None:
    # Why "*" is never used: the client-controlled entry wins.
    assert await _client_seen_by_app("*") == "6.6.6.6"


@pytest.mark.parametrize("line", DOCKERFILE.read_text(encoding="utf-8").splitlines())
def test_image_never_trusts_every_proxy(line: str) -> None:
    assert not re.search(r"forwarded-allow-ips\"?,?\s*\"\*\"", line), line
    assert not re.search(r"FORWARDED_ALLOW_IPS=\*", line), line
