import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { markFinishSeen } from "./finishSeen";
import { GameShell } from "@/components/duo/games/GameShell";
import { InkPath } from "@/components/motion/InkPath";
import { ACTIVITIES } from "@/config/activities";
import { DEAL_STAGGER, INK, LIFT, QUESTION, SPRING, THEIR_RING_DELAY } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import type { ActivityAnswer, LikelyRound, NeverRound, Participant } from "@/types";
import { RevealCountdown } from "./ActivityShell";
import { moveRadio, useHoldSealed, useLeave, useOneAtATime, useTalk } from "./gameHooks";
import { FinishActions, GAME_ENDED, GameFinish, PEN_MINE, PILL, Problem, RunOpening, WRAP_WORDS } from "./gameParts";
import { scaledRing, useSize } from "./inkRing";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

export type SealedKind =
  | "who_more_likely"
  | "never_have_i_ever"
  | "who_more_likely_after_dark"
  | "never_have_i_ever_after_dark";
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
  /**
   * The question's words, whole ("Who's more likely to …?"). `prompts` are the run's own
   * cards, for an After Dark pack whose deck the app doesn't have.
   */
  question(id: string, prompts?: Readonly<Record<string, string>>): string;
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

// Hand-drawn rings round an option, on a 300 x 80 board: yours, and (a little off) theirs.
// Each is drawn on a box RING_REACH px outside the card, as Stone Paper Scissors does, so
// it never crosses the label or the photo; and each starts and ends on the right, the
// side the words are not on.
const RING_BOARD = { width: 300, height: 80 };
const RING_MINE = "M 238 7 C 160 3 70 4 26 12 C 4 18 3 64 28 71 C 90 79 220 78 276 70 C 298 64 299 18 262 9";
const RING_THEIRS = "M 250 74 C 300 70 300 12 270 8 C 200 2 80 3 30 9 C 2 14 2 66 30 73 C 100 80 200 79 240 76";
const RING_REACH = 6;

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
  unseen,
}: SealedRoundsGameProps) {
  const info = ACTIVITIES[kind];
  const reduce = useReducedMotion();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, kind, { unseen });
  const talk = useTalk(duo.id, onTalk);
  // The summary was reached from the last reveal, here: only then does its sheet rise.
  const [arrived, setArrived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // The question whose answer is locked in and waiting for the other person's.
  const [awaiting, setAwaiting] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);

  // Coming back to an answer that's still waiting: it waits on screen (never on a finished game).
  const sealed: readonly { questionId: string; mine: SealedPick }[] =
    run && run.status !== "completed" ? run.sealed : [];
  const sealedId = sealed[0]?.questionId ?? null;
  const waitingOn = awaiting ?? (shown ? null : sealedId);
  useHoldSealed(sealedId, awaiting, shown, setAwaiting);
  const leave = useLeave(end, onClose);
  // A second tap on Lock in before the screen redraws must not seal twice.
  const once = useOneAtATime();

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

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  // Ended (by either of you, or after two weeks quiet): whatever was on screen, it says
  // so and offers the way on. Nothing is left to end, so there's no menu.
  if (run.ended) {
    return shell(
      <div className="flex flex-1 flex-col">
        <p className="sr-only" aria-live="polite">
          {GAME_ENDED}
        </p>
        <GameFinish
          finish={null}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce === true}
          onAgain={restart}
          onTalk={() => talk(null)}
          onDone={onClose}
        />
      </div>,
    );
  }

  const rounds: readonly SealedRound[] = run.rounds;
  const revealedIds = rounds.map((round) => round.questionId);
  const counting = waitingOn !== null && revealedIds.includes(waitingOn) ? waitingOn : null;

  // A finished game (opened again, or its last reveal seen) is its summary; nothing left to end.
  if (run.status === "completed" && awaiting === null && shown === null && counting === null) {
    return shell(
      <Summary
        runId={run.id}
        rounds={rounds}
        question={(id) => question(id, run.prompts)}
        revealLine={revealLine}
        error={error}
        onAgain={restart}
        onClose={onClose}
        onTalk={() => talk(starterFor(run, partner.name))}
        calm={reduce === true || !arrived}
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

  const prompt = question(currentId, run.prompts);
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
    moveRadio(
      event,
      options.map((option) => option.value),
      selected,
      setSelected,
    );
  };

  const lockIn = () =>
    once(async () => {
      if (selected === null || busy) return;
      setAwaiting(currentId);
      const next = await answer(currentId, answerFor(selected));
      if (!next) setAwaiting(null);
    });

  const goOn = () => {
    if (run.status === "completed") setArrived(true);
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
          transition={{ ...QUESTION, duration: reduce ? 0 : QUESTION.duration }}
          className={cn("mt-6 text-center font-display text-[clamp(22px,8vw,1.75rem)] leading-tight", WRAP_WORDS)}
        >
          {prompt}
        </motion.h1>
      </AnimatePresence>
      <p className="mt-2 text-center text-sm text-muted-foreground">
        {`Question ${Math.min(total, index + 1)} of ${total}`}
      </p>

      <div className="mt-7 flex flex-col gap-4" role="radiogroup" aria-label={prompt} onKeyDown={onKeys}>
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

      {/*
        The empty band under the options (Ruling 21): the countdown lands here,
        clear of the answers and the partner's name. It starts below the rings
        round the options, is taller than a landed 7rem digit (7.5rem, so the screen
        still fits 390x667 with Lock in in view), and clips the 2.2x
        stamp-in, so no frame of it paints over a label, however short the screen.
      */}
      <div className="relative mt-2 min-h-[7.5rem] flex-1 overflow-hidden">
        {phase === "countdown" && (
          <RevealCountdown
            onDone={() => {
              setShown(counting);
              setAwaiting(null);
            }}
          />
        )}
      </div>

      <div className="pt-3">
        {/* Stays mounted through every phase, so the reveal is announced when it arrives. */}
        <p className="sr-only" aria-live="polite">
          {revealed}
          {note ? ` ${note}` : ""}
        </p>
        {phase === "reveal" && round ? (
          <div className="text-center">
            <Problem error={error} />
            <p aria-hidden className={cn("font-display text-[clamp(19px,6.5vw,1.35rem)] leading-snug", WRAP_WORDS)}>
              {revealed}
            </p>
            {/* The live region above says it, after the reveal line. */}
            {note && (
              <p aria-hidden className="mt-1.5 text-sm text-muted-foreground">
                {note}
              </p>
            )}
            <button
              type="button"
              onClick={goOn}
              className={cn(PILL, "mt-5 bg-primary text-ink tap")}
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
              className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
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
  // The rings' box: the card and RING_REACH px all round it.
  const ringWidth = width + RING_REACH * 2;
  const ringHeight = height + RING_REACH * 2;
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING.card, delay: reduce || phase !== "choose" ? 0 : index * DEAL_STAGGER }}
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
        <span className={cn("min-w-0 font-display text-[clamp(18px,8vw,1.5rem)] leading-tight", WRAP_WORDS)}>
          {option.label}
        </span>
      </button>
      <svg
        aria-hidden
        data-ring
        viewBox={`0 0 ${ringWidth} ${ringHeight}`}
        className="pointer-events-none absolute overflow-visible"
        style={{ left: -RING_REACH, top: -RING_REACH, width: ringWidth, height: ringHeight }}
      >
        <InkPath
          d={scaledRing(RING_THEIRS, ringWidth, ringHeight, RING_BOARD)}
          drawn={theirs}
          stroke={PEN_THEIRS}
          width={3}
          delay={checked ? THEIR_RING_DELAY.afterYours : THEIR_RING_DELAY.alone}
        />
        <InkPath d={scaledRing(RING_MINE, ringWidth, ringHeight, RING_BOARD)} drawn={checked} stroke={PEN_MINE} width={3.5} />
      </svg>
    </motion.div>
  );
}

function Summary({
  runId,
  rounds,
  question,
  revealLine,
  error,
  onAgain,
  onClose,
  onTalk,
  calm,
}: {
  /** The finished run: once its summary is on screen, this device has seen it (Ruling 31). */
  runId: string;
  rounds: readonly SealedRound[];
  question(id: string): string;
  revealLine(round: SealedRound): string;
  error: string | null;
  /** A rematch: new questions (or, for a finish you hadn't seen, the cover). */
  onAgain: () => void;
  onClose: () => void;
  /** Talk about it, with the game's starter. */
  onTalk: () => void;
  /** Shown as it stands: opened finished, or reduced motion. */
  calm: boolean;
}) {
  useEffect(() => markFinishSeen(runId), [runId]);
  return (
    <div className="flex flex-1 flex-col">
      <h1 className={cn("mx-5 mt-6 text-center font-display text-[clamp(24px,8.5vw,1.9rem)] leading-tight", WRAP_WORDS)}>
        That's all of them.
      </h1>
      {/* One ruled sheet, as Name Place Animal Thing's: each question in turn, by its number in the margin. */}
      <motion.div
        data-sheet
        initial={calm ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...LIFT, opacity: INK }}
        className="relative mx-3.5 mt-5 overflow-hidden rounded-[0.5rem] bg-paper text-ink card-shadow"
      >
        <span aria-hidden className="absolute inset-y-0 left-10 border-l-[1.5px] border-primary/45" />
        <ol role="list" aria-label="How each question went" className="relative">
          {rounds.map((round, i) => (
            <li
              key={round.questionId}
              className="grid min-h-11 grid-cols-[2.5rem_minmax(0,1fr)] border-b border-border last:border-b-0"
            >
              <span aria-hidden className="pt-2.5 text-center font-title text-[0.8125rem] text-muted-foreground">
                {i + 1}
              </span>
              <span className="px-3 py-2.5">
                <span className="block text-[0.8125rem] leading-snug text-ink/70">{question(round.questionId)}</span>
                <span className="mt-0.5 block font-semibold leading-snug">{revealLine(round)}</span>
              </span>
            </li>
          ))}
        </ol>
      </motion.div>
      <FinishActions error={error} onAgain={onAgain} onTalk={onTalk} onDone={onClose} />
    </div>
  );
}
