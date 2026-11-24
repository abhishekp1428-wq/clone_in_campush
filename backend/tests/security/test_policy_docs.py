"""The policy as written down matches the policy as run, and no log call in the
app hands it a value it would throw away."""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

from app.core import logging as policy

REPO = Path(__file__).resolve().parents[3]
SECURITY_MD = REPO / "docs" / "04-operations" / "SECURITY.md"
APP = REPO / "backend" / "app"
CADDYFILE = REPO / "deploy" / "Caddyfile"


def _documented(name: str) -> list[str]:
    text = SECURITY_MD.read_text(encoding="utf-8")
    found = re.search(rf"<!-- policy:{name} -->\s*((?:`[^`]+`(?:,\s*)?)+)", text)
    assert found, f"SECURITY.md has no <!-- policy:{name} --> list"
    return re.findall(r"`([^`]+)`", found.group(1))


@pytest.mark.parametrize(
    ("name", "in_code"),
    [
        ("SECRET_KEY_PARTS", list(policy.SECRET_KEY_PARTS)),
        ("SECRET_KEYS", sorted(policy.SECRET_KEYS)),
        ("PERSONAL_WORDS", sorted(policy.PERSONAL_WORDS)),
        ("PERSONAL_KEYS", sorted(policy.PERSONAL_KEYS)),
        ("CHATTY_LIBRARIES", list(policy._CHATTY_LIBRARIES)),
    ],
)
def test_the_documented_lists_are_the_codes(name: str, in_code: list[str]) -> None:
    assert sorted(_documented(name)) == sorted(in_code)


# Masked on purpose: shown locally, where reading them is the point.
_MASKED_ON_PURPOSE = {("app/infra/email.py", "to"), ("app/infra/email.py", "subject")}
_LEVELS = {"debug", "info", "warning", "error", "critical", "exception", "msg", "log"}


def _log_keywords() -> list[tuple[str, int, str]]:
    found = []
    for path in sorted(APP.rglob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr in _LEVELS
                and isinstance(node.func.value, ast.Name)
                and node.func.value.id in {"log", "logger"}
            ):
                rel = path.relative_to(APP.parent).as_posix()
                found += [(rel, node.lineno, k.arg) for k in node.keywords if k.arg]
    return found


def test_no_log_call_passes_a_value_the_policy_throws_away() -> None:
    """``code=exc.code`` used to name why a paid order went unfulfilled; under
    the policy ``code`` is a sign-in code, so the reason read ``[REDACTED]``.
    Every keyword a log call passes must survive the strict policy."""
    assert _log_keywords(), "found no log calls: the scan is broken"
    lost = [
        f"{path}:{line} {key}="
        for path, line, key in _log_keywords()
        if key not in {"exc_info", "stack_info"}
        and (path, key) not in _MASKED_ON_PURPOSE
        and (policy._is_secret_key(key) or policy._is_personal_key(key))
    ]
    assert lost == []


def _block(text: str, opening: str) -> str:
    start = text.index(opening)
    depth = 0
    for index in range(start, len(text)):
        if text[index] == "{":
            depth += 1
        elif text[index] == "}":
            depth -= 1
            if depth == 0:
                return text[start : index + 1]
    raise AssertionError(f"unclosed {opening!r}")


@pytest.mark.parametrize("opening", ["log default {", "\tlog {"])
def test_caddy_masks_queries_addresses_and_claimed_forwards(opening: str) -> None:
    """Caddy's access log and its own log (a 502's error line carries the
    request). Checked live on caddy 2.11.4; this pins the configuration."""
    block = _block(CADDYFILE.read_text(encoding="utf-8"), opening)
    compact = " ".join(block.split())
    assert 'request>uri regexp `\\?.*` "?[REDACTED]"' in compact
    assert 'request>headers>Referer regexp `\\?.*` "?[REDACTED]"' in compact
    for field in ("request>remote_ip", "request>client_ip"):
        assert f"{field} ip_mask {{ ipv4 24 ipv6 64 }}" in compact
    assert "request>headers>X-Forwarded-For delete" in compact
    if opening == "\tlog {":
        assert 'resp_headers>Location regexp `\\?.*` "?[REDACTED]"' in compact
