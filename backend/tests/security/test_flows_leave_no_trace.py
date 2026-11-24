"""Real flows at DEBUG, with recognisable secrets, and the whole log searched.

A student signs in with a code sent through the real outbox transport, sends a
chat message, seals a game answer and sends a malformed answer. Their partner
is connected to realtime throughout, so the events fan out as they would in
production. None of the code, the address, the message or the answer may
appear anywhere in what the process wrote.
"""

from __future__ import annotations

import re
import uuid
from pathlib import Path

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.logging import REDACTED
from app.infra.email import OutboxEmailSender, read_outbox
from tests.activities.conftest import answered, runs_url, start, text
from tests.auth.conftest import AuthHarness, open_harness
from tests.chat.conftest import client_of, sent
from tests.conftest import make_settings
from tests.duos.conftest import matched_pair
from tests.realtime.conftest import deliver, ready, subscribed
from tests.security.conftest import Captured

MESSAGE = "Meet-me-behind-the-library-4b7e at nine"
ANSWER = "Zebra-crossing-secret-answer-7f3a"
MALFORMED = "Kiwi-lantern-secret-tag-91c2"


async def test_signing_in_chatting_and_sealing_leave_no_trace(
    db_engine: AsyncEngine,
    media_bucket: str,
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    logs = Captured(capsys)
    async for auth in open_harness(db_engine, log_level="DEBUG"):
        email, code = await _sign_in_through_the_outbox(auth, tmp_path)
        refused = await _chat_and_seal(auth)
        codes = [code, *_codes(auth)]

    everything = logs.without_timestamps()
    # Nothing written says what anybody wrote, or how they signed in...
    # (A list, not `assert secret not in everything`: pytest would diff the whole log.)
    leaked = [s for s in (MESSAGE, ANSWER, MALFORMED, email, *codes) if s in everything]
    assert leaked == []
    # ...though logging was on, at DEBUG, the whole time.
    assert "/v1/duos/{duo_id}/messages" in everything
    assert "/v1/duos/{duo_id}/activity-runs/{run_id}/answers" in everything
    written = logs.event("email_written")
    assert written["to"] == REDACTED
    assert written["subject"] == REDACTED
    # The malformed answer was refused without being repeated back.
    assert refused.status_code == 422
    assert MALFORMED not in refused.text


async def _sign_in_through_the_outbox(auth: AuthHarness, folder: Path) -> tuple[str, str]:
    email = f"flow-{uuid.uuid4().hex[:8]}@example.edu"
    auth.app.state.otp_service.sender = OutboxEmailSender(
        make_settings(email_outbox_dir=str(folder))
    )
    try:
        challenge = await auth.start(email)
        [mail] = read_outbox(folder, email)
        code = mail["subject"].split(" ", 1)[0]
        assert re.fullmatch(r"\d{6}", code)
        verified = await auth.client.post(
            "/v1/auth/email/verify", json={"challengeId": challenge["challengeId"], "code": code}
        )
        assert verified.status_code == 200, verified.text
    finally:
        auth.app.state.otp_service.sender = auth.mail
    return email, code


async def _chat_and_seal(auth: AuthHarness) -> httpx.Response:
    await subscribed(auth.app)
    pair = await matched_pair(auth)
    duo = pair.duo_id
    async with (
        ready(auth.app, pair.b.student.cookies) as bob_live,
        client_of(auth, pair.a) as alice,
    ):
        await sent(alice, duo, MESSAGE)
        game = await start(alice, duo, "our_questions")
        await answered(alice, duo, game["id"], "answer", text(ANSWER))
        refused = await alice.post(
            runs_url(duo, game["id"], "answers"),
            json={
                "clientCommandId": uuid.uuid4().hex,
                "roundKey": "answer",
                "answer": {"type": MALFORMED},
            },
        )
        await deliver(auth)
        await bob_live.next("message:new")
    return refused


def _codes(auth: AuthHarness) -> list[str]:
    return [message.subject.split(" ", 1)[0] for message in auth.mail.sent]
