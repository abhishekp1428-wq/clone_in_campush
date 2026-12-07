"""Server-authoritative Chess engine (full legal rules, 2 players)."""

from __future__ import annotations

import copy
from typing import Any

from app.modules.campus_games.engines.ludo import GameRuleError

FILES = "abcdefgh"
RANKS = "87654321"
INITIAL_ROWS: list[list[str | None]] = [
    ["bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR"],
    ["bP"] * 8,
    [None] * 8,
    [None] * 8,
    [None] * 8,
    [None] * 8,
    ["wP"] * 8,
    ["wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR"],
]
PROMOTIONS = {"Q", "R", "B", "N"}


def _sq_to_rc(sq: str) -> tuple[int, int]:
    if len(sq) != 2 or sq[0] not in FILES or sq[1] not in RANKS:
        raise GameRuleError("invalid_square", f"Invalid square: {sq}")
    return RANKS.index(sq[1]), FILES.index(sq[0])


def _rc_to_sq(r: int, c: int) -> str:
    return f"{FILES[c]}{RANKS[r]}"


def _in_bounds(r: int, c: int) -> bool:
    return 0 <= r < 8 and 0 <= c < 8


def _color_of(piece: str | None) -> str | None:
    return piece[0] if piece else None


def _enemy(color: str) -> str:
    return "b" if color == "w" else "w"


def _board_key(
    board: list[list[str | None]],
    turn: str,
    castling: dict[str, bool],
    ep: str | None,
) -> str:
    rows = "/".join("".join(cell or "." for cell in row) for row in board)
    c_str = "".join(k for k in ("wK", "wQ", "bK", "bQ") if castling.get(k))
    return f"{rows}|{turn}|{c_str}|{ep or '-'}"


def _is_square_attacked(board: list[list[str | None]], r: int, c: int, by_color: str) -> bool:
    # Pawns
    pawn_dir = 1 if by_color == "w" else -1
    pr = r + pawn_dir
    for dc in (-1, 1):
        pc = c + dc
        if _in_bounds(pr, pc) and board[pr][pc] == f"{by_color}P":
            return True
    # Knights
    for dr, dc in ((-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)):
        nr, nc = r + dr, c + dc
        if _in_bounds(nr, nc) and board[nr][nc] == f"{by_color}N":
            return True
    # Kings
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            nr, nc = r + dr, c + dc
            if _in_bounds(nr, nc) and board[nr][nc] == f"{by_color}K":
                return True
    # Rook / Queen orthogonal
    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        nr, nc = r + dr, c + dc
        while _in_bounds(nr, nc):
            piece = board[nr][nc]
            if piece is not None:
                if piece in (f"{by_color}R", f"{by_color}Q"):
                    return True
                break
            nr += dr
            nc += dc
    # Bishop / Queen diagonal
    for dr, dc in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        nr, nc = r + dr, c + dc
        while _in_bounds(nr, nc):
            piece = board[nr][nc]
            if piece is not None:
                if piece in (f"{by_color}B", f"{by_color}Q"):
                    return True
                break
            nr += dr
            nc += dc
    return False


def _find_king(board: list[list[str | None]], color: str) -> tuple[int, int] | None:
    target = f"{color}K"
    for r in range(8):
        for c in range(8):
            if board[r][c] == target:
                return r, c
    return None


def _in_check(board: list[list[str | None]], color: str) -> bool:
    king = _find_king(board, color)
    if king is None:
        return False
    return _is_square_attacked(board, king[0], king[1], _enemy(color))


def _pseudo_moves(
    board: list[list[str | None]],
    turn: str,
    castling: dict[str, bool],
    ep: str | None,
) -> list[tuple[int, int, int, int, str | None]]:
    moves: list[tuple[int, int, int, int, str | None]] = []
    opp = _enemy(turn)

    for r in range(8):
        for c in range(8):
            piece = board[r][c]
            if not piece or piece[0] != turn:
                continue
            kind = piece[1]
            if kind == "P":
                step = -1 if turn == "w" else 1
                start_row = 6 if turn == "w" else 1
                promo_row = 0 if turn == "w" else 7
                nr = r + step
                if _in_bounds(nr, c) and board[nr][c] is None:
                    if nr == promo_row:
                        for p in ("Q", "R", "B", "N"):
                            moves.append((r, c, nr, c, p))
                    else:
                        moves.append((r, c, nr, c, None))
                        nr2 = r + 2 * step
                        if r == start_row and board[nr2][c] is None:
                            moves.append((r, c, nr2, c, None))
                for dc in (-1, 1):
                    nc = c + dc
                    if not _in_bounds(nr, nc):
                        continue
                    target = board[nr][nc]
                    sq = _rc_to_sq(nr, nc)
                    if (target is not None and target[0] == opp) or (ep is not None and sq == ep):
                        if nr == promo_row:
                            for p in ("Q", "R", "B", "N"):
                                moves.append((r, c, nr, nc, p))
                        else:
                            moves.append((r, c, nr, nc, None))
            elif kind == "N":
                for dr, dc in (
                    (-2, -1),
                    (-2, 1),
                    (-1, -2),
                    (-1, 2),
                    (1, -2),
                    (1, 2),
                    (2, -1),
                    (2, 1),
                ):
                    nr, nc = r + dr, c + dc
                    if _in_bounds(nr, nc) and _color_of(board[nr][nc]) != turn:
                        moves.append((r, c, nr, nc, None))
            elif kind in ("B", "R", "Q"):
                dirs: list[tuple[int, int]] = []
                if kind in ("B", "Q"):
                    dirs.extend([(-1, -1), (-1, 1), (1, -1), (1, 1)])
                if kind in ("R", "Q"):
                    dirs.extend([(-1, 0), (1, 0), (0, -1), (0, 1)])
                for dr, dc in dirs:
                    nr, nc = r + dr, c + dc
                    while _in_bounds(nr, nc):
                        dest = board[nr][nc]
                        if dest is None:
                            moves.append((r, c, nr, nc, None))
                        else:
                            if dest[0] == opp:
                                moves.append((r, c, nr, nc, None))
                            break
                        nr += dr
                        nc += dc
            elif kind == "K":
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        if dr == 0 and dc == 0:
                            continue
                        nr, nc = r + dr, c + dc
                        if _in_bounds(nr, nc) and _color_of(board[nr][nc]) != turn:
                            moves.append((r, c, nr, nc, None))
                # Castling
                home_row = 7 if turn == "w" else 0
                if r == home_row and c == 4 and not _is_square_attacked(board, r, c, opp):
                    if (
                        castling.get(f"{turn}K")
                        and board[home_row][5] is None
                        and board[home_row][6] is None
                        and board[home_row][7] == f"{turn}R"
                        and not _is_square_attacked(board, home_row, 5, opp)
                        and not _is_square_attacked(board, home_row, 6, opp)
                    ):
                        moves.append((r, c, home_row, 6, None))
                    if (
                        castling.get(f"{turn}Q")
                        and board[home_row][3] is None
                        and board[home_row][2] is None
                        and board[home_row][1] is None
                        and board[home_row][0] == f"{turn}R"
                        and not _is_square_attacked(board, home_row, 3, opp)
                        and not _is_square_attacked(board, home_row, 2, opp)
                    ):
                        moves.append((r, c, home_row, 2, None))
    return moves


def _apply_raw_move(
    board: list[list[str | None]],
    castling: dict[str, bool],
    ep: str | None,
    move: tuple[int, int, int, int, str | None],
) -> tuple[list[list[str | None]], dict[str, bool], str | None, str | None, bool]:
    sr, sc, dr, dc, promo = move
    new_board = [row[:] for row in board]
    new_castling = dict(castling)
    piece = new_board[sr][sc]
    assert piece is not None
    turn = piece[0]
    kind = piece[1]
    captured = new_board[dr][dc]
    new_ep: str | None = None
    is_pawn_or_capture = kind == "P" or captured is not None

    # En passant capture
    if kind == "P" and ep is not None and _rc_to_sq(dr, dc) == ep and captured is None:
        captured = new_board[sr][dc]
        new_board[sr][dc] = None
        is_pawn_or_capture = True

    new_board[sr][sc] = None
    new_board[dr][dc] = f"{turn}{promo}" if promo else piece

    # Double pawn push -> ep target
    if kind == "P" and abs(dr - sr) == 2:
        new_ep = _rc_to_sq((sr + dr) // 2, sc)

    # Castling rook move
    if kind == "K" and abs(dc - sc) == 2:
        if dc == 6:
            new_board[sr][5] = new_board[sr][7]
            new_board[sr][7] = None
        elif dc == 2:
            new_board[sr][3] = new_board[sr][0]
            new_board[sr][0] = None

    # Castling rights updates
    if kind == "K":
        new_castling[f"{turn}K"] = False
        new_castling[f"{turn}Q"] = False
    if kind == "R":
        if sr == 7 and sc == 0:
            new_castling["wQ"] = False
        elif sr == 7 and sc == 7:
            new_castling["wK"] = False
        elif sr == 0 and sc == 0:
            new_castling["bQ"] = False
        elif sr == 0 and sc == 7:
            new_castling["bK"] = False
    if dr == 7 and dc == 0:
        new_castling["wQ"] = False
    elif dr == 7 and dc == 7:
        new_castling["wK"] = False
    elif dr == 0 and dc == 0:
        new_castling["bQ"] = False
    elif dr == 0 and dc == 7:
        new_castling["bK"] = False

    return new_board, new_castling, new_ep, captured, is_pawn_or_capture


def legal_moves_map(
    board: list[list[str | None]],
    turn: str,
    castling: dict[str, bool],
    ep: str | None,
) -> dict[str, list[str]]:
    legal: dict[str, list[str]] = {}
    for mv in _pseudo_moves(board, turn, castling, ep):
        nb, _nc, _nep, _cap, _pc = _apply_raw_move(board, castling, ep, mv)
        if not _in_check(nb, turn):
            from_sq = _rc_to_sq(mv[0], mv[1])
            to_sq = _rc_to_sq(mv[2], mv[3])
            dests = legal.setdefault(from_sq, [])
            if to_sq not in dests:
                dests.append(to_sq)
    return legal


def _insufficient_material(board: list[list[str | None]]) -> bool:
    pieces: list[tuple[str, int, int]] = []
    for r in range(8):
        for c in range(8):
            p = board[r][c]
            if p and p[1] != "K":
                pieces.append((p, r, c))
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


def init_state(player_ids: list[str]) -> dict[str, Any]:
    if len(player_ids) != 2:
        raise ValueError("Chess requires exactly 2 players.")
    board: list[list[str | None]] = [list(row) for row in INITIAL_ROWS]
    castling = {"wK": True, "wQ": True, "bK": True, "bQ": True}
    key = _board_key(board, "w", castling, None)
    return {
        "players": {
            "w": player_ids[0],
            "b": player_ids[1],
        },
        "board": board,
        "turn": "w",
        "castling": castling,
        "enPassant": None,
        "halfmoveClock": 0,
        "fullmoveNumber": 1,
        "positionCounts": {key: 1},
        "legalMoves": legal_moves_map(board, "w", castling, None),
        "inCheck": False,
        "status": "playing",  # "playing" | "checkmate" | "stalemate" | "draw" | "resigned"
        "winnerUserId": None,
        "drawOfferedBy": None,
        "captured": {"w": [], "b": []},
        "moveHistory": [],
        "lastMove": None,
        "lastEvent": "White to move.",
    }


def apply_action(
    raw_state: dict[str, Any],
    user_id: str,
    action: str,
    payload: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, int], str | None, bool]:
    """Applies a Chess action.

    Returns ``(new_state, scores, winner_user_id, is_draw)``.
    """
    state = copy.deepcopy(raw_state)
    if state["status"] != "playing":
        raise GameRuleError("game_over", "This chess game has already ended.")

    white_id = state["players"]["w"]
    black_id = state["players"]["b"]
    if user_id not in (white_id, black_id):
        raise GameRuleError("not_a_player", "You are not playing in this chess match.")
    my_color = "w" if user_id == white_id else "b"
    opp_id = black_id if my_color == "w" else white_id

    if action in ("resign", "forfeit"):
        state["status"] = "resigned"
        state["winnerUserId"] = opp_id
        state["legalMoves"] = {}
        state["lastEvent"] = f"{'White' if my_color == 'w' else 'Black'} resigned."
        return state, {opp_id: 100, user_id: 0}, opp_id, False

    if action == "draw_offer":
        state["drawOfferedBy"] = user_id
        state["lastEvent"] = f"{'White' if my_color == 'w' else 'Black'} offered a draw."
        return state, {white_id: 0, black_id: 0}, None, False

    if action == "draw_accept":
        if state["drawOfferedBy"] != opp_id:
            raise GameRuleError("no_draw_offer", "There is no draw offer to accept.")
        state["status"] = "draw"
        state["winnerUserId"] = None
        state["legalMoves"] = {}
        state["lastEvent"] = "Draw agreed by both players."
        return state, {white_id: 50, black_id: 50}, None, True

    if action != "move":
        raise GameRuleError("unknown_action", f"Unsupported chess action: {action}")

    if state["turn"] != my_color:
        raise GameRuleError("not_your_turn", "It is your opponent's turn.")

    from_sq = payload.get("from")
    to_sq = payload.get("to")
    promo = payload.get("promotion")
    if not isinstance(from_sq, str) or not isinstance(to_sq, str):
        raise GameRuleError("invalid_move", "Both source and target squares are required.")
    if promo is not None and promo not in PROMOTIONS:
        raise GameRuleError("invalid_promotion", "Promotion must be Q, R, B, or N.")

    sr, sc = _sq_to_rc(from_sq)
    dr, dc = _sq_to_rc(to_sq)

    board = state["board"]
    castling = state["castling"]
    ep = state["enPassant"]
    piece = board[sr][sc]
    if not piece or piece[0] != my_color:
        raise GameRuleError("illegal_move", "Select one of your own pieces.")

    candidates = [
        mv
        for mv in _pseudo_moves(board, my_color, castling, ep)
        if mv[0] == sr and mv[1] == sc and mv[2] == dr and mv[3] == dc
    ]
    if not candidates:
        raise GameRuleError("illegal_move", "That piece cannot move there.")

    chosen: tuple[int, int, int, int, str | None] | None = None
    if candidates[0][4] is not None:
        want = promo or "Q"
        for mv in candidates:
            if mv[4] == want:
                chosen = mv
                break
    else:
        chosen = candidates[0]

    if chosen is None:
        raise GameRuleError("illegal_move", "Invalid promotion choice.")

    new_board, new_castling, new_ep, captured, is_pawn_or_capture = _apply_raw_move(
        board, castling, ep, chosen
    )
    if _in_check(new_board, my_color):
        raise GameRuleError("illegal_move", "That move leaves your king in check.")

    state["board"] = new_board
    state["castling"] = new_castling
    state["enPassant"] = new_ep
    state["drawOfferedBy"] = None
    state["halfmoveClock"] = 0 if is_pawn_or_capture else state["halfmoveClock"] + 1
    if my_color == "b":
        state["fullmoveNumber"] += 1
    if captured:
        state["captured"][my_color].append(captured)

    opp_color = _enemy(my_color)
    state["turn"] = opp_color
    opp_in_check = _in_check(new_board, opp_color)
    state["inCheck"] = opp_in_check
    next_legal = legal_moves_map(new_board, opp_color, new_castling, new_ep)
    state["legalMoves"] = next_legal

    pos_key = _board_key(new_board, opp_color, new_castling, new_ep)
    counts = state["positionCounts"]
    counts[pos_key] = counts.get(pos_key, 0) + 1

    notation = (
        f"{from_sq}→{to_sq}"
        + (f"={chosen[4]}" if chosen[4] else "")
        + ("+" if opp_in_check else "")
    )
    state["lastMove"] = {"from": from_sq, "to": to_sq, "piece": piece, "captured": captured}
    state["moveHistory"].append(
        {"from": from_sq, "to": to_sq, "piece": piece, "captured": captured, "notation": notation}
    )

    if not next_legal:
        if opp_in_check:
            state["status"] = "checkmate"
            state["winnerUserId"] = user_id
            state["lastEvent"] = f"Checkmate! {'White' if my_color == 'w' else 'Black'} wins!"
            return state, {user_id: 120, opp_id: 10}, user_id, False
        state["status"] = "stalemate"
        state["winnerUserId"] = None
        state["lastEvent"] = "Stalemate! Match drawn."
        return state, {white_id: 50, black_id: 50}, None, True

    if state["halfmoveClock"] >= 100 or counts[pos_key] >= 3 or _insufficient_material(new_board):
        state["status"] = "draw"
        state["winnerUserId"] = None
        state["lastEvent"] = "Draw by chess rules."
        return state, {white_id: 50, black_id: 50}, None, True

    turn_label = "White" if opp_color == "w" else "Black"
    state["lastEvent"] = f"{turn_label} is in check!" if opp_in_check else f"{turn_label} to move."
    return (
        state,
        {white_id: len(state["captured"]["w"]) * 10, black_id: len(state["captured"]["b"]) * 10},
        None,
        False,
    )
