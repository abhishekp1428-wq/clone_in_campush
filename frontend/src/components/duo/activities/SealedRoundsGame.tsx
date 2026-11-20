import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GameLoading, GameShell } from "@/components/duo/games/GameShell";
import { InkPath } from "@/components/motion/InkPath";
import { ACTIVITIES } from "@/config/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import type { ActivityAnswer, LikelyRound, NeverRound, Participant } from "@/types";
import { RevealCountdown } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

export type SealedKind = "who_more_likely" | "never_have_i_ever";
export type SealedRound = LikelyRound | NeverRound;
/** One of the viewer's own answers, as the server keeps it. */
export type SealedPick = Participant | boolean;

export interface SealedOption {
  value: string;
  label: string;
  /** Beside the label: a person's small photo, say. */
  mark?: ReactNode;
}

export interface SealedRoundsGameProps extends ActivityScreenProps {
  kind: SealedKind;
  /** The two ways to answer, top to bottom. */
  options: readonly [SealedOption, SealedOption];
  /** The question's words, whole ("Who's more likely to …?"). */
  question(id: string): string;
  /** What a revealed round says, in names. */
  revealLine(round: SealedRound): string;
  /** The answer a chosen option seals. */
  answerFor(value: string): ActivityAnswer;
  /** Which option an answer is; null for one the screen does not know. */
  valueOf(pick: SealedPick): string | null;
  /** An opener for a revealed round, when it has a good one. */
  starter?(round: SealedRound): string | null;
}

type Phase = "choose" | "locked" | "countdown" | "reveal";

// Hand-drawn rings round an option: yours, and (a little off) theirs.
const RING_MINE = "M 20 44 C 6 14 80 4 152 6 C 230 5 296 12 292 42 C 294 70 226 76 150 74 C 70 76 8 70 16 40";
const RING_THEIRS = "M 24 38 C 10 62 90 76 150 74 C 226 76 292 66 288 38 C 292 12 220 4 150 7 C 80 4 14 14 22 44";

/** The ring drawn on a 300 x 80 board, scaled to the option's own size so the pen never stretches. */
function scaledRing(path: string, width: number, height: number): string {
  let axis = 0;
  return path.replace(/-?\d+(\.\d+)?/g, (num) => {
    const scaled = axis % 2 === 0 ? (Number(num) * width) / 300 : (Number(num) * height) / 80;
    axis += 1;
    return scaled.toFixed(1);
  });
}

/** An element's size, kept current. Before it is measured (or with no observer) a phone-ish default. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 300, height: 80 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = el;
      if (width > 0 && height > 0) {
        setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/** The message from a call that failed: plain centred text beside the action it belongs to. */
function Problem({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mb-3 text-center text-sm">
      {error}
    </p>
  ) : null;
}
const PEN_MINE = "hsl(var(--primary))";
const PEN_THEIRS = "hsl(var(--ink))";

/**
 * The Duo's sealed-answer loop for the games that ask a question of both of
 * you: choose, lock in, wait until the other person has too, 3 · 2 · 1, then
 * both answers side by side, one question at a time. Your pick is circled in
 * rani; theirs, once revealed, in ink.
 */
export function SealedRoundsGame({
  kind,
  options,
  question,
  revealLine,
  answerFor,
  valueOf,
  starter,
  duo,
  partner,
  presence,
  live,
  onClose,
  onTalk,
}: SealedRoundsGameProps) {
  const info = ACTIVITIES[kind];
  const reduce = useReducedMotion();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, kind);
  const [selected, setSelected] = useState<string | null>(null);
  // The question whose answer is locked in and waiting for the other person's.
  const [awaiting, setAwaiting] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);

  // Coming back to an answer that's still waiting: it waits on screen.
  const sealed: readonly { questionId: string; mine: SealedPick }[] = run?.sealed ?? [];
  const sealedId = sealed[0]?.questionId ?? null;
  const waitingOn = awaiting ?? (shown ? null : sealedId);
  useEffect(() => {
    // Hold on to it, so its reveal still plays once their answer arrives.
    if (sealedId && awaiting === null && shown === null) setAwaiting(sealedId);
  }, [sealedId, awaiting, shown]);

  const shell = (children: ReactNode, onEnd?: () => void) => (
    <GameShell
      title={info.title}
      kind={kind}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={onEnd ? { onEnd } : undefined}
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

  const leave = async () => {
    if (await end()) onClose();
  };

  const rounds: readonly SealedRound[] = run.rounds;
  const revealedIds = rounds.map((round) => round.questionId);
  const counting = waitingOn !== null && revealedIds.includes(waitingOn) ? waitingOn : null;

  // A finished game (opened again, or its last reveal seen) is its summary; nothing left to end.
  if (run.status === "completed" && awaiting === null && shown === null && counting === null) {
    return shell(
      <Summary
        rounds={rounds}
        question={question}
        revealLine={revealLine}
        error={error}
        onClose={onClose}
        onTalk={onTalk}
        reduce={reduce === true}
      />,
    );
  }

  const answeredByMe = new Set([...revealedIds, ...sealed.map((s) => s.questionId)]);
  const nextId = run.questionIds.find((id) => !answeredByMe.has(id)) ?? null;
  const currentId = shown ?? waitingOn ?? nextId;
  const phase: Phase = shown ? "reveal" : counting ? "countdown" : waitingOn ? "locked" : "choose";
  const total = run.questionIds.length;
  const index = currentId ? run.questionIds.indexOf(currentId) : total;
  const round = rounds.find((r) => r.questionId === currentId && (phase === "reveal" || phase === "countdown"));

  if (!currentId) {
    return shell(
      <div className="m-auto px-8">
        <Problem error={error} />
        <p className="text-center">{`Waiting for ${partner.name}.`}</p>
      </div>,
      leave,
    );
  }

  const prompt = question(currentId);
  const sealedPick = sealed.find((s) => s.questionId === currentId)?.mine;
  const minePick =
    phase === "reveal" || phase === "countdown"
      ? round
        ? valueOf(round.mine)
        : null
      : (selected ?? (sealedPick === undefined ? null : valueOf(sealedPick)));
  const theirPick = phase === "reveal" && round ? valueOf(round.theirs) : null;
  const revealed = phase === "reveal" && round ? revealLine(round) : "";

  // Arrow keys move the pick, as in any radio group; only the checked one (or the first) is a tab stop.
  const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (phase !== "choose") return;
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const at = options.findIndex((option) => option.value === selected);
    const to = at < 0 ? 0 : (at + step + options.length) % options.length;
    const next = options[to];
    if (!next) return;
    setSelected(next.value);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };

  const lockIn = async () => {
    if (selected === null || busy) return;
    setAwaiting(currentId);
    const next = await answer(currentId, answerFor(selected));
    if (!next) setAwaiting(null);
  };

  const goOn = () => {
    setShown(null);
    setSelected(null);
  };

  const partnerLine =
    phase === "choose"
      ? run.partnerAnswered.includes(currentId)
        ? `${partner.name} has answered`
        : live
          ? `${partner.name} is choosing too`
          : `${partner.name} hasn't answered yet`
      : live
        ? `${partner.name} is choosing…`
        : `Waiting for ${partner.name}`;

  const note = phase === "reveal" && round && starter ? starter(round) : null;
  const tabStop = options.some((option) => option.value === selected) ? selected : options[0].value;

  return shell(
    <div className="flex flex-1 flex-col px-5">
      <AnimatePresence mode="wait">
        <motion.h1
          key={currentId}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: reduce ? 0 : 0.3, ease: EASE_OUT_QUINT }}
          className="mt-6 text-center font-display text-[1.75rem] leading-tight"
        >
          {prompt}
        </motion.h1>
      </AnimatePresence>
      <p className="mt-2 text-center text-sm text-muted-foreground">
        {`Question ${Math.min(total, index + 1)} of ${total}`}
      </p>

      <div className="relative mt-7">
        <div className="flex flex-col gap-4" role="radiogroup" aria-label={prompt} onKeyDown={onKeys}>
          {options.map((option, i) => (
            <OptionRow
              key={`${currentId}-${option.value}`}
              option={option}
              index={i}
              phase={phase}
              reduce={reduce === true}
              checked={minePick === option.value}
              theirs={theirPick === option.value}
              tabStop={tabStop === option.value}
              onPick={() => setSelected(option.value)}
            />
          ))}
        </div>
        {phase === "countdown" && (
          <RevealCountdown
            onDone={() => {
              setShown(counting);
              setAwaiting(null);
            }}
          />
        )}
      </div>

      <div className="mt-auto pt-6">
        {/* Stays mounted through every phase, so the reveal is announced when it arrives. */}
        <p className="sr-only" aria-live="polite">
          {revealed}
          {note ? ` ${note}` : ""}
        </p>
        {phase === "reveal" && round ? (
          <div className="text-center">
            <Problem error={error} />
            <p aria-hidden className="font-display text-[1.35rem] leading-snug">
              {revealed}
            </p>
            {note && <p className="mt-1.5 text-sm text-muted-foreground">{note}</p>}
            <button
              type="button"
              onClick={goOn}
              className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
            >
              {run.status === "completed" ? "See how it went" : "Next question"}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ) : (
          <div>
            <Problem error={error} />
            <p className="mb-3 text-center text-sm text-muted-foreground" aria-live="polite">
              {partnerLine}
            </p>
            <button
              type="button"
              onClick={lockIn}
              disabled={selected === null || phase !== "choose" || busy}
              className="min-h-14 w-full rounded-full bg-paper text-sm font-semibold text-ink disabled:bg-white/20 disabled:text-white/60 tap"
            >
              {phase === "choose" ? "Lock in" : "Locked in"}
            </button>
          </div>
        )}
      </div>
    </div>,
    run.status === "completed" ? undefined : leave,
  );
}

function OptionRow({
  option,
  index,
  phase,
  reduce,
  checked,
  theirs,
  tabStop,
  onPick,
}: {
  option: SealedOption;
  index: number;
  phase: Phase;
  reduce: boolean;
  /** Your pick (whether chosen now or sealed and restored). */
  checked: boolean;
  theirs: boolean;
  tabStop: boolean;
  onPick: () => void;
}) {
  const [ref, { width, height }] = useSize<HTMLButtonElement>();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING.card, delay: reduce || phase !== "choose" ? 0 : index * 0.06 }}
      className="relative"
    >
      <button
        ref={ref}
        type="button"
        role="radio"
        aria-checked={checked}
        tabIndex={tabStop ? 0 : -1}
        disabled={phase !== "choose"}
        onClick={onPick}
        className="flex min-h-20 w-full items-center gap-3.5 rounded-lg bg-paper px-5 text-left text-ink card-shadow disabled:cursor-default"
      >
        {option.mark}
        <span className="font-display text-[1.5rem] leading-tight">{option.label}</span>
      </button>
      <svg
        aria-hidden
        viewBox={`-8 -8 ${width + 16} ${height + 16}`}
        className="pointer-events-none absolute -inset-2 overflow-visible"
        style={{ width: width + 16, height: height + 16 }}
      >
        <InkPath
          d={scaledRing(RING_THEIRS, width, height)}
          drawn={theirs}
          stroke={PEN_THEIRS}
          width={3}
          delay={checked ? 0.5 : 0.3}
        />
        <InkPath d={scaledRing(RING_MINE, width, height)} drawn={checked} stroke={PEN_MINE} width={3.5} />
      </svg>
    </motion.div>
  );
}

function Summary({
  rounds,
  question,
  revealLine,
  error,
  onClose,
  onTalk,
  reduce,
}: {
  rounds: readonly SealedRound[];
  question(id: string): string;
  revealLine(round: SealedRound): string;
  error: string | null;
  onClose: () => void;
  onTalk: () => void;
  reduce: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col px-5">
      <h1 className="mt-6 text-center font-display text-[1.9rem] leading-tight">That's all of them.</h1>
      <ul className="mt-5 space-y-2">
        {rounds.map((round, i) => (
          <motion.li
            key={round.questionId}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduce ? 0 : 0.1 + i * 0.05 }}
            className="rounded-lg bg-paper px-4 py-3 text-ink card-shadow"
          >
            <p className="text-sm text-ink/70">{question(round.questionId)}</p>
            <p className="font-medium">{revealLine(round)}</p>
          </motion.li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <Problem error={error} />
        <button
          type="button"
          onClick={onTalk}
          className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
        >
          Talk about it <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-full text-sm font-semibold ring-1 ring-border transition-colors hover:bg-card"
        >
          Back to your Duo
        </button>
      </div>
    </div>
  );
}
