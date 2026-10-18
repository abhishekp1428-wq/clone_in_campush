"""Time-based one-time passwords for admin sign-in (RFC 6238).

The admin console is the one place where a single account can suspend students,
read held content and grant paid plans, so a password-equivalent alone is not
enough: sign-in needs a second factor from the operator's authenticator app.

This is implemented on the standard library (``hmac``, ``hashlib``,
``base64``), which is all RFC 6238 needs, rather than adding a dependency for
roughly thirty lines of arithmetic.

Secrets are base32 without padding, the encoding every authenticator app
expects in an ``otpauth://`` URI.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
from urllib.parse import quote

# RFC 6238's defaults, and what Google Authenticator, 1Password, Aegis and
# Authy all assume when a URI leaves them out.
DIGITS = 6
PERIOD_SECONDS = 30
ALGORITHM = "SHA1"

# A code is accepted one step either side of now, which covers an operator's
# clock drifting and the code being typed just as it rolls over. Widening this
# lengthens the window an observed code stays usable in.
STEP_TOLERANCE = 1

# 20 bytes is the SHA-1 block size RFC 4226 recommends for the shared secret.
SECRET_BYTES = 20


def generate_secret() -> str:
    """A new base32 secret to enrol in an authenticator app."""
    return base64.b32encode(secrets.token_bytes(SECRET_BYTES)).decode("ascii").rstrip("=")


def _decode(secret: str) -> bytes:
    # Authenticator apps show secrets in groups and lower case; accept both, and
    # restore the padding base64 requires.
    cleaned = secret.strip().replace(" ", "").upper()
    padding = "=" * (-len(cleaned) % 8)
    return base64.b32decode(cleaned + padding, casefold=True)


def code_at(secret: str, step: int) -> str:
    """The code for a counter value, per RFC 4226's truncation."""
    digest = hmac.new(_decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    (truncated,) = struct.unpack(">I", digest[offset : offset + 4])
    return str((truncated & 0x7FFFFFFF) % (10**DIGITS)).zfill(DIGITS)


def current_step(now: float) -> int:
    return int(now // PERIOD_SECONDS)


def verify(secret: str, code: str, now: float, *, after_step: int | None = None) -> int | None:
    """The step `code` belongs to, or ``None`` if it is not a valid code now.

    ``after_step`` refuses a code from a step already used, so observing one
    code does not allow a second sign-in inside the same window. The caller
    stores the returned step.
    """
    candidate = code.strip().replace(" ", "")
    if len(candidate) != DIGITS or not candidate.isdigit():
        return None
    try:
        _decode(secret)
    except (ValueError, TypeError):
        return None

    centre = current_step(now)
    for step in range(centre - STEP_TOLERANCE, centre + STEP_TOLERANCE + 1):
        if step < 0:
            continue
        if after_step is not None and step <= after_step:
            continue
        # Constant-time: a timing difference would leak how much of a guessed
        # code was right.
        if hmac.compare_digest(code_at(secret, step), candidate):
            return step
    return None


def provisioning_uri(secret: str, email: str, issuer: str = "Campus Crush Admin") -> str:
    """The ``otpauth://`` URI an authenticator app enrols from.

    Printed once, when the account is created: the secret is never shown again.
    """
    label = quote(f"{issuer}:{email}", safe="")
    return (
        f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer, safe='')}"
        f"&algorithm={ALGORITHM}&digits={DIGITS}&period={PERIOD_SECONDS}"
    )
