"""``view``: the only place a run becomes a DTO, and the other member's answer
appears only where it is revealed."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from app.db.enums import ActivityKind, ActivityRunStatus
from app.db.models import ActivityRun, DuoMoment
from app.modules.activities.rules import (
    chess,
    cricket,
    dots,
    ludo,
    npat,
    petals,
    quiz,
    sketch,
    swim,
    this_or_that,
    truth,
    ttt,
    word,
)
from app.modules.activities.rules.after_dark_packs import prompts_for
from app.modules.activities.rules.common import (
    CHOICE_KIND,
    CHOICE_KINDS,
    SINGLE_ROUND,
    WRITTEN_KIND,
    WRITTEN_KINDS,
    Answers,
    movie_rounds,
    round_keys,
    round_revealed,
    side_of,
)
from app.modules.activities.rules.sealed import complete, status_of
from app.modules.activities.schemas import (
    BallOut,
    ChoiceRoundOut,
    ChoiceRunOut,
    CricketRunOut,
    GuessMePromptOut,
    GuessMeRoundOut,
    GuessMeRunOut,
    HangoutPicksOut,
    HangoutRunOut,
    InningsOut,
    LikelyRoundOut,
    LikelyRunOut,
    MomentOut,
    MoviePickRunOut,
    MovieRoundOut,
    NameFieldOut,
    NameFieldsOut,
    NameRoundOut,
    NameRunOut,
    NameTotalsOut,
    NeverRoundOut,
    NeverRunOut,
    RunOut,
    SealedChoiceOut,
    SealedLikelyOut,
    SealedNeverOut,
    Side,
    SongSwapRunOut,
    WrittenRunOut,
)


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    moment: DuoMoment | None,
    *,
    listed: bool = False,
) -> RunOut:
    """The run as ``viewer`` sees it: their own answers, and the other's only once
    revealed."""
    base: dict[str, Any] = {
        "id": run.id,
        "status": status_of(run, viewer, partner, answers),
        "started_by": side_of(run.started_by_id, viewer),
        "started_at": run.created_at,
        "updated_at": run.updated_at,
        "completed_at": run.completed_at,
        "ended": "ended" in (run.outcome or {}),
        "version": run.version,
        "moment": (
            MomentOut(id=moment.id, kind=moment.kind, created_at=moment.created_at)
            if moment
            else None
        ),
    }
    members = (viewer, partner)
    done = run.status is ActivityRunStatus.COMPLETED
    mine = {key: value for (member, key), value in answers.items() if member == viewer}
    theirs = {key: value for (member, key), value in answers.items() if member == partner}

    if run.kind in CHOICE_KINDS:
        keys = round_keys(run, viewer)
        hand = this_or_that.is_hand(run)
        if hand:
            # A hand reveals whole, once both have answered every card (a run ended
            # before that never does); until then their count is all of theirs shown.
            shown = keys if complete(run, members, answers) else []
        else:
            shown = [key for key in keys if round_revealed(answers, members, key)]
        return ChoiceRunOut(
            **base,
            kind=CHOICE_KIND[run.kind],
            question_ids=keys,
            hand=hand,
            rounds=[
                ChoiceRoundOut(
                    question_id=key,
                    mine=mine[key]["choice"],
                    theirs=theirs[key]["choice"],
                    mine_flag=bool(mine[key].get("flag")),
                    theirs_flag=bool(theirs[key].get("flag")),
                )
                for key in shown
            ],
            sealed=[
                SealedChoiceOut(
                    question_id=key, mine=mine[key]["choice"], flag=bool(mine[key].get("flag"))
                )
                for key in keys
                if key in mine and key not in shown
            ],
            partner_answered=(
                [] if hand else [key for key in keys if key in theirs and key not in mine]
            ),
            partner_progress=sum(1 for key in keys if key in theirs),
        )

    if run.kind in (ActivityKind.WHO_MORE_LIKELY, ActivityKind.WHO_MORE_LIKELY_AFTER_DARK):
        keys = round_keys(run, viewer)

        def pointed(key: str, answer: dict[str, Any]) -> Side:
            return side_of(uuid.UUID(str(answer["at"])), viewer)

        return LikelyRunOut(
            **base,
            kind=(
                "who_more_likely_after_dark"
                if run.kind is ActivityKind.WHO_MORE_LIKELY_AFTER_DARK
                else "who_more_likely"
            ),
            question_ids=keys,
            prompts=prompts_for(run),
            rounds=[
                LikelyRoundOut(
                    question_id=key,
                    mine=pointed(key, mine[key]),
                    theirs=pointed(key, theirs[key]),
                )
                for key in keys
                if round_revealed(answers, members, key)
            ],
            sealed=[
                SealedLikelyOut(question_id=key, mine=pointed(key, mine[key]))
                for key in keys
                if key in mine and key not in theirs
            ],
            partner_answered=[key for key in keys if key in theirs and key not in mine],
        )

    if run.kind in (ActivityKind.NEVER_HAVE_I_EVER, ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK):
        keys = round_keys(run, viewer)
        return NeverRunOut(
            **base,
            kind=(
                "never_have_i_ever_after_dark"
                if run.kind is ActivityKind.NEVER_HAVE_I_EVER_AFTER_DARK
                else "never_have_i_ever"
            ),
            question_ids=keys,
            prompts=prompts_for(run),
            rounds=[
                NeverRoundOut(question_id=key, mine=mine[key]["have"], theirs=theirs[key]["have"])
                for key in keys
                if round_revealed(answers, members, key)
            ],
            sealed=[
                SealedNeverOut(question_id=key, mine=mine[key]["have"])
                for key in keys
                if key in mine and key not in theirs
            ],
            partner_answered=[key for key in keys if key in theirs and key not in mine],
        )

    if run.kind is ActivityKind.GUESS_ME:
        keys = round_keys(run, viewer)
        prompts = {row["question"]: row for row in run.content["prompts"][str(viewer)]}
        return GuessMeRunOut(
            **base,
            kind="guess_me",
            question_ids=keys,
            prompts=[
                GuessMePromptOut(question_id=key, options=prompts[key]["options"]) for key in keys
            ],
            # A guess reveals the answer to the guesser: the other's own profile answer.
            rounds=[
                GuessMeRoundOut(
                    question_id=key,
                    options=prompts[key]["options"],
                    guess=mine[key]["guess"],
                    answer=prompts[key]["answer"],
                )
                for key in keys
                if key in mine
            ],
            partner_answered=[key for key in keys if key in theirs],
        )

    if run.kind is ActivityKind.NAME_PLACE_ANIMAL_THING:
        pair = npat.members_of(run)
        scored = npat.scores_of(run, pair, answers)
        totals = npat.totals_of(run, pair, answers)
        current = npat.open_round(viewer, answers)
        mine_done = set(npat.answered_rounds(viewer, answers))
        theirs_done = set(npat.answered_rounds(partner, answers))
        if not npat.finished(pair, answers):
            name_winner: Side | Literal["draw"] | None = None
        elif totals[viewer] == totals[partner]:
            name_winner = "draw"
        else:
            name_winner = "me" if totals[viewer] > totals[partner] else "them"
        return NameRunOut(
            **base,
            kind="name_place_animal_thing",
            open_round=current,
            open_letter=npat.letter_of(run, current) if current else None,
            opened_at=npat.opened_at(viewer, current, answers) if current else None,
            rounds=[
                NameRoundOut(
                    letter=npat.letter_of(run, n),
                    fields=NameFieldsOut(
                        **{
                            field: NameFieldOut(
                                mine=str(mine[f"r{n}"][field]),
                                theirs=str(theirs[f"r{n}"][field]),
                                mine_score=scored[n][viewer][field],
                                theirs_score=scored[n][partner][field],
                            )
                            for field in npat.FIELDS
                        }
                    ),
                )
                for n in sorted(scored)
            ],
            sealed=sorted(mine_done - theirs_done),
            partner_answered=sorted(theirs_done - mine_done),
            totals=NameTotalsOut(mine=totals[viewer], theirs=totals[partner]),
            winner=name_winner,
        )

    if run.kind is ActivityKind.BOOK_CRICKET:
        starter, chaser = cricket.order_of(run)
        first, second = cricket.innings(run, answers)
        total = cricket.totals_of(run, answers)
        who = cricket.batting(run, answers)
        if who is not None:
            cricket_winner: Side | Literal["draw"] | None = None
        elif total[viewer] == total[partner]:
            cricket_winner = "draw"
        else:
            cricket_winner = "me" if total[viewer] > total[partner] else "them"
        return CricketRunOut(
            **base,
            kind="book_cricket",
            innings=[
                InningsOut(
                    batter=side_of(batter, viewer),
                    balls=[BallOut(page=b.page, result=b.result, runs=b.runs) for b in state.balls],
                    total=state.total,
                    legal_balls=state.legal_balls,
                    out=state.out,
                    done=state.done,
                )
                for batter, state in ((starter, first), (chaser, second))
                if state is not None
            ],
            batting=None if who is None else side_of(who, viewer),
            target=cricket.target_of(first) if second is not None else None,
            winner=cricket_winner,
        )

    if run.kind is ActivityKind.MOVIE_PICK:
        outcome = run.outcome or {}
        rounds = []
        for n, options in enumerate(movie_rounds(run), start=1):
            key = f"r{n}"
            both = round_revealed(answers, members, key)
            rounds.append(
                MovieRoundOut(
                    option_ids=options,
                    mine=mine[key]["movieId"] if key in mine else None,
                    theirs=theirs[key]["movieId"] if both else None,
                    partner_picked=key in theirs,
                )
            )
        return MoviePickRunOut(
            **base,
            kind="movie_pick",
            rounds=rounds,
            chosen_id=outcome.get("movieId"),
            together=outcome.get("together"),
        )

    if run.kind is ActivityKind.TIC_TAC_TOE:
        return ttt.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.CHESS:
        return chess.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.LUDO:
        return ludo.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.QUIZ_BATTLE:
        return quiz.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.WORD_BATTLE:
        return word.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.TRUTH_OR_DARE:
        return truth.view(run, viewer, partner, answers, base)

    if run.kind is ActivityKind.SWIM_TEAM:
        return swim.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.DOTS_AND_BOXES:
        return dots.view(run, viewer, partner, answers, base)

    if run.kind is ActivityKind.PETALS:
        return petals.view(run, viewer, partner, answers, base)
    if run.kind is ActivityKind.ROUGH_SKETCH:
        return sketch.view(run, viewer, partner, answers, base, listed=listed)

    key = SINGLE_ROUND[run.kind]
    own = mine.get(key)
    # Revealed only once both have answered: a run ended (or left two weeks) with one
    # answer in completes too, and that answer stays sealed.
    other = theirs.get(key) if done and own is not None else None
    answered = key in theirs
    if run.kind in WRITTEN_KINDS:
        return WrittenRunOut(
            **base,
            kind=WRITTEN_KIND[run.kind],
            question_id=str(run.content["question"]),
            mine=own["text"] if own else None,
            theirs=other["text"] if other else None,
            partner_answered=answered,
        )
    if run.kind is ActivityKind.FIRST_HANGOUT:
        return HangoutRunOut(
            **base,
            kind="first_hangout",
            mine=HangoutPicksOut(**own) if own else None,
            theirs=HangoutPicksOut(**other) if other else None,
            partner_answered=answered,
            saved=run.saved_at is not None,
        )

    return SongSwapRunOut(
        **base,
        kind="song_swap",
        mine=own["trackId"] if own else None,
        theirs=other["trackId"] if other else None,
        partner_answered=answered,
    )
