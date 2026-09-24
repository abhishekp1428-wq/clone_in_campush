"""UUIDv7 generation."""

from __future__ import annotations

import time

from app.core.ids import uuid7


def test_uuid7_version_variant_and_order() -> None:
    first = uuid7()
    time.sleep(0.002)
    second = uuid7()
    assert first.version == 7
    assert first.variant == "specified in RFC 4122"
    assert first < second  # time-ordered across milliseconds
    assert len({uuid7() for _ in range(10_000)}) == 10_000
