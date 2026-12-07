import { ArrowRight, Clock, Delete, Send, Shuffle } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { GamePlayerDto, WordBattleState } from "@/services";

export function WordBattleArena({
  state,
  players,
  busy,
  wordError,
  onSubmitWord,
  onNextRound,
  onSync,
}: {
  state: WordBattleState;
  players: GamePlayerDto[];
  busy: boolean;
  wordError: string | null;
  onSubmitWord: (word: string) => void;
  onNextRound: () => void;
  onSync: () => void;
}) {
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [order, setOrder] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [now, setNow] = useState(() => Date.now());

  const deadlineMs = Date.parse(state.roundDeadlineAt);
  const secondsLeft = Math.max(0, Math.ceil((deadlineMs - now) / 1000));

  useEffect(() => {
    setSelectedIndices([]);
    setOrder(state.rack.map((_, idx) => idx));
  }, [state.round, state.rack]);

  useEffect(() => {
    if (state.phase !== "playing") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state.phase]);

  useEffect(() => {
    if (state.phase === "playing" && now >= deadlineMs + 400) {
      onSync();
    }
  }, [deadlineMs, now, onSync, state.phase]);

  const builtWord = selectedIndices.map((idx) => state.rack[idx] ?? "").join("");

  const handleTapTile = (rackIdx: number) => {
    if (selectedIndices.includes(rackIdx)) {
      setSelectedIndices((prev) => prev.filter((i) => i !== rackIdx));
    } else {
      setSelectedIndices((prev) => [...prev, rackIdx]);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (builtWord.length < 3 || busy) return;
    onSubmitWord(builtWord);
    setSelectedIndices([]);
  };

  const handleShuffle = () => {
    setOrder((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const a = next[i];
        const b = next[j];
        if (a !== undefined && b !== undefined) {
          next[i] = b;
          next[j] = a;
        }
      }
      return next;
    });
  };

  const lastSummary = state.allRounds[state.allRounds.length - 1];

  return (
    <div className="space-y-4">
      {/* Scores */}
      <div className="grid grid-cols-2 gap-2">
        {players.map((p) => (
          <div
            key={p.publicId}
            className={cn(
              "rounded-2xl p-3 ring-1",
              p.isMe ? "bg-primary/12 ring-primary/35" : "bg-card ring-border",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-semibold">
                {p.name.split(" ")[0]} {p.isMe && "(You)"}
              </p>
              <span className="text-[0.68rem] text-muted-foreground">
                {state.submissionCounts[p.publicId] ?? 0} words
              </span>
            </div>
            <p className="mt-0.5 font-display text-2xl tabular-nums">
              {state.scores[p.publicId] ?? 0}
            </p>
          </div>
        ))}
      </div>

      {/* Round & Timer */}
      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
        <span>
          Round {Math.min(state.round + 1, state.totalRounds)} of {state.totalRounds}
        </span>
        {state.phase === "playing" && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 tabular-nums",
              secondsLeft <= 8 ? "bg-destructive/15 text-destructive" : "bg-muted text-foreground",
            )}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {secondsLeft}s
          </span>
        )}
      </div>

      {state.phase === "playing" ? (
        <div className="rounded-[1.6rem] bg-card p-4 ring-1 ring-border card-shadow">
          {/* Word staging bar */}
          <div className="flex min-h-14 items-center justify-center gap-1.5 rounded-2xl bg-muted/60 px-3 py-2">
            {builtWord ? (
              builtWord.split("").map((ch, idx) => (
                <span
                  key={`${ch}-${idx}`}
                  className="flex h-10 w-9 items-center justify-center rounded-xl bg-primary font-display text-lg text-primary-foreground shadow-xs"
                >
                  {ch}
                </span>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">
                Tap letters below to build 3–7 letter words
              </span>
            )}
          </div>

          {wordError && (
            <p role="alert" className="mt-2 text-center text-xs font-medium text-destructive">
              {wordError}
            </p>
          )}

          {/* 7-Letter Rack */}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {order.map((rackIdx) => {
              const letter = state.rack[rackIdx];
              if (!letter) return null;
              const used = selectedIndices.includes(rackIdx);
              return (
                <button
                  key={rackIdx}
                  type="button"
                  onClick={() => handleTapTile(rackIdx)}
                  className={cn(
                    "flex h-12 w-11 items-center justify-center rounded-xl font-display text-xl ring-1 transition-all tap",
                    used
                      ? "bg-muted text-muted-foreground ring-border opacity-35"
                      : "bg-amber-100 text-amber-950 ring-amber-300 shadow-xs",
                  )}
                >
                  {letter}
                </button>
              );
            })}
          </div>

          {/* Action buttons */}
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={handleShuffle}
              aria-label="Shuffle rack"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-foreground tap"
            >
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedIndices((prev) => prev.slice(0, -1))}
              disabled={selectedIndices.length === 0}
              aria-label="Backspace"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-foreground disabled:opacity-40 tap"
            >
              <Delete className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={builtWord.length < 3 || busy}
              onClick={() => handleSubmit()}
              className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50 tap"
            >
              <Send className="h-4 w-4" aria-hidden />
              Submit Word
            </button>
          </div>

          {/* Words found this round */}
          {state.myWords.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {state.myWords.map((entry) => (
                <span
                  key={entry.word}
                  className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-xs font-semibold text-success"
                >
                  <span className="uppercase">{entry.word}</span>
                  <span>+{entry.points}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        state.phase === "round_end" &&
        lastSummary && (
          <div className="rounded-[1.6rem] bg-card p-5 text-center ring-1 ring-border card-shadow">
            <h2 className="font-display text-xl">Round {lastSummary.round + 1} Complete!</h2>
            <div className="mt-4 space-y-2 text-left">
              {players.map((p) => {
                const words = lastSummary.submissions[p.publicId] ?? [];
                return (
                  <div key={p.publicId} className="rounded-2xl bg-muted/60 p-3">
                    <p className="text-xs font-semibold">
                      {p.name.split(" ")[0]} ({words.length} words)
                    </p>
                    <p className="mt-1 text-xs uppercase text-muted-foreground">
                      {words.map((w) => w.word).join(", ") || "No words found"}
                    </p>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onNextRound}
              className="mt-5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-primary text-sm font-semibold text-primary-foreground tap"
            >
              Next Round <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )
      )}
    </div>
  );
}
