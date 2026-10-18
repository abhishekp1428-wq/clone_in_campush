"""TOTP, against the RFC's own numbers.

The admin login tests generate codes with the same `code_at` the server
verifies with, so on their own they cannot prove the implementation is *TOTP* —
only that it is self-consistent. A wrong digest, period or truncation would
pass all of them and then reject every code a real authenticator app produced.

These vectors are RFC 6238 Appendix B (SHA-1), so matching them is what says
Google Authenticator, 1Password, Aegis and Authy will interoperate.
"""

from __future__ import annotations

import base64

import pytest

from app.modules.admin import totp

# RFC 6238 Appendix B's shared secret is the ASCII string "12345678901234567890";
# this API takes base32, which is what an otpauth:// URI carries.
RFC_SECRET = base64.b32encode(b"12345678901234567890").decode().rstrip("=")

# (unix time, the RFC's 8-digit TOTP). We issue 6 digits, which are the
# low-order 6 of the same truncated value.
RFC_VECTORS = [
    (59, "94287082"),
    (1111111109, "07081804"),
    (1111111111, "14050471"),
    (1234567890, "89005924"),
    (2000000000, "69279037"),
    (20000000000, "65353130"),
]


@pytest.mark.parametrize(("when", "expected"), RFC_VECTORS)
def test_matches_the_rfc_6238_sha1_vectors(when: int, expected: str) -> None:
    assert totp.code_at(RFC_SECRET, totp.current_step(when)) == expected[-6:]


def test_a_code_is_accepted_one_step_either_side_and_no_further() -> None:
    """The window covers a drifting clock and a code typed as it rolls over.
    Widening it would lengthen how long an observed code stays usable."""
    now = 1_700_000_000.0
    step = totp.current_step(now)

    assert totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step), now) == step
    assert totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step - 1), now) == step - 1
    assert totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step + 1), now) == step + 1
    assert totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step - 2), now) is None
    assert totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step + 2), now) is None


def test_a_spent_step_is_refused() -> None:
    """Replay protection: seeing an operator type a code must not leave it
    usable for the rest of its window."""
    now = 1_700_000_000.0
    step = totp.current_step(now)
    code = totp.code_at(RFC_SECRET, step)

    assert totp.verify(RFC_SECRET, code, now, after_step=step) is None
    # An older step is spent too.
    assert totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step - 1), now, after_step=step) is None
    # A later one is still available.
    assert (
        totp.verify(RFC_SECRET, totp.code_at(RFC_SECRET, step + 1), now, after_step=step)
        == step + 1
    )


@pytest.mark.parametrize("code", ["", "12345", "1234567", "abcdef", "12 34 56", "·····6"])
def test_anything_that_is_not_six_digits_is_refused(code: str) -> None:
    assert totp.verify(RFC_SECRET, code, 1_700_000_000.0) is None


def test_a_secret_that_is_not_base32_is_refused_rather_than_raising() -> None:
    """A corrupt stored secret must fail the sign-in, not 500 the endpoint."""
    assert totp.verify("not!base32!", "123456", 1_700_000_000.0) is None


def test_a_generated_secret_round_trips() -> None:
    secret = totp.generate_secret()
    # Base32 without padding, long enough for the 20 bytes RFC 4226 recommends.
    assert secret.isalnum()
    assert secret.isupper()
    assert len(secret) == 32
    now = 1_700_000_000.0
    assert totp.verify(secret, totp.code_at(secret, totp.current_step(now)), now) is not None


def test_spaces_and_lower_case_are_accepted_as_apps_display_them() -> None:
    """Authenticator apps show secrets in lower-case groups; a pasted one works."""
    now = 1_700_000_000.0
    code = totp.code_at(RFC_SECRET, totp.current_step(now))
    grouped = " ".join(RFC_SECRET.lower()[i : i + 4] for i in range(0, len(RFC_SECRET), 4))
    assert totp.verify(grouped, code, now) is not None


def test_the_provisioning_uri_carries_what_an_app_needs() -> None:
    uri = totp.provisioning_uri(RFC_SECRET, "ops@campuscrush.test")
    assert uri.startswith("otpauth://totp/")
    for part in (f"secret={RFC_SECRET}", "algorithm=SHA1", "digits=6", "period=30", "issuer="):
        assert part in uri
    # The label is escaped, so the address's @ cannot break the URI.
    assert "ops%40campuscrush.test" in uri
