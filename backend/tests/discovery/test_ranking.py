"""The deck is ranked by the database now (A3); these hold it to the rules.

Scoring every classmate in Python on every page was most of what the API did
under load. PostgreSQL computes the same score from the same weights
(``shared_context``), and the Python scorer still words each card's reasons,
so the two must agree exactly: the first test compares them on a deck of
people with random answers, page by page.
"""

from __future__ import annotations

import base64
import json
import random
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select, update

from app.db.enums import SelectionCategory
from app.db.models import Profile, User
from app.modules.discovery.service import CURSOR_PURPOSE, _tiebreak, traits_of
from app.modules.discovery.shared_context import relevance, shared_signals
from app.modules.profiles.catalog import INTENT_IDS, PROGRAM_OPTIONS, SELECTIONS, YEAR_OPTIONS
from tests.auth.conftest import AuthHarness
from tests.discovery.conftest import act_as, make_student, whole_deck
from tests.duos.conftest import as_member, matched_pair

FIELDS = {
    "interests": SelectionCategory.INTEREST,
    "vibes": SelectionCategory.VIBE,
    "campusRhythm": SelectionCategory.RHYTHM,
    "firstHangout": SelectionCategory.HANGOUT,
}


def _random_answers(rng: random.Random) -> dict[str, Any]:
    answers: dict[str, Any] = {
        "intention": rng.choice(INTENT_IDS),
        "program": rng.choice(PROGRAM_OPTIONS),
        "year": rng.choice(YEAR_OPTIONS),
    }
    for field, category in FIELDS.items():
        options, least, most = SELECTIONS[category]
        answers[field] = rng.sample(list(options), rng.randint(least, most))
    return answers


async def test_the_database_orders_the_deck_exactly_as_the_reasons_weigh(
    auth: AuthHarness,
) -> None:
    rng = random.Random(20261118)
    for _ in range(9):
        await make_student(auth, **_random_answers(rng))
    viewer = await make_student(auth, **_random_answers(rng))
    # No boosts, so the order is the shared answers and the shuffle alone.
    await auth.db.execute(
        update(Profile).values(onboarding_completed_at=datetime.now(UTC) - timedelta(days=30))
    )
    await auth.db.execute(update(User).values(last_active_at=None))
    await auth.db.commit()

    deck = await whole_deck(auth, limit=4)  # three pages, so the cursor is tested too

    rows = (
        await auth.db.execute(
            select(
                Profile.user_id, Profile.public_id, Profile.program, Profile.year, Profile.intent_id
            )
        )
    ).all()
    traits = await traits_of(auth.db, rows)
    mine = traits[viewer.user_id]
    expected = sorted(
        (row for row in rows if row.user_id != viewer.user_id),
        key=lambda row: (
            -round(relevance(shared_signals(mine, traits[row.user_id])) * 2),
            _tiebreak(viewer.user_id, row.public_id),
            str(row.public_id),
        ),
    )
    assert deck == [str(row.public_id) for row in expected]


async def test_unblocking_brings_someone_back_as_someone_new(auth: AuthHarness) -> None:
    """B7 and BR-31: an ended match kept the pair out of each other's deck for
    good, so an unblocked person never came back, as the unblock code says they do."""
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    blocked = await auth.client.post("/v1/blocks", json={"profileId": pair.b.student.public_id})
    assert blocked.status_code == 204
    assert pair.b.student.public_id not in await whole_deck(auth)

    unblocked = await auth.client.delete(f"/v1/blocks/{pair.b.student.public_id}")
    assert unblocked.status_code == 204
    assert pair.b.student.public_id in await whole_deck(auth)


async def test_unmatching_still_keeps_them_apart(auth: AuthHarness) -> None:
    pair = await matched_pair(auth)
    as_member(auth, pair.a)
    assert (await auth.client.post(f"/v1/matches/{pair.duo_id}/unmatch")).status_code == 204
    assert pair.b.student.public_id not in await whole_deck(auth)
    again = await auth.client.post(
        "/v1/discovery/see-again", json={"profileId": pair.b.student.public_id}
    )
    assert again.status_code == 409
    assert again.json()["title"] == (
        "Your Duo with them ended, so they don't come back to Discover."
    )


async def test_a_cursor_from_before_the_change_starts_the_list_again(auth: AuthHarness) -> None:
    """Old cursors carry the old shuffle; read as positions they'd skip people."""
    for _ in range(3):
        await make_student(auth)
    viewer = await make_student(auth)
    old = json.dumps({"k": [0, 2**63 + 5, str(viewer.public_id)], "f": "x"})
    token = auth.app.state.field_cipher.encrypt(
        old, purpose=CURSOR_PURPOSE, owner=str(viewer.user_id)
    )
    cursor = base64.urlsafe_b64encode(token).decode().rstrip("=")
    act_as(auth, viewer)
    response = await auth.client.get("/v1/discovery/feed", params={"cursor": cursor})
    assert response.status_code == 400
    assert response.json()["code"] == "cursor_invalid"


async def test_one_account_cannot_keep_the_deck_busy(auth: AuthHarness) -> None:
    """SEC-037: 150 pages from one account were 150 answers and no refusal."""
    await make_student(auth)
    await make_student(auth)
    answers = [
        (await auth.client.get("/v1/discovery/feed", params={"limit": 1})).status_code
        for _ in range(61)
    ]
    assert answers[:60] == [200] * 60
    assert answers[60] == 429
