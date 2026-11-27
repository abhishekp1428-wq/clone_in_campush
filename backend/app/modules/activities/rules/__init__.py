"""The rules of each activity, as pure functions: what a new run contains, what an
answer may be, what each member may see, and when a run is ready or done.

The one rule every activity shares: a member never sees the other's answer
before that answer is revealed. ``view`` is the only place a run becomes a DTO,
and it adds the other member's answer only where the run says so.

Kinds and their rounds (``round_key``):

- ``this_or_that``, ``would_you_rather``: a round per question id; a round
  reveals as soon as both have picked; the run completes after the last.
- ``guess_me``: a round per question id; each member guesses the other's real
  profile answer and sees it right after guessing; completes when both finish.
- ``two_truths``: the author writes ``statements`` (and which isn't true); the
  other sends a ``guess``, which completes the run.
- ``our_questions``, ``campus_memory`` (``answer``), ``first_hangout``
  (``picks``), ``campus_bingo`` (``marks``), ``song_swap`` (``pick``): one
  answer each; *ready* when both are in; a reveal (AC3) completes the run.
- ``movie_pick``: rounds ``r1``, ``r2``…; each reveals once both have picked;
  the run completes when a member settles on a film.

The five turn-based kinds are ``tic_tac_toe`` (``m1``-``m9``), ``dots_and_boxes``
(``m1``-``m40``), ``drop_four`` (``m1``-``m42``), ``petals`` (``word``, then ``g1``-``g26``)
and ``rough_sketch`` (``sketch``, then ``g1``-``g3``). The package also has ``turns`` for
shared board-game move bookkeeping.

The package: ``common`` (shared names), ``classic`` (content and answer checks),
``sealed`` (ready/done/status), ``views`` (the DTO), ``outcome`` (what a run settled on),
``turns`` (shared board-game move bookkeeping).
"""

from app.modules.activities.rules.classic import (
    ProfileAnswers,
    clean_answer,
    guess_me_content,
    movie_options,
    picked_movies,
)
from app.modules.activities.rules.common import (
    CHOICE_KINDS,
    REVEAL_KINDS,
    SEALED_ROUND_KINDS,
    SINGLE_ROUND,
    WRITTEN_KINDS,
    Answers,
    Rand,
    answer_invalid,
    author_of,
    clean_text,
    movie_rounds,
    not_ready,
    not_your_part,
    rotation,
    round_keys,
    round_revealed,
    unplayed_first,
)
from app.modules.activities.rules.outcome import outcome_of
from app.modules.activities.rules.sealed import all_in, complete, keeps_moment
from app.modules.activities.rules.views import view

__all__ = [
    "CHOICE_KINDS",
    "REVEAL_KINDS",
    "SEALED_ROUND_KINDS",
    "SINGLE_ROUND",
    "WRITTEN_KINDS",
    "Answers",
    "ProfileAnswers",
    "Rand",
    "all_in",
    "answer_invalid",
    "author_of",
    "clean_answer",
    "clean_text",
    "complete",
    "guess_me_content",
    "keeps_moment",
    "movie_options",
    "movie_rounds",
    "not_ready",
    "not_your_part",
    "outcome_of",
    "picked_movies",
    "rotation",
    "round_keys",
    "round_revealed",
    "unplayed_first",
    "view",
]
