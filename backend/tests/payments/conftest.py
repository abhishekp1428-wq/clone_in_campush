"""The payment tests' harness: the usual one, with Razorpay stood in for."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import AuthHarness, open_harness
from tests.payments.support import FakeGateway


@pytest.fixture
async def auth(db_engine: AsyncEngine, media_bucket: str) -> AsyncIterator[AuthHarness]:
    async for harness in open_harness(db_engine):
        harness.app.state.payment_gateway = FakeGateway()
        yield harness
