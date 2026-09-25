"""Small, audited security primitives shared by modules.

* Random tokens come from ``secrets`` (CSPRNG).
* One-time codes and IP addresses are stored only as keyed HMACs (the key is
  ``AUTH_SECRET``), so a database dump reveals neither.
* Session tokens are stored as SHA-256 hashes (they are already 256-bit random,
  so no key is needed).
"""

from __future__ import annotations

import hashlib
import hmac
import secrets

OTP_LENGTH = 6


def new_token(num_bytes: int = 32) -> str:
    """URL-safe random token (session cookies, upload ids)."""
    return secrets.token_urlsafe(num_bytes)


def new_otp() -> str:
    """A uniformly random numeric code with leading zeros kept."""
    return f"{secrets.randbelow(10**OTP_LENGTH):0{OTP_LENGTH}d}"


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def keyed_hash(secret: str, *parts: str) -> str:
    """HMAC-SHA256 over the parts, joined by a separator that can't appear in them."""
    message = "\x1f".join(parts).encode("utf-8")
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def constant_time_equals(left: str, right: str) -> bool:
    return hmac.compare_digest(left.encode("utf-8"), right.encode("utf-8"))


def hash_ip(secret: str, ip: str | None) -> str | None:
    """Stable, non-reversible identifier for an IP address (rate limits, audit)."""
    if not ip:
        return None
    return keyed_hash(secret, "ip", ip)
