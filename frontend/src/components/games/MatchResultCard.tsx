import confetti from "canvas-confetti";
import { Award, Home, RotateCcw, Trophy } from "lucide-react";
import { useEffect } from "react";
import { Avatar } from "@/components/campus/Avatar";
import { cn } from "@/lib/utils";
import type { GameRoomDto } from "@/services";
import { gameInfo } from "./gameCatalog";

export function MatchResultCard({
  room,
  onPlayAgain,
  onBackToLobby,
  creatingRematch,
}: {
  room: GameRoomDto;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
  creatingRematch: boolean;
}) {
  const me = room.players.find((p) => p.isMe);
  const won = me?.result === "win";
  const draw = me?.result === "draw" || room.winnerPublicId === null;
  const winner = room.players.find((p) => p.publicId === room.winnerPublicId);

  useEffect(() => {
    if (!won) return;
    try {
      const probe = document.createElement("canvas");
      if (!probe.getContext?.("2d")) return;
      void confetti({ particleCount: 70, spread: 65, origin: { y: 0.6 } });
    } catch {
      // jsdom / reduced environments ignore canvas confetti
    }
  }, [won]);

  const sorted = [...room.players].sort((a, b) => {
    if (a.result === "win" && b.result !== "win") return -1;
    if (b.result === "win" && a.result !== "win") return 1;
    return b.score - a.score;
  });

  return (
    <div className="rounded-[1.6rem] bg-card p-5 text-center ring-1 ring-border card-shadow">
      <div
        className={cn(
          "mx-auto flex h-14 w-14 items-center justify-center rounded-full",
          won
            ? "bg-amber-400/20 text-amber-500"
            : draw
              ? "bg-primary/15 text-primary"
              : "bg-muted text-muted-foreground",
        )}
      >
        {won ? <Trophy className="h-7 w-7" /> : <Award className="h-7 w-7" />}
      </div>

      <h2 className="mt-3 font-display text-2xl">
        {won ? "Victory!" : draw ? "Draw Match!" : `${winner?.name.split(" ")[0] ?? "Opponent"} Won`}
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {gameInfo(room.gameType).title} · Match Complete
      </p>

      <ul className="mt-5 space-y-2 text-left">
        {sorted.map((p, idx) => (
          <li
            key={p.publicId}
            className={cn(
              "flex items-center gap-3 rounded-2xl p-2.5 ring-1",
              p.isMe ? "bg-primary/10 ring-primary/35" : "bg-muted/50 ring-border",
            )}
          >
            <span className="w-5 text-center text-xs font-bold tabular-nums text-muted-foreground">
              #{idx + 1}
            </span>
            <Avatar
              person={{ publicId: p.publicId, name: p.name, photoUrl: p.photoUrl ?? null }}
              className="h-9 w-9 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {p.name} {p.isMe && "(You)"}
              </p>
              <p className="text-[0.7rem] uppercase tracking-wider text-muted-foreground">
                {p.result ?? "finished"}
              </p>
            </div>
            <span className="font-display text-base tabular-nums">{p.score} pts</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={creatingRematch}
          onClick={onPlayAgain}
          className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-60 tap"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          {creatingRematch ? "Creating…" : "New Room"}
        </button>
        <button
          type="button"
          onClick={onBackToLobby}
          className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-muted px-4 text-xs font-semibold text-foreground tap"
        >
          <Home className="h-3.5 w-3.5" aria-hidden />
          Games Lobby
        </button>
      </div>
    </div>
  );
}
