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


SKETCH_SHAPE_MAX = 600


class MoveAnswer(ApiModel):
    """Tic-tac-toe, Dots & Boxes, Drop Four: one move. ``at`` is a cell (0-8), a line
    (0-39) or a column (0-6); each game refuses what its own board doesn't have."""

    type: Literal["move"]
    at: int = Field(ge=0, le=39)


class WordPickAnswer(ApiModel):
    """Petals: the setter's word, by its place among the three offered."""

    type: Literal["word_pick"]
    choice: int = Field(ge=0, le=2)


class LetterAnswer(ApiModel):
    """Petals: one guessed letter."""

    type: Literal["letter"]
    letter: str = Field(pattern=r"^[A-Z]$")


class StrokeIn(ApiModel):
    """One stroke: points as [x, y, t], board units 0-1000 and ms since the first touch."""

    points: list[Annotated[list[int], Field(min_length=3, max_length=3)]] = Field(
        min_length=1, max_length=SKETCH_SHAPE_MAX
    )


class SketchAnswer(ApiModel):
    """Rough Sketch: the whole drawing, sent once (draw, then send)."""

    type: Literal["sketch"]
    strokes: list[StrokeIn] = Field(min_length=1, max_length=SKETCH_SHAPE_MAX)


class WordGuessAnswer(ApiModel):
    """Rough Sketch: one guess at the word."""

    type: Literal["word_guess"]
    text: str = Field(max_length=40)


class RaceAnswer(ApiModel):
    """Egg Race: the moves from the start to the egg (U, D, L, R), and the time from
    the first move to the egg, in milliseconds."""

    type: Literal["race"]
    moves: str = Field(pattern=r"^[UDLR]{1,768}$")
    time_ms: int = Field(ge=0, le=3_600_000)


class SwimResultAnswer(ApiModel):
    """Swim Team: how far the two of you swam (millimetres) and in how many ticks
    (30 a second; at most 30 minutes). ``dropped``: the other phone went silent and
    this one is ending the swim where it got to."""

    type: Literal["swim_result"]
    distance: int = Field(ge=0, le=10_000_000)
    ticks: int = Field(ge=0, le=54_000)
    dropped: bool = False


class TodPickAnswer(ApiModel):
    """Truth or Dare: the turn's choice. The server draws the card."""

    type: Literal["tod_pick"]
    choice: Literal["truth", "dare"]


class TodReplyAnswer(ApiModel):
    """Truth or Dare: a truth answered (with ``text``) or skipped; a dare done or
    skipped (no text)."""

    type: Literal["tod_reply"]
    outcome: Literal["answered", "done", "skipped"]
    text: str | None = Field(default=None, max_length=2000)


class ChessMoveAnswer(ApiModel):
    """Chess: one move. Squares are 0-63 row by row from Black's side (a8 is 0, h1 is
    63); ``promotion`` is the piece a pawn reaching the last rank becomes."""

    type: Literal["chess_move"]
    from_square: int = Field(ge=0, le=63)
    to_square: int = Field(ge=0, le=63)
    promotion: Literal["q", "r", "b", "n"] | None = None


class ResignAnswer(ApiModel):
    """Chess, Ludo: the game goes to the other (it counts as theirs)."""

    type: Literal["resign"]


class TokenAnswer(ApiModel):
    """Ludo: which of your four tokens takes the roll."""

    type: Literal["token"]
    token: int = Field(ge=0, le=3)


class QuizAnswer(ApiModel):
    """Quiz Battle: the option picked for an opened question; -1 when the clock ran
    out before a pick (no answer, no points)."""

    type: Literal["quiz"]
    choice: int = Field(ge=-1, le=3)


class WordsAnswer(ApiModel):
    """Word Battle: the words made from an opened rack (each checked by the server)."""

    type: Literal["words"]
    words: list[Annotated[str, Field(max_length=7)]] = Field(max_length=40)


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
    | BallAnswer
    | MoveAnswer
    | WordPickAnswer
    | LetterAnswer
    | SketchAnswer
    | WordGuessAnswer
    | TodPickAnswer
    | TodReplyAnswer
    | RaceAnswer
    | SwimResultAnswer
    | ChessMoveAnswer
    | ResignAnswer
    | TokenAnswer
    | QuizAnswer
    | WordsAnswer,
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


class PromptOut(ApiModel):
    """An After Dark card's words, for a pack whose deck the app doesn't have."""

    id: str
    prompt: str


class LikelyRunOut(RunBase):
    """Who's More Likely (and its After Dark pack): each points at one of the two; a
    round reveals when both have. ``prompts`` words the run's own cards for the After
    Dark pack (the app has no copy of that deck); it's empty for the public pack."""

    kind: Literal["who_more_likely", "who_more_likely_after_dark"]
    question_ids: list[str]
    prompts: list[PromptOut]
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
    """Never Have I Ever (and its After Dark pack): each says whether they have; a
    round reveals when both have. ``prompts`` as for Who's More Likely."""

    kind: Literal["never_have_i_ever", "never_have_i_ever_after_dark"]
    question_ids: list[str]
    prompts: list[PromptOut]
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


class MoveOut(ApiModel):
    """One move: who made it, where (a cell, line or column), and when the server took it."""

    by: Side
    at: int
    made_at: datetime


class TttRunOut(RunBase):
    """Tic-tac-toe. ``mark``: the viewer's ("x" moves first). ``board``: nine cells, row by
    row. ``turn``: who moves next; null once completed. ``line``: the three winning
    cells, or null. ``winner``: null while playing and on an ended run."""

    kind: Literal["tic_tac_toe"]
    mark: Literal["x", "o"]
    board: list[Side | None]
    moves: list[MoveOut]
    turn: Side | None
    line: list[int] | None
    winner: Side | Literal["draw"] | None


class DotsMoveOut(MoveOut):
    """A line, and the boxes it closed (none, one or two, ascending)."""

    closed: list[int]


class BoxesOut(ApiModel):
    mine: int
    theirs: int


class DotsRunOut(RunBase):
    """Dots & Boxes, 4x4 boxes. ``lines``: 40, across lines 0-19 then down lines 20-39.
    ``boxes``: 16, row by row. Closing a box gives the mover another move."""

    kind: Literal["dots_and_boxes"]
    lines: list[Side | None]
    boxes: list[Side | None]
    moves: list[DotsMoveOut]
    turn: Side | None
    score: BoxesOut
    winner: Side | Literal["draw"] | None


class DiscOut(ApiModel):
    column: int
    row: int  # 0 is the bottom row


class DropFourRunOut(RunBase):
    """Drop Four, 7 columns x 6 rows. ``columns``: seven lists, each bottom first."""

    kind: Literal["drop_four"]
    columns: list[list[Side]]
    moves: list[MoveOut]
    turn: Side | None
    line: list[DiscOut] | None
    winner: Side | Literal["draw"] | None


class PetalsOfferOut(ApiModel):
    word: str
    hint: str


class PetalsGuessOut(ApiModel):
    letter: str
    hit: bool


class PetalsRunOut(RunBase):
    """Petals. Offers are only for the setter before the pick; the word is hidden from
    the guesser until completion. The hint and pattern are shared once picked."""

    kind: Literal["petals"]
    setter: Side
    offers: list[PetalsOfferOut] | None
    word: str | None
    hint: str | None
    pattern: list[str | None] | None
    guesses: list[PetalsGuessOut]
    wrong: int
    turn: Side | None
    winner: Side | None


class StrokeOut(ApiModel):
    points: list[list[int]]  # [x, y, t]


class SketchGuessOut(ApiModel):
    text: str
    right: bool


class TodTurnOut(ApiModel):
    """One turn of Truth or Dare, from its pick on: the card is shown to both."""

    number: int
    by: Side
    choice: Literal["truth", "dare"]
    card: str
    outcome: Literal["answered", "done", "skipped"] | None
    # A truth's answer, shown to the other once it's sent.
    text: str | None


class TruthOrDareRunOut(RunBase):
    """Truth or Dare: the turns picked so far, and whose turn (null once all six are in).
    The run's deck stays on the server; a card appears only once it's picked."""

    kind: Literal["truth_or_dare"]
    turns: list[TodTurnOut]
    turn: Side | None
    turn_number: int


class RaceResultOut(ApiModel):
    moves: str
    time_ms: int


class RaceRunOut(RunBase):
    """Egg Race: the maze (one hex digit of walls a cell: 1 up, 2 right, 4 down, 8 left),
    the viewer's own result, and the other's only once both have finished."""

    kind: Literal["egg_race"]
    cols: int
    rows: int
    walls: str
    start: tuple[int, int]
    egg: tuple[int, int]
    mine: RaceResultOut | None
    theirs: RaceResultOut | None
    partner_finished: bool
    winner: Literal["me", "them", "draw"] | None


class SwimRunOut(RunBase):
    """Swim Team: which side the viewer steers, the lanes' seed, whether their result
    is in, and the distance the two of you swam once the run is complete."""

    kind: Literal["swim_team"]
    role: Literal["left", "right"]
    seed: int
    submitted: bool
    distance: int | None


class SketchRunOut(RunBase):
    """Rough Sketch. The drawer always sees the word; the guesser sees it on completion.
    Strokes are only in single-run responses, not listed runs or realtime events."""

    kind: Literal["rough_sketch"]
    drawer: Side
    word: str | None
    has_drawing: bool
    strokes: list[StrokeOut] | None
    guesses: list[SketchGuessOut]
    turn: Side | None
    guessed: bool | None


class ChessMoveOut(ApiModel):
    """One move: who made it, from and to (0-63), what it became, what it took, and
    whether it gave check."""

    by: Side
    from_square: int
    to_square: int
    promotion: Literal["q", "r", "b", "n"] | None
    captured: str | None
    check: bool
    made_at: datetime


class ChessLegalOut(ApiModel):
    """A move the viewer may make now; ``promotes``: it asks which piece."""

    from_square: int
    to_square: int
    promotes: bool


ChessResult = Literal["checkmate", "stalemate", "repetition", "fifty_moves", "material", "resigned"]


class ChessRunOut(RunBase):
    """Chess. ``board``: 64 squares from a8 to h1, each a piece ("wK", "bP"…) or null.
    ``color``: the viewer's (white moves first; you swap every game). ``legal``: the
    viewer's moves, only on their turn. ``result``: how it ended; null while playing."""

    kind: Literal["chess"]
    color: Literal["white", "black"]
    board: list[str | None]
    moves: list[ChessMoveOut]
    turn: Side | None
    legal: list[ChessLegalOut]
    in_check: bool
    result: ChessResult | None
    winner: Side | Literal["draw"] | None


class LudoStepOut(ApiModel):
    """One roll, in order: who rolled what, and what it did. ``token``: the token that
    moved (null when none could); positions are the roller's own (-1 base, 0-50 the
    track from their start, 51-55 their home column, 56 home). ``auto``: the only move
    there was, made for them. ``passed``: why the roll moved nothing."""

    by: Side
    dice: int
    token: int | None
    from_pos: int | None
    to_pos: int | None
    captured: int
    auto: bool
    passed: Literal["no_move", "three_sixes"] | None


class LudoRunOut(RunBase):
    """Ludo for two. ``mine``/``theirs``: four token positions, each from its own
    side's start (see ``LudoStepOut``). ``dice``: the roll waiting for a choice.
    ``choices``: the tokens the viewer may move with it (their turn only). ``steps``:
    the latest rolls, oldest first."""

    kind: Literal["ludo"]
    color: Literal["red", "yellow"]
    mine: list[int]
    theirs: list[int]
    turn: Side | None
    dice: int | None
    choices: list[int]
    # The round key the viewer's choice is answered with (their turn only).
    key: str | None
    steps: list[LudoStepOut]
    winner: Side | Literal["draw"] | None


class QuizQuestionOut(ApiModel):
    category: str
    prompt: str
    options: list[str]


class QuizRoundOut(ApiModel):
    """A revealed question: the right option, each pick (null: none in time), and points."""

    question: QuizQuestionOut
    correct: int
    mine: int | None
    theirs: int | None
    mine_points: int
    theirs_points: int


class QuizRunOut(RunBase):
    """Quiz Battle. Like Name Place Animal Thing: ``openQuestion`` is the one the viewer
    opened and hasn't answered (``openedAt`` starts their ``seconds``); a question they
    haven't opened is never sent, nor any answer before both are in."""

    kind: Literal["quiz_battle"]
    rounds_total: int
    seconds: int
    open_round: int | None
    open_question: QuizQuestionOut | None
    opened_at: datetime | None
    rounds: list[QuizRoundOut]
    sealed: list[int]
    partner_answered: list[int]
    totals: NameTotalsOut
    winner: Side | Literal["draw"] | None


class WordPlayOut(ApiModel):
    word: str
    points: int


class WordRoundOut(ApiModel):
    """A revealed rack: each side's accepted words, and the seven-letter word in it."""

    rack: list[str]
    best: str
    mine: list[WordPlayOut]
    theirs: list[WordPlayOut]
    mine_points: int
    theirs_points: int


class WordRunOut(RunBase):
    """Word Battle. ``openRack`` is the rack the viewer opened and hasn't answered
    (``openedAt`` starts their ``seconds``); one they haven't opened is never sent."""

    kind: Literal["word_battle"]
    rounds_total: int
    seconds: int
    open_round: int | None
    open_rack: list[str] | None
    opened_at: datetime | None
    rounds: list[WordRoundOut]
    sealed: list[int]
    # The viewer's accepted words for each round in ``sealed``, in the same order.
    sealed_plays: list[list[WordPlayOut]]
    partner_answered: list[int]
    totals: NameTotalsOut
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
    | CricketRunOut
    | TttRunOut
    | DotsRunOut
    | DropFourRunOut
    | PetalsRunOut
    | SketchRunOut
    | TruthOrDareRunOut
    | RaceRunOut
    | SwimRunOut
    | ChessRunOut
    | LudoRunOut
    | QuizRunOut
    | WordRunOut,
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
