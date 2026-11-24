"""What leaves the process as text: helpers for reading it back.

Logging writes JSON lines to stdout (``configure_logging``); pytest's ``capsys``
holds them. ``Captured`` reads every line, parsed where it is JSON, so a test
can ask both "is this secret anywhere?" and "what did this event say?".
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

import pytest

from app.core.logging import configure_logging
from tests.auth.conftest import (
    auth,  # noqa: F401 (re-exported pytest fixture)
)


@dataclass
class Captured:
    """Everything written to stdout and stderr since the last read."""

    capsys: pytest.CaptureFixture[str]
    text: str = ""
    lines: list[dict[str, Any]] = field(default_factory=list)

    def read(self) -> Captured:
        out = self.capsys.readouterr()
        self.text += out.out + out.err
        for raw in (out.out + out.err).splitlines():
            try:
                parsed = json.loads(raw)
            except ValueError:
                continue
            if isinstance(parsed, dict):
                self.lines.append(parsed)
        return self

    def events(self, name: str) -> list[dict[str, Any]]:
        return [line for line in self.read().lines if line.get("event") == name]

    def event(self, name: str) -> dict[str, Any]:
        found = self.events(name)
        assert found, f"no {name!r} line in:\n{self.text}"
        return found[-1]

    def without_timestamps(self) -> str:
        """Every line with its timestamp dropped: a six-digit code can turn up
        in a timestamp's microseconds by chance, and that is not a leak."""
        self.read()
        kept = [{k: v for k, v in line.items() if k != "timestamp"} for line in self.lines]
        plain = [raw for raw in self.text.splitlines() if not raw.startswith("{")]
        return json.dumps(kept, ensure_ascii=False) + "\n" + "\n".join(plain)


def capture(
    capsys: pytest.CaptureFixture[str],
    *,
    environment: str = "test",
    level: str = "DEBUG",
    fmt: str = "json",
) -> Captured:
    """Configures logging the way an API process in ``environment`` would."""
    configure_logging(level=level, fmt=fmt, app_name="security-test", environment=environment)
    captured = Captured(capsys)
    captured.read()  # start clean
    captured.text = ""
    captured.lines = []
    return captured
