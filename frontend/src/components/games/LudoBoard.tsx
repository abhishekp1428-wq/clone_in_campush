import { Dice1, Dice2, Dice3, Dice4, Dice5, Dice6, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GamePlayerDto, LudoPlayerState, LudoState } from "@/services";

// 52-cell clockwise outer track coordinates [row, col] on a 15x15 grid.
const TRACK_COORDS: readonly [number, number][] = [
  // 0..4 (Red start at 0 = [6,1])
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // 5..10
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // 11..12
  [0, 7], [0, 8],
  // 13..17 (Green start at 13 = [1,8])
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // 18..23
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // 24..25
  [7, 14], [8, 14],
  // 26..30 (Yellow start at 26 = [8,13])
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // 31..36
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // 37..38
  [14, 7], [14, 6],
  // 39..43 (Blue start at 39 = [13,6])
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // 44..49
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // 50..51
  [7, 0], [6, 0],
];

const START_OFFSET: Record<LudoPlayerState["color"], number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

const HOME_STRETCH: Record<LudoPlayerState["color"], readonly [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

const YARD_SLOTS: Record<LudoPlayerState["color"], readonly [number, number][]> = {
  red: [[1.6, 1.6], [1.6, 3.4], [3.4, 1.6], [3.4, 3.4]],
  green: [[1.6, 10.6], [1.6, 12.4], [3.4, 10.6], [3.4, 12.4]],
  yellow: [[10.6, 10.6], [10.6, 12.4], [12.4, 10.6], [12.4, 12.4]],
  blue: [[10.6, 1.6], [10.6, 3.4], [12.4, 1.6], [12.4, 3.4]],
};

const HOME_GOAL: Record<LudoPlayerState["color"], [number, number]> = {
  red: [7, 6.1],
  green: [6.1, 7],
  yellow: [7, 7.9],
  blue: [7.9, 7],
};

const STAR_INDICES = new Set([8, 21, 34, 47]);

const COLOR_HEX: Record<LudoPlayerState["color"], { fill: string; ring: string; bg: string; text: string }> = {
  red: { fill: "#ef4444", ring: "#991b1b", bg: "bg-red-500", text: "text-red-500" },
  green: { fill: "#22c55e", ring: "#166534", bg: "bg-emerald-500", text: "text-emerald-500" },
  yellow: { fill: "#eab308", ring: "#854d0e", bg: "bg-amber-400", text: "text-amber-500" },
  blue: { fill: "#3b82f6", ring: "#1e40af", bg: "bg-blue-500", text: "text-blue-500" },
};

function tokenCoords(color: LudoPlayerState["color"], relPos: number, tokenIdx: number): [number, number] {
  if (relPos === -1) return YARD_SLOTS[color][tokenIdx] ?? [0, 0];
  if (relPos <= 50) {
    const globalSq = (START_OFFSET[color] + relPos) % 52;
    return TRACK_COORDS[globalSq] ?? [0, 0];
  }
  if (relPos <= 55) {
    return HOME_STRETCH[color][relPos - 51] ?? [0, 0];
  }
  return HOME_GOAL[color];
}

function DiceFace({ value }: { value: number | null }) {
  const props = { className: "h-8 w-8", strokeWidth: 2 };
  switch (value) {
    case 1:
      return <Dice1 {...props} />;
    case 2:
      return <Dice2 {...props} />;
    case 3:
      return <Dice3 {...props} />;
    case 4:
      return <Dice4 {...props} />;
    case 5:
      return <Dice5 {...props} />;
    case 6:
      return <Dice6 {...props} />;
    default:
      return <Dice5 {...props} className="h-8 w-8 opacity-60" />;
  }
}

export function LudoBoard({
  state,
  players,
  myPublicId,
  busy,
  onRoll,
  onMove,
}: {
  state: LudoState;
  players: GamePlayerDto[];
  myPublicId: string;
  busy: boolean;
  onRoll: () => void;
  onMove: (tokenIndex: number) => void;
}) {
  const currentTurnPlayer = state.players[state.turnIndex];
  const isMyTurn = currentTurnPlayer?.publicId === myPublicId && state.phase !== "finished";
  const canRoll = isMyTurn && state.phase === "roll" && !busy;
  const legalSet = new Set(isMyTurn && state.phase === "move" ? state.legalMoves : []);

  const nameFor = (publicId: string) =>
    players.find((p) => p.publicId === publicId)?.name.split(" ")[0] ?? "Player";

  // Group tokens by cell key so overlapping tokens fan out slightly
  const placed: Array<{
    player: LudoPlayerState;
    tokenIdx: number;
    row: number;
    col: number;
    cellKey: string;
    isLegal: boolean;
  }> = [];

  for (const p of state.players) {
    if (p.forfeited) continue;
    p.tokens.forEach((pos, tokenIdx) => {
      const [row, col] = tokenCoords(p.color, pos, tokenIdx);
      const cellKey = pos === -1 ? `yard-${p.color}-${tokenIdx}` : `${row.toFixed(1)},${col.toFixed(1)}`;
      placed.push({
        player: p,
        tokenIdx,
        row,
        col,
        cellKey,
        isLegal: p.publicId === myPublicId && legalSet.has(tokenIdx),
      });
    });
  }

  const byCell = new Map<string, typeof placed>();
  for (const item of placed) {
    const arr = byCell.get(item.cellKey) ?? [];
    arr.push(item);
    byCell.set(item.cellKey, arr);
  }

  // Cell color lookup for the 15x15 cross
  const trackCellColor = (r: number, c: number): string | null => {
    for (const color of ["red", "green", "yellow", "blue"] as const) {
      const startCoord = TRACK_COORDS[START_OFFSET[color]];
      if (startCoord && startCoord[0] === r && startCoord[1] === c) return COLOR_HEX[color].fill;
      for (const [hr, hc] of HOME_STRETCH[color]) {
        if (hr === r && hc === c) return COLOR_HEX[color].fill;
      }
    }
    return null;
  };

  const isStarCell = (r: number, c: number) =>
    [...STAR_INDICES].some((idx) => {
      const cell = TRACK_COORDS[idx];
      return cell !== undefined && cell[0] === r && cell[1] === c;
    });

  return (
    <div className="space-y-3">
      {/* Player status bar */}
      <div className="grid grid-cols-2 gap-2">
        {state.players.map((lp, idx) => {
          const active = idx === state.turnIndex && state.phase !== "finished";
          const colors = COLOR_HEX[lp.color];
          return (
            <div
              key={lp.publicId}
              className={cn(
                "flex items-center gap-2 rounded-2xl px-3 py-2 ring-1 transition-all",
                active ? "bg-card ring-2 ring-primary shadow-xs" : "bg-card/60 ring-border",
                lp.forfeited && "opacity-45",
              )}
            >
              <span className={cn("h-3 w-3 shrink-0 rounded-full", colors.bg)} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">
                  {nameFor(lp.publicId)} {lp.publicId === myPublicId && "(You)"}
                </p>
                <p className="text-[0.68rem] text-muted-foreground">
                  {lp.forfeited ? "Left" : `${lp.finishedCount}/4 home`}
                </p>
              </div>
              {active && (
                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[0.65rem] font-bold text-primary">
                  TURN
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* 15x15 Ludo Board */}
      <div className="relative mx-auto aspect-square w-full max-w-[380px] overflow-hidden rounded-2xl border-2 border-border bg-[#faf7f2] shadow-md select-none">
        {/* Track cells */}
        <div
          className="grid h-full w-full"
          style={{
            gridTemplateColumns: "repeat(15, minmax(0, 1fr))",
            gridTemplateRows: "repeat(15, minmax(0, 1fr))",
          }}
        >
          {Array.from({ length: 225 }, (_, i) => {
            const r = Math.floor(i / 15);
            const c = i % 15;
            const inYard =
              (r < 6 && c < 6) ||
              (r < 6 && c > 8) ||
              (r > 8 && c < 6) ||
              (r > 8 && c > 8);
            const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
            if (inYard || inCenter) {
              return <div key={i} />;
            }
            const tint = trackCellColor(r, c);
            const star = isStarCell(r, c);
            return (
              <div
                key={i}
                className="relative flex items-center justify-center border-[0.5px] border-stone-300/90"
                style={tint ? { backgroundColor: `${tint}cc` } : { backgroundColor: "#ffffff" }}
              >
                {star && <Star className="h-3 w-3 text-amber-500/80" fill="currentColor" />}
              </div>
            );
          })}
        </div>

        {/* 4 Corner Yards */}
        {(
          [
            { color: "red" as const, style: { top: 0, left: 0 } },
            { color: "green" as const, style: { top: 0, right: 0 } },
            { color: "blue" as const, style: { bottom: 0, left: 0 } },
            { color: "yellow" as const, style: { bottom: 0, right: 0 } },
          ]
        ).map(({ color, style }) => (
          <div
            key={color}
            className="absolute h-[40%] w-[40%] p-[6%]"
            style={{ ...style, backgroundColor: COLOR_HEX[color].fill }}
          >
            <div className="grid h-full w-full grid-cols-2 grid-rows-2 place-items-center rounded-xl bg-white/95 p-2 shadow-inner">
              {[0, 1, 2, 3].map((slot) => (
                <span
                  key={slot}
                  className="h-[62%] w-[62%] rounded-full border-2"
                  style={{
                    borderColor: `${COLOR_HEX[color].fill}66`,
                    backgroundColor: `${COLOR_HEX[color].fill}18`,
                  }}
                />
              ))}
            </div>
          </div>
        ))}

        {/* Center Home Goal */}
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute top-[40%] left-[40%] h-[20%] w-[20%]"
          aria-hidden
        >
          <polygon points="0,0 50,50 0,100" fill={COLOR_HEX.red.fill} />
          <polygon points="0,0 100,0 50,50" fill={COLOR_HEX.green.fill} />
          <polygon points="100,0 100,100 50,50" fill={COLOR_HEX.yellow.fill} />
          <polygon points="0,100 100,100 50,50" fill={COLOR_HEX.blue.fill} />
          <circle cx="50" cy="50" r="14" fill="#ffffff" />
        </svg>

        {/* Interactive Tokens Overlay */}
        {placed.map((item) => {
          const group = byCell.get(item.cellKey) ?? [item];
          const groupIdx = group.indexOf(item);
          const count = group.length;
          const offsetAngle = count > 1 ? (groupIdx / count) * Math.PI * 2 : 0;
          const offsetMag = count > 1 ? 1.15 : 0;
          const topPct = ((item.row + 0.5) / 15) * 100 + Math.sin(offsetAngle) * offsetMag;
          const leftPct = ((item.col + 0.5) / 15) * 100 + Math.cos(offsetAngle) * offsetMag;
          const colors = COLOR_HEX[item.player.color];

          return (
            <button
              key={`${item.player.publicId}-${item.tokenIdx}`}
              type="button"
              disabled={!item.isLegal || busy}
              onClick={() => onMove(item.tokenIdx)}
              aria-label={`${item.player.color} token ${item.tokenIdx + 1}`}
              style={{
                top: `${topPct}%`,
                left: `${leftPct}%`,
                backgroundColor: colors.fill,
                borderColor: item.isLegal ? "#ffffff" : colors.ring,
                transform: "translate(-50%, -50%)",
              }}
              className={cn(
                "absolute z-10 flex h-[5.6%] w-[5.6%] items-center justify-center rounded-full border-2 shadow-md transition-all duration-200",
                item.isLegal
                  ? "z-20 scale-125 animate-pulse ring-3 ring-foreground cursor-pointer"
                  : "cursor-default",
              )}
            >
              <span className="h-[42%] w-[42%] rounded-full bg-white/85" />
            </button>
          );
        })}
      </div>

      {/* Dice & Action Controls */}
      <div className="flex items-center justify-between gap-3 rounded-[1.4rem] bg-card p-3.5 ring-1 ring-border card-shadow">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold">
            {isMyTurn
              ? state.phase === "roll"
                ? "Your turn — roll the dice!"
                : "Select a glowing token to move"
              : `${nameFor(currentTurnPlayer?.publicId ?? "")}'s turn`}
          </p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{state.lastEvent}</p>
        </div>

        <button
          type="button"
          disabled={!canRoll}
          onClick={onRoll}
          aria-label="Roll Dice"
          className={cn(
            "flex h-14 w-28 shrink-0 items-center justify-center gap-2 rounded-2xl font-display text-sm transition-all tap",
            canRoll
              ? "bg-primary text-primary-foreground shadow-md"
              : "bg-muted text-muted-foreground opacity-75",
          )}
        >
          <DiceFace value={state.dice} />
          <span>{canRoll ? "Roll" : state.dice ? `${state.dice}` : "Wait"}</span>
        </button>
      </div>
    </div>
  );
}
