"""Moderation tests: real students reporting each other, and operators deciding."""

from __future__ import annotations

from typing import Any

import httpx

from app.modules.moderation.actions import Operator
from tests.auth.conftest import (
    AuthHarness,
    auth,  # noqa: F401 (re-exported pytest fixture)
)

OPERATOR = Operator(label="test operator")


async def report(
    harness: AuthHarness, subject_type: str, subject_id: str, **extra: Any
) -> httpx.Response:
    body = {"subjectType": subject_type, "subjectId": subject_id, "reason": "harassment", **extra}
    return await harness.client.post("/v1/reports", json=body)
