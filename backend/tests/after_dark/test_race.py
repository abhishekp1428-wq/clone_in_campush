"""Switching After dark off and an answer to an After dark game, at the same moment:
one goes first. An answer is never stored after "off" has been committed."""

from __future__ import annotations

import asyncio
import uuid

from sqlalchemy import select, update

from app.db.models import DuoMember, Match
from tests.activities.conftest import runs_url, send_answer, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import matched_pair


async def test_an_answer_waits_for_a_switch_off_under_way_and_is_then_refused(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    duo_id = uuid.UUID(pair.duo_id)
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, "truth_or_dare")

        # Bob switching off, as set_after_dark does it: the Duo's row locked, his switch
        # off, not yet committed.
        await auth.db.execute(select(Match.id).where(Match.id == duo_id).with_for_update())
        await auth.db.execute(
            update(DuoMember)
            .where(DuoMember.match_id == duo_id, DuoMember.user_id == pair.b.student.user_id)
            .values(after_dark=False)
        )
        answering = asyncio.create_task(
            send_answer(
                alice,
                pair.duo_id,
                str(run["id"]),
                "t1-pick",
                {"type": "tod_pick", "choice": "truth"},
            )
        )
        await asyncio.sleep(1.0)
        # Alice's answer can't go through while the switch is being changed...
        assert not answering.done()
        await auth.db.commit()
        response = await asyncio.wait_for(answering, timeout=10)
    # ...and once it's off, it's refused: nothing was stored after "off".
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "after_dark_off"
    async with client_of(auth, pair.a) as alice:
        listed = await alice.get(runs_url(pair.duo_id))
    assert listed.json()["items"] == []


async def test_a_start_waits_for_a_switch_off_under_way_and_is_then_refused(
    auth: AuthHarness,
) -> None:
    pair = await matched_pair(auth)
    await both_on(auth, pair)
    duo_id = uuid.UUID(pair.duo_id)
    # Bob switching off, as set_after_dark does it: the Duo's row locked, his switch
    # off, not yet committed.
    await auth.db.execute(select(Match.id).where(Match.id == duo_id).with_for_update())
    await auth.db.execute(
        update(DuoMember)
        .where(DuoMember.match_id == duo_id, DuoMember.user_id == pair.b.student.user_id)
        .values(after_dark=False)
    )
    async with client_of(auth, pair.a) as alice:
        starting = asyncio.create_task(
            alice.post(runs_url(pair.duo_id), json={"kind": "truth_or_dare"})
        )
        await asyncio.sleep(1.0)
        # Alice's start can't go through while the switch is being changed...
        assert not starting.done()
        await auth.db.commit()
        response = await asyncio.wait_for(starting, timeout=10)
        # ...and once it's off, it's refused: no run was made, and no cards dealt.
        assert response.status_code == 409, response.text
        assert response.json()["code"] == "after_dark_off"
        listed = await alice.get(runs_url(pair.duo_id))
    assert listed.json()["items"] == []
