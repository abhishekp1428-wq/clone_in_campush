import { Flag, Handshake } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ChessState, GamePlayerDto } from "@/services";

const UNICODE_PIECE: Record<string, string> = {
  wK: "♔",
  wQ: "♕",
  wR: "♖",
  wB: "♗",
  wN: "♘",
  wP: "♙",
  bK: "♚",
  bQ: "♛",
  bR: "♜",
  bB: "♝",
  bN: "♞",
  bP: "♟",
};

const FILES = "abcdefgh";
const RANKS = "87654321";

export function ChessBoard({
  state,
  players,
  myPublicId,
  busy,
  onMove,
  onResign,
  onOfferDraw,
  onAcceptDraw,
}: {
  state: ChessState;
  players: GamePlayerDto[];
  myPublicId: string;
  busy: boolean;
  onMove: (from: string, to: string, promotion?: string) => void;
  onResign: () => void;
  onOfferDraw: () => void;
  onAcceptDraw: () => void;
}) {
  const myColor: "w" | "b" = state.players.b === myPublicId ? "b" : "w";
  const isMyTurn = state.turn === myColor && state.status === "playing";
  const [selected, setSelected] = useState<string | null>(null);
  const [promotingMove, setPromotingMove] = useState<{ from: string; to: string } | null>(null);

  const oppId = myColor === "w" ? state.players.b : state.players.w;
  const oppName = players.find((p) => p.publicId === oppId)?.name.split(" ")[0] ?? "Opponent";

  const legalTargets = new Set(selected ? state.legalMoves[selected] ?? [] : []);

  const rowOrder = myColor === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const colOrder = myColor === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const handleSquareTap = (r: number, c: number) => {
    if (!isMyTurn || busy) return;
    const sq = `${FILES[c]}${RANKS[r]}`;
    const piece = state.board[r]?.[c] ?? null;

    if (selected && legalTargets.has(sq)) {
      const sr = RANKS.indexOf(selected[1] ?? "");
      const sc = FILES.indexOf(selected[0] ?? "");
      const movingPiece = sr >= 0 && sc >= 0 ? state.board[sr]?.[sc] : null;
      const isPromo =
        movingPiece?.[1] === "P" && ((myColor === "w" && r === 0) || (myColor === "b" && r === 7));
      if (isPromo) {
        setPromotingMove({ from: selected, to: sq });
      } else {
        onMove(selected, sq);
      }
      setSelected(null);
      return;
    }

    if (piece && piece[0] === myColor && (state.legalMoves[sq]?.length ?? 0) > 0) {
      setSelected(selected === sq ? null : sq);
    } else {
      setSelected(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Turn & Status Header */}
      <div className="flex items-center justify-between rounded-2xl bg-card px-3.5 py-2.5 ring-1 ring-border">
        <div>
          <p className="text-xs font-semibold">
            {isMyTurn ? "Your turn" : `${oppName}'s turn`} ·{" "}
            <span className="text-muted-foreground">
              You play {myColor === "w" ? "White" : "Black"}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">{state.lastEvent}</p>
        </div>
        {state.inCheck && state.status === "playing" && (
          <span className="rounded-full bg-destructive/15 px-2.5 py-1 text-[0.7rem] font-bold text-destructive">
            CHECK
          </span>
        )}
      </div>

      {/* Draw offer banner */}
      {state.drawOfferedBy && state.drawOfferedBy !== myPublicId && state.status === "playing" && (
        <div className="flex items-center justify-between rounded-2xl bg-amber-500/15 px-3.5 py-2.5 ring-1 ring-amber-500/40">
          <p className="text-xs font-semibold">{oppName} offered a draw</p>
          <button
            type="button"
            disabled={busy}
            onClick={onAcceptDraw}
            className="rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-black tap"
          >
            Accept Draw
          </button>
        </div>
      )}

      {/* 8x8 Chess Board */}
      <div className="relative mx-auto aspect-square w-full max-w-[380px] overflow-hidden rounded-2xl border-2 border-border shadow-md select-none">
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {rowOrder.map((r) =>
            colOrder.map((c) => {
              const sq = `${FILES[c]}${RANKS[r]}`;
              const dark = (r + c) % 2 === 1;
              const piece = state.board[r]?.[c] ?? null;
              const isSel = selected === sq;
              const isLegal = legalTargets.has(sq);
              const isLast = state.lastMove?.from === sq || state.lastMove?.to === sq;
              const isKingChecked = state.inCheck && piece === `${state.turn}K`;

              return (
                <button
                  key={sq}
                  type="button"
                  onClick={() => handleSquareTap(r, c)}
                  aria-label={`Square ${sq}${piece ? ` ${piece}` : ""}`}
                  className={cn(
                    "relative flex items-center justify-center text-[1.65rem] leading-none transition-colors sm:text-[1.9rem]",
                    dark ? "bg-[#769656]" : "bg-[#eeeed2]",
                    isLast && (dark ? "bg-[#baca2b]" : "bg-[#f6f669]"),
                    isSel && "ring-3 ring-inset ring-primary",
                    isKingChecked && "bg-red-500/80",
                  )}
                >
                  {piece && (
                    <span
                      className={cn(
                        "drop-shadow-xs",
                        piece[0] === "w" ? "text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]" : "text-slate-900",
                      )}
                    >
                      {UNICODE_PIECE[piece]}
                    </span>
                  )}
                  {isLegal && !piece && (
                    <span className="h-3 w-3 rounded-full bg-black/25" aria-hidden />
                  )}
                  {isLegal && piece && (
                    <span
                      className="pointer-events-none absolute inset-1 rounded-full border-3 border-black/30"
                      aria-hidden
                    />
                  )}
                </button>
              );
            }),
          )}
        </div>

        {/* Pawn promotion overlay */}
        {promotingMove && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/65 p-4">
            <p className="mb-3 font-display text-lg text-white">Promote Pawn</p>
            <div className="flex gap-2">
              {(["Q", "R", "B", "N"] as const).map((promo) => (
                <button
                  key={promo}
                  type="button"
                  onClick={() => {
                    onMove(promotingMove.from, promotingMove.to, promo);
                    setPromotingMove(null);
                  }}
                  className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-3xl text-slate-900 shadow-lg tap"
                >
                  {UNICODE_PIECE[`${myColor}${promo}`]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      {state.status === "playing" && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={busy || state.drawOfferedBy === myPublicId}
            onClick={onOfferDraw}
            className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-card text-xs font-semibold ring-1 ring-border disabled:opacity-50 tap"
          >
            <Handshake className="h-3.5 w-3.5" aria-hidden />
            {state.drawOfferedBy === myPublicId ? "Draw Offered" : "Offer Draw"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onResign}
            className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-destructive/12 text-xs font-semibold text-destructive ring-1 ring-destructive/25 tap"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden />
            Resign
          </button>
        </div>
      )}
    </div>
  );
}
