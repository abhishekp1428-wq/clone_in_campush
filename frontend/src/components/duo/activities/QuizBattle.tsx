import { motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { INK, LIFT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import type { QuizRound } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import { type RoundSample, useRoundClock } from "./roundClock";
import { RoundTimer } from "./RoundTimer";
import { ScoreTotals } from "./ScoreTotals";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "quiz_battle";
const CARD = "mx-4 mt-3 rounded-[1.4rem] bg-paper px-5 py-5 text-ink card-shadow on-paper";
const OPTION =
  "flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left text-[0.969rem] ring-1 ring-inset ring-border";
const LETTERS = ["A", "B", "C", "D"];

type Phase = "ready" | "asking" | "reveal" | "sealed" | "allIn" | "finish" | "ended";

/**
 * Quiz Battle: seven questions, each on your own clock. Opening one shows it and
 * starts your fifteen seconds; a pick goes in at once. Neither of you sees the
 * answer until both have answered, so playing apart is as fair as playing live.
 */
export function QuizBattle({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const talkWith = useTalk(duo.id, onTalk);
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const leave = useLeave(end, onClose);
  const [opened, setOpened] = useState<string | null>(null);
  const [seen, setSeen] = useState(0);
  const [sample, setSample] = useState<RoundSample | null>(null);
  const [picked, setPicked] = useState<{ key: string; choice: number } | null>(null);
  const sending = useRef(false);

  if (run && run.id !== opened) {
    setOpened(run.id);
    const over = run.status === "completed";
    setSeen(over || run.openRound !== null ? run.rounds.length : Math.max(0, run.rounds.length - 1));
    setSample(null);
  }

  const over = run?.status === "completed";
  const asking = run !== undefined && !over && run.openRound !== null;
  const key = asking ? `${run.id}:${run.openRound}` : null;
  const totalMs = (run?.seconds ?? 15) * 1000;

  function send(choice: number): boolean {
    if (!run || key === null || run.openRound === null || sending.current) return false;
    sending.current = true;
    setPicked({ key, choice });
    void answer(`r${run.openRound}`, { type: "quiz", choice }).finally(() => {
      sending.current = false;
    });
    return true;
  }

  const clock = useRoundClock({
    round: key,
    openedAt: run?.openedAt ?? null,
    sample,
    totalMs,
    busy,
    onExpire: () => send(-1),
  });

  const shell = (children: ReactNode) => (
    <GameShell
      title={info.title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={run && !over ? { onEnd: leave } : undefined}
    >
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  const rounds = run.rounds;
  const handedIn = rounds.length + run.sealed.length;
  const current = !asking && rounds.length > seen ? seen + 1 : null;
  const phase: Phase =
    over && run.ended
      ? "ended"
      : asking
        ? "asking"
        : current !== null
          ? "reveal"
          : over
            ? "finish"
            : run.sealed.length > 0
              ? handedIn >= run.roundsTotal
                ? "allIn"
                : "sealed"
              : "ready";

  const openNext = async () => {
    const n = handedIn + 1;
    if (over || asking || n > run.roundsTotal || sending.current || busy) return;
    sending.current = true;
    const sent = Date.now();
    try {
      const next = await answer(`r${n}-open`, { type: "open" });
      if (!next) return;
      setSample({ key: `${run.id}:${n}`, deadline: (sent + Date.now()) / 2 + totalMs });
      if (current !== null) setSeen((was) => Math.max(was, current));
    } finally {
      sending.current = false;
    }
  };

  const nextButton = (label: string) => (
    <button type="button" onClick={() => void openNext()} disabled={busy} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
      {label}
    </button>
  );

  let body: ReactNode;
  let announcement = "";
  if (phase === "finish" || phase === "ended") {
    announcement = phase === "ended" ? GAME_ENDED : run.winner ? finishHeading(run.winner, partner.name) : "";
    body = (
      <GameFinish
        finish={phase === "ended" || run.winner === null ? null : scoredFinish(KIND, run.winner, run.totals, partner.name)}
        runId={run.id}
        at={run.completedAt ?? run.updatedAt}
        error={error}
        reduce={reduce}
        onAgain={restart}
        onTalk={() => talkWith(starterFor(run, partner.name))}
        onDone={onClose}
      >
        <ScoreTotals totals={run.totals} partnerName={partner.name} />
      </GameFinish>
    );
  } else if (phase === "asking" && run.openQuestion) {
    const question = run.openQuestion;
    const mine = picked?.key === key ? picked.choice : null;
    announcement = `Question ${run.openRound}. ${question.prompt}`;
    body = (
      <motion.div
        key={key}
        initial={reduce ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...LIFT, opacity: INK }}
        className="flex flex-1 flex-col"
      >
        <p className="mt-2 text-center font-title text-[0.8125rem] text-muted-foreground">
          {`Question ${run.openRound} of ${run.roundsTotal} · ${question.category}`}
        </p>
        <RoundTimer deadline={clock.deadline} seconds={clock.seconds} totalMs={totalMs} reduce={reduce} />
        <div className={CARD}>
          <h1 className="text-balance font-display text-[1.45rem] leading-[1.15]">{question.prompt}</h1>
        </div>
        <div role="group" aria-label="Options" className="mx-4 mt-4 flex flex-col gap-2.5">
          {question.options.map((option, i) => (
            <button
              key={option}
              type="button"
              onClick={() => send(i)}
              disabled={busy || mine !== null || clock.expired}
              aria-pressed={mine === i}
              className={cn(OPTION, "tap disabled:opacity-60", mine === i && "bg-primary text-ink ring-primary")}
            >
              <span className="font-shout text-[1.05rem]">{LETTERS[i]}</span>
              <span className="min-w-0 flex-1">{option}</span>
            </button>
          ))}
        </div>
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
        </div>
      </motion.div>
    );
  } else if (phase === "reveal" && current !== null) {
    const round = rounds[current - 1] as QuizRound;
    const another = rounds.length > current;
    announcement = `Question ${current}. The answer was ${round.question.options[round.correct]}.`;
    body = (
      <>
        <p className="mt-2 text-center font-title text-[0.8125rem] text-muted-foreground">{`Question ${current} of ${run.roundsTotal}`}</p>
        <div className={CARD}>
          <h1 className="text-balance font-display text-[1.3rem] leading-[1.15]">{round.question.prompt}</h1>
        </div>
        <ul className="mx-4 mt-4 flex flex-col gap-2.5">
          {round.question.options.map((option, i) => (
            <li
              key={option}
              className={cn(OPTION, i === round.correct && "bg-[hsl(var(--gold)/0.18)] ring-[hsl(var(--gold))]")}
            >
              <span className="font-shout text-[1.05rem]">{LETTERS[i]}</span>
              <span className="min-w-0 flex-1">{option}</span>
              {i === round.correct && <Check aria-label="Right answer" className="h-5 w-5 shrink-0" />}
              {round.mine === i && <span className="shrink-0 font-title text-[0.8125rem] text-primary-ink">You</span>}
              {round.theirs === i && <span className="max-w-[6rem] shrink-0 truncate font-title text-[0.8125rem]">{partner.name}</span>}
            </li>
          ))}
        </ul>
        <p className="mx-5 mt-3 text-center text-[0.969rem]">
          {`You +${round.minePoints}${round.mine === null ? " (no answer)" : ""} · ${partner.name} +${round.theirsPoints}${round.theirs === null ? " (no answer)" : ""}`}
        </p>
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          {another || over ? (
            <button type="button" onClick={() => setSeen(current)} className={cn(PILL, "bg-primary text-ink tap")}>
              {another ? `See question ${current + 1}` : "See how it went"}
            </button>
          ) : handedIn < run.roundsTotal ? (
            nextButton("Next question")
          ) : (
            <p className="text-center text-muted-foreground">{`All in. Waiting for ${partner.name}.`}</p>
          )}
        </div>
      </>
    );
  } else if (phase === "sealed" || phase === "allIn") {
    body = (
      <>
        <p className="m-auto px-8 text-center">
          {phase === "sealed"
            ? `Answered. You'll see it once ${partner.name} has answered too.`
            : `All ${run.roundsTotal} in. Waiting for ${partner.name}.`}
        </p>
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          {phase === "sealed" && nextButton("Next question")}
        </div>
      </>
    );
  } else {
    const n = handedIn + 1;
    body = (
      <>
        <h1 className="mx-5 mt-12 text-balance text-center font-display text-[2.3rem] leading-[1.05]">
          {`Question ${n} of ${run.roundsTotal}`}
        </h1>
        <p className="mx-5 mt-2 text-center text-[0.969rem] text-muted-foreground">
          {`${run.seconds} seconds start when you see it. Quicker right answers score more.`}
        </p>
        {run.partnerAnswered.includes(n) && (
          <p className="mx-5 mt-1 text-center text-[0.969rem] text-muted-foreground">{`${partner.name} has answered it.`}</p>
        )}
        <div className="mt-auto px-4 pt-6">
          <Problem error={error} />
          {nextButton(n === 1 ? "Show the question" : "Next question")}
        </div>
      </>
    );
  }

  return shell(
    <div className="flex flex-1 flex-col">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {body}
    </div>,
  );
}

