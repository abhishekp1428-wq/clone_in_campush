"""Duo activities (AC1 to AC5): start or resume a run, seal answers, reveal, and
the moments a run leaves.

- **One open run per Duo and kind** (a partial unique index): starting one that's
  open resumes it, even when both members start at the same moment.
- **Answers are sealed**: encrypted at rest, and shown to the other member only
  when the activity's rules reveal them (``rules.view``). Sending the same
  ``clientCommandId`` again returns the run as it is; answering a round twice is
  refused.
- **Every change to a run takes the run's row lock**, so two final answers at the
  same moment make it ready (or complete it) exactly once, and a reveal creates
  exactly one moment, in the same transaction.
- **Events carry ids, never answers**: the realtime gateway builds each member's
  view when it delivers (``activity.changed``).

Every call is for the Duo's two members while it's open and they can interact
(``duos.service.member_duo``: 404 for anyone else, 410 once it ended).
"""

from __future__ import annotations

import json
import math
import random
import secrets
import uuid
from collections.abc import Awaitable, Callable, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import DecryptionError, FieldCipher
from app.core.errors import AppError, conflict, not_found, unprocessable
from app.core.logging import get_logger
from app.core.rate_limit import Limit
from app.db.enums import ActivityKind, ActivityRunStatus, MomentKind, SelectionCategory
from app.db.models import ActivityAnswer, ActivityRun, DuoMoment, Match, Profile, ProfileSelection
from app.infra.outbox import emit
from app.modules.activities import rules
from app.modules.activities.content import CONTENT, PRIVATE
from app.modules.activities.rules import (
    after_dark_packs,
    chess,
    dots,
    ludo,
    petals,
    quiz,
    quiz_bank,
    sketch,
    swim,
    this_or_that,
    truth,
    ttt,
    word,
)
from app.modules.activities.schemas import AnswerIn, RunOut, RunsPage
from app.modules.activities.summary import NOT_ENDED
from app.modules.chat.contact import refuse_contact_details
from app.modules.duos import after_dark, moments
from app.modules.duos.lifecycle import partner_of
from app.modules.duos.service import member_duo
from app.modules.likes import allowances
from app.modules.likes.service import effective_plan
from app.modules.profiles import catalog
from app.modules.rooms import media, music

log = get_logger(__name__)

ACTIVITY_CHANGED = "activity.changed"
ANSWER_PURPOSE = "activity-answer"

START_LIMIT = Limit("activity-start", max_hits=60, window_seconds=60)
# New games a Duo can start in a day (UTC), on every plan, unlimited ones too: far
# more than two people play, and a ceiling on one member starting and ending in a loop.
DUO_DAILY_START_LIMIT = Limit("activity-start-duo-day", max_hits=200, window_seconds=24 * 60 * 60)
ANSWER_LIMIT = Limit("activity-answer", max_hits=120, window_seconds=60)
IDLE_AFTER = timedelta(days=14)
# The most idle runs one transaction of the sweep ends; the job takes batches until
# the backlog is gone.
IDLE_BATCH = 200
PAGE_DEFAULT = 50
PAGE_MAX = 100
# The deal's randomness, one for the server; a test puts a seeded ``random.Random`` here.
_RNG: random.Random = secrets.SystemRandom()


def run_not_found() -> AppError:
    return not_found("run_not_found", "That activity isn't available.")


# --- storage -----------------------------------------------------------------------------------


def _encrypt(cipher: FieldCipher, run_id: uuid.UUID, answer: dict[str, Any]) -> bytes:
    return cipher.encrypt(
        json.dumps(answer, ensure_ascii=False, sort_keys=True),
        purpose=ANSWER_PURPOSE,
        owner=str(run_id),
    )


def _decrypt(cipher: FieldCipher, row: ActivityAnswer) -> dict[str, Any] | None:
    try:
        value = json.loads(
            cipher.decrypt(row.payload, purpose=ANSWER_PURPOSE, owner=str(row.run_id))
        )
    except (DecryptionError, ValueError):
        # Never expected (keys are only ever added); never shown as garbage either.
        log.error("activity_answer_unreadable", run_id=str(row.run_id))
        return None
    return value if isinstance(value, dict) else None


async def _answers(
    db: AsyncSession,
    cipher: FieldCipher,
    run_ids: Sequence[uuid.UUID],
    *,
    unread: Callable[[ActivityAnswer], bool] | None = None,
) -> dict[uuid.UUID, dict[tuple[uuid.UUID, str], dict[str, Any]]]:
    found: dict[uuid.UUID, dict[tuple[uuid.UUID, str], dict[str, Any]]] = {
        run_id: {} for run_id in run_ids
    }
    if not run_ids:
        return found
    rows = await db.scalars(select(ActivityAnswer).where(ActivityAnswer.run_id.in_(run_ids)))
    for row in rows.all():
        if unread is not None and unread(row):
            found[row.run_id][(row.user_id, row.round_key)] = {}
            continue
        value = _decrypt(cipher, row)
        if value is not None:
            found[row.run_id][(row.user_id, row.round_key)] = value
    return found


async def _moments(db: AsyncSession, run_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, DuoMoment]:
    if not run_ids:
        return {}
    rows = await db.scalars(select(DuoMoment).where(DuoMoment.run_id.in_(run_ids)))
    return {moment.run_id: moment for moment in rows.all() if moment.run_id is not None}


async def views(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    runs: Sequence[ActivityRun],
    *,
    listed: bool = False,
) -> list[RunOut]:
    """Each run as ``viewer`` sees it. ``listed``: the Duo's run list, where a run whose
    view can't be built is left out (logged by id and kind, never with an answer), so one
    bad run can't hide every other game. Anywhere else that run is an error."""
    ids = [run.id for run in runs]
    if listed:
        drawings = {run.id for run in runs if run.kind is ActivityKind.ROUGH_SKETCH}
        answers = await _answers(
            db,
            cipher,
            ids,
            unread=lambda row: row.run_id in drawings and row.round_key == "sketch",
        )
    else:
        answers = await _answers(db, cipher, ids)
    moments = await _moments(db, ids)
    if listed:
        built: list[RunOut] = []
        for run in runs:
            try:
                built.append(
                    rules.view(
                        run,
                        viewer,
                        partner,
                        answers[run.id],
                        moments.get(run.id),
                        listed=listed,
                    )
                )
            except Exception as exc:
                # The type only: an exception's message can quote an answer.
                log.warning(
                    "activity_run_view_failed",
                    run_id=str(run.id),
                    kind=run.kind.value,
                    error_type=type(exc).__name__,
                )
        return built
    return [
        rules.view(
            run,
            viewer,
            partner,
            answers[run.id],
            moments.get(run.id),
            listed=listed,
        )
        for run in runs
    ]


async def view_for(
    db: AsyncSession,
    cipher: FieldCipher,
    run: ActivityRun,
    viewer: uuid.UUID,
    *,
    listed: bool = False,
) -> RunOut | None:
    """``run`` as one of its Duo's members sees it (the realtime gateway uses this)."""
    match = await db.get(Match, run.match_id)
    assert match is not None
    shown = await views(db, cipher, viewer, partner_of(match, viewer), [run], listed=listed)
    return shown[0] if shown else None


def _changed(
    run: ActivityRun, change: str, by: uuid.UUID | None, round_key: str | None = None
) -> dict[str, Any]:
    """The outbox payload of a change. ``by`` is who made it: None when nobody did
    (the housekeeping job ending a game left quiet for two weeks)."""
    return {
        "duoId": str(run.match_id),
        "runId": str(run.id),
        "kind": run.kind.value,
        "change": change,
        "by": None if by is None else str(by),
        "roundKey": round_key,
    }


async def _locked_run(db: AsyncSession, match: Match, run_id: uuid.UUID) -> ActivityRun:
    where = (ActivityRun.id == run_id, ActivityRun.match_id == match.id)
    # A run's kind never changes, so it's read before any lock.
    kind = await db.scalar(select(ActivityRun.kind).where(*where))
    if kind is None:
        raise run_not_found()
    # Every member-facing change to a run comes through here: an After dark one is
    # refused while either member has it off (app.modules.duos.after_dark). Its
    # switches are read under a share lock on the Duo, which a switch takes for
    # update: a switch-off under way finishes first (and this is refused), or this
    # change does (and the switch waits), never both at once. The Duo is locked
    # before the run, the order every other path takes them in.
    if kind in after_dark.AFTER_DARK_KINDS:
        await db.execute(select(Match.id).where(Match.id == match.id).with_for_update(read=True))
    run = await db.scalar(select(ActivityRun).where(*where).with_for_update())
    if run is None:  # pragma: no cover - runs are never deleted from an open Duo
        raise run_not_found()
    await after_dark.refuse_if_off(db, match.id, run.kind)
    return run


def _touch(run: ActivityRun, now: datetime) -> None:
    run.version += 1
    run.updated_at = now


# --- AC1: start or resume ----------------------------------------------------------------------


async def _profile_answers(
    db: AsyncSession, members: Sequence[uuid.UUID]
) -> dict[uuid.UUID, rules.ProfileAnswers]:
    selections: dict[uuid.UUID, dict[SelectionCategory, list[str]]] = {m: {} for m in members}
    rows = await db.execute(
        select(ProfileSelection.user_id, ProfileSelection.category, ProfileSelection.value)
        .where(ProfileSelection.user_id.in_(members))
        .order_by(ProfileSelection.user_id, ProfileSelection.category, ProfileSelection.position)
    )
    for user_id, category, value in rows.tuples().all():
        selections[user_id].setdefault(category, []).append(value)
    intents = {
        user_id: (catalog.INTENT_LABELS.get(intent_id, "") if intent_id else (custom or ""))
        for user_id, intent_id, custom in (
            await db.execute(
                select(Profile.user_id, Profile.intent_id, Profile.intent_custom).where(
                    Profile.user_id.in_(members)
                )
            )
        ).tuples()
    }
    return {
        member: rules.ProfileAnswers(
            selections=selections[member], intent=intents.get(member) or None
        )
        for member in members
    }


def _seen_window(kind: ActivityKind) -> int:
    """How many of a Duo's latest runs of ``kind`` ``_last_seen`` reads: as many as it takes
    to deal the game's whole pool once (the deck over a run's questions). A run deals the
    questions the Duo had longest ago first, so a question last dealt before this window
    is older than every question in it: it counts as never seen, and comes up first in a
    random order instead of the oldest first.

    Never the Duo's whole history, which one member can grow by starting and ending."""
    if kind is ActivityKind.THIS_OR_THAT:
        # A hand takes nine plain cards and one tiebreak card, so the tiebreak
        # cards (fewer of them, one a hand) are the ones that take longest to come round.
        cards = CONTENT.choice_cards[kind]
        tiebreaks = sum(card.tiebreak for card in cards)
        return max(tiebreaks, math.ceil((len(cards) - tiebreaks) / this_or_that.THEMED))
    if kind is ActivityKind.QUIZ_BATTLE:
        pool, per_run = len(quiz_bank.BANK), quiz.ROUNDS
    elif kind in rules.CHOICE_KINDS:
        pool, per_run = len(CONTENT.choice_questions[kind]), CONTENT.choice_rounds[kind]
    elif kind is ActivityKind.WHO_MORE_LIKELY:
        pool, per_run = len(CONTENT.likely_ids), CONTENT.likely_rounds
    elif kind is ActivityKind.NEVER_HAVE_I_EVER:
        pool, per_run = len(CONTENT.never_ids), CONTENT.never_rounds
    elif kind in after_dark_packs.PACKS:
        deck, per_run = after_dark_packs.PACKS[kind]
        pool = len(deck)
    elif kind is ActivityKind.GUESS_ME:
        pool, per_run = len(CONTENT.guess_me_questions), CONTENT.guess_me_rounds
    else:  # a written game: one question a run
        pool, per_run = len(CONTENT.written_questions[kind]), 1
    return math.ceil(pool / per_run)


async def _last_seen(db: AsyncSession, match: Match, kind: ActivityKind) -> dict[str, datetime]:
    """When this Duo last had each question of ``kind``: question id → ``created_at`` of
    the latest earlier run that dealt it (``content["questions"]``; a written kind's one
    ``content["question"]``), among its latest ``_seen_window`` runs. An ended run wasn't
    played, so it doesn't count; a Quiz Battle's does, because a question once opened is
    used and ending can't bring it back.

    Aggregated in SQL: one row a question, however long the Duo has played."""
    counted = [ActivityRun.match_id == match.id, ActivityRun.kind == kind]
    if kind is not ActivityKind.QUIZ_BATTLE:
        counted.append(NOT_ENDED)
    latest = (
        select(ActivityRun.content, ActivityRun.created_at)
        .where(*counted)
        .order_by(ActivityRun.created_at.desc(), ActivityRun.id.desc())
        .limit(_seen_window(kind))
        .subquery()
    )
    if kind in rules.WRITTEN_KINDS:
        dealt: ColumnElement[str] = latest.c.content["question"].astext
    else:
        dealt = func.jsonb_array_elements_text(latest.c.content["questions"])
    runs = select(dealt.label("question"), latest.c.created_at).subquery()
    rows = await db.execute(
        select(runs.c.question, func.max(runs.c.created_at))
        .where(runs.c.question.is_not(None))
        .group_by(runs.c.question)
    )
    return dict(rows.tuples().all())


async def _new_content(
    db: AsyncSession, match: Match, kind: ActivityKind, viewer: uuid.UUID
) -> dict[str, Any]:
    """What the server picks for a new run.

    The question games deal the questions the Duo had longest ago (or never) first,
    in a random order (``rules.fresh_order``, ``_last_seen``); the other games' history
    includes ended runs, so a board role or private word isn't repeated just because a
    run was ended.
    """
    if kind in {
        ActivityKind.TIC_TAC_TOE,
        ActivityKind.DOTS_AND_BOXES,
        ActivityKind.PETALS,
        ActivityKind.ROUGH_SKETCH,
        ActivityKind.CHESS,
        ActivityKind.LUDO,
        ActivityKind.WORD_BATTLE,
    }:
        earlier_games = await _earlier_of_kind(db, match, kind)
        pair = (match.user_low_id, match.user_high_id)
        if kind is ActivityKind.CHESS:
            return chess.new_content(match, viewer, earlier_games)
        if kind is ActivityKind.LUDO:
            return ludo.new_content(match, viewer, earlier_games)
        if kind is ActivityKind.WORD_BATTLE:
            return word.new_content(pair, earlier_games, rand=secrets.randbelow)
        if kind is ActivityKind.TIC_TAC_TOE:
            return ttt.new_content(match, viewer, earlier_games)
        if kind is ActivityKind.DOTS_AND_BOXES:
            return dots.new_content(match, viewer, earlier_games)

        if kind is ActivityKind.PETALS:
            return petals.new_content(match, viewer, earlier_games, rand=secrets.randbelow)
        return sketch.new_content(match, viewer, earlier_games, rand=secrets.randbelow)

    if kind is ActivityKind.QUIZ_BATTLE:
        pair = (match.user_low_id, match.user_high_id)
        return quiz.new_content(pair, await _last_seen(db, match, kind), rng=_RNG)
    if kind in rules.CHOICE_KINDS:
        last_seen = await _last_seen(db, match, kind)
        order = rules.fresh_order(CONTENT.choice_questions[kind], last_seen, _RNG)
        if kind is ActivityKind.THIS_OR_THAT:
            hand = this_or_that.deal(order, CONTENT.choice_cards[kind])
            return {"questions": hand, "v": this_or_that.HAND}
        return {"questions": order[: CONTENT.choice_rounds[kind]]}
    if kind in after_dark_packs.PACKS:
        return after_dark_packs.pack_content(
            match, kind, await _last_seen(db, match, kind), rng=_RNG
        )
    if kind is ActivityKind.SWIM_TEAM:
        # The lanes' seed: the server's randomness, stored, and new for every swim.
        return swim.new_content(match, viewer, secrets.randbits(31))

    if kind is ActivityKind.TRUTH_OR_DARE:
        # The latest runs (ended ones too): a card shown is a card used.
        played = await _earlier_of_kind(db, match, kind)
        return truth.new_content(match, viewer, played, rand=secrets.randbelow)
    if kind in (ActivityKind.WHO_MORE_LIKELY, ActivityKind.NEVER_HAVE_I_EVER):
        likely = kind is ActivityKind.WHO_MORE_LIKELY
        ids = CONTENT.likely_ids if likely else CONTENT.never_ids
        rounds = CONTENT.likely_rounds if likely else CONTENT.never_rounds
        order = rules.fresh_order(ids, await _last_seen(db, match, kind), _RNG)
        # A pick of who is stored absolute, so the run keeps both members' ids.
        ids_of_both = [str(match.user_low_id), str(match.user_high_id)]
        return {"questions": order[:rounds], "members": ids_of_both}
    if kind is ActivityKind.GUESS_ME:
        members = [match.user_low_id, match.user_high_id]
        content = rules.guess_me_content(
            await _last_seen(db, match, kind), await _profile_answers(db, members), rng=_RNG
        )
        if not content["questions"]:
            raise conflict("nothing_to_guess", "There's nothing to guess about yet.")
        return content
    if kind in rules.WRITTEN_KINDS:
        last_seen = await _last_seen(db, match, kind)
        return {"question": rules.fresh_order(CONTENT.written_questions[kind], last_seen, _RNG)[0]}

    if kind is ActivityKind.NAME_PLACE_ANIMAL_THING:
        letters = _RNG.sample(CONTENT.name_letters, CONTENT.name_rounds)
        return {"members": [str(match.user_low_id), str(match.user_high_id)], "letters": letters}
    if kind is ActivityKind.BOOK_CRICKET:
        other = match.user_high_id if viewer == match.user_low_id else match.user_low_id
        return {"order": [str(viewer), str(other)]}
    if kind is ActivityKind.MOVIE_PICK:
        return {"rounds": [rules.movie_options([], rng=_RNG)]}
    return {}


def _history_window(kind: ActivityKind) -> int:
    """How many of the latest runs a game's picker uses, ended ones included: only the
    last game's order for Tic-tac-toe, Chess and Ludo; for the word and card games,
    as many runs as it takes to use their whole pool once (anything older could only be
    repeated anyway).
    Never the Duo's whole history, which one member can grow by starting and ending."""
    if kind in (ActivityKind.TIC_TAC_TOE, ActivityKind.CHESS, ActivityKind.LUDO):
        return 1
    # Ended runs count too: a rack once opened is used, so ending a game can't bring
    # the same ones back to be played again.
    if kind is ActivityKind.WORD_BATTLE:
        return math.ceil(len(word.RACK_WORDS) / word.ROUNDS)
    if kind is ActivityKind.PETALS:
        return math.ceil(len(PRIVATE.petals_words) / CONTENT.petals_offers)
    if kind is ActivityKind.ROUGH_SKETCH:
        return len(PRIVATE.sketch_words)
    if kind is ActivityKind.TRUTH_OR_DARE:
        return math.ceil(max(len(PRIVATE.truths), len(PRIVATE.dares)) / truth.TURNS)
    return 0  # Dots & Boxes: the starter goes first, whatever came before


async def _earlier_of_kind(
    db: AsyncSession, match: Match, kind: ActivityKind
) -> list[dict[str, Any]]:
    """The latest prior runs of a game that its picker uses (``_history_window``),
    ended runs included, oldest first."""
    window = _history_window(kind)
    if window == 0:
        return []
    rows = await db.scalars(
        select(ActivityRun.content)
        .where(ActivityRun.match_id == match.id, ActivityRun.kind == kind)
        .order_by(ActivityRun.created_at.desc(), ActivityRun.id.desc())
        .limit(window)
    )
    return list(reversed(rows.all()))


async def start(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    kind: ActivityKind,
    *,
    before_new: Callable[[uuid.UUID], Awaitable[None]] | None = None,
) -> tuple[RunOut, bool]:
    """The Duo's open run of ``kind``, or a new one (True: created now).

    ``before_new(duo_id)`` runs only for a member, and only when a new run is about
    to be made (resuming the open one never calls it), before anything is spent: the
    router counts the Duo's daily starts there, so nobody else can spend them."""
    match, partner = await member_duo(db, viewer, duo_id)
    # Before anything is spent: an After dark game can't start while it's off. Its
    # switches are read under the same share lock on the Duo that _locked_run takes
    # (and before any run is touched, the same order): a switch-off under way
    # finishes first and this start is refused, or the start does and the switch waits.
    if kind in after_dark.AFTER_DARK_KINDS:
        await db.execute(select(Match.id).where(Match.id == match.id).with_for_update(read=True))
    await after_dark.refuse_if_off(db, match.id, kind)
    open_run = await _open_run(db, match.id, kind)
    created = False
    if open_run is None:
        if before_new is not None:
            await before_new(match.id)
        await allowances.spend(db, viewer, "feature_use")
        content = await _new_content(db, match, kind, viewer)
        run_id = await db.scalar(
            insert(ActivityRun)
            .values(
                id=uuid.uuid4(),
                match_id=match.id,
                kind=kind,
                status=ActivityRunStatus.OPEN,
                started_by_id=viewer,
                content=content,
            )
            .on_conflict_do_nothing(
                index_elements=[ActivityRun.match_id, ActivityRun.kind],
                # The partial index's own predicate, as written (not a bound value).
                index_where=text("status <> 'completed'"),
            )
            .returning(ActivityRun.id)
        )
        if run_id is not None:
            created = True
            open_run = await db.get(ActivityRun, run_id)
            assert open_run is not None
            emit(db, ACTIVITY_CHANGED, _changed(open_run, "started", viewer))
            await db.commit()
        else:
            # The other member started it a moment ago: theirs is the Duo's run.
            open_run = await _open_run(db, match.id, kind)
            if open_run is None:  # pragma: no cover - it was just there
                raise conflict("activity_busy", "Try that again.")
    run = await db.get(ActivityRun, open_run.id, populate_existing=True)
    assert run is not None
    return (await views(db, cipher, viewer, partner, [run]))[0], created


async def _open_run(
    db: AsyncSession, match_id: uuid.UUID, kind: ActivityKind
) -> ActivityRun | None:
    result: ActivityRun | None = await db.scalar(
        select(ActivityRun).where(
            ActivityRun.match_id == match_id,
            ActivityRun.kind == kind,
            ActivityRun.status != ActivityRunStatus.COMPLETED,
        )
    )
    return result


# --- AC2: seal an answer -----------------------------------------------------------------------


async def _keep_moment(db: AsyncSession, run: ActivityRun, now: datetime) -> None:
    """The run's moment, unless it already has one (one per source)."""
    await moments.keep(
        db, run.match_id, MomentKind(run.kind.value), f"run:{run.id}", run_id=run.id, now=now
    )


async def _room_effects(
    db: AsyncSession, cipher: FieldCipher, run: ActivityRun, members: Sequence[uuid.UUID]
) -> None:
    """What a finished run changes in the shared rooms, in the same transaction:
    both songs of a swap join the Duo's queue, each added by its picker."""
    if run.kind is not ActivityKind.SONG_SWAP:
        return
    answers = (await _answers(db, cipher, [run.id]))[run.id]
    picks = [
        (str(answers[(member, "pick")]["trackId"]), member)
        for member in members
        if (member, "pick") in answers
    ]
    await music.add_tracks(db, run.match_id, picks)


async def _first_of_kind(db: AsyncSession, run: ActivityRun) -> bool:
    """No earlier play of this kind finished (an ended one wasn't played)."""
    earlier = await db.scalar(
        select(func.count())
        .select_from(ActivityRun)
        .where(
            ActivityRun.match_id == run.match_id,
            ActivityRun.kind == run.kind,
            ActivityRun.status == ActivityRunStatus.COMPLETED,
            NOT_ENDED,
            ActivityRun.id != run.id,
        )
    )
    return not earlier


def _now() -> datetime:
    """The time an answer is taken at (a seam for tests that need a later one)."""
    return datetime.now(UTC)


async def _within_plan(
    db: AsyncSession, viewer: uuid.UUID, kind: ActivityKind, words: str, now: datetime
) -> None:
    """What's typed in a game reaches the other member as words, so it holds the Free
    plan's shape the way a Free message does (``chat.contact``): where the plan limits
    messages, it carries no contact details. A paid plan's words are not read."""
    plan = await effective_plan(db, viewer, now)
    if plan.message_char_limit is not None:
        # "Instagram" is a fair Thing: in that game only a number, handle or link is refused.
        platforms = kind is not ActivityKind.NAME_PLACE_ANIMAL_THING
        refuse_contact_details(words, "answer", platforms=platforms)


async def answer(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    body: AnswerIn,
) -> tuple[RunOut, bool]:
    """Seals one answer (True: sealed now; False: a retry of the same command)."""
    match, partner = await member_duo(db, viewer, duo_id)
    run = await _locked_run(db, match, run_id)
    answers = (await _answers(db, cipher, [run.id]))[run.id]

    now = _now()
    retry = await db.scalar(
        select(ActivityAnswer).where(
            ActivityAnswer.run_id == run.id,
            ActivityAnswer.user_id == viewer,
            ActivityAnswer.client_command_id == body.client_command_id,
        )
    )
    if retry is not None:
        if retry.round_key != body.round_key or answers.get(
            (viewer, retry.round_key)
        ) != rules.clean_answer(
            run, viewer, body.round_key, body.answer, answers, rand=secrets.randbelow, now=now
        ):
            raise unprocessable(
                "client_command_id_reused", "That command id was already used for another answer."
            )
        await db.commit()
        return (await views(db, cipher, viewer, partner, [run]))[0], False

    if run.status is not ActivityRunStatus.OPEN:
        raise conflict("run_closed", "This activity has finished.")
    if (viewer, body.round_key) in answers:
        raise conflict("already_answered", "You've already answered that.")
    cleaned = rules.clean_answer(
        run, viewer, body.round_key, body.answer, answers, rand=secrets.randbelow, now=now
    )
    if words := rules.words_in(run.kind, cleaned):
        # Read with what they've already written in this run, so a number split over a
        # sheet's fields, its rounds, guesses or truths is still one number.
        earlier = [rules.words_in(run.kind, a) for (by, _key), a in answers.items() if by == viewer]
        await _within_plan(db, viewer, run.kind, "\n".join([*earlier, words]), now)

    db.add(
        ActivityAnswer(
            run_id=run.id,
            user_id=viewer,
            round_key=body.round_key,
            client_command_id=body.client_command_id,
            payload=_encrypt(cipher, run.id, cleaned),
            created_at=now,
        )
    )
    answers = {**answers, (viewer, body.round_key): cleaned}
    members = (viewer, partner)
    _touch(run, now)
    hand = this_or_that.is_hand(run)
    # Ids only: what was answered is never in an event (nor, in a hand, which).
    emit(
        db,
        ACTIVITY_CHANGED,
        _changed(run, "answered", viewer, None if hand else body.round_key),
    )
    # A hand reveals nothing a round at a time: all of it comes with "completed".
    rounds_reveal = not hand and (
        run.kind in rules.SEALED_ROUND_KINDS
        or run.kind
        in (
            ActivityKind.MOVIE_PICK,
            ActivityKind.NAME_PLACE_ANIMAL_THING,
            ActivityKind.QUIZ_BATTLE,
            ActivityKind.WORD_BATTLE,
        )
    )
    # Opening a round (``r<n>-open``) is never a reveal, even when both have.
    if (
        rounds_reveal
        and not body.round_key.endswith("-open")
        and rules.round_revealed(answers, members, body.round_key)
    ):
        emit(db, ACTIVITY_CHANGED, _changed(run, "revealed", viewer, body.round_key))
    if rules.all_in(run, members, answers):
        run.status = ActivityRunStatus.READY
        run.ready_at = now
        emit(db, ACTIVITY_CHANGED, _changed(run, "ready", viewer))
    elif rules.complete(run, members, answers):
        first = await _first_of_kind(db, run)
        run.status = ActivityRunStatus.COMPLETED
        run.completed_at = now
        if (outcome := rules.outcome_of(run, members, answers)) is not None:
            run.outcome = outcome
        if rules.keeps_moment(run, members, answers, first):
            await _keep_moment(db, run, now)
        emit(db, ACTIVITY_CHANGED, _changed(run, "completed", viewer))
    await db.commit()
    await db.refresh(run)
    return (await views(db, cipher, viewer, partner, [run]))[0], True


# --- AC3: reveal -------------------------------------------------------------------------------


async def _reveal_ready(
    db: AsyncSession,
    cipher: FieldCipher,
    run: ActivityRun,
    members: Sequence[uuid.UUID],
    by: uuid.UUID | None,
    now: datetime,
) -> None:
    """Completes a READY run (both answers in) with its result: the outcome, the
    moment and what it changes in the rooms. A reveal, End game on a ready run, and
    the idle sweep all finish one this way, so a shared result is never thrown away."""
    run.status = ActivityRunStatus.COMPLETED
    run.completed_at = now
    answers = (await _answers(db, cipher, [run.id]))[run.id]
    if (outcome := rules.outcome_of(run, members, answers)) is not None:
        run.outcome = outcome
    _touch(run, now)
    await _keep_moment(db, run, now)
    await _room_effects(db, cipher, run, members)
    emit(db, ACTIVITY_CHANGED, _changed(run, "revealed", by))


async def reveal(
    db: AsyncSession, cipher: FieldCipher, viewer: uuid.UUID, duo_id: uuid.UUID, run_id: uuid.UUID
) -> RunOut:
    """Both answers, once both are sealed (425 ``not_ready`` before). Revealing
    completes the run and keeps its moment; asking again returns the same."""
    match, partner = await member_duo(db, viewer, duo_id)
    run = await _locked_run(db, match, run_id)
    if run.status is ActivityRunStatus.OPEN:
        raise rules.not_ready()
    if run.status is ActivityRunStatus.READY:
        await _reveal_ready(db, cipher, run, (viewer, partner), viewer, datetime.now(UTC))
    await db.commit()
    await db.refresh(run)
    return (await views(db, cipher, viewer, partner, [run]))[0]


# --- AC4: the first-hangout plan ---------------------------------------------------------------


async def save_plan(
    db: AsyncSession, cipher: FieldCipher, viewer: uuid.UUID, duo_id: uuid.UUID, run_id: uuid.UUID
) -> RunOut:
    """Pins a revealed first-hangout plan to the Duo (one at a time)."""
    match, partner = await member_duo(db, viewer, duo_id, lock=True)
    run = await _locked_run(db, match, run_id)
    if run.kind is not ActivityKind.FIRST_HANGOUT:
        raise unprocessable("not_a_plan", "Only a first hangout can be saved as your plan.")
    if run.status is not ActivityRunStatus.COMPLETED:
        raise rules.not_ready()
    if "ended" in (run.outcome or {}):
        raise conflict("plan_ended", "That hangout was ended before you both picked.")
    if run.saved_at is None:
        now = datetime.now(UTC)
        await db.execute(
            update(ActivityRun)
            .where(
                ActivityRun.match_id == match.id,
                ActivityRun.saved_at.is_not(None),
                ActivityRun.id != run.id,
            )
            .values(saved_at=None, version=ActivityRun.version + 1)
        )
        run.saved_at = now
        _touch(run, now)
        emit(db, ACTIVITY_CHANGED, _changed(run, "updated", viewer))
    await db.commit()
    await db.refresh(run)
    return (await views(db, cipher, viewer, partner, [run]))[0]


# --- "What should we watch?": another round, and settling on a film ----------------------------


async def next_round(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    after: int,
) -> RunOut:
    """Round ``after + 1`` with films not picked yet. Asked twice (or by both), it's
    the same round."""
    match, partner = await member_duo(db, viewer, duo_id)
    run = await _locked_run(db, match, run_id)
    if run.kind is not ActivityKind.MOVIE_PICK:
        raise unprocessable("not_a_movie_pick", "Only a movie pick has rounds of films.")
    if run.status is not ActivityRunStatus.OPEN:
        raise conflict("run_closed", "This activity has finished.")
    rounds = rules.movie_rounds(run)
    if after == len(rounds):
        answers = (await _answers(db, cipher, [run.id]))[run.id]
        if not rules.round_revealed(answers, (viewer, partner), f"r{after}"):
            raise rules.not_ready()
        if len(rounds) >= CONTENT.movie_max_rounds:
            raise conflict("no_more_rounds", "Time to choose together.")
        now = datetime.now(UTC)
        options = rules.movie_options(rules.picked_movies(answers), rng=_RNG)
        run.content = {**run.content, "rounds": [*rounds, options]}
        _touch(run, now)
        emit(db, ACTIVITY_CHANGED, _changed(run, "updated", viewer))
    elif after > len(rounds):
        raise unprocessable("answer_invalid", "There's no such round yet.", {"after": "unknown"})
    await db.commit()
    await db.refresh(run)
    return (await views(db, cipher, viewer, partner, [run]))[0]


async def choose_movie(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    run_id: uuid.UUID,
    movie_id: str,
) -> RunOut:
    """Settles on a film one of you picked in a revealed round. ``together`` when
    you both picked it in the latest round. Completes the run, with its moment."""
    match, partner = await member_duo(db, viewer, duo_id)
    run = await _locked_run(db, match, run_id)
    if run.kind is not ActivityKind.MOVIE_PICK:
        raise unprocessable("not_a_movie_pick", "Only a movie pick settles on a film.")
    if run.status is ActivityRunStatus.COMPLETED:
        if (run.outcome or {}).get("movieId") != movie_id:
            raise conflict("run_closed", "You've already chosen a film.")
    else:
        answers = (await _answers(db, cipher, [run.id]))[run.id]
        members = (viewer, partner)
        revealed = [
            key
            for key in rules.round_keys(run, viewer)
            if rules.round_revealed(answers, members, key)
        ]
        picks = {answers[(member, key)]["movieId"] for key in revealed for member in members}
        if movie_id not in picks:
            raise unprocessable(
                "answer_invalid", "Choose one of the films you picked.", {"movieId": "not_picked"}
            )
        latest = revealed[-1]
        together = all(answers[(member, latest)]["movieId"] == movie_id for member in members)
        now = datetime.now(UTC)
        run.status = ActivityRunStatus.COMPLETED
        run.completed_at = now
        run.outcome = {"movieId": movie_id, "together": together}
        if (outcome := rules.outcome_of(run, members, answers)) is not None:
            run.outcome = outcome
        _touch(run, now)
        await _keep_moment(db, run, now)
        # The Movie Room cues the film, for both.
        await media.set_movie(db, match.id, movie_id, viewer)
        emit(db, ACTIVITY_CHANGED, _changed(run, "completed", viewer))
    await db.commit()
    await db.refresh(run)
    return (await views(db, cipher, viewer, partner, [run]))[0]


# --- end a game ---------------------------------------------------------------------------------


def _end_run(db: AsyncSession, run: ActivityRun, by: uuid.UUID | None, now: datetime) -> None:
    """Completes an unfinished run as ended: no result, no moment, and the slot is free."""
    run.status = ActivityRunStatus.COMPLETED
    run.completed_at = now
    run.outcome = {"ended": {"by": None if by is None else str(by)}}
    _touch(run, now)
    # An idle end is nobody's: it isn't credited to whoever started the game.
    emit(db, ACTIVITY_CHANGED, _changed(run, "completed", by))


async def end(
    db: AsyncSession, cipher: FieldCipher, viewer: uuid.UUID, duo_id: uuid.UUID, run_id: uuid.UUID
) -> RunOut:
    """Either member ends an unfinished run; a finished one is returned as is. A run
    with both answers in (ready to reveal) is revealed instead: ending never throws
    away a result you both made, or shows one answer without the other."""
    match, partner = await member_duo(db, viewer, duo_id)
    run = await _locked_run(db, match, run_id)
    now = datetime.now(UTC)
    if run.status is ActivityRunStatus.READY:
        await _reveal_ready(db, cipher, run, (viewer, partner), viewer, now)
    elif run.status is not ActivityRunStatus.COMPLETED:
        _end_run(db, run, viewer, now)
    await db.commit()
    await db.refresh(run)
    return (await views(db, cipher, viewer, partner, [run]))[0]


async def end_idle(
    db: AsyncSession, cipher: FieldCipher, now: datetime, *, limit: int = IDLE_BATCH
) -> int:
    """The housekeeping job's batch: ends up to ``limit`` unfinished runs nobody touched
    for 14 days, the longest-quiet first (a ready one is revealed, as End game does).
    The caller commits. Returns how many."""
    runs = (
        await db.scalars(
            select(ActivityRun)
            .where(
                ActivityRun.status != ActivityRunStatus.COMPLETED,
                ActivityRun.updated_at < now - IDLE_AFTER,
            )
            .order_by(ActivityRun.updated_at, ActivityRun.id)
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
    ).all()
    for run in runs:
        if run.status is ActivityRunStatus.READY:
            match = await db.get(Match, run.match_id)
            assert match is not None
            members = (match.user_low_id, match.user_high_id)
            await _reveal_ready(db, cipher, run, members, None, now)
        else:
            _end_run(db, run, None, now)
    return len(runs)


async def end_idle_job(db: AsyncSession, cipher: FieldCipher) -> int:
    """Ends every idle run, a batch per transaction, so a backlog never holds one
    long lock: a batch that came back full means there may be more."""
    now = datetime.now(UTC)
    batch = IDLE_BATCH
    total = 0
    while True:
        ended = await end_idle(db, cipher, now, limit=batch)
        await db.commit()
        total += ended
        if ended < batch:
            return total


# --- AC5: reading ------------------------------------------------------------------------------


async def list_runs(
    db: AsyncSession,
    cipher: FieldCipher,
    viewer: uuid.UUID,
    duo_id: uuid.UUID,
    *,
    kind: ActivityKind | None,
    open_only: bool | None,
    limit: int,
) -> RunsPage:
    match, partner = await member_duo(db, viewer, duo_id)
    query = select(ActivityRun).where(ActivityRun.match_id == match.id)
    hidden = await after_dark.hidden_kinds(db, match.id)
    if hidden:
        query = query.where(ActivityRun.kind.not_in(hidden))
    if kind is not None:
        query = query.where(ActivityRun.kind == kind)
    if open_only is True:
        query = query.where(ActivityRun.status != ActivityRunStatus.COMPLETED)
    elif open_only is False:
        query = query.where(ActivityRun.status == ActivityRunStatus.COMPLETED)
    runs = (
        await db.scalars(query.order_by(ActivityRun.updated_at.desc(), ActivityRun.id).limit(limit))
    ).all()
    # A run left out shortens the page; the page is still these ``limit`` runs.
    return RunsPage(items=await views(db, cipher, viewer, partner, runs, listed=True))


async def get_run(
    db: AsyncSession, cipher: FieldCipher, viewer: uuid.UUID, duo_id: uuid.UUID, run_id: uuid.UUID
) -> RunOut:
    match, partner = await member_duo(db, viewer, duo_id)
    run = await db.scalar(
        select(ActivityRun).where(ActivityRun.id == run_id, ActivityRun.match_id == match.id)
    )
    if run is None:
        raise run_not_found()
    await after_dark.refuse_if_off(db, match.id, run.kind)
    return (await views(db, cipher, viewer, partner, [run]))[0]
