"""The deal (spec 5.1 and 10.4): a game's questions never freeze into one session.

Questions a Duo hasn't had come first, in a random order; then the ones it had
longest ago, ties in a random order. An ended run wasn't played (a Quiz Battle's
was: a question once opened is used). Guess Me draws each run's wrong options and
the answer's place, and the run keeps them."""

from __future__ import annotations

import itertools
import math
import random
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.db.enums import ActivityKind, ActivityRunStatus, SelectionCategory
from app.db.models import ActivityRun, Match
from app.modules.activities import rules, service
from app.modules.activities.content import CONTENT, PRIVATE
from app.modules.activities.rules import quiz, quiz_bank, this_or_that
from app.modules.profiles import catalog
from tests.activities.conftest import run_of, runs_url, start
from tests.after_dark.conftest import both_on
from tests.auth.conftest import AuthHarness
from tests.chat.conftest import client_of
from tests.duos.conftest import Pair, matched_pair

T0 = datetime(2026, 12, 1, 9, tzinfo=UTC)
IDS = [f"q{n}" for n in range(10)]

# Each game the deal serves: its whole pool, and how many questions a run takes. (This
# or That deals a card a theme from the same order: its own test below.)
POOLS: dict[ActivityKind, tuple[tuple[str, ...], int]] = {
    ActivityKind.WOULD_YOU_RATHER: (
        CONTENT.choice_questions[ActivityKind.WOULD_YOU_RATHER],
        CONTENT.choice_rounds[ActivityKind.WOULD_YOU_RATHER],
    ),
    ActivityKind.WHO_MORE_LIKELY: (CONTENT.likely_ids, CONTENT.likely_rounds),
    ActivityKind.NEVER_HAVE_I_EVER: (CONTENT.never_ids, CONTENT.never_rounds),
    ActivityKind.WHO_MORE_LIKELY_AFTER_DARK: (
        tuple(card.id for card in PRIVATE.likely_after_dark),
        PRIVATE.likely_after_dark_rounds,
    ),
    ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK: (
        tuple(card.id for card in PRIVATE.never_after_dark),
        PRIVATE.never_after_dark_rounds,
    ),
    ActivityKind.GUESS_ME: (
        tuple(q.id for q in CONTENT.guess_me_questions),
        CONTENT.guess_me_rounds,
    ),
    ActivityKind.OUR_QUESTIONS: (CONTENT.written_questions[ActivityKind.OUR_QUESTIONS], 1),
    ActivityKind.CAMPUS_MEMORY: (CONTENT.written_questions[ActivityKind.CAMPUS_MEMORY], 1),
    ActivityKind.QUIZ_BATTLE: (tuple(q["id"] for q in quiz_bank.BANK), quiz.ROUNDS),
}
AFTER_DARK = {ActivityKind.WHO_MORE_LIKELY_AFTER_DARK, ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK}


# --- fresh_order -------------------------------------------------------------------------------


def test_every_id_once_never_seen_first_then_the_longest_ago_first() -> None:
    last_seen = {"q3": T0 + timedelta(hours=2), "q1": T0, "q7": T0 + timedelta(hours=1)}
    order = rules.fresh_order(IDS, last_seen, random.Random(1))
    assert sorted(order) == sorted(IDS)
    assert set(order[:7]) == set(IDS) - set(last_seen)
    assert order[7:] == ["q1", "q7", "q3"]


def test_the_draw_orders_the_unseen_and_breaks_ties() -> None:
    together = dict.fromkeys(("q0", "q1", "q2", "q3"), T0)
    orders = [rules.fresh_order(IDS, together, random.Random(seed)) for seed in range(20)]
    # Unseen ids lead, in an order that changes with the draw.
    assert all(set(order[:6]) == set(IDS[4:]) for order in orders)
    assert len({tuple(order[:6]) for order in orders}) > 1
    # Ids last seen in the same run come in an order that changes with the draw too.
    assert len({tuple(order[6:]) for order in orders}) > 1
    # The same draw, the same deal (the seam the tests use).
    assert rules.fresh_order(IDS, together, random.Random(3)) == orders[3]


# --- spec 5.1: repeated plays never freeze ------------------------------------------------------


def _plays(ids: tuple[str, ...], rounds: int, seed: int, count: int) -> list[tuple[str, ...]]:
    """``count`` games in a row, each dealt from the ones before it."""
    rng = random.Random(seed)
    last_seen: dict[str, datetime] = {}
    deals: list[tuple[str, ...]] = []
    for n in range(count):
        deal = tuple(rules.fresh_order(ids, last_seen, rng)[:rounds])
        last_seen.update(dict.fromkeys(deal, T0 + timedelta(hours=n)))
        deals.append(deal)
    return deals


@pytest.mark.parametrize("kind", list(POOLS), ids=lambda kind: kind.value)
@pytest.mark.parametrize("seed", range(5))
def test_repeated_plays_never_freeze_into_one_session(kind: ActivityKind, seed: int) -> None:
    ids, rounds = POOLS[kind]
    whole = math.ceil(len(ids) / rounds)  # games to see the whole pool once
    deals = _plays(ids, rounds, seed, max(20, 2 * whole))
    # No two games in a row deal the same questions.
    assert all(set(a) != set(b) for a, b in itertools.pairwise(deals))
    # Every question is dealt before any comes back, and then not again until the
    # rest of the pool has been: any floor(pool / rounds) games in a row are fresh.
    assert set().union(*deals[:whole]) == set(ids)
    fresh = len(ids) // rounds
    for n in range(len(deals) - fresh + 1):
        window = [q for deal in deals[n : n + fresh] for q in deal]
        assert len(window) == len(set(window)), n


def test_this_or_that_deals_twenty_fresh_hands_and_never_freezes() -> None:
    """The real cards (spec 9.1): nine themes and a tiebreaker last in every hand, no
    card twice in a Duo's first twenty games, and no hand like the one before it long
    after every card has been seen."""
    kind = ActivityKind.THIS_OR_THAT
    cards = {card.id: card for card in CONTENT.choice_cards[kind]}
    rng = random.Random(7)
    last_seen: dict[str, datetime] = {}
    hands: list[list[str]] = []
    for n in range(80):
        order = rules.fresh_order(CONTENT.choice_questions[kind], last_seen, rng)
        hand = this_or_that.deal(order, CONTENT.choice_cards[kind])
        assert len(hand) == CONTENT.choice_rounds[kind]
        assert len({cards[card_id].theme for card_id in hand[:-1]}) == 9
        assert [cards[card_id].tiebreak for card_id in hand] == [False] * 9 + [True]
        last_seen.update(dict.fromkeys(hand, T0 + timedelta(hours=n)))
        hands.append(hand)
    first = [card_id for hand in hands[:20] for card_id in hand]
    assert len(first) == len(set(first))
    assert all(not set(a) & set(b) for a, b in itertools.pairwise(hands))


# --- Guess Me ----------------------------------------------------------------------------------


def _picks(field: SelectionCategory | None, take: slice) -> list[str]:
    pool = tuple(catalog.INTENT_LABELS.values()) if field is None else catalog.SELECTIONS[field][0]
    return list(pool[take])


def _profiles() -> dict[uuid.UUID, rules.ProfileAnswers]:
    """Two members with an answer to every Guess Me question (the intent: one each)."""
    fields = [q.field for q in CONTENT.guess_me_questions if q.field is not None]
    alice, bob = uuid.uuid4(), uuid.uuid4()
    return {
        alice: rules.ProfileAnswers(
            selections={field: _picks(field, slice(0, 2)) for field in fields},
            intent=_picks(None, slice(0, 1))[0],
        ),
        bob: rules.ProfileAnswers(
            selections={field: _picks(field, slice(2, 3)) for field in fields},
            intent=_picks(None, slice(1, 2))[0],
        ),
    }


def test_guess_me_draws_its_options_and_the_answers_place_per_run() -> None:
    profiles = _profiles()
    fields = {q.id: q.field for q in CONTENT.guess_me_questions}
    options: dict[tuple[str, str], set[tuple[str, ...]]] = {}
    places: dict[tuple[str, str], set[int]] = {}
    for seed in range(30):
        content = rules.guess_me_content({}, profiles, rng=random.Random(seed))
        for guesser, rows in content["prompts"].items():
            target = next(member for member in profiles if str(member) != guesser)
            for row in rows:
                theirs = profiles[target].values(fields[row["question"]])
                # The right answer is always the other's first pick, among ones they
                # didn't pick, once each.
                assert row["options"][row["answer"]] == theirs[0]
                wrong = [o for i, o in enumerate(row["options"]) if i != row["answer"]]
                assert not set(wrong) & set(theirs)
                assert len(set(row["options"])) == len(row["options"]) == CONTENT.guess_me_options
                options.setdefault((guesser, row["question"]), set()).add(tuple(row["options"]))
                places.setdefault((guesser, row["question"]), set()).add(row["answer"])
    # Two runs of the same question differ in their options and in where the answer is.
    assert all(len(found) > 1 for found in options.values())
    assert all(len(found) > 1 for found in places.values())


def test_guess_me_asks_what_it_hasnt_asked_first() -> None:
    asked = {"gm-hangout": T0, "gm-vibe": T0 + timedelta(hours=1)}
    content = rules.guess_me_content(asked, _profiles(), rng=random.Random(4))
    assert set(content["questions"]) == {q.id for q in CONTENT.guess_me_questions} - set(asked)


# --- the service: each family deals from the Duo's own history --------------------------------


def _content(kind: ActivityKind, questions: list[str]) -> dict[str, Any]:
    if kind in rules.WRITTEN_KINDS:
        return {"question": questions[0]}
    return {"questions": questions}


async def _history(
    auth: AuthHarness, pair: Pair, kind: ActivityKind, start: datetime
) -> dict[str, datetime]:
    """Earlier runs of ``kind`` from ``start`` (one ended), and a later one of another
    kind; what the deal should take as when each question was last had."""
    ids, _rounds = POOLS[kind]
    if kind in rules.WRITTEN_KINDS:
        first, second = ids[0:1], ids[1:2]
    else:
        # Overlapping: ids[1] was last had in the second run.
        first, second = ids[0:2], ids[1:3]
    played = [
        (first, start, False),
        (second, start + timedelta(hours=1), False),
        (ids[3:5], start + timedelta(hours=2), True),
    ]
    starter = pair.a.student.user_id
    for questions, at, ended in played:
        auth.db.add(
            ActivityRun(
                id=uuid.uuid4(),
                match_id=uuid.UUID(pair.duo_id),
                kind=kind,
                status=ActivityRunStatus.COMPLETED,
                started_by_id=starter,
                content=_content(kind, list(questions)),
                outcome={"ended": {"by": str(starter)}} if ended else None,
                created_at=at,
                completed_at=at,
            )
        )
    # Another game's run, later than all of them, never counts.
    auth.db.add(
        ActivityRun(
            id=uuid.uuid4(),
            match_id=uuid.UUID(pair.duo_id),
            kind=ActivityKind.BOOK_CRICKET,
            status=ActivityRunStatus.COMPLETED,
            started_by_id=starter,
            content={"questions": list(ids), "question": ids[0]},
            created_at=start + timedelta(hours=3),
            completed_at=start + timedelta(hours=3),
        )
    )
    await auth.db.commit()
    expected: dict[str, datetime] = {}
    for questions, at, ended in played:
        if ended and kind is not ActivityKind.QUIZ_BATTLE:
            continue
        dealt = questions[:1] if kind in rules.WRITTEN_KINDS else questions
        expected.update(dict.fromkeys(dealt, at))
    return expected


@pytest.mark.parametrize("kind", list(POOLS), ids=lambda kind: kind.value)
async def test_a_new_run_is_dealt_from_the_duos_own_history(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch, kind: ActivityKind
) -> None:
    pair = await matched_pair(auth)
    other = await matched_pair(auth)
    if kind in AFTER_DARK:
        await both_on(auth, pair)
    expected = await _history(auth, pair, kind, T0)
    # Another Duo's history of the same game, all of it later, never counts either.
    await _history(auth, other, kind, T0 + timedelta(days=1))
    match = await auth.db.get(Match, uuid.UUID(pair.duo_id))
    assert match is not None
    assert await service._last_seen(auth.db, match, kind) == expected

    monkeypatch.setattr(service, "_RNG", random.Random(11))
    async with client_of(auth, pair.a) as alice:
        run = await start(alice, pair.duo_id, kind.value)
    stored = await auth.db.get(ActivityRun, uuid.UUID(run["id"]), populate_existing=True)
    assert stored is not None
    ids, rounds = POOLS[kind]
    draw = random.Random(11)
    if kind is ActivityKind.GUESS_ME:
        members = [match.user_low_id, match.user_high_id]
        profiles = await service._profile_answers(auth.db, members)
        assert stored.content == rules.guess_me_content(expected, profiles, rng=draw)
    elif kind in rules.WRITTEN_KINDS:
        assert stored.content == {"question": rules.fresh_order(ids, expected, draw)[0]}
    else:
        assert stored.content["questions"] == rules.fresh_order(ids, expected, draw)[:rounds]


@pytest.mark.parametrize("kind", [*POOLS, ActivityKind.THIS_OR_THAT], ids=lambda kind: kind.value)
def test_the_window_of_runs_deals_the_whole_pool_once(kind: ActivityKind) -> None:
    """``_last_seen`` reads this many of a Duo's latest runs of a game: enough that the
    questions dealt in them are the whole pool, so anything older is older than all of them."""
    window = service._seen_window(kind)
    if kind is ActivityKind.THIS_OR_THAT:
        cards = CONTENT.choice_cards[kind]
        tiebreaks = sum(card.tiebreak for card in cards)
        # A hand takes one tiebreak card, and nine of the others.
        assert window == max(tiebreaks, math.ceil((len(cards) - tiebreaks) / this_or_that.THEMED))
        return
    ids, rounds = POOLS[kind]
    assert window == math.ceil(len(ids) / rounds)


@pytest.mark.parametrize(
    "kind",
    [
        ActivityKind.THIS_OR_THAT,
        ActivityKind.QUIZ_BATTLE,
        ActivityKind.OUR_QUESTIONS,
        ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK,
    ],
    ids=lambda kind: kind.value,
)
async def test_only_the_latest_window_of_runs_is_read(
    auth: AuthHarness, kind: ActivityKind
) -> None:
    pair = await matched_pair(auth)
    if kind in AFTER_DARK:
        await both_on(auth, pair)
    window = service._seen_window(kind)
    starter = pair.a.student.user_id
    with_ended = kind is not ActivityKind.QUIZ_BATTLE
    # Two more runs than the window, each dealing a question of its own, oldest first.
    for n in range(window + 2):
        at = T0 + timedelta(minutes=n)
        auth.db.add(
            ActivityRun(
                id=uuid.uuid4(),
                match_id=uuid.UUID(pair.duo_id),
                kind=kind,
                status=ActivityRunStatus.COMPLETED,
                started_by_id=starter,
                content=_content(kind, [f"x{n}"]),
                created_at=at,
                completed_at=at,
            )
        )
    if with_ended:
        # Runs that were ended since (not played, so not counted) don't use up the window.
        for n in range(4):
            at = T0 + timedelta(days=1, minutes=n)
            auth.db.add(
                ActivityRun(
                    id=uuid.uuid4(),
                    match_id=uuid.UUID(pair.duo_id),
                    kind=kind,
                    status=ActivityRunStatus.COMPLETED,
                    started_by_id=starter,
                    content=_content(kind, [f"ended{n}"]),
                    outcome={"ended": {"by": str(starter)}},
                    created_at=at,
                    completed_at=at,
                )
            )
    await auth.db.commit()
    match = await auth.db.get(Match, uuid.UUID(pair.duo_id))
    assert match is not None
    seen = await service._last_seen(auth.db, match, kind)
    assert set(seen) == {f"x{n}" for n in range(2, window + 2)}


# --- Guess Me through the service --------------------------------------------------------------


async def test_a_guess_me_run_keeps_what_it_was_dealt(
    auth: AuthHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await matched_pair(auth)
    shown: list[dict[str, list[str]]] = []
    async with client_of(auth, pair.a) as alice:
        for seed in (1, 2):
            monkeypatch.setattr(service, "_RNG", random.Random(seed))
            run = await start(alice, pair.duo_id, "guess_me")
            # The run never changes once made: every read shows the same options.
            reads = [(await run_of(alice, pair.duo_id, run["id"]))["prompts"] for _ in range(2)]
            listed = (await alice.get(runs_url(pair.duo_id))).json()["items"]
            assert reads == [run["prompts"], run["prompts"]]
            assert [item["prompts"] for item in listed if item["id"] == run["id"]] == [
                run["prompts"]
            ]
            shown.append({p["questionId"]: p["options"] for p in run["prompts"]})
            ended = await alice.post(runs_url(pair.duo_id, run["id"], "end"))
            assert ended.status_code == 200, ended.text
    # The next run of the same question can offer other options, in another order.
    both = shown[0].keys() & shown[1].keys()
    assert both
    assert any(shown[0][question] != shown[1][question] for question in both)
