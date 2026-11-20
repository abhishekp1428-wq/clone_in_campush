import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { ThrowDrawing } from "@/components/duo/games/boards/Throws";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { ResultStub } from "@/components/duo/games/ResultStub";
import { InkPath } from "@/components/motion/InkPath";
import { ACTIVITIES } from "@/config/activities";
import { formatShortDate } from "@/lib/date";
import { scoreFor } from "@/lib/games/results";
import { THROWS, throwName, verdictLine } from "@/lib/games/sps";
import { INK_EASE, INK_MS, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { SpsRound, Throw } from "@/types";
import { RevealCountdown } from "./ActivityShell";
import { PEN_MINE, Problem } from "./gameParts";
import { scaledRing, useSize } from "./inkRing";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "stone_paper_scissors";

type Phase = "choose" | "locked" | "countdown" | "reveal" | "finish" | "ended";

// The ring round your throw, hand-drawn on a 100 x 120 board, sitting 6px outside the card.
const RING_BOARD = { width: 100, height: 120 };
const RING = "M50 4C20 4 4 22 5 58s16 58 46 57 44-24 44-58S82 6 46 6";
const RING_REACH = 6;

/** Paper lies a little crooked: the three throws, then the pair once thrown. */
const THROW_TILTS = [-2, 1, -1] as const;
const PAIR_TILTS = [-2.5, 2] as const;

/**
 * Words and paper arrive in one Ink (lib/motion): paper moves on its spring
 * but fades in this quickly, since a spring's slow tail on opacity leaves it
 * see-through for a while.
 */
const INK = { duration: INK_MS / 1000, ease: INK_EASE };
/** Cards are laid down one after another, this many seconds apart. */
const STAGGER = 0.06;

const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

const PILL = "flex min-h-12 w-full items-center justify-center gap-2 rounded-full font-title text-[0.969rem]";

const ENDED = "This game was ended. It won't count.";
const NBSP = "\u00a0";

/** The score before `round` (1-based), from the server's verdicts: what the tally says while that round counts down. */
function scoreBefore(rounds: readonly SpsRound[], round: number) {
  const earlier = rounds.slice(0, round - 1);
  return {
    mine: earlier.filter((r) => r.winner === "me").length,
    theirs: earlier.filter((r) => r.winner === "them").length,
  };
}

/**
 * Stone Paper Scissors: pick a throw, lock in, and once both of you have
 * thrown, 3 · 2 · 1 and the two throws side by side. First to three rounds
 * takes it; the server keeps the score and says who won each round.
 */
export function StonePaperScissors({ duo, partner, presence, live, onClose }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND);
  const [selected, setSelected] = useState<Throw | null>(null);
  // The round you locked in, waiting for their throw: its reveal plays when it lands.
  const [awaiting, setAwaiting] = useState<number | null>(null);
  // The revealed round on screen until Next round.
  const [shown, setShown] = useState<number | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  // How many revealed rounds this screen has accounted for (shown, or counting down).
  const [seen, setSeen] = useState(0);
  // A second tap on Lock in before the screen redraws must not send a second throw.
  const sending = useRef(false);

  // A run seen for the first time (opening the game, or the next after Play
  // again) starts clean. A round already revealed by then is shown as it
  // stands: you didn't see it land, so it doesn't count down.
  if (run && run.id !== opened) {
    setOpened(run.id);
    setSeen(run.rounds.length);
    setSelected(null);
    setAwaiting(null);
    setShown(run.status !== "completed" && run.sealed === null && run.rounds.length > 0 ? run.rounds.length : null);
  } else if (run && run.rounds.length > seen && !(awaiting !== null && run.rounds.length >= awaiting)) {
    // A round revealed that this screen wasn't waiting on: your throw's answer
    // was lost after the server took it, or you threw from another device. It's
    // shown as it stands, and a pick made here goes: its round is over.
    setSeen(run.rounds.length);
    setShown(run.rounds.length);
    setSelected(null);
  }

  // Coming back to a throw that's still waiting: it waits on screen.
  const sealedRound = run && run.status !== "completed" && run.sealed !== null ? run.rounds.length + 1 : null;
  const waitingOn = awaiting ?? (shown === null ? sealedRound : null);
  useEffect(() => {
    // Hold on to it, so its reveal still plays once their throw arrives.
    if (sealedRound !== null && awaiting === null && shown === null) setAwaiting(sealedRound);
  }, [sealedRound, awaiting, shown]);

  const shell = (children: ReactNode, { onEnd, aside }: { onEnd?: () => void; aside?: string } = {}) => (
    <GameShell
      title={info.title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={onEnd ? { onEnd } : undefined}
      aside={aside}
    >
      {children}
    </GameShell>
  );

  if (!run) {
    return shell(
      error ? (
        <div className="m-auto flex flex-col items-center px-8 text-center">
          <p role="alert">{limit ? limit.title : error}</p>
          {limit?.detail && <p className="mt-1 text-sm text-muted-foreground">{limit.detail}</p>}
          {!limit && (
            <button
              type="button"
              onClick={restart}
              className="mt-4 min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-border"
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        <GameLoading label="Opening the game…" />
      ),
    );
  }

  const rounds = run.rounds;
  const over = run.status === "completed";
  const counting = waitingOn !== null && rounds.length >= waitingOn ? waitingOn : null;
  const shownRound = shown === null ? undefined : rounds[shown - 1];
  const phase: Phase =
    counting !== null
      ? "countdown"
      : over
        ? run.winner === null
          ? "ended"
          : "finish"
        : shownRound
          ? "reveal"
          : waitingOn !== null
            ? "locked"
            : "choose";

  // The pair on the page: the round just revealed, or the last one at the finish.
  const pair = phase === "reveal" ? shownRound : phase === "finish" ? rounds[rounds.length - 1] : undefined;
  const verdict = pair ? verdictLine(pair, partner.name) : "";

  const heading =
    phase === "choose"
      ? "Throw."
      : phase === "locked" || phase === "countdown"
        ? "Locked in."
        : phase === "reveal"
          ? shownRound?.winner === "me"
            ? "Yours."
            : shownRound?.winner === "them"
              ? `${partner.name}'s.`
              : "Again."
          : run.winner === "me"
            ? "You take it."
            : run.winner === "them"
              ? `${partner.name} takes it.`
              : "Nobody takes it.";

  const sub =
    phase === "choose"
      ? run.partnerThrew
        ? `${partner.name} has thrown.`
        : live
          ? `${partner.name} is choosing too.`
          : `${partner.name} hasn't thrown yet.`
      : phase === "locked"
        ? run.partnerThrew
          ? `${partner.name} has thrown.`
          : `Waiting for ${partner.name} to throw.`
        : phase === "countdown"
          ? `${partner.name} has thrown.`
          : "";

  const announcement =
    phase === "reveal" ? verdict : phase === "finish" ? `${verdict} ${heading}` : phase === "ended" ? ENDED : "";

  // While a round counts down, the score stays where it was: it would give their throw away.
  const tally = counting === null ? run.score : scoreBefore(rounds, counting);
  const round =
    phase === "countdown" ? counting : phase === "reveal" ? shown : phase === "choose" || phase === "locked" ? rounds.length + 1 : null;
  const picked =
    phase === "countdown" && counting !== null
      ? (rounds[counting - 1]?.mine ?? null)
      : phase === "locked"
        ? (run.sealed ?? selected)
        : selected;

  const lockIn = async () => {
    if (selected === null || busy || phase !== "choose" || sending.current) return;
    sending.current = true;
    const next = rounds.length + 1;
    setAwaiting(next);
    try {
      if (!(await answer(`r${next}`, { type: "throw", throw: selected }))) setAwaiting(null);
    } finally {
      sending.current = false;
    }
  };

  const nextRound = () => {
    setShown(null);
    setSelected(null);
  };

  const leave = async () => {
    if (await end()) onClose();
  };

  // The day stays in one piece when the stub's line wraps ("21 Nov", never "21 / Nov").
  const day = formatShortDate(run.completedAt ?? run.updatedAt).replace(/ /g, NBSP);
  const result =
    phase === "finish" && run.winner !== null
      ? {
          title: run.winner === "draw" ? "A draw" : run.winner === "me" ? "You won" : `${partner.name} won`,
          line: `${info.title} · ${scoreFor(KIND, run.score, run.winner)}${NBSP}· ${day}`,
        }
      : null;

  return shell(
    <div className="flex flex-1 flex-col">
      {/* Stays mounted through every phase, so each verdict is announced as it lands. */}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {phase === "ended" ? (
        <p aria-hidden className="m-auto px-8 text-center">
          {ENDED}
        </p>
      ) : (
        <>
          <Tally mine={tally.mine} theirs={tally.theirs} partnerName={partner.name} />
          <motion.h1
            key={heading}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={INK}
            className="mx-5 mt-[26px] text-balance text-center font-display text-[2.3rem] leading-[1.05]"
          >
            {heading}
          </motion.h1>
          <p className="mx-5 mt-1.5 min-h-[1.375rem] text-center text-[0.906rem] text-muted-foreground">{sub}</p>
          {pair ? (
            <>
              <ThrownPair round={pair} partnerName={partner.name} reduce={reduce} />
              {/* Read after the throws have landed. */}
              <motion.p
                aria-hidden
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ ...INK, delay: reduce ? 0 : STAGGER + INK.duration }}
                className="mx-5 mt-[18px] text-center font-title text-[1.125rem] leading-snug"
              >
                {verdict}
              </motion.p>
              {result && (
                <div className="mt-7 flex justify-center px-4">
                  <ResultStub title={result.title} line={result.line} tone="gold" />
                </div>
              )}
            </>
          ) : (
            <>
              <ThrowPicker
                picked={picked}
                enabled={phase === "choose"}
                reduce={reduce}
                onPick={setSelected}
              />
              {/*
                The empty band under the throws: the countdown lands here, clear of
                their names. It starts below the tilted cards and your ring, is
                taller than a landed digit, and clips the 2.2x stamp-in, so no
                frame of it paints over the throws, however short the screen.
              */}
              <div className="relative mt-4 min-h-40 flex-1 overflow-hidden">
                {phase === "countdown" && (
                  <RevealCountdown
                    onDone={() => {
                      setShown(counting);
                      setSeen(rounds.length);
                      setAwaiting(null);
                    }}
                  />
                )}
              </div>
            </>
          )}
        </>
      )}

      <div className="mt-auto px-4 pt-6">
        <Problem error={error} />
        {phase === "reveal" ? (
          <button type="button" onClick={nextRound} className={cn(PILL, "bg-primary text-ink tap")}>
            Next round
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        ) : phase === "finish" || phase === "ended" ? (
          <div className="flex flex-col gap-2">
            <button type="button" onClick={restart} className={cn(PILL, "bg-primary text-ink tap")}>
              Play again
            </button>
            <button
              type="button"
              onClick={onClose}
              className={cn(PILL, "ring-1 ring-inset ring-border transition-colors hover:bg-card")}
            >
              Done
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={lockIn}
            disabled={phase !== "choose" || selected === null || busy}
            className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
          >
            Lock in
          </button>
        )}
      </div>
    </div>,
    { onEnd: over ? undefined : leave, aside: round === null ? undefined : `Round ${round}` },
  );
}

/** You n · Kavya n, yours in your pen. */
function Tally({ mine, theirs, partnerName }: { mine: number; theirs: number; partnerName: string }) {
  return (
    <p className="mt-1.5 flex justify-center gap-[22px] px-5 font-shout text-[1.25rem]">
      <span className="flex shrink-0 items-baseline gap-1.5 text-primary-ink">
        You <b className="text-[1.9rem] leading-none">{mine}</b>
      </span>
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className="truncate">{partnerName}</span> <b className="text-[1.9rem] leading-none">{theirs}</b>
      </span>
    </p>
  );
}

/** The three throws on paper, as a radio group: your pick circled in your pen. */
function ThrowPicker({
  picked,
  enabled,
  reduce,
  onPick,
}: {
  /** Your throw: chosen now, or sealed and kept. */
  picked: Throw | null;
  enabled: boolean;
  reduce: boolean;
  onPick: (value: Throw) => void;
}) {
  const tabStop = picked ?? THROWS[0];

  // Arrow keys move the pick, as in any radio group; only the checked one (or the first) is a tab stop.
  const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[event.key];
    if (!enabled || step === undefined) return;
    event.preventDefault();
    const at = picked === null ? -1 : THROWS.indexOf(picked);
    const to = at < 0 ? 0 : (at + step + THROWS.length) % THROWS.length;
    const next = THROWS[to];
    if (!next) return;
    onPick(next);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Your throw"
      onKeyDown={onKeys}
      className="mx-4 mt-[22px] grid grid-cols-3 gap-2.5"
    >
      {THROWS.map((value, index) => (
        <ThrowOption
          key={value}
          value={value}
          index={index}
          checked={picked === value}
          tabStop={tabStop === value}
          disabled={!enabled}
          reduce={reduce}
          onPick={() => onPick(value)}
        />
      ))}
    </div>
  );
}

function ThrowOption({
  value,
  index,
  checked,
  tabStop,
  disabled,
  reduce,
  onPick,
}: {
  value: Throw;
  index: number;
  checked: boolean;
  tabStop: boolean;
  disabled: boolean;
  reduce: boolean;
  onPick: () => void;
}) {
  const [ref, { width, height }] = useSize<HTMLButtonElement>();
  // The ring is fitted to the card it circles, so the pen keeps its width.
  const ringWidth = width + RING_REACH * 2;
  const ringHeight = height + RING_REACH * 2;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING.card, delay: reduce ? 0 : index * STAGGER, opacity: { ...INK, delay: index * STAGGER } }}
      style={{ rotate: THROW_TILTS[index] ?? 0 }}
    >
      <button
        ref={ref}
        type="button"
        role="radio"
        aria-checked={checked}
        tabIndex={tabStop ? 0 : -1}
        disabled={disabled}
        onClick={onPick}
        className="relative flex w-full flex-col items-center rounded-[0.5rem] bg-paper px-1.5 py-2.5 text-ink soft-shadow tap disabled:cursor-default"
      >
        <ThrowDrawing value={value} className="block h-[68px] w-[68px]" />
        <span className="mt-1 font-title text-[0.9375rem]">{throwName(value)}</span>
        <svg
          aria-hidden
          viewBox={`0 0 ${ringWidth} ${ringHeight}`}
          className="pointer-events-none absolute -left-1.5 -top-1.5 overflow-visible"
          style={{ width: ringWidth, height: ringHeight }}
        >
          <InkPath d={scaledRing(RING, ringWidth, ringHeight, RING_BOARD)} drawn={checked} stroke={PEN_MINE} width={3} />
        </svg>
      </button>
    </motion.div>
  );
}

/** Both throws side by side once revealed: theirs, then yours. */
function ThrownPair({ round, partnerName, reduce }: { round: SpsRound; partnerName: string; reduce: boolean }) {
  return (
    <div className="mx-4 mt-[22px] grid grid-cols-2 gap-3.5">
      <Thrown value={round.theirs} who={partnerName} mine={false} index={0} reduce={reduce} />
      <Thrown value={round.mine} who="You" mine index={1} reduce={reduce} />
    </div>
  );
}

function Thrown({
  value,
  who,
  mine,
  index,
  reduce,
}: {
  value: Throw;
  who: string;
  mine: boolean;
  index: number;
  reduce: boolean;
}) {
  const caption = useId();
  return (
    <motion.figure
      aria-labelledby={caption}
      initial={reduce ? false : { opacity: 0, y: 18, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING.card, delay: reduce ? 0 : index * STAGGER, opacity: { ...INK, delay: index * STAGGER } }}
      style={{ rotate: PAIR_TILTS[index] ?? 0 }}
      className="m-0 rounded-[0.5rem] bg-paper px-2 py-3 text-center text-ink soft-shadow"
    >
      <ThrowDrawing value={value} title={throwName(value)} className="mx-auto block h-[84px] w-[84px]" />
      <figcaption
        id={caption}
        className={cn("mt-1 truncate font-title text-[0.875rem]", mine ? "text-primary-ink" : "text-muted-foreground")}
      >
        {who}
      </figcaption>
    </motion.figure>
  );
}
