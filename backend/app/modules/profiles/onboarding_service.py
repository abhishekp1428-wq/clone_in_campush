"""Onboarding drafts: the server-side copy of a student's in-progress answers.

One of the two modules allowed to touch ``private`` tables. Drafts include red
flags and a birth date, so the whole answer set is stored encrypted and bound
to its owner. A draft is deleted when onboarding completes. Saving is
last-write-wins: the app autosaves after each change, so the newest save is
the student's latest state.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import DecryptionError, FieldCipher
from app.core.logging import get_logger
from app.db.models import OnboardingDraft
from app.modules.profiles.schemas import DraftAnswers, OnboardingState

log = get_logger(__name__)

PURPOSE = "onboarding_draft"


@dataclass(frozen=True)
class StoredDraft:
    state: OnboardingState
    updated_at: datetime


async def load_draft(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID
) -> StoredDraft | None:
    row = await db.get(OnboardingDraft, user_id)
    if row is None:
        return None
    try:
        data = DraftAnswers.model_validate_json(
            cipher.decrypt(row.data_encrypted, purpose=PURPOSE, owner=str(user_id))
        )
    except (DecryptionError, ValueError):
        # Never show unreadable ciphertext or crash onboarding; preserve the row and start clean.
        log.error("onboarding_draft_unreadable", user_id=str(user_id))
        return None
    phase: Literal["intro", "question"] = "question" if row.phase == "question" else "intro"
    return StoredDraft(
        state=OnboardingState(phase=phase, step_index=row.step_index, data=data),
        updated_at=row.updated_at,
    )


async def save_draft(
    db: AsyncSession, cipher: FieldCipher, user_id: uuid.UUID, state: OnboardingState
) -> None:
    """Upserts the draft (caller commits)."""
    encrypted = cipher.encrypt(state.data.model_dump_json(), purpose=PURPOSE, owner=str(user_id))
    await db.execute(
        insert(OnboardingDraft)
        .values(
            user_id=user_id,
            phase=state.phase,
            step_index=state.step_index,
            data_encrypted=encrypted,
            version=1,
        )
        .on_conflict_do_update(
            index_elements=[OnboardingDraft.user_id],
            set_={
                "phase": state.phase,
                "step_index": state.step_index,
                "data_encrypted": encrypted,
                "version": OnboardingDraft.version + 1,
                "updated_at": datetime.now(UTC),
            },
        )
    )


async def clear_draft(db: AsyncSession, user_id: uuid.UUID) -> None:
    await db.execute(delete(OnboardingDraft).where(OnboardingDraft.user_id == user_id))
