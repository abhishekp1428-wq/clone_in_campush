import { Check, Clock, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { GamePlayerDto, QuizState } from "@/services";

export function QuizBattleArena({
  state,
  players,
  myPublicId,
  busy,
  onAnswer,
  onNextRound,
  onSync,
}: {
  state: QuizState;
  players: GamePlayerDto[];
  myPublicId: string;
  busy: boolean;
  onAnswer: (choice: number) => void;
  onNextRound: () => void;
  onSync: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const deadlineMs = Date.parse(state.roundDeadlineAt);
  const secondsLeft = Math.max(0, Math.ceil((deadlineMs - now) / 1000));

  useEffect(() => {
    if (state.phase !== "question") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state.phase]);

  // Ask server to resolve timeout if deadline elapsed on question phase
  useEffect(() => {
    if (state.phase === "question" && now >= deadlineMs + 400) {
      onSync();
    }
  }, [deadlineMs, now, onSync, state.phase]);

  const latestReveal = state.roundHistory[state.roundHistory.length - 1];

  return (
    <div className="space-y-4">
      {/* Live Scoreboard */}
      <div className="grid grid-cols-2 gap-2">
        {players.map((p) => (
          <div
            key={p.publicId}
            className={cn(
              "rounded-2xl p-3 ring-1",
              p.isMe ? "bg-primary/12 ring-primary/35" : "bg-card ring-border",
            )}
          >
            <p className="truncate text-xs font-semibold">
              {p.name.split(" ")[0]} {p.isMe && "(You)"}
            </p>
            <p className="mt-0.5 font-display text-2xl tabular-nums">
              {state.scores[p.publicId] ?? 0}
            </p>
          </div>
        ))}
      </div>

      {/* Progress & Timer */}
      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
        <span>
          Round {Math.min(state.round + 1, state.totalRounds)} of {state.totalRounds}
        </span>
        {state.phase === "question" && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 tabular-nums",
              secondsLeft <= 4 ? "bg-destructive/15 text-destructive" : "bg-muted text-foreground",
            )}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {secondsLeft}s
          </span>
        )}
      </div>

      {state.phase === "question" && state.currentQuestion && (
        <div className="rounded-[1.6rem] bg-card p-5 ring-1 ring-border card-shadow">
          <span className="inline-block rounded-full bg-primary/15 px-2.5 py-0.5 text-[0.7rem] font-semibold text-primary">
            {state.currentQuestion.category}
          </span>
          <h2 className="mt-3 font-display text-xl leading-snug">
            {state.currentQuestion.prompt}
          </h2>

          <div className="mt-5 grid gap-2.5">
            {state.currentQuestion.options.map((opt, idx) => {
              const picked = state.myAnswer === idx;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={state.myAnswer !== null || busy}
                  onClick={() => onAnswer(idx)}
                  className={cn(
                    "flex min-h-13 items-center justify-between rounded-2xl px-4 py-3 text-left text-sm font-semibold ring-1 transition-all tap",
                    picked
                      ? "bg-primary text-primary-foreground ring-primary"
                      : state.myAnswer !== null
                        ? "bg-muted/50 text-muted-foreground ring-border opacity-60"
                        : "bg-muted/40 text-foreground ring-border hover:bg-muted",
                  )}
                >
                  <span>{opt}</span>
                  {picked && <Check className="h-4 w-4 shrink-0" />}
                </button>
              );
            })}
          </div>

          <p className="mt-4 text-center text-xs text-muted-foreground">
            {state.myAnswer !== null
              ? state.opponentAnswered
                ? "Revealing round…"
                : "Locked in! Waiting for opponent…"
              : state.opponentAnswered
                ? "Opponent locked in! Answer fast for bonus points."
                : "Faster correct answers score up to 150 pts."}
          </p>
        </div>
      )}

      {state.phase === "reveal" && latestReveal && (
        <div className="rounded-[1.6rem] bg-card p-5 text-center ring-1 ring-border card-shadow">
          <Sparkles className="mx-auto h-7 w-7 text-primary" aria-hidden />
          <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Correct Answer
          </p>
          <p className="mt-1 font-display text-xl text-primary">
            {latestReveal.options[latestReveal.correctIndex]}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2 text-left">
            {players.map((p) => {
              const res = latestReveal.playerResults[p.publicId];
              return (
                <div key={p.publicId} className="rounded-2xl bg-muted/60 p-3">
                  <p className="truncate text-xs font-semibold">
                    {p.name.split(" ")[0]} {p.publicId === myPublicId && "(You)"}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs">
                    {res?.correct ? (
                      <Check className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <X className="h-3.5 w-3.5 text-destructive" />
                    )}
                    <span className="font-bold tabular-nums">+{res?.points ?? 0} pts</span>
                  </p>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onNextRound}
            className="mt-5 min-h-11 w-full rounded-full bg-primary text-sm font-semibold text-primary-foreground tap"
          >
            Next Question
          </button>
        </div>
      )}
    </div>
  );
}
