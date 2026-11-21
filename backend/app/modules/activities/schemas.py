"""Duo activity DTOs (AC1 to AC5).

A run is always shown as one member sees it (``RunOut``): ``mine`` is theirs,
``theirs`` is the other member's, and the other member's answer appears only
once the activity's rules reveal it. Before that, all a member learns is *that*
the other has answered (``partnerAnswered``), never what.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import Field

from app.core.schemas import ApiModel
from app.db.enums import ActivityKind, MomentKind

Side = Literal["me", "them"]
# The run from the member's side: their move, waiting for the other, both in, or done.
ViewerStatus = Literal["inProgress", "waitingForPartner", "readyToReveal", "completed"]

COMMAND_ID_PATTERN = r"^[A-Za-z0-9_-]{8,64}$"
ROUND_KEY_PATTERN = r"^[a-z0-9-]{1,40}$"


# --- requests ----------------------------------------------------------------------------------


class RunStart(ApiModel):
    kind: ActivityKind


class ChoiceAnswer(ApiModel):
    """This or That, Would You Rather: the option picked (0 or 1)."""

    type: Literal["choice"]
    choice: int = Field(ge=0, le=1)


class PointAnswer(ApiModel):
    """Who's More Likely: who the member points at."""

    type: Literal["point"]
    at: Side


class HaveAnswer(ApiModel):
    """Never Have I Ever: whether the member has."""

    type: Literal["have"]
    have: bool


class GuessAnswer(ApiModel):
    """Guess Me (an option) and Two Truths (which statement isn't true)."""

    type: Literal["guess"]
    guess: int = Field(ge=0, le=9)


class StatementsAnswer(ApiModel):
    """Two Truths: the author's three statements, and which one isn't true."""

    type: Literal["statements"]
    statements: list[str] = Field(min_length=1, max_length=5)
    lie_index: int = Field(ge=0, le=4)


class TextAnswer(ApiModel):
    """Our Questions, Campus Memories."""

    type: Literal["text"]
    text: str = Field(max_length=2000)


class HangoutAnswer(ApiModel):
    type: Literal["hangout"]
    where: list[str] = Field(max_length=10)
    mood: list[str] = Field(max_length=10)
    when: list[str] = Field(max_length=10)


class BingoAnswer(ApiModel):
    type: Literal["bingo"]
    marks: list[str] = Field(max_length=40)


class TrackAnswer(ApiModel):
    """Song Swap: the track picked for the other member."""

    type: Literal["track"]
    track_id: str = Field(max_length=80)


Throw = Literal["stone", "paper", "scissors"]


class ThrowAnswer(ApiModel):
    """Stone Paper Scissors: the throw for the round."""

    type: Literal["throw"]
    throw: Throw


class OpenAnswer(ApiModel):
    """Name Place Animal Thing: opens a round, which starts the member's clock."""

    type: Literal["open"]


class NameAnswer(ApiModel):
    """Name Place Animal Thing: a round's four words (each may be blank)."""

    type: Literal["names"]
    name: str = Field(max_length=200)
    place: str = Field(max_length=200)
    animal: str = Field(max_length=200)
    thing: str = Field(max_length=200)


class BallAnswer(ApiModel):
    """Book Cricket: the next ball, a page opened by the server (nothing to choose)."""

    type: Literal["ball"]


class MovieAnswer(ApiModel):
    """A round of "What should we watch?"."""

    type: Literal["movie"]
    movie_id: str = Field(max_length=80)


Answer = Annotated[
    ChoiceAnswer
    | PointAnswer
    | HaveAnswer
    | GuessAnswer
    | StatementsAnswer
    | TextAnswer
    | HangoutAnswer
    | BingoAnswer
    | TrackAnswer
    | MovieAnswer
    | ThrowAnswer
    | OpenAnswer
    | NameAnswer
    | BallAnswer,
    Field(discriminator="type"),
]


class AnswerIn(ApiModel):
    """One sealed answer (AC2). ``clientCommandId`` names it: sending it again
    returns the run as it is, without answering twice. ``roundKey`` says which
    part of the run it answers (a question id, ``answer``, ``statements``…)."""

    client_command_id: str = Field(pattern=COMMAND_ID_PATTERN)
    round_key: str = Field(pattern=ROUND_KEY_PATTERN)
    answer: Answer


class NextRound(ApiModel):
    """Another round of "What should we watch?", after round ``after``. Both members
    asking at once get the same round."""

    after: int = Field(ge=1, le=20)


class ChooseMovie(ApiModel):
    movie_id: str = Field(max_length=80)


# --- responses ---------------------------------------------------------------------------------


class MomentOut(ApiModel):
    """The moment a run left in the Duo (the app words it from the run)."""

    id: uuid.UUID
    kind: MomentKind
    created_at: datetime


class RunBase(ApiModel):
    id: uuid.UUID
    status: ViewerStatus
    started_by: Side
    started_at: datetime
    updated_at: datetime
    completed_at: datetime | None
    # Completed by End game or after two weeks quiet: no result, no moment, not played.
    ended: bool
    # Goes up with every change: of two copies of a run, the higher is newer.
    version: int
    moment: MomentOut | None


class ChoiceRoundOut(ApiModel):
    question_id: str
    mine: int
    theirs: int


class SealedChoiceOut(ApiModel):
    question_id: str
    mine: int


class ChoiceRunOut(RunBase):
    """Rounds reveal one at a time, as soon as both have picked."""

    kind: Literal["this_or_that", "would_you_rather"]
    question_ids: list[str]
    rounds: list[ChoiceRoundOut]
    # The member's own picks the other hasn't matched yet.
    sealed: list[SealedChoiceOut]
    # Questions the other has picked on that the member hasn't: no pick shown.
    partner_answered: list[str]


class LikelyRoundOut(ApiModel):
    question_id: str
    mine: Side
    theirs: Side


class SealedLikelyOut(ApiModel):
    question_id: str
    mine: Side


class LikelyRunOut(RunBase):
    """Who's More Likely: each points at one of the two; a round reveals when both have."""

    kind: Literal["who_more_likely"]
    question_ids: list[str]
    rounds: list[LikelyRoundOut]
    sealed: list[SealedLikelyOut]
    partner_answered: list[str]


class NeverRoundOut(ApiModel):
    question_id: str
    mine: bool
    theirs: bool


class SealedNeverOut(ApiModel):
    question_id: str
    mine: bool


class NeverRunOut(RunBase):
    """Never Have I Ever: each says whether they have; a round reveals when both have."""

    kind: Literal["never_have_i_ever"]
    question_ids: list[str]
    rounds: list[NeverRoundOut]
    sealed: list[SealedNeverOut]
    partner_answered: list[str]


class TwoTruthsRunOut(RunBase):
    """The author writes three statements; the other finds the one that isn't true.
    The guesser sees the statements, never which is the lie until they've guessed."""

    kind: Literal["two_truths"]
    author: Side
    statements: list[str] | None
    lie_index: int | None
    guess: int | None


class GuessMePromptOut(ApiModel):
    question_id: str
    # About the other member: their real answer among ones they didn't pick.
    options: list[str]


class GuessMeRoundOut(ApiModel):
    question_id: str
    options: list[str]
    guess: int
    answer: int


class GuessMeRunOut(RunBase):
    """Each member guesses the other's own profile answers; each guess is revealed
    to the guesser as soon as it's made."""

    kind: Literal["guess_me"]
    question_ids: list[str]
    prompts: list[GuessMePromptOut]
    rounds: list[GuessMeRoundOut]
    partner_answered: list[str]


class WrittenRunOut(RunBase):
    kind: Literal["our_questions", "campus_memory"]
    question_id: str
    mine: str | None
    theirs: str | None
    partner_answered: bool


class HangoutPicksOut(ApiModel):
    where: list[str]
    mood: list[str]
    when: list[str]


class HangoutRunOut(RunBase):
    kind: Literal["first_hangout"]
    mine: HangoutPicksOut | None
    theirs: HangoutPicksOut | None
    partner_answered: bool
    # Pinned to the Duo as "our plan" (AC4).
    saved: bool


class BingoRunOut(RunBase):
    kind: Literal["campus_bingo"]
    mine: list[str] | None
    theirs: list[str] | None
    partner_answered: bool


class SongSwapRunOut(RunBase):
    """Track ids: ``mine`` is the member's pick for the other; ``theirs`` is for them."""

    kind: Literal["song_swap"]
    mine: str | None
    theirs: str | None
    partner_answered: bool


class MovieRoundOut(ApiModel):
    option_ids: list[str]
    mine: str | None
    theirs: str | None
    partner_picked: bool


class MoviePickRunOut(RunBase):
    """Rounds of films; each reveals once both have picked. It ends when one of you
    settles on a film (``chosenId``); ``together``: you both picked it."""

    kind: Literal["movie_pick"]
    rounds: list[MovieRoundOut]
    chosen_id: str | None
    together: bool | None


class SpsRoundOut(ApiModel):
    mine: Throw
    theirs: Throw
    # Who took the round; null for a tie.
    winner: Side | None


class SpsScoreOut(ApiModel):
    mine: int
    theirs: int


class SpsRunOut(RunBase):
    """Rounds of Stone Paper Scissors, one at a time; a round reveals once both have
    thrown. ``sealed`` is the member's own throw the other hasn't matched yet."""

    kind: Literal["stone_paper_scissors"]
    rounds: list[SpsRoundOut]
    sealed: Throw | None
    partner_threw: bool
    score: SpsScoreOut
    # Null while it is being played; "draw" when it ends level.
    winner: Side | Literal["draw"] | None


class NameFieldOut(ApiModel):
    mine: str
    theirs: str
    mine_score: int
    theirs_score: int


class NameFieldsOut(ApiModel):
    name: NameFieldOut
    place: NameFieldOut
    animal: NameFieldOut
    thing: NameFieldOut


class NameRoundOut(ApiModel):
    letter: str
    fields: NameFieldsOut


class NameTotalsOut(ApiModel):
    mine: int
    theirs: int


class NameRunOut(RunBase):
    """Name Place Animal Thing. ``openRound`` is the round the member has opened and
    not answered (its ``openLetter`` and ``openedAt`` start their clock); the letter
    of a round they haven't opened is never sent. ``sealed``: rounds they answered
    that the other hasn't; ``partnerAnswered``: the other's that they haven't."""

    kind: Literal["name_place_animal_thing"]
    open_round: int | None
    open_letter: str | None
    opened_at: datetime | None
    rounds: list[NameRoundOut]
    sealed: list[int]
    partner_answered: list[int]
    totals: NameTotalsOut
    winner: Side | Literal["draw"] | None


class BallOut(ApiModel):
    page: int
    result: Literal["runs", "noBall", "out"]
    runs: int


class InningsOut(ApiModel):
    batter: Side
    balls: list[BallOut]
    total: int
    legal_balls: int
    out: bool
    done: bool


class CricketRunOut(RunBase):
    """Book Cricket: one or two innings, every ball visible to both at once. ``batting`` is
    who bats now (null once it is over); ``target`` is the runs the chaser needs to win,
    set once the second innings begins."""

    kind: Literal["book_cricket"]
    innings: list[InningsOut]
    batting: Side | None
    target: int | None
    winner: Side | Literal["draw"] | None


RunOut = Annotated[
    ChoiceRunOut
    | LikelyRunOut
    | NeverRunOut
    | TwoTruthsRunOut
    | GuessMeRunOut
    | WrittenRunOut
    | HangoutRunOut
    | BingoRunOut
    | SongSwapRunOut
    | MoviePickRunOut
    | SpsRunOut
    | NameRunOut
    | CricketRunOut,
    Field(discriminator="kind"),
]


class RunsPage(ApiModel):
    """Runs of a Duo, most recently changed first (AC5)."""

    items: list[RunOut]


class ActivitySummary(ApiModel):
    """A Duo's activities at a glance (Matches, the Duo snapshot)."""

    # Runs ever started in the Duo.
    runs: int
    # When a run last became ready to reveal and is still waiting for it; null if none.
    ready_at: datetime | None


class LastScore(ApiModel):
    """A finished game's score, the viewer's side first."""

    mine: int
    theirs: int


class LastResult(ApiModel):
    """How the last finished run of a game went, from the viewer's side. Never a record."""

    winner: Literal["me", "them", "draw"] | None
    # A short neutral line, e.g. "23 to 22"; null for games without a result.
    summary: str | None
    # The same score as numbers, the viewer's first; null for games without a result.
    score: LastScore | None
    at: datetime


class GameSummary(ApiModel):
    """How often the Duo has played a game, and the last result."""

    played: int
    last: LastResult | None
