"""Liveness tests sign students in through the same harness as the auth tests."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

from app.db.enums import LivenessProvider
from app.modules.verification.providers import (
    LivenessProviderError,
    ProviderResult,
    ProviderSession,
    ProviderStatus,
)
from tests.auth.conftest import auth  # noqa: F401 (re-exported pytest fixture)


@dataclass
class ScriptedProvider:
    """Test double for a liveness provider: returns the results it's given, in order."""

    results: list[ProviderResult | Exception] = field(default_factory=list)
    fail_create: bool = False
    kind: LivenessProvider = LivenessProvider.AWS_REKOGNITION
    created: list[str] = field(default_factory=list)
    asked: list[str] = field(default_factory=list)

    async def create_session(self, user_id: uuid.UUID) -> ProviderSession:
        if self.fail_create:
            raise LivenessProviderError
        session_id = f"scripted-{uuid.uuid4()}"
        self.created.append(session_id)
        return ProviderSession(session_id=session_id, region="ap-south-1", credentials=None)

    async def get_result(self, session_id: str) -> ProviderResult:
        self.asked.append(session_id)
        outcome = self.results.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def result(status: ProviderStatus, confidence: float | None = None) -> ProviderResult:
    return ProviderResult(status=status, confidence=confidence)
