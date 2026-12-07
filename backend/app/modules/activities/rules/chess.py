"""Chess: the full rules, from Abhishek's Campus Games engine: castling (never out of,
through or into check), en passant, promotion, check and mate, stalemate, threefold
repetition, the fifty-move rule and insufficient material.

White moves first and the colours swap every game, as Tic-tac-toe's X does. Moves are
``m1``, ``m2``… (``turns``' keys), each ``{"from", "to", "promotion", "madeAt"}`` with
squares 0-63 row by row from Black's side (a8 is 0, h1 is 63). Every view replays them
from the opening position, checking each against the legal moves as it goes. Either
player may answer ``resign`` instead, at any point, which gives the game to the other.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, Literal

from app.db.enums import ActivityRunStatus
from app.db.models import ActivityRun, Match
from app.modules.activities.rules import turns
from app.modules.activities.rules.common import Answers, answer_invalid, not_your_part, side_of
from app.modules.activities.schemas import (
    Answer,
    ChessLegalOut,
    ChessMoveAnswer,
    ChessMoveOut,
    ChessResult,
    ChessRunOut,
    ResignAnswer,
    Side,
)
from app.modules.duos.lifecycle import partner_of

Board = list[list[str | None]]
Square = tuple[int, int]
# From row, column; to row, column; the piece a pawn becomes ("Q", "R", "B", "N") or None.
RawMove = tuple[int, int, int, int, str | None]
Color = Literal["w", "b"]

RESIGN: Final = "resign"
OPENING: Final[tuple[tuple[str | None, ...], ...]] = (
    ("bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR"),
    ("bP",) * 8,
    (None,) * 8,
    (None,) * 8,
    (None,) * 8,
    (None,) * 8,
    ("wP",) * 8,
    ("wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR"),
)
KNIGHT: Final = ((-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1))
DIAGONAL: Final = ((-1, -1), (-1, 1), (1, -1), (1, 1))
STRAIGHT: Final = ((-1, 0), (1, 0), (0, -1), (0, 1))
PROMOTIONS: Final = ("Q", "R", "B", "N")
LETTER: Final[dict[str, Literal["q", "r", "b", "n"]]] = {"Q": "q", "R": "r", "B": "b", "N": "n"}


# --- the board ---------------------------------------------------------------------------------


def _in_bounds(r: int, c: int) -> bool:
    return 0 <= r < 8 and 0 <= c < 8


def _enemy(color: Color) -> Color:
    return "b" if color == "w" else "w"


def _attacked(board: Board, r: int, c: int, by: Color) -> bool:
    """Whether a piece of ``by`` attacks the square."""
    pr = r + (1 if by == "w" else -1)
    for dc in (-1, 1):
        if _in_bounds(pr, c + dc) and board[pr][c + dc] == f"{by}P":
            return True
    for dr, dc in KNIGHT:
        if _in_bounds(r + dr, c + dc) and board[r + dr][c + dc] == f"{by}N":
            return True
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if (dr or dc) and _in_bounds(r + dr, c + dc) and board[r + dr][c + dc] == f"{by}K":
                return True
    for steps, sliders in ((STRAIGHT, ("R", "Q")), (DIAGONAL, ("B", "Q"))):
        for dr, dc in steps:
            nr, nc = r + dr, c + dc
            while _in_bounds(nr, nc):
                piece = board[nr][nc]
                if piece is not None:
                    if piece[0] == by and piece[1] in sliders:
                        return True
                    break
                nr, nc = nr + dr, nc + dc
    return False


def _in_check(board: Board, color: Color) -> bool:
    for r in range(8):
        for c in range(8):
            if board[r][c] == f"{color}K":
                return _attacked(board, r, c, _enemy(color))
    return False


def _pseudo_moves(
    board: Board, turn: Color, castling: frozenset[str], ep: Square | None
) -> list[RawMove]:
    """Every move by the rules of movement, before the king's safety is checked."""
    moves: list[RawMove] = []
    opp = _enemy(turn)
    for r in range(8):
        for c in range(8):
            piece = board[r][c]
            if piece is None or piece[0] != turn:
                continue
            kind = piece[1]
            if kind == "P":
                step = -1 if turn == "w" else 1
                last = 0 if turn == "w" else 7
                nr = r + step
                targets: list[tuple[int, int]] = []
                if _in_bounds(nr, c) and board[nr][c] is None:
                    targets.append((nr, c))
                    start = 6 if turn == "w" else 1
                    if r == start and board[r + 2 * step][c] is None:
                        moves.append((r, c, r + 2 * step, c, None))
                for dc in (-1, 1):
                    nc = c + dc
                    if not _in_bounds(nr, nc):
                        continue
                    target = board[nr][nc]
                    if (target is not None and target[0] == opp) or ep == (nr, nc):
                        targets.append((nr, nc))
                for tr, tc in targets:
                    if tr == last:
                        moves.extend((r, c, tr, tc, p) for p in PROMOTIONS)
                    else:
                        moves.append((r, c, tr, tc, None))
            elif kind == "N":
                for dr, dc in KNIGHT:
                    nr, nc = r + dr, c + dc
                    if _in_bounds(nr, nc) and (board[nr][nc] or " ")[0] != turn:
                        moves.append((r, c, nr, nc, None))
            elif kind in ("B", "R", "Q"):
                steps: tuple[tuple[int, int], ...] = (DIAGONAL if kind != "R" else ()) + (
                    STRAIGHT if kind != "B" else ()
                )
                for dr, dc in steps:
                    nr, nc = r + dr, c + dc
                    while _in_bounds(nr, nc):
                        dest = board[nr][nc]
                        if dest is None:
                            moves.append((r, c, nr, nc, None))
                        else:
                            if dest[0] == opp:
                                moves.append((r, c, nr, nc, None))
                            break
                        nr, nc = nr + dr, nc + dc
            elif kind == "K":
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        nr, nc = r + dr, c + dc
                        if (dr or dc) and _in_bounds(nr, nc) and (board[nr][nc] or " ")[0] != turn:
                            moves.append((r, c, nr, nc, None))
                home = 7 if turn == "w" else 0
                if r == home and c == 4 and not _attacked(board, r, c, opp):
                    if (
                        f"{turn}K" in castling
                        and board[home][5] is None
                        and board[home][6] is None
                        and board[home][7] == f"{turn}R"
                        and not _attacked(board, home, 5, opp)
                        and not _attacked(board, home, 6, opp)
                    ):
                        moves.append((r, c, home, 6, None))
                    if (
                        f"{turn}Q" in castling
                        and board[home][3] is None
                        and board[home][2] is None
                        and board[home][1] is None
                        and board[home][0] == f"{turn}R"
                        and not _attacked(board, home, 3, opp)
                        and not _attacked(board, home, 2, opp)
                    ):
                        moves.append((r, c, home, 2, None))
    return moves


def _apply(
    board: Board, castling: frozenset[str], ep: Square | None, move: RawMove
) -> tuple[Board, frozenset[str], Square | None, str | None, bool]:
    """The position after ``move``: board, castling rights, en passant square, the piece
    taken, and whether the fifty-move count starts again (a pawn move or a capture)."""
    sr, sc, dr, dc, promo = move
    new = [row[:] for row in board]
    piece = new[sr][sc]
    assert piece is not None
    turn, kind = piece[0], piece[1]
    taken = new[dr][dc]
    if kind == "P" and ep == (dr, dc) and taken is None:
        taken = new[sr][dc]
        new[sr][dc] = None
    new[sr][sc] = None
    new[dr][dc] = f"{turn}{promo}" if promo else piece
    if kind == "K" and abs(dc - sc) == 2:
        rook_from, rook_to = (7, 5) if dc == 6 else (0, 3)
        new[sr][rook_to], new[sr][rook_from] = new[sr][rook_from], None
    rights = set(castling)
    if kind == "K":
        rights -= {f"{turn}K", f"{turn}Q"}
    for corner_r, corner_c, right in ((7, 0, "wQ"), (7, 7, "wK"), (0, 0, "bQ"), (0, 7, "bK")):
        if (sr, sc) == (corner_r, corner_c) or (dr, dc) == (corner_r, corner_c):
            rights.discard(right)
    new_ep = ((sr + dr) // 2, sc) if kind == "P" and abs(dr - sr) == 2 else None
    return new, frozenset(rights), new_ep, taken, kind == "P" or taken is not None


def legal_moves(
    board: Board, turn: Color, castling: frozenset[str], ep: Square | None
) -> list[RawMove]:
    return [
        move
        for move in _pseudo_moves(board, turn, castling, ep)
        if not _in_check(_apply(board, castling, ep, move)[0], turn)
    ]


def _insufficient(board: Board) -> bool:
    """Neither side can mate: kings alone, a king and one minor piece, or kings and one
    bishop each on squares of the same colour."""
    pieces = [(p, r, c) for r in range(8) for c in range(8) if (p := board[r][c]) and p[1] != "K"]
    if not pieces:
        return True
    if len(pieces) == 1 and pieces[0][0][1] in ("B", "N"):
        return True
    return (
        len(pieces) == 2
        and pieces[0][0][1] == "B"
        and pieces[1][0][1] == "B"
        and pieces[0][0][0] != pieces[1][0][0]
        and (pieces[0][1] + pieces[0][2]) % 2 == (pieces[1][1] + pieces[1][2]) % 2
    )


def _position(board: Board, turn: Color, castling: frozenset[str], ep: Square | None) -> str:
    rows = "/".join("".join(cell or "." for cell in row) for row in board)
    return f"{rows}|{turn}|{''.join(sorted(castling))}|{ep}"


# --- a game, replayed --------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Played:
    by: uuid.UUID
    move: RawMove
    captured: str | None
    check: bool
    made_at: datetime


@dataclass(frozen=True, slots=True)
class ChessState:
    board: Board
    turn: Color
    played: tuple[Played, ...]
    legal: tuple[RawMove, ...]
    in_check: bool
    result: ChessResult | None
    winner: Color | None


def _square(n: int) -> Square:
    return divmod(n, 8)


def _number(r: int, c: int) -> int:
    return r * 8 + c


def _promotion_of(raw: Any) -> str | None:
    return None if raw is None else str(raw).upper()


def replay(order: tuple[uuid.UUID, uuid.UUID], answers: Answers) -> ChessState:
    """The game from its stored moves and resignation. ``order``: white, then black."""
    board: Board = [list(row) for row in OPENING]
    turn: Color = "w"
    castling = frozenset({"wK", "wQ", "bK", "bQ"})
    ep: Square | None = None
    clock = 0
    seen = {_position(board, turn, castling, ep): 1}
    played: list[Played] = []
    legal = legal_moves(board, turn, castling, ep)
    result: ChessResult | None = None
    winner: Color | None = None
    number = 1
    while (
        stored := answers.get((order[0 if turn == "w" else 1], turns.move_key(number)))
    ) is not None:
        fr, fc = _square(int(stored["from"]))
        tr, tc = _square(int(stored["to"]))
        move = (fr, fc, tr, tc, _promotion_of(stored.get("promotion")))
        if move not in legal:  # pragma: no cover - every stored move was checked as it came in
            raise ValueError("a stored chess move isn't legal")
        board, castling, ep, taken, resets = _apply(board, castling, ep, move)
        mover = order[0 if turn == "w" else 1]
        turn = _enemy(turn)
        check = _in_check(board, turn)
        made_at = datetime.fromisoformat(str(stored["madeAt"]))
        played.append(Played(mover, move, taken, check, made_at))
        clock = 0 if resets else clock + 1
        key = _position(board, turn, castling, ep)
        seen[key] = seen.get(key, 0) + 1
        legal = legal_moves(board, turn, castling, ep)
        number += 1
        if not legal:
            result, winner = ("checkmate", _enemy(turn)) if check else ("stalemate", None)
            break
        if seen[key] >= 3:
            result = "repetition"
        elif clock >= 100:
            result = "fifty_moves"
        elif _insufficient(board):
            result = "material"
        if result is not None:
            break
    sides: tuple[tuple[Color, uuid.UUID], ...] = (("w", order[0]), ("b", order[1]))
    for color, member in sides:
        if result is None and (member, RESIGN) in answers:
            result, winner = "resigned", _enemy(color)
    over = result is not None
    return ChessState(
        board=board,
        turn=turn,
        played=tuple(played),
        legal=() if over else tuple(legal),
        in_check=_in_check(board, turn),
        result=result,
        winner=winner,
    )


def _member(order: tuple[uuid.UUID, uuid.UUID], color: Color) -> uuid.UUID:
    return order[0] if color == "w" else order[1]


def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]:
    """White and black: the starter is white in a Duo's first game, then the colours swap."""
    if not earlier:
        return {"order": [str(viewer), str(partner_of(match, viewer))]}
    white = uuid.UUID(str(earlier[-1]["order"][1]))
    return {"order": [str(white), str(partner_of(match, white))]}


def clean(
    run: ActivityRun,
    viewer: uuid.UUID,
    round_key: str,
    answer: Answer,
    answers: Answers,
    *,
    now: datetime,
) -> dict[str, Any]:
    order = turns.order_of(run)
    if viewer not in order:
        raise not_your_part()
    stored = answers.get((viewer, round_key))
    if round_key == RESIGN:
        if not isinstance(answer, ResignAnswer):
            raise answer_invalid("answer", "wrong_type")
        if stored is not None:
            return dict(stored)
        if replay(order, answers).result is not None:
            raise answer_invalid("roundKey", "finished")
        return {"madeAt": now.isoformat()}
    if not isinstance(answer, ChessMoveAnswer):
        raise answer_invalid("answer", "wrong_type")
    chosen = {"from": answer.from_square, "to": answer.to_square, "promotion": answer.promotion}
    if stored is not None:  # a retried command: compared with what was stored
        return {**chosen, "madeAt": stored["madeAt"]}
    state = replay(order, answers)
    if state.result is not None or _member(order, state.turn) != viewer:
        raise not_your_part()
    if round_key != turns.move_key(len(state.played) + 1):
        raise answer_invalid("roundKey", "unknown")
    fr, fc = _square(answer.from_square)
    tr, tc = _square(answer.to_square)
    matching = [m for m in state.legal if m[:4] == (fr, fc, tr, tc)]
    if not matching:
        raise answer_invalid("move", "illegal")
    if matching[0][4] is not None:
        if answer.promotion is None:
            raise answer_invalid("promotion", "required")
    elif answer.promotion is not None:
        raise answer_invalid("promotion", "not_allowed")
    return {**chosen, "madeAt": now.isoformat()}


def finished(run: ActivityRun, answers: Answers) -> bool:
    return replay(turns.order_of(run), answers).result is not None


def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None:
    order = turns.order_of(run)
    state = replay(order, answers)
    return None if state.result is not None else _member(order, state.turn)


def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]:
    order = turns.order_of(run)
    state = replay(order, answers)
    return {
        "winner": None if state.winner is None else str(_member(order, state.winner)),
        "result": state.result,
    }


def view(
    run: ActivityRun,
    viewer: uuid.UUID,
    partner: uuid.UUID,
    answers: Answers,
    base: dict[str, Any],
) -> ChessRunOut:
    order = turns.order_of(run)
    state = replay(order, answers)
    ended = "ended" in (run.outcome or {})
    playing = run.status is not ActivityRunStatus.COMPLETED and state.result is None
    winner: Side | Literal["draw"] | None = None
    if not ended and state.result is not None:
        winner = "draw" if state.winner is None else side_of(_member(order, state.winner), viewer)
    mine_now = playing and _member(order, state.turn) == viewer
    legal = {(_number(m[0], m[1]), _number(m[2], m[3])): m[4] is not None for m in state.legal}
    return ChessRunOut(
        **base,
        kind="chess",
        color="white" if viewer == order[0] else "black",
        board=[cell for row in state.board for cell in row],
        moves=[
            ChessMoveOut(
                by=side_of(p.by, viewer),
                from_square=_number(p.move[0], p.move[1]),
                to_square=_number(p.move[2], p.move[3]),
                promotion=None if p.move[4] is None else LETTER[p.move[4]],
                captured=p.captured,
                check=p.check,
                made_at=p.made_at,
            )
            for p in state.played
        ],
        turn=side_of(_member(order, state.turn), viewer) if playing else None,
        legal=[
            ChessLegalOut(from_square=f, to_square=t, promotes=promotes)
            for (f, t), promotes in legal.items()
        ]
        if mine_now
        else [],
        in_check=playing and state.in_check,
        result=None if ended else state.result,
        winner=winner,
    )
